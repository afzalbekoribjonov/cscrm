/**
 * Ilovadagi sinovlarning (income_stats_test, report_kpis_test,
 * payroll_test) AYNAN o'sha holatlari — kabinet raqami ilovadagi bilan
 * bir xil chiqishi shart.
 */
import { describe, expect, it } from 'vitest';

import {
  deliveredServiceRows,
  expensesByCategory,
  fixedShare,
  formatDays,
  formatShare,
  incomeForRange,
  paymentRows,
  reportKpis,
  salaryCost,
} from './finance';
import {
  DEFAULT_CATEGORIES,
  parseEmployee,
  parseExpense,
  parseHistory,
  parseOrder,
  parseStaffPay,
  type Raw,
} from './model';
import { tallyByEmployee, WorkTally } from './tally';
import { DAY } from './time';

const T = (y: number, m: number, d: number, h = 12, min = 0) => Date.UTC(y, m - 1, d, h, min) - 5 * 3_600_000;
const dayRange = (y: number, m: number, d: number) => [T(y, m, d, 0), T(y, m, d, 0) + DAY - 1] as const;

const DUSHANBA = T(2026, 3, 2);
const JUMA = T(2026, 3, 6);

function order(o: { id?: number; deliveredAt: number; method: string; paidAtDelivery: number; cumulativePaid?: number }) {
  const id = o.id ?? 1;
  return parseOrder(String(id), {
    customerName: 'Mijoz',
    status: 'yetgazildi',
    createdAt: DUSHANBA - DAY,
    createdBy: 'x',
    deliveredAt: o.deliveredAt,
    deliveredBy: 'x',
    deliveredByName: 'Xodim',
    paymentMethod: o.method,
    paymentAmount: o.cumulativePaid ?? o.paidAtDelivery,
    deliveryPaidAmount: o.paidAtDelivery,
  });
}

const debtPaid = (at: number, amount: number, method: string, orderId = 1) =>
  parseHistory('k', { orderId, type: 'debt_settled', at, amount, method, byEmployeeId: 'x', byName: 'Xodim' });

describe('tushum — pul olingan kunga', () => {
  it('qarz to\'lovi TO\'LANGAN kunga yoziladi', () => {
    const orders = [order({ deliveredAt: DUSHANBA, method: 'Karta', paidAtDelivery: 60000, cumulativePaid: 100000 })];
    const history = [debtPaid(JUMA, 40000, 'Naqd pul')];
    const mon = incomeForRange(orders, history, ...dayRange(2026, 3, 2));
    expect(mon.total).toBe(60000);
    expect(mon.card).toBe(60000);
    const fri = incomeForRange(orders, history, ...dayRange(2026, 3, 6));
    expect(fri.total).toBe(40000);
    expect(fri.cash).toBe(40000);
    expect(fri.debtPayments).toBe(40000);
  });

  it('qarz to\'lovi o\'z usuliga yoziladi, buyurtmanikiga emas', () => {
    const r = incomeForRange(
      [order({ deliveredAt: DUSHANBA, method: 'Karta', paidAtDelivery: 10000 })],
      [debtPaid(JUMA, 5000, 'Naqd pul')],
      ...dayRange(2026, 3, 6),
    );
    expect(r.cash).toBe(5000);
    expect(r.card).toBe(0);
  });

  it('notanish usul bilan olingan pul YO\'QOLMAYDI', () => {
    const r = incomeForRange([order({ deliveredAt: DUSHANBA, method: 'Perevod', paidAtDelivery: 25000 })], [], ...dayRange(2026, 3, 2));
    expect(r.other).toBe(25000);
    expect(r.total).toBe(25000);
  });

  it('davrdan tashqaridagi pul hisobga olinmaydi', () => {
    const r = incomeForRange([order({ deliveredAt: JUMA, method: 'Naqd pul', paidAtDelivery: 70000 })], [], ...dayRange(2026, 3, 2));
    expect(r.total).toBe(0);
  });

  it('yetkazilmagan buyurtma daromadga tushmaydi', () => {
    const open = parseOrder('9', { customerName: 'Mijoz', status: 'yuvishda', createdAt: DUSHANBA, paymentAmount: 50000, paymentMethod: 'Naqd pul' });
    expect(incomeForRange([open], [], ...dayRange(2026, 3, 2)).total).toBe(0);
  });

  it('summasiz eski qarz yozuvi hisobni buzmaydi', () => {
    const old = parseHistory('k', { orderId: 1, type: 'debt_settled', at: JUMA, note: 'Naqd pul orqali 40000 so\'m' });
    expect(incomeForRange([], [old], ...dayRange(2026, 3, 6)).total).toBe(0);
  });

  it('bir necha manba qo\'shiladi', () => {
    const r = incomeForRange(
      [
        order({ id: 1, deliveredAt: JUMA, method: 'Naqd pul', paidAtDelivery: 30000 }),
        order({ id: 2, deliveredAt: JUMA, method: 'Karta', paidAtDelivery: 20000 }),
      ],
      [debtPaid(JUMA, 10000, 'Naqd pul', 3)],
      ...dayRange(2026, 3, 6),
    );
    expect(r).toMatchObject({ cash: 40000, card: 20000, total: 60000 });
  });

  it('bo\'lib topshirish va oldindan to\'lov ham — o\'z kunida; boshqa yozuvlar emas', () => {
    const h = (type: string, amount?: number) =>
      parseHistory(type, { orderId: 1, type, at: JUMA, ...(amount ? { amount, method: 'Karta' } : {}) });
    const r = incomeForRange([], [h('partial_delivery', 15000), h('prepayment', 5000), h('delivered', 999), h('status')], ...dayRange(2026, 3, 6));
    expect(r.card).toBe(20000);
    expect(r.debtPayments).toBe(0);
  });

  it('salbiy yoki nol summa qo\'shilmaydi', () => {
    const r = incomeForRange(
      [order({ deliveredAt: JUMA, method: 'Naqd pul', paidAtDelivery: 0 }), order({ id: 2, deliveredAt: JUMA, method: 'Naqd pul', paidAtDelivery: -5 })],
      [debtPaid(JUMA, -100, 'Karta')],
      ...dayRange(2026, 3, 6),
    );
    expect(r.total).toBe(0);
  });

  it('tushum tafsiloti jami bilan teng, eng yangisi birinchi', () => {
    const orders = [
      order({ id: 1, deliveredAt: JUMA, method: 'Naqd pul', paidAtDelivery: 30000 }),
      order({ id: 2, deliveredAt: JUMA + 3_600_000, method: 'Karta', paidAtDelivery: 20000 }),
    ];
    const history = [debtPaid(JUMA + 7_200_000, 10000, 'Naqd pul', 3)];
    const range = dayRange(2026, 3, 6);
    const rows = paymentRows(orders, history, ...range);
    expect(rows.map((r) => r.kind)).toEqual(['debt', 'delivery', 'delivery']);
    expect(rows.reduce((s, r) => s + r.amount, 0)).toBe(incomeForRange(orders, history, ...range).total);
  });
});

describe('topshirilganlar ko\'rsatkichlari', () => {
  const at = (day: number, hour = 12) => T(2026, 12, day, hour);
  const item = (product: string, price: number, unit = 'm2', qty = 1, rewash?: string): Raw => ({
    productId: product,
    productName: product === 'g' ? 'Gilam' : 'Parda',
    hajm: String(qty),
    price,
    status: 'tayyor',
    unit,
    quantity: qty,
    ...(rewash ? { rewashReason: rewash } : {}),
  });
  const ord = (id: number, o: { createdAt: number; deliveredAt?: number; deadline?: number; items?: Raw[]; total?: number; debt?: number; discount?: number }) =>
    parseOrder(String(id), {
      customerName: `M${id}`,
      deliveryType: 'ozi_keldi',
      status: o.deliveredAt === undefined ? 'yuvishda' : 'yetgazildi',
      createdAt: o.createdAt,
      ...(o.deliveredAt !== undefined ? { deliveredAt: o.deliveredAt, deliveredBy: 'c', deliveredByName: 'C' } : {}),
      ...(o.deadline !== undefined ? { deadline: o.deadline } : {}),
      items: Object.fromEntries((o.items ?? []).map((x, i) => [String(i), x])),
      totalPrice: o.total ?? 0,
      debtAmount: o.debt ?? 0,
      discountAmount: o.discount ?? 0,
    });

  const orders = [
    ord(1, { createdAt: at(8), deliveredAt: at(10), deadline: at(10, 0), items: [item('g', 300000, 'm2', 30), item('p', 100000, 'kg', 5)], total: 400000 }),
    ord(2, { createdAt: at(5), deliveredAt: at(10), deadline: at(9), items: [item('g', 200000, 'm2', 20, 'dog\'')], total: 200000, discount: 50000, debt: 100000 }),
    ord(3, { createdAt: at(10, 9) }),
    ord(4, { createdAt: at(1), deliveredAt: at(3), items: [item('p', 999999)], total: 999999 }),
  ];
  const [from, to] = dayRange(2026, 12, 10);

  it('faqat davrda topshirilganlardan', () => {
    const k = reportKpis(orders, from, to);
    expect(k.created).toBe(1);
    expect(k.delivered).toBe(2);
    expect(k.revenue).toBe(550000);
    expect(k.averageCheck).toBe(275000);
    expect(k.averageDays).toBeCloseTo(3.5, 3);
    expect(k.withDeadline).toBe(2);
    expect(k.onTimeShare).toBe(0.5);
    expect(k.items).toBe(3);
    expect(k.rewashShare).toBeCloseTo(1 / 3, 4);
    expect(k.debtShare).toBeCloseTo(100000 / 550000, 4);
    expect(k.discountShare).toBeCloseTo(50000 / 600000, 4);
  });

  it('bo\'sh davr — ulushlar yo\'q', () => {
    const k = reportKpis([], from, to);
    expect(k.delivered).toBe(0);
    expect(k.averageCheck).toBe(0);
    expect(k.averageDays).toBeNull();
    expect(k.onTimeShare).toBeNull();
    expect(k.rewashShare).toBeNull();
    expect(k.debtShare).toBeNull();
  });

  it('xizmatlar reytingi: eng ko\'p tushum tepada', () => {
    const rows = deliveredServiceRows(orders, from, to, new Map());
    expect(rows.map((r) => r.name)).toEqual(['Gilam', 'Parda']);
    expect(rows[0]!.sum).toBe(500000);
    expect(rows[0]!.parts).toEqual([['50 m²', 500000]]);
    expect(rows[1]!.parts[0]![0]).toBe('5 kg');
  });

  it('formatlash', () => {
    expect(formatDays(3)).toBe('3 kun');
    expect(formatDays(2.46)).toBe('2,5 kun');
    expect(formatShare(0.873)).toBe('87%');
  });
});

describe('maosh xarajati', () => {
  it('qat\'iy oylik kunlarga bo\'linadi, kelajak kunlar hisoblanmaydi', () => {
    const today = T(2026, 11, 20);
    expect(fixedShare(3000000, T(2026, 11, 1), T(2026, 11, 30), T(2026, 12, 5))).toBe(3000000);
    expect(fixedShare(3000000, T(2026, 11, 20), T(2026, 11, 20), today)).toBe(100000);
    expect(fixedShare(3000000, T(2026, 11, 1), T(2026, 11, 30), today)).toBe(2000000);
    expect(fixedShare(3100000, T(2026, 10, 31), T(2026, 11, 1), today)).toBe(Math.round(100000 + 3100000 / 30));
    expect(fixedShare(0, T(2026, 11, 1), T(2026, 11, 30), today)).toBe(0);
    // Butunlay kelajakdagi davr — 0.
    expect(fixedShare(3000000, T(2026, 12, 1), T(2026, 12, 31), today)).toBe(0);
  });

  it('faqat belgilangan ish turlari hisoblanadi', () => {
    const w = WorkTally.fromMap({
      wash: { m2: 124.5, kichik: 4 },
      washN: 10,
      washPay: 186750,
      packN: 3,
      packPay: 6000,
      deliverN: 2,
      deliverSum: 400000,
      deliverPay: 20000,
      createN: 5,
      createPay: 15000,
      dispatchN: 1,
      dispatchPay: 4000,
      rewashN: 1,
      rewashPay: 9000,
    });
    expect(w.piecePay(new Set(['wash']))).toBe(186750 - 9000);
    expect(w.piecePay(new Set(['pack']))).toBe(6000);
    expect(w.piecePay(new Set(['courier']))).toBe(20000);
    expect(w.piecePay(new Set(['dispatch']))).toBe(19000);
    expect(w.allPiecePay).toBe(186750 - 9000 + 6000 + 20000 + 19000);
  });

  it('davr maoshi: faqat sozlangan va faol xodimlar', () => {
    const emp = (id: string, active = true) => parseEmployee(id, { firstName: id, active });
    const days = new Map([
      ['20261120', new Map([
        ['e1', WorkTally.fromMap({ washN: 1, washPay: 9000 })],
        ['e3', WorkTally.fromMap({ washN: 1, washPay: 50000 })],
      ])],
      ['20261119', new Map([['e1', WorkTally.fromMap({ washN: 1, washPay: 7000 })]])],
    ]);
    const cost = salaryCost({
      fromDay: T(2026, 11, 20, 0),
      toDay: T(2026, 11, 20, 0),
      staff: new Map([
        ['e1', parseStaffPay({ type: 'mixed', monthly: 3000000, pieces: { wash: true } })],
        ['e2', parseStaffPay({ type: 'fixed', monthly: 3000000 })],
      ]),
      team: tallyByEmployee(days, '20261120', '20261120'),
      employees: [emp('e1'), emp('e2', false), emp('e3')],
      now: T(2026, 11, 20),
    });
    expect(cost.fixed).toBe(100000);
    expect(cost.piece).toBe(9000);
  });

  it('qayta yuvish jarimasi ishbayidan ayiriladi; qat\'iy turda ishbayi yo\'q', () => {
    const team = new Map([
      ['e1', WorkTally.fromMap({ washN: 2, washPay: 20000, rewashFine: 5000 })],
      ['e2', WorkTally.fromMap({ washN: 2, washPay: 20000 })],
    ]);
    const cost = salaryCost({
      fromDay: T(2026, 12, 1, 0),
      toDay: T(2026, 12, 1, 0),
      staff: new Map([
        ['e1', parseStaffPay({ type: 'piece', pieces: { wash: true } })],
        ['e2', parseStaffPay({ type: 'fixed', monthly: 0, pieces: { wash: true } })],
      ]),
      team,
      employees: [parseEmployee('e1', {}), parseEmployee('e2', {})],
      now: T(2026, 12, 1),
    });
    expect(cost.piece).toBe(15000);
    expect(cost.fixed).toBe(0);
  });
});

describe('chiqimlar', () => {
  it('turkumlar: eng kattasi tepada, noma\'lumi "Boshqa"ga', () => {
    const list = [
      parseExpense('a', { title: 'Ijara', amount: 4000000, spentAt: 1, categoryId: 'ijara' }),
      parseExpense('b', { title: 'Benzin', amount: 100000, spentAt: 1, categoryId: 'yoqilgi' }),
      parseExpense('c', { title: 'Eski', amount: 50000, spentAt: 1 }),
      parseExpense('d', { title: 'O\'chirilgan turkum', amount: 70000, spentAt: 1, categoryId: 'yoq-turkum' }),
    ];
    const rows = expensesByCategory(list, DEFAULT_CATEGORIES);
    expect(rows.map((r) => [r.id, r.amount])).toEqual([
      ['ijara', 4000000],
      ['boshqa', 120000],
      ['yoqilgi', 100000],
    ]);
    expect(rows.find((r) => r.id === 'boshqa')!.count).toBe(2);
  });
});
