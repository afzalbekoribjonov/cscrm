import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import {
  acceptUpdate,
  type Actor,
  CashBatch,
  cashSummary,
  canChangeExpense,
  expenseAddUpdate,
  expenseDeleteUpdate,
  expenseEditUpdate,
  handDelta,
  increment,
  kassaDelta,
  makePushIdGenerator,
  manualUpdate,
  MOVE_KINDS,
  type NewKey,
  parseMove,
  parseMoves,
  SERVER_TIME,
  type Updates,
} from './cash';
import { memorySource } from './data/memory-source';
import { type Expense, parseExpense } from './model';
import {
  adjustmentAddUpdate,
  adjustmentDeleteUpdate,
  closeMonthUpdate,
  paymentAddUpdate,
  paymentDeleteUpdate,
  parseAdjustment,
  parsePayment,
  reopenUpdate,
} from './payroll';
import { accessUpdate, activeUpdate, nameUpdate, payUpdate } from './staff';

const OWNER: Actor = { id: 'owner1', name: 'Boshqaruvchi' };

/** Deterministik kalitlar: k1, k2, ... */
function keys(prefix = 'k'): NewKey {
  let n = 0;
  return () => `${prefix}${++n}`;
}

const expense = (id: string, v: Record<string, unknown>): Expense => parseExpense(id, v);

describe('kassa harakati ta\'siri (ilovadagi kassaDelta/handDelta)', () => {
  const table: [string, 'kassa' | 'hand' | undefined, number, number][] = [
    ['collect', undefined, 0, 100],
    ['accept', undefined, 100, -100],
    ['income', 'kassa', 100, 0],
    ['withdraw', 'kassa', -100, 0],
    ['expense', 'kassa', -100, 0],
    ['expense', undefined, -100, 0],
    ['expense', 'hand', 0, -100],
    ['expense_back', 'kassa', 100, 0],
    ['expense_back', 'hand', 0, 100],
    ['salary', undefined, -100, 0],
    ['salary_back', undefined, 100, 0],
  ];
  it.each(table)('%s (%s)', (kind, source, kassa, hand) => {
    const m = { kind: kind as (typeof MOVE_KINDS)[number], amount: 100, ...(source ? { source } : {}) };
    expect(kassaDelta(m)).toBe(kassa);
    expect(handDelta(m)).toBe(hand);
  });

  it('hamma tur jadvalda bor', () => {
    expect(new Set(table.map((r) => r[0]))).toEqual(new Set(MOVE_KINDS));
  });
});

describe('CashBatch', () => {
  it('summa butunga yaxlitlanadi, 0 va noto\'g\'ri summa yozilmaydi', () => {
    const b = new CashBatch();
    b.move({ key: 'a', kind: 'income', amount: 1500.4, method: 'naqd', source: 'kassa', byId: 'o', byName: 'B' });
    b.move({ key: 'b', kind: 'income', amount: 0.4, method: 'naqd', source: 'kassa', byId: 'o', byName: 'B' });
    b.move({ key: 'c', kind: 'income', amount: Number.NaN, method: 'naqd', byId: 'o', byName: 'B' });
    b.move({ key: 'd', kind: 'income', amount: -5, method: 'naqd', byId: 'o', byName: 'B' });
    const u = b.toUpdate();
    expect(Object.keys(u).sort()).toEqual(['cash_balance/kassa/naqd', 'cash_moves/a']);
    expect((u['cash_moves/a'] as Record<string, unknown>).amount).toBe(1500);
    expect(u['cash_balance/kassa/naqd']).toEqual(increment(1500));
  });

  it('matnlar qisqartiriladi, yozuvchi nomi bo\'sh bo\'lsa "Xodim"', () => {
    const b = new CashBatch();
    b.move({
      key: 'a',
      kind: 'expense',
      amount: 10,
      method: 'karta',
      source: 'kassa',
      byId: 'o',
      byName: '',
      employeeName: '  ',
      category: 'x'.repeat(80),
      note: `  ${'n'.repeat(400)}  `,
      expenseId: 'e'.repeat(70),
    });
    const m = b.toUpdate()['cash_moves/a'] as Record<string, unknown>;
    expect(m.byName).toBe('Xodim');
    expect(m).not.toHaveProperty('employeeName');
    expect((m.category as string).length).toBe(60);
    expect((m.note as string).length).toBe(300);
    expect((m.expenseId as string).length).toBe(64);
    expect(m.at).toEqual(SERVER_TIME);
  });

  it('bir yo\'lga tushgan o\'zgarishlar jamlanadi, nolga tenglashsa — yozilmaydi', () => {
    const b = new CashBatch();
    b.move({ key: 'a', kind: 'expense_back', amount: 100, method: 'naqd', source: 'kassa', byId: 'o', byName: 'B' });
    b.move({ key: 'b', kind: 'expense', amount: 120, method: 'naqd', source: 'kassa', byId: 'o', byName: 'B' });
    expect([...b.deltas]).toEqual([['cash_balance/kassa/naqd', -20]]);
    const c = new CashBatch();
    c.move({ key: 'a', kind: 'expense_back', amount: 100, method: 'naqd', source: 'kassa', byId: 'o', byName: 'B' });
    c.move({ key: 'b', kind: 'expense', amount: 100, method: 'naqd', source: 'kassa', byId: 'o', byName: 'B' });
    expect(c.deltas.size).toBe(0);
    expect(Object.keys(c.toUpdate()).sort()).toEqual(['cash_moves/a', 'cash_moves/b']);
  });

  it('xodim nomi faqat qo\'ldagi pul o\'zgarganda yoziladi', () => {
    const b = new CashBatch();
    b.move({ key: 'a', kind: 'accept', amount: 5, method: 'naqd', employeeId: 'e1', employeeName: 'Ali', byId: 'o', byName: 'B' });
    expect(b.toUpdate()['cash_balance/hand/e1/name']).toBe('Ali');
    const c = new CashBatch();
    // Kassadan chiqim — xodimga tegmaydi.
    c.move({ key: 'a', kind: 'expense', amount: 5, method: 'naqd', source: 'kassa', employeeId: 'e1', employeeName: 'Ali', byId: 'o', byName: 'B' });
    expect(c.toUpdate()).not.toHaveProperty('cash_balance/hand/e1/name');
  });
});

describe('amallar', () => {
  it('to\'liq qabul: naqd va karta alohida, xodim qo\'li kamayadi, kassa oshadi', () => {
    const u = acceptUpdate({ employeeId: 'e1', employeeName: 'Ali', amount: { naqd: 50000, karta: 20000 }, actor: OWNER, newKey: keys() });
    expect(u['cash_balance/hand/e1/naqd']).toEqual(increment(-50000));
    expect(u['cash_balance/hand/e1/karta']).toEqual(increment(-20000));
    expect(u['cash_balance/kassa/naqd']).toEqual(increment(50000));
    expect(u['cash_balance/kassa/karta']).toEqual(increment(20000));
    expect(u['cash_moves/k1']).toMatchObject({ kind: 'accept', amount: 50000, method: 'naqd', employeeId: 'e1', byId: 'owner1', byName: 'Boshqaruvchi' });
    expect(u['cash_moves/k2']).toMatchObject({ kind: 'accept', amount: 20000, method: 'karta' });
  });

  it('qisman qabul: faqat musbat qism yoziladi', () => {
    const u = acceptUpdate({ employeeId: 'e1', employeeName: 'Ali', amount: { naqd: 30000, karta: -5 }, actor: OWNER, newKey: keys() });
    expect(Object.keys(u).sort()).toEqual([
      'cash_balance/hand/e1/name',
      'cash_balance/hand/e1/naqd',
      'cash_balance/kassa/naqd',
      'cash_moves/k1',
    ]);
  });

  it('qo\'lda kirim va pul olish — kassa manbai, izoh bilan', () => {
    const inc = manualUpdate({ income: true, amount: 200000, method: 'naqd', note: 'Egasi qo\'ydi', actor: OWNER, newKey: keys() });
    expect(inc['cash_moves/k1']).toMatchObject({ kind: 'income', source: 'kassa', note: 'Egasi qo\'ydi' });
    expect(inc['cash_balance/kassa/naqd']).toEqual(increment(200000));
    const out = manualUpdate({ income: false, amount: 50000, method: 'karta', note: 'Egasi oldi', actor: OWNER, newKey: keys() });
    expect(out['cash_moves/k1']).toMatchObject({ kind: 'withdraw', source: 'kassa' });
    expect(out['cash_balance/kassa/karta']).toEqual(increment(-50000));
  });

  it('yangi xarajat (kassadan): chiqim + jurnal + qoldiq bitta yozuvda', () => {
    const u = expenseAddUpdate({
      key: 'x9',
      expense: { title: 'Ijara', amount: 75000, spentAt: 1000, note: ' dekabr ', category: { id: 'ijara', name: 'Ijara', sort: 1 } },
      money: { source: 'kassa', method: 'naqd' },
      cashEnabled: true,
      actor: OWNER,
      newKey: keys(),
    });
    expect(u['expenses/x9']).toEqual({
      title: 'Ijara',
      amount: 75000,
      spentAt: 1000,
      note: 'dekabr',
      createdBy: 'owner1',
      createdByName: 'Boshqaruvchi',
      createdAt: SERVER_TIME,
      categoryId: 'ijara',
      categoryName: 'Ijara',
      source: 'kassa',
      method: 'naqd',
      cash: true,
    });
    expect(u['cash_moves/k1']).toMatchObject({ kind: 'expense', source: 'kassa', expenseId: 'x9', category: 'Ijara', note: 'Ijara' });
    expect(u['cash_balance/kassa/naqd']).toEqual(increment(-75000));
  });

  it('kassa ochilmagan bo\'lsa — faqat chiqim yoziladi (pulga ta\'sirsiz)', () => {
    const u = expenseAddUpdate({
      key: 'x9',
      expense: { title: 'Ijara', amount: 75000, spentAt: 1000, note: '' },
      cashEnabled: false,
      actor: OWNER,
      newKey: keys(),
    });
    expect(Object.keys(u)).toEqual(['expenses/x9']);
    expect(u['expenses/x9']).not.toHaveProperty('cash');
    expect(u['expenses/x9']).not.toHaveProperty('source');
  });

  it('shaxsiy puldan chiqim kassaga tegmaydi', () => {
    const u = expenseAddUpdate({
      key: 'x9',
      expense: { title: 'Benzin', amount: 5000, spentAt: 1, note: '' },
      money: { source: 'personal', method: 'naqd', employeeId: 'e3', employeeName: 'Eski' },
      cashEnabled: true,
      actor: OWNER,
      newKey: keys(),
    });
    expect(Object.keys(u)).toEqual(['expenses/x9']);
    expect(u['expenses/x9']).toMatchObject({ source: 'personal' });
    expect(u['expenses/x9']).not.toHaveProperty('cash');
  });

  it('tahrir: eski summa joyiga qaytadi, yangisi yoziladi — qoldiqda faqat farq', () => {
    const before = expense('x5', { title: 'Ijara', amount: 75000, spentAt: 1, categoryId: 'ijara', categoryName: 'Ijara', source: 'kassa', method: 'naqd', cash: true });
    const u = expenseEditUpdate({
      before,
      expense: { title: 'Ijara (dekabr)', amount: 90000, spentAt: 2, note: '' },
      cashEnabled: true,
      actor: OWNER,
      newKey: keys(),
    });
    expect(u['cash_moves/k1']).toMatchObject({ kind: 'expense_back', amount: 75000, note: 'Tahrir: Ijara', category: 'Ijara' });
    expect(u['cash_moves/k2']).toMatchObject({ kind: 'expense', amount: 90000, note: 'Ijara (dekabr)' });
    expect(u['cash_balance/kassa/naqd']).toEqual(increment(-15000));
    expect(u['expenses/x5/cash']).toBe(true);
    expect(u['expenses/x5/source']).toBe('kassa');
    expect(u['expenses/x5/employeeId']).toBeNull();
    expect(u).not.toHaveProperty('expenses/x5/categoryId');
  });

  it('tahrir: xodim qo\'lidagi puldan chiqim — farq o\'sha xodim qo\'lida', () => {
    const before = expense('x6', { title: 'Benzin', amount: 30000, spentAt: 1, source: 'hand', method: 'naqd', employeeId: 'e1', employeeName: 'Ali', cash: true });
    const u = expenseEditUpdate({ before, expense: { title: 'Benzin', amount: 25000, spentAt: 1, note: '' }, cashEnabled: true, actor: OWNER, newKey: keys() });
    expect(u['cash_balance/hand/e1/naqd']).toEqual(increment(5000));
    expect(u).not.toHaveProperty('cash_balance/kassa/naqd');
    expect(u['expenses/x6/employeeId']).toBe('e1');
  });

  it('tahrir: kassa joriy etilishidan oldingi chiqim pulga ta\'sir qilmaydi', () => {
    const before = expense('x1', { amount: 5000, spentAt: 1 });
    const u = expenseEditUpdate({ before, expense: { title: 'Eski', amount: 6000, spentAt: 1, note: '' }, cashEnabled: true, actor: OWNER, newKey: keys() });
    expect(Object.keys(u).filter((k) => !k.startsWith('expenses/'))).toEqual([]);
    expect(u['expenses/x1/cash']).toBeNull();
    expect(u).not.toHaveProperty('expenses/x1/source');
  });

  it('o\'chirish: pul joyiga qaytadi', () => {
    const e = expense('x5', { title: 'Ijara', amount: 75000, spentAt: 1, categoryName: 'Ijara', source: 'kassa', method: 'karta', cash: true });
    const u = expenseDeleteUpdate({ expense: e, actor: OWNER, newKey: keys() });
    expect(u['expenses/x5']).toBeNull();
    expect(u['cash_moves/k1']).toMatchObject({ kind: 'expense_back', note: 'O\'chirildi: Ijara', method: 'karta' });
    expect(u['cash_balance/kassa/karta']).toEqual(increment(75000));
    const legacy = expenseDeleteUpdate({ expense: expense('x1', { amount: 1, spentAt: 1 }), actor: OWNER, newKey: keys() });
    expect(legacy).toEqual({ 'expenses/x1': null });
  });

  it('pulga ta\'sir qilgan chiqim kassa ochilmaganda o\'zgartirilmaydi', () => {
    expect(canChangeExpense(expense('a', { cash: true, source: 'kassa', method: 'naqd' }), false)).toBe(false);
    expect(canChangeExpense(expense('a', { cash: true, source: 'kassa', method: 'naqd' }), true)).toBe(true);
    expect(canChangeExpense(expense('a', {}), false)).toBe(true);
  });
});

describe('jurnal o\'qish va xulosa', () => {
  it('buzuq yozuv tashlanadi, eng yangisi birinchi', () => {
    const list = parseMoves({
      a: { at: 1, kind: 'income', amount: 5, method: 'naqd' },
      b: { at: 3, kind: 'nimadir', amount: 5 },
      c: { at: 2, kind: 'expense', amount: 7, method: 'karta', source: 'hand', orderId: 12.7 },
      d: 'buzuq',
    });
    expect(list.map((m) => m.id)).toEqual(['c', 'a']);
    expect(list[0]).toMatchObject({ method: 'karta', source: 'hand', orderId: 12 });
    expect(parseMove('x', { kind: 'accept', amount: 'ko\'p' })).toMatchObject({ amount: 0, method: 'naqd' });
  });

  it('kirim, chiqim, xodimlar olgani va qo\'ldagi puldan chiqim', () => {
    const s = cashSummary(
      parseMoves({
        a: { at: 1, kind: 'accept', amount: 100, method: 'naqd' },
        b: { at: 2, kind: 'income', amount: 50, method: 'karta' },
        c: { at: 3, kind: 'expense', amount: 30, method: 'naqd', source: 'kassa' },
        d: { at: 4, kind: 'expense', amount: 20, method: 'naqd', source: 'hand' },
        e: { at: 5, kind: 'expense_back', amount: 5, method: 'naqd', source: 'hand' },
        f: { at: 6, kind: 'collect', amount: 400, method: 'karta' },
        g: { at: 7, kind: 'salary', amount: 70, method: 'naqd' },
      }),
    );
    expect(s.inflow).toEqual({ naqd: 100, karta: 50 });
    expect(s.outflow).toEqual({ naqd: 100, karta: 0 });
    expect(s.collected).toEqual({ naqd: 0, karta: 400 });
    expect(s.handSpent).toEqual({ naqd: 15, karta: 0 });
  });
});

describe('push kalit', () => {
  it('20 belgi, bir millisekundda ham o\'sib boradi, vaqt bo\'yicha tartiblanadi', () => {
    const gen = makePushIdGenerator(() => 0.5);
    const a = gen(1000);
    const b = gen(1000);
    const c = gen(2000);
    expect(a).toHaveLength(20);
    expect(a < b && b < c).toBe(true);
  });
});

describe('xotiradagi manba — atomar yozuv', () => {
  const tree = () => ({ cash_balance: { kassa: { naqd: 100 } }, expenses: { x1: { amount: 5 } } });

  it('increment va server vaqti hisoblanadi, tinglovchi bir marta xabar oladi', async () => {
    const src = memorySource(tree(), { now: () => 777 });
    const seen: unknown[] = [];
    src.listen({ path: 'cash_balance' }, (v) => seen.push(v), () => {});
    await Promise.resolve();
    await src.update({
      'cash_balance/kassa/naqd': increment(50),
      'cash_balance/kassa/karta': increment(-20),
      'cash_moves/m1': { at: SERVER_TIME, kind: 'income', amount: 50, method: 'naqd' },
    });
    expect(src.tree()).toMatchObject({ cash_balance: { kassa: { naqd: 150, karta: -20 } }, cash_moves: { m1: { at: 777 } } });
    expect(seen).toHaveLength(2);
  });

  it('har xabar — yangi obyekt (joyida o\'zgargan daraxt emas)', async () => {
    const src = memorySource(tree());
    const seen: unknown[] = [];
    src.listen({ path: 'cash_balance' }, (v) => seen.push(v), () => {});
    await Promise.resolve();
    await src.update({ 'cash_balance/kassa/naqd': increment(1) });
    expect(seen).toHaveLength(2);
    expect(seen[0]).not.toBe(seen[1]);
    expect(seen[0]).toEqual({ kassa: { naqd: 100 } });
  });

  it('null o\'chiradi, bo\'shagan tugun yo\'qoladi', async () => {
    const src = memorySource(tree());
    await src.update({ 'expenses/x1': null });
    expect(src.tree()).not.toHaveProperty('expenses');
  });

  it('ustma-ust yo\'llar, ruxsatsiz yo\'l va to\'xtatilgan biznes — rad, hech narsa yozilmaydi', async () => {
    const a = memorySource(tree());
    await expect(a.update({ 'cash_balance/kassa': { naqd: 1 }, 'cash_balance/kassa/naqd': 2 })).rejects.toThrow();
    const b = memorySource(tree(), { denied: ['cash_moves'] });
    await expect(b.update({ 'cash_balance/kassa/naqd': increment(1), 'cash_moves/m1': { kind: 'income' } })).rejects.toThrow(/PERMISSION_DENIED/);
    expect(b.tree()).toEqual(tree());
    const c = memorySource(tree(), { readOnly: true });
    await expect(c.update({ 'expenses/x1': null })).rejects.toThrow(/PERMISSION_DENIED/);
  });

  it('internet yo\'q: darhol ko\'rinadi, tasdiq aloqa tiklangach', async () => {
    const src = memorySource(tree());
    src.setOnline(false);
    let done = false;
    const p = src.update({ 'cash_balance/kassa/naqd': increment(1) }).then(() => {
      done = true;
    });
    await Promise.resolve();
    expect(src.tree()).toMatchObject({ cash_balance: { kassa: { naqd: 101 } } });
    expect(done).toBe(false);
    src.setOnline(true);
    await p;
    expect(done).toBe(true);
  });
});

/* ------------------------------------------------------------------ */
/* Baza qoidalari bilan moslik                                         */
/* ------------------------------------------------------------------ */

/**
 * Kabinet yozadigan HAQIQIY xaritalar — `firebase/test/rules.test.mjs`
 * ularni emulatorda ega nomidan yozib ko'radi (SEED bilan bir xil
 * ma'lumot: `t1`, `owner1`, xodim `e1` — Ali). Kod o'zgarsa fayl ham
 * yangilanishi shart: `UPDATE_FIXTURE=1 npx vitest run cash`.
 */
interface FixtureCase {
  name: string;
  setup?: Updates;
  updates: Updates;
}

function fixtureCases(): FixtureCase[] {
  const cashX5 = { title: 'Ijara', amount: 75000, spentAt: 1, categoryId: 'ijara', categoryName: 'Ijara', source: 'kassa', method: 'naqd', cash: true, createdBy: 'owner1' };
  const handX6 = { title: 'Benzin', amount: 30000, spentAt: 1, categoryId: 'yoqilgi', categoryName: "Yoqilg'i", source: 'hand', method: 'naqd', employeeId: 'e1', employeeName: 'Ali', cash: true, createdBy: 'e1' };
  return [
    {
      name: 'xodimdan pulni to\'liq qabul qilish (naqd va karta)',
      updates: acceptUpdate({ employeeId: 'e1', employeeName: 'Ali', amount: { naqd: 50000, karta: 20000 }, actor: OWNER, newKey: keys('kab_a') }),
    },
    {
      name: 'xodimdan pulni qisman qabul qilish',
      updates: acceptUpdate({ employeeId: 'e1', employeeName: 'Ali', amount: { naqd: 30000, karta: 0 }, actor: OWNER, newKey: keys('kab_b') }),
    },
    {
      name: 'kassaga qo\'lda kirim',
      updates: manualUpdate({ income: true, amount: 200000, method: 'naqd', note: 'Egasi kassaga qo\'ydi', actor: OWNER, newKey: keys('kab_c') }),
    },
    {
      name: 'kassadan pul olish (xarajat emas)',
      updates: manualUpdate({ income: false, amount: 50000, method: 'karta', note: 'Egasi oldi', actor: OWNER, newKey: keys('kab_d') }),
    },
    {
      name: 'kassadan xarajat (turkum bilan)',
      updates: expenseAddUpdate({
        key: 'kab_x1',
        expense: { title: 'Ijara', amount: 75000, spentAt: 1, note: 'Dekabr', category: { id: 'ijara', name: 'Ijara', sort: 1 } },
        money: { source: 'kassa', method: 'naqd' },
        cashEnabled: true,
        actor: OWNER,
        newKey: keys('kab_e'),
      }),
    },
    {
      name: 'kassadagi xarajatni tahrirlash (summa o\'zgaradi)',
      setup: { 'expenses/x5': cashX5 },
      updates: expenseEditUpdate({
        before: expense('x5', cashX5),
        expense: { title: 'Ijara', amount: 90000, spentAt: 2, note: '', category: { id: 'kommunal', name: 'Kommunal to\'lovlar', sort: 2 } },
        cashEnabled: true,
        actor: OWNER,
        newKey: keys('kab_f'),
      }),
    },
    {
      name: 'xodim qo\'lidagi puldan qilingan chiqimni tahrirlash',
      setup: { 'expenses/x6': handX6 },
      updates: expenseEditUpdate({
        before: expense('x6', handX6),
        expense: { title: 'Benzin', amount: 25000, spentAt: 1, note: 'Chek bo\'yicha' },
        cashEnabled: true,
        actor: OWNER,
        newKey: keys('kab_g'),
      }),
    },
    {
      name: 'xarajatni o\'chirish (pul kassaga qaytadi)',
      setup: { 'expenses/x5': cashX5 },
      updates: expenseDeleteUpdate({ expense: expense('x5', cashX5), actor: OWNER, newKey: keys('kab_h') }),
    },
    {
      name: 'xodim qo\'lidagi puldan qilingan chiqimni o\'chirish (pul xodim qo\'liga qaytadi)',
      setup: { 'expenses/x6': handX6 },
      updates: expenseDeleteUpdate({ expense: expense('x6', handX6), actor: OWNER, newKey: keys('kab_i') }),
    },
    {
      name: 'eski (kassagacha) chiqimni tahrirlash va o\'chirish',
      updates: {
        ...expenseEditUpdate({ before: expense('x1', { amount: 5000, spentAt: 1 }), expense: { title: 'Eski', amount: 6000, spentAt: 1, note: '' }, cashEnabled: true, actor: OWNER, newKey: keys('kab_j') }),
      },
    },
    // Xodimlar (2026-12-13): yaratish, PIN va o'chirish — backend orqali;
    // kabinet to'g'ridan-to'g'ri faqat shularni yozadi.
    { name: 'xodim ismini o\'zgartirish', updates: nameUpdate('e1', '  Ali Valiyev ') },
    { name: 'xodimni bloklash', updates: activeUpdate('e1', false) },
    { name: 'xodimni qayta faollashtirish', setup: { 'employees/e1/active': false }, updates: activeUpdate('e1', true) },
    {
      name: 'xodim vakolatlarini almashtirish (bo\'lim va qo\'shimcha vakolat birga)',
      updates: accessUpdate('e1', new Set(['yuvish', 'qadoqlash'] as const), new Set(['kassa', 'rewash'] as const)),
    },
    { name: 'xodimdan hamma vakolatni olish', updates: accessUpdate('e1', new Set(), new Set()) },
    {
      name: 'maosh turini belgilash (qat\'iy + ishbayi)',
      updates: payUpdate('e1', { type: 'mixed', monthly: 2500000, pieces: new Set(['wash', 'pack'] as const) }),
    },
    { name: 'maosh turini ishbayiga o\'tkazish', updates: payUpdate('e1', { type: 'piece', monthly: 0, pieces: new Set(['courier'] as const) }) },
    { name: 'maosh turini qat\'iy oylikka o\'tkazish', updates: payUpdate('e1', { type: 'fixed', monthly: 3200000, pieces: new Set() }) },
    // Maosh (2026-12-14): ilovadagi PayrollService bilan AYNAN bir xil yozuvlar.
    {
      name: 'maosh: avans kassadan (naqd)',
      updates: paymentAddUpdate({ employeeId: 'e1', employeeName: 'Ali', amount: 400000, kind: 'advance', month: '2026-12', note: ' Dekabr avansi ', method: 'naqd', cash: true, actor: OWNER, newKey: keys('kab_p') }),
    },
    {
      name: 'maosh: oylik kassasiz (kassa hali yoqilmagan)',
      updates: paymentAddUpdate({ employeeId: 'e1', employeeName: 'Ali', amount: 2500000, kind: 'salary', month: '2026-11', note: '', method: 'karta', cash: false, actor: OWNER, newKey: keys('kab_q') }),
    },
    {
      name: 'maosh: kassadan berilgan oylikni o\'chirish (pul kassaga qaytadi)',
      setup: { 'payroll_payments/pp9': { employeeId: 'e1', amount: 300000, kind: 'salary', month: '2026-11', at: 1, byName: 'Boshqaruvchi', method: 'karta' } },
      updates: paymentDeleteUpdate({
        payment: parsePayment('pp9', { employeeId: 'e1', amount: 300000, kind: 'salary', month: '2026-11', at: 1, byName: 'Boshqaruvchi', method: 'karta' })!,
        employeeName: 'Ali',
        cash: true,
        actor: OWNER,
        newKey: keys('kab_r'),
      }),
    },
    {
      name: 'maosh: kassasiz to\'lovni o\'chirish (kassaga tegmaydi)',
      updates: paymentDeleteUpdate({ payment: parsePayment('pp1', { employeeId: 'e1', amount: 500000, kind: 'advance', month: '2026-11', at: 1 })!, employeeName: 'Ali', cash: true, actor: OWNER, newKey: keys('kab_s') }),
    },
    { name: 'maosh: bonus yozish', updates: adjustmentAddUpdate({ employeeId: 'e1', amount: 150000, kind: 'bonus', month: '2026-12', note: 'Reja bajarildi', actor: OWNER, newKey: keys('kab_t') }) },
    { name: 'maosh: jarima yozish', updates: adjustmentAddUpdate({ employeeId: 'e1', amount: 50000, kind: 'fine', month: '2026-12', note: 'Ishga kechikdi', actor: OWNER, newKey: keys('kab_u') }) },
    {
      name: 'maosh: bonusni o\'chirish',
      updates: adjustmentDeleteUpdate(parseAdjustment('ad1', { employeeId: 'e1', amount: 100000, kind: 'bonus', month: '2026-12', at: 1 })!),
    },
    {
      name: 'maosh: oyni yopish (qolgan oylik kassadan beriladi)',
      updates: closeMonthUpdate({ employeeId: 'e1', employeeName: 'Ali', month: '2026-12', accrued: 3500000, paidBefore: 700000, method: 'naqd', actor: OWNER, newKey: keys('kab_v') }),
    },
    {
      name: 'maosh: oyni yopish (hammasi berilgan — faqat belgi)',
      updates: closeMonthUpdate({ employeeId: 'e1', employeeName: 'Ali', month: '2026-12', accrued: 700000, paidBefore: 700000, method: 'naqd', actor: OWNER, newKey: keys('kab_w') }),
    },
    {
      name: 'maosh: oyni qayta ochish',
      setup: { 'payroll_closed/2026-12/e1': { at: 1, accrued: 3500000, paid: 3500000, byName: 'Boshqaruvchi' }, 'payroll_self/e1/2026-12/closedAt': 1 },
      updates: reopenUpdate('e1', '2026-12'),
    },
  ];
}

describe('baza qoidalari uchun yozuvlar fayli', () => {
  it('firebase/test/cabinet-writes.json kod bilan bir xil', () => {
    const file = fileURLToPath(new URL('../../../../firebase/test/cabinet-writes.json', import.meta.url));
    const actual = JSON.parse(JSON.stringify(fixtureCases())) as unknown;
    if (process.env.UPDATE_FIXTURE === '1') {
      writeFileSync(file, `${JSON.stringify(actual, null, 2)}\n`, 'utf8');
    }
    const saved = JSON.parse(readFileSync(file, 'utf8')) as unknown;
    expect(saved).toEqual(actual);
  });
});
