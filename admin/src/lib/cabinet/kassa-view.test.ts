import { describe, expect, it } from 'vitest';

import { type CashMove, cashSummary, parseMove } from './cash';
import {
  composition,
  expenseSub,
  flowSeries,
  groupCounts,
  handRows,
  matchesExpense,
  matchesMove,
  moveEffect,
  moveGroup,
  moveSub,
  moveTitle,
  OWNER_LABEL,
  sourceTotals,
} from './kassa-view';
import { DEFAULT_POLICIES, parseCashBalance, parseEmployee, parseExpense, type Policies } from './model';
import { addDays, dayStartFromYmd, rangePeriod } from './time';

const DAY0 = dayStartFromYmd(2026, 12, 10);
const H = 3_600_000;

let seq = 0;
function mv(v: Record<string, unknown>): CashMove {
  const m = parseMove(`m${++seq}`, { at: DAY0 + 10 * H, method: 'naqd', byId: 'u', byName: 'U', ...v });
  if (!m) throw new Error('yaroqsiz harakat');
  return m;
}

const employees = [
  parseEmployee('e1', { firstName: 'Ali', lastName: 'Valiyev', active: true }),
  parseEmployee('e2', { firstName: 'Jasur', lastName: '', active: false }),
];
const policies = (over: Partial<Policies> = {}): Policies => ({ ...DEFAULT_POLICIES, ...over });

describe("qo'llardagi pul qatorlari", () => {
  const cash = parseCashBalance({
    kassa: { naqd: 100, karta: 0 },
    hand: {
      e1: { naqd: 900_000.4, karta: 300_000, name: 'Ali' },
      e2: { naqd: -50_000, karta: 20_000 },
      owner: { naqd: 10_000, karta: 0, name: '' },
      gone: { naqd: 5_000, karta: 0, name: 'Eski xodim' },
      zero: { naqd: 0.0000001, karta: 0, name: 'Nol' },
    },
  });

  it("nol qoldiq ko'rsatilmaydi, jami bo'yicha kamayib boradi", () => {
    const rows = handRows(cash, employees, 'owner', policies());
    expect(rows.map((r) => r.employeeId)).toEqual(['e1', 'owner', 'gone', 'e2']);
  });

  it("ega, bloklangan, ro'yxatda yo'q va manfiy qoldiq belgilanadi", () => {
    const rows = new Map(handRows(cash, employees, 'owner', policies()).map((r) => [r.employeeId, r]));
    expect(rows.get('owner')).toMatchObject({ isOwner: true, label: OWNER_LABEL, recordName: 'Boshqaruvchi', inactive: false });
    expect(rows.get('e1')).toMatchObject({ label: 'Ali Valiyev', recordName: 'Ali', inactive: false, negative: false });
    expect(rows.get('e2')).toMatchObject({ label: 'Jasur', recordName: 'Jasur', inactive: true, negative: true });
    expect(rows.get('gone')).toMatchObject({ label: 'Eski xodim', inactive: true });
  });

  it('qabul qilinadigan pul — faqat musbat, butun qism', () => {
    const rows = new Map(handRows(cash, employees, 'owner', policies()).map((r) => [r.employeeId, r]));
    expect(rows.get('e1')!.acceptable).toEqual({ naqd: 900_000, karta: 300_000 });
    expect(rows.get('e2')!.acceptable).toEqual({ naqd: 0, karta: 20_000 });
  });

  it('chegara faqat yoqilganda tekshiriladi', () => {
    const off = handRows(cash, employees, 'owner', policies({ handLimitEnabled: false, handLimit: 10_000 }));
    expect(off.some((r) => r.overLimit)).toBe(false);
    const on = handRows(cash, employees, 'owner', policies({ handLimitEnabled: true, handLimit: 1_000_000 }));
    expect(on.filter((r) => r.overLimit).map((r) => r.employeeId)).toEqual(['e1']);
  });
});

describe('jurnal guruhlari va matnlar', () => {
  it("har bir tur bitta guruhga tushadi", () => {
    const list = [
      mv({ kind: 'accept', amount: 10 }),
      mv({ kind: 'income', amount: 10, source: 'kassa' }),
      mv({ kind: 'expense_back', amount: 10, source: 'kassa' }),
      mv({ kind: 'withdraw', amount: 10, source: 'kassa' }),
      mv({ kind: 'salary', amount: 10 }),
      mv({ kind: 'expense', amount: 10 }),
      mv({ kind: 'collect', amount: 10, employeeId: 'e1' }),
      mv({ kind: 'expense', amount: 10, source: 'hand', employeeId: 'e1' }),
      mv({ kind: 'expense_back', amount: 10, source: 'hand', employeeId: 'e1' }),
    ];
    expect(list.map(moveGroup)).toEqual(['in', 'in', 'in', 'out', 'out', 'out', 'collect', 'hand', 'hand']);
    expect(groupCounts(list)).toEqual({ all: 9, in: 3, out: 3, collect: 1, hand: 2 });
  });

  it("ta'sir: kassaga tegsa — kassa, bo'lmasa xodim qo'li", () => {
    expect(moveEffect(mv({ kind: 'withdraw', amount: 7 }))).toEqual({ value: -7, onKassa: true });
    expect(moveEffect(mv({ kind: 'collect', amount: 5, employeeId: 'e1' }))).toEqual({ value: 5, onKassa: false });
    expect(moveEffect(mv({ kind: 'expense', amount: 3, source: 'hand', employeeId: 'e1' }))).toEqual({ value: -3, onKassa: false });
  });

  it("sarlavha va ost qator — turkum takrorlanmaydi", () => {
    const own = mv({ kind: 'expense', amount: 1, category: "Yoqilg'i", note: 'yoqilg‘i ', method: 'karta' });
    expect(moveTitle(own)).toBe("Chiqim: yoqilg‘i ");
    expect(moveSub(own)).toBe('Karta');
    const named = mv({ kind: 'expense', amount: 1, category: "Yoqilg'i", note: 'Benzin' });
    expect(moveTitle(named)).toBe('Chiqim: Benzin');
    expect(moveSub(named)).toBe("Yoqilg'i · Naqd");
    const paid = mv({ kind: 'collect', amount: 1, orderId: 1840, note: 'izoh', employeeId: 'e1' });
    expect(moveTitle(paid)).toBe("To'lov olindi");
    expect(moveSub(paid)).toBe('№ 1840 · Naqd');
    // Bekor qilingan maosh: "bekor qilindi" ikki marta yozilmaydi.
    expect(moveTitle(mv({ kind: 'salary_back', amount: 1, note: 'Avans bekor qilindi · 2026-12' }))).toBe("Maosh to'lovi bekor qilindi: Avans · 2026-12");
    expect(moveTitle(mv({ kind: 'salary', amount: 1, note: 'Oylik · 2026-12 (oy yopildi)' }))).toBe('Maosh berildi: Oylik · 2026-12 (oy yopildi)');
    expect(moveTitle(mv({ kind: 'salary_back', amount: 1, note: 'bekor qilindi' }))).toBe("Maosh to'lovi bekor qilindi: bekor qilindi");
  });

  it("qidiruv: tutuq belgisiz, bir nechta so'z, buyurtma raqami", () => {
    const m = mv({ kind: 'expense', amount: 1, category: "Yoqilg'i", note: 'Benzin', employeeName: 'Ali', byName: 'Ali' });
    expect(matchesMove(m, 'yoqilgi')).toBe(true);
    expect(matchesMove(m, 'YOQILG‘I benzin')).toBe(true);
    expect(matchesMove(m, 'ali gaz')).toBe(false);
    expect(matchesMove(mv({ kind: 'collect', amount: 1, orderId: 77, employeeId: 'e1' }), '№77')).toBe(true);
    expect(matchesMove(m, '   ')).toBe(true);
  });
});

describe('kunlik oqim', () => {
  it("davrning har kuni bor, kelajak belgilanadi, faqat kassa harakati sanaladi", () => {
    const p = rangePeriod(DAY0, addDays(DAY0, 2));
    const moves = [
      mv({ kind: 'accept', amount: 100, at: DAY0 + H }),
      mv({ kind: 'withdraw', amount: 30, at: DAY0 + 2 * H }),
      mv({ kind: 'collect', amount: 999, at: DAY0 + 3 * H, employeeId: 'e1' }),
      mv({ kind: 'expense', amount: 5, at: addDays(DAY0, 1) + H, source: 'hand', employeeId: 'e1' }),
      mv({ kind: 'income', amount: 40, at: addDays(DAY0, 1) + H }),
    ];
    const s = flowSeries(moves, p, addDays(DAY0, 1) + 5 * H);
    expect(s).toEqual([
      { day: DAY0, inflow: 100, outflow: 30, net: 70, future: false },
      { day: addDays(DAY0, 1), inflow: 40, outflow: 0, net: 40, future: false },
      { day: addDays(DAY0, 2), inflow: 0, outflow: 0, net: 0, future: true },
    ]);
  });
});

describe('tarkib', () => {
  const moves = [
    mv({ kind: 'accept', amount: 500 }),
    mv({ kind: 'accept', amount: 300, method: 'karta' }),
    mv({ kind: 'income', amount: 200, source: 'kassa' }),
    mv({ kind: 'withdraw', amount: 400, source: 'kassa' }),
    mv({ kind: 'salary', amount: 150 }),
    mv({ kind: 'salary_back', amount: 150 }),
    mv({ kind: 'expense', amount: 100, category: "Yoqilg'i", source: 'kassa' }),
    mv({ kind: 'expense_back', amount: 100, category: "Yoqilg'i", source: 'kassa' }),
    mv({ kind: 'expense', amount: 80, category: "Yoqilg'i", source: 'kassa' }),
    mv({ kind: 'expense', amount: 60, category: '' }),
    // Kassaga tegmaydi — tarkibga kirmaydi.
    mv({ kind: 'collect', amount: 999, employeeId: 'e1' }),
    mv({ kind: 'expense', amount: 70, category: 'Ijara', source: 'hand', employeeId: 'e1' }),
  ];

  it("ilovadagi CashSummary kabi yalpi: qismlar yig'indisi kartochkalarga teng", () => {
    const c = composition(moves);
    const s = cashSummary(moves);
    const sum = (parts: { value: number }[]) => parts.reduce((a, p) => a + p.value, 0);
    expect(sum(c.inflow)).toBe(s.inflow.naqd + s.inflow.karta);
    expect(sum(c.outflow)).toBe(s.outflow.naqd + s.outflow.karta);
  });

  it("bekor qilinganlar alohida kirim; har harakat bir marta sanaladi", () => {
    const c = composition(moves);
    expect(c.inflow.map((p) => [p.key, p.value, p.count])).toEqual([
      ['accept', 800, 2],
      ['back', 250, 2],
      ['income', 200, 1],
    ]);
    expect(c.outflow.map((p) => [p.label, p.value, p.count])).toEqual([
      ['Pul olindi', 400, 1],
      ["Xarajat — Yoqilg'i", 180, 2],
      ['Maosh (avans, oylik)', 150, 1],
      ['Xarajat — Boshqa', 60, 1],
    ]);
  });

  it("turkumlar ko'p bo'lsa kichiklari \"Boshqalar\"ga yig'iladi, yig'indi saqlanadi", () => {
    const many = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((c, i) => mv({ kind: 'expense', amount: 100 - i, category: c }));
    const c = composition(many, { inflow: 4, outflow: 6 });
    expect(c.outflow).toHaveLength(6);
    expect(c.outflow[5]).toMatchObject({ key: 'rest', label: 'Boshqalar (3 tur)', value: 95 + 94 + 93, count: 3 });
    expect(c.outflow.reduce((a, p) => a + p.value, 0)).toBe(many.reduce((a, m) => a + m.amount, 0));
  });

  it("bo'sh davr — bo'sh ro'yxatlar", () => {
    expect(composition([])).toEqual({ inflow: [], outflow: [] });
  });
});

describe('chiqimlar manbasi va qidiruv', () => {
  const list = [
    parseExpense('a', { title: 'Benzin', amount: 100, categoryName: "Yoqilg'i", source: 'kassa', createdByName: 'Boshqaruvchi' }),
    parseExpense('b', { title: 'Gaz', amount: 50, categoryName: "Yoqilg'i", source: 'hand', employeeName: 'Ali' }),
    parseExpense('c', { title: 'Tushlik', amount: 20, categoryName: 'Oziq-ovqat', source: 'personal' }),
    parseExpense('d', { title: 'Eski', amount: 5, categoryName: '' }),
  ];

  it("manba bo'yicha jami va soni", () => {
    expect(sourceTotals(list)).toEqual({
      kassa: { amount: 100, count: 1 },
      hand: { amount: 50, count: 1 },
      personal: { amount: 20, count: 1 },
      unknown: { amount: 5, count: 1 },
    });
  });

  it("ost qator: nomi turkum bilan bir xil bo'lsa turkum takrorlanmaydi", () => {
    expect(expenseSub(parseExpense('x', { title: "Yoqilg'i", categoryName: 'yoqilg‘i', note: 'Damas' }))).toBe('Damas');
    expect(expenseSub(parseExpense('y', { title: 'Benzin', categoryName: "Yoqilg'i", note: '' }))).toBe("Yoqilg'i");
    expect(expenseSub(parseExpense('z', { title: '', categoryName: '', note: '' }))).toBe('Boshqa');
  });

  it("nom, turkum va xodim bo'yicha qidiradi", () => {
    expect(list.filter((e) => matchesExpense(e, 'yoqilgi')).map((e) => e.id)).toEqual(['a', 'b']);
    expect(list.filter((e) => matchesExpense(e, 'ali gaz')).map((e) => e.id)).toEqual(['b']);
  });
});
