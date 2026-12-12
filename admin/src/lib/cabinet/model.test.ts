import { describe, expect, it } from 'vitest';

import {
  hasMoney,
  inHands,
  parseCashBalance,
  parseCategories,
  parseEmployee,
  parseExpense,
  parseLegacyHajm,
  parseOrder,
  parsePolicies,
  parseStaffPay,
  activePieces,
  fixedMonthly,
  fullName,
  listOf,
  overHandLimit,
} from './model';
import { formatQuantity, itemNames, parseWorkDays, serviceRows, tallyByEmployee, tallyItems, talliesSum, UnitAmounts, WorkTally } from './tally';

describe('eski yozuvlar', () => {
  it('formatlangan matndan o\'lchov', () => {
    expect(parseLegacyHajm('2×3 m (6 m²)')).toEqual({ unit: 'm2', quantity: 6 });
    expect(parseLegacyHajm('katta')).toEqual({ unit: 'katta', quantity: 1 });
    expect(parseLegacyHajm('Kichik')).toEqual({ unit: 'kichik', quantity: 1 });
    expect(parseLegacyHajm('5 kg')).toEqual({ unit: 'kg', quantity: 5 });
    expect(parseLegacyHajm('3 dona')).toEqual({ unit: 'dona', quantity: 3 });
    expect(parseLegacyHajm('12.5 m')).toEqual({ unit: 'metr', quantity: 12.5 });
    expect(parseLegacyHajm('')).toBeNull();
    expect(parseLegacyHajm('o\'lchanmagan')).toBeNull();
  });

  it('buzuq buyurtma yozuvi sahifani yiqitmaydi', () => {
    const o = parseOrder('77', {
      status: 'notanish',
      deliveryType: 123,
      createdAt: 'kecha',
      items: [null, { productId: 'p1', price: 'ko\'p', status: 'yuvilmoqda', hajm: '(4 m²)' }],
      totalPrice: null,
      deliveredAt: -5,
      active: 'ha',
    });
    expect(o.id).toBe(77);
    expect(o.status).toBe('olib_kelish');
    expect(o.deliveryType).toBe('ozi_keldi');
    expect(o.createdAt).toBe(0);
    expect(o.totalPrice).toBe(0);
    expect(o.deliveredAt).toBeUndefined();
    expect(o.active).toBeUndefined();
    expect(o.items).toHaveLength(1);
    expect(o.items[0]).toMatchObject({ key: '1', price: 0, status: 'yuvilmoqda', unit: 'm2', quantity: 4 });
  });

  it('xizmatlar kalit tartibida (10 > 9)', () => {
    const o = parseOrder('1', { items: { '10': { productId: 'b' }, '9': { productId: 'a' }, '0': { productId: 'z' } } });
    expect(o.items.map((i) => i.productId)).toEqual(['z', 'a', 'b']);
  });

  it('chiqim: sana yo\'q bo\'lsa yaratilgan vaqt', () => {
    expect(parseExpense('x', { amount: 5, createdAt: 123 }).spentAt).toBe(123);
    expect(parseExpense('x', { amount: 5, spentAt: 99, createdAt: 123 }).spentAt).toBe(99);
    expect(parseExpense('x', { amount: 5, source: 'cho\'ntak' }).source).toBeUndefined();
  });

  it('ro\'yxat: obyekt bo\'lmagan yozuvlar tashlanadi', () => {
    expect(listOf({ a: { amount: 1 }, b: 'buzuq', c: null }, parseExpense).map((e) => e.id)).toEqual(['a']);
    expect(listOf(null, parseExpense)).toEqual([]);
  });
});

describe('sozlamalar', () => {
  it('turkumlar: saqlanmagan — standart; "Boshqa" har doim oxirida', () => {
    expect(parseCategories(null).at(-1)!.id).toBe('boshqa');
    const own = parseCategories({ a: { name: 'Avto', sort: 2 }, boshqa: { name: 'Boshqa', sort: 0 }, b: { name: ' ', sort: 1 } });
    expect(own.map((c) => c.id)).toEqual(['a', 'boshqa']);
    const noOther = parseCategories({ a: { name: 'Avto', sort: 2 } });
    expect(noOther.map((c) => c.id)).toEqual(['a', 'boshqa']);
  });

  it('omborxona muddati 3..90 oralig\'ida', () => {
    expect(parsePolicies(null)).toEqual({ warehouseEnabled: true, warehouseDays: 15, handLimitEnabled: false, handLimit: 1_000_000 });
    expect(parsePolicies({ warehouseDays: 1 }).warehouseDays).toBe(3);
    expect(parsePolicies({ warehouseDays: 500, warehouseEnabled: false })).toMatchObject({ warehouseEnabled: false, warehouseDays: 90 });
  });

  it('qo\'ldagi pul chegarasi — ilovadagi BusinessPolicies bilan bir xil', () => {
    expect(parsePolicies({ handLimitEnabled: true, handLimit: 500 })).toMatchObject({ handLimitEnabled: true, handLimit: 10_000 });
    expect(parsePolicies({ handLimit: '5' }).handLimit).toBe(1_000_000);
    const p = parsePolicies({ handLimitEnabled: true, handLimit: 300_000 });
    expect(overHandLimit(p, 300_000)).toBe(false);
    expect(overHandLimit(p, 300_001)).toBe(true);
    expect(overHandLimit(parsePolicies({ handLimit: 1 }), 9e9)).toBe(false);
  });

  it('maosh turi', () => {
    const fixed = parseStaffPay({ type: 'fixed', monthly: 3000000, pieces: { wash: true } });
    expect(activePieces(fixed).size).toBe(0);
    expect(fixedMonthly(fixed)).toBe(3000000);
    const piece = parseStaffPay({ type: 'piece', monthly: 999, pieces: { wash: true, notanish: true, pack: false } });
    expect(fixedMonthly(piece)).toBe(0);
    expect([...activePieces(piece)]).toEqual(['wash']);
    expect(parseStaffPay(null).type).toBe('piece');
  });

  it('xodim: familiyasiz ism, faol standart', () => {
    const e = parseEmployee('e1', { firstName: 'Akmal', sections: { yuvish: true, xato: true, qadoqlash: false } });
    expect(fullName(e)).toBe('Akmal');
    expect(e.active).toBe(true);
    expect([...e.sections]).toEqual(['yuvish']);
    expect(fullName(parseEmployee('e2', {}))).toBe('Xodim');
  });
});

describe('kassa', () => {
  it('yaxlitlash qoldig\'i "pul bor" emas', () => {
    const b = parseCashBalance({
      kassa: { naqd: 100, karta: 50 },
      hand: { a: { naqd: 0.0000001, name: 'A' }, b: { naqd: 1500, karta: 500, name: 'B' }, c: { naqd: -2000 } },
    });
    expect(hasMoney(b.hands.get('a')!)).toBe(false);
    expect(hasMoney(b.hands.get('b')!)).toBe(true);
    expect(hasMoney(b.hands.get('c')!)).toBe(true);
    expect(inHands(b).naqd).toBeCloseTo(-500, 5);
    expect(parseCashBalance(null).kassa).toEqual({ naqd: 0, karta: 0 });
  });
});

describe('ish hisobi', () => {
  it('birlik yozuvi: aniq so\'z, tartib, kasr', () => {
    const u = UnitAmounts.fromMap({ katta: 8, m2: 145, kichik: 4, kg: 3, dona: 6, metr: 50, xato: 9 });
    expect(u.label()).toBe('145 m² · 50 m · 3 kg · 6 dona · 4 kichik · 8 katta');
    expect(formatQuantity(12.46)).toBe('12,5');
    expect(formatQuantity(1250)).toBe('1 250');
    const z = new UnitAmounts();
    z.add('m2', 5);
    z.add('m2', -5);
    expect(z.isEmpty).toBe(true);
    expect(z.label(' · ', 'yo\'q')).toBe('yo\'q');
  });

  it('kun kalitlari: faqat 8 raqamli', () => {
    const days = parseWorkDays({ '20261211': { e1: { washN: 2 } }, abc: { e1: { washN: 99 } }, '2026121': {} });
    expect([...days.keys()]).toEqual(['20261211']);
  });

  it('davr bo\'yicha jamlash va ism', () => {
    const days = parseWorkDays({
      '20261210': { e1: { name: 'Ali', washN: 1, washPay: 1000, wp: { p1: { m2: { n: 1, q: 5, s: 60000, p: 1000 } } } } },
      '20261211': { e1: { washN: 2, washPay: 3000, wp: { p1: { m2: { n: 2, q: 7, s: 84000, p: 3000 } } } } },
      '20261212': { e1: { washN: 50, washPay: 99999 } },
    });
    const team = tallyByEmployee(days, '20261210', '20261211');
    const w = team.get('e1')!;
    expect(w.name).toBe('Ali');
    expect(w.washN).toBe(3);
    expect(w.washPay).toBe(4000);
    expect(w.washBy.get('p1')!.get('m2')).toEqual({ n: 3, q: 12, s: 144000, p: 4000 });
    expect(new WorkTally().isEmpty).toBe(true);
  });

  it('savdo yig\'indisi: o\'lchanmagan xizmat "ta" bilan, nomsiz — "Boshqa xizmat"', () => {
    const orders = [
      parseOrder('1', { items: { 0: { productId: 'g', productName: 'Gilam', price: 120000, unit: 'm2', quantity: 10 }, 1: { productId: 'g', productName: 'Gilam', price: 0 } } }),
      parseOrder('2', { items: { 0: { productId: '', price: 5000 } } }),
    ];
    const t = tallyItems(orders);
    expect(talliesSum(t)).toBe(125000);
    const rows = serviceRows(t, itemNames(orders));
    expect(rows[0]!.name).toBe('Gilam');
    expect(rows[0]!.parts.map((p) => p[0])).toEqual(['10 m²', '1 ta']);
    expect(rows[1]!.name).toBe('Boshqa xizmat');
  });
});
