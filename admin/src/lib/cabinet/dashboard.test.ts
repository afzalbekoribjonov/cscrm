import { describe, expect, it } from 'vitest';

import {
  broughtAt,
  change,
  debtSummary,
  expenseSummary,
  financeSummary,
  heatLevels,
  kassaSummary,
  OWNER_LABEL,
  pieceRows,
  salesSummary,
  teamSummary,
  trendSeries,
  workSummary,
  type FinanceInput,
} from './dashboard';
import { incomeForRange } from './finance';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_POLICIES,
  listOf,
  parseCashBalance,
  parseEmployee,
  parseExpense,
  parseHistory,
  parseOrder,
  parseStaffPay,
  type Raw,
} from './model';
import { SAMPLE_OWNER_UID, sampleTree } from './data/sample';
import { parseEmployees, parseExpenses, parseHistoryList, parseOrders, parseStaff } from './data/queries';
import { currentSections, placeOf } from './sections';
import { parseWorkDays, tallyByEmployee } from './tally';
import { DAY, dayKeyOf, dayPeriod, dayStartOf, monthPeriod, periodEnd, rangePeriod, trendDays } from './time';

const T = (y: number, m: number, d: number, h = 12, min = 0) => Date.UTC(y, m - 1, d, h, min) - 5 * 3_600_000;
const NOW = T(2026, 12, 11, 15, 30);

const order = (id: number, v: Raw) => parseOrder(String(id), { customerName: `M${id}`, createdAt: T(2026, 12, 1), ...v });

describe('buyurtma joyi', () => {
  const p = DEFAULT_POLICIES;
  it('holat bo\'yicha', () => {
    expect(placeOf(order(1, { status: 'yetgazildi' }), p, NOW)).toBe('delivered');
    expect(placeOf(order(1, { status: 'olib_kelish' }), p, NOW)).toBe('pickup');
    expect(placeOf(order(1, { status: 'yuvishda' }), p, NOW)).toBe('workshop');
  });

  it('tayyor: 15 kundan keyin — omborda (o\'chirilsa — hech qachon)', () => {
    const ready = (days: number) => order(1, { status: 'yetgazishga_tayyor', readyAt: NOW - days * DAY });
    expect(placeOf(ready(14), p, NOW)).toBe('ready');
    expect(placeOf(ready(15), p, NOW)).toBe('warehouse');
    expect(placeOf(ready(40), { ...p, warehouseEnabled: false }, NOW)).toBe('ready');
    expect(placeOf(order(1, { status: 'yetgazishga_tayyor' }), p, NOW)).toBe('ready');
  });

  it('sexda: hammasi tayyor — tayyor; bittasi tayyor — deyarli tayyor', () => {
    const items = (...s: string[]) => Object.fromEntries(s.map((x, i) => [String(i), { status: x }]));
    expect(placeOf(order(1, { status: 'yuvishda', items: items('tayyor', 'tayyor') }), p, NOW)).toBe('ready');
    expect(placeOf(order(1, { status: 'yuvishda', items: items('tayyor', 'yuvilmoqda') }), p, NOW)).toBe('almostReady');
    expect(placeOf(order(1, { status: 'yuvishda', items: items('navbatda') }), p, NOW)).toBe('workshop');
    // Berilgan (handed) tayyor xizmat "deyarli tayyor" qilmaydi.
    const handed = { 0: { status: 'tayyor', handedAt: NOW - DAY }, 1: { status: 'navbatda' } };
    expect(placeOf(order(1, { status: 'yuvishda', items: handed }), p, NOW)).toBe('workshop');
  });

  it('joriy bo\'limlar: navbat, yuvilmoqda, qadoqlash, ombor', () => {
    const s = currentSections(
      [
        order(1, { status: 'yuvishda' }),
        order(2, { status: 'yuvishda', items: { 0: { status: 'yuvilmoqda' }, 1: { status: 'navbatda' } } }),
        order(3, { status: 'yuvishda', items: { 0: { status: 'qadoqlashda' } } }),
        order(4, { status: 'yetgazishga_tayyor', readyAt: NOW - 20 * DAY, totalPrice: 50000 }),
        order(5, { status: 'olib_kelish' }),
        order(6, { status: 'yetgazildi' }),
      ],
      DEFAULT_POLICIES,
      NOW,
    );
    expect(s.queued.map((o) => o.id)).toEqual([1, 2]);
    expect(s.washing.map((o) => o.id)).toEqual([2]);
    expect(s.packaging.map((o) => o.id)).toEqual([3]);
    expect(s.warehouse.map((o) => o.id)).toEqual([4]);
    expect(s.pickup.map((o) => o.id)).toEqual([5]);
    expect(s.inWork).toBe(4);
  });
});

describe('moliya', () => {
  const emp = [parseEmployee('e1', { firstName: 'Ali' }), parseEmployee('e2', { firstName: 'Vali', active: false })];
  const input = (over: Partial<FinanceInput> = {}): FinanceInput => ({
    period: dayPeriod(NOW),
    now: NOW,
    delivered: [
      order(1, { status: 'yetgazildi', deliveredAt: T(2026, 12, 11, 10), paymentMethod: 'Naqd pul', deliveryPaidAmount: 300000 }),
      order(2, { status: 'yetgazildi', deliveredAt: T(2026, 12, 10, 10), paymentMethod: 'Karta', deliveryPaidAmount: 100000 }),
    ],
    history: [parseHistory('h', { orderId: 9, type: 'debt_settled', at: T(2026, 12, 11, 11), amount: 50000, method: 'Karta' })],
    expenses: [
      parseExpense('x1', { amount: 40000, spentAt: T(2026, 12, 11, 9) }),
      parseExpense('x2', { amount: 10000, spentAt: T(2026, 12, 10, 9) }),
    ],
    workDays: parseWorkDays({
      '20261211': { e1: { washN: 3, washPay: 30000, rewashFine: 5000 }, e2: { washN: 1, washPay: 99999 } },
      '20261210': { e1: { washN: 1, washPay: 8000 } },
    }),
    staff: new Map([
      ['e1', parseStaffPay({ type: 'mixed', monthly: 3100000, pieces: { wash: true } })],
      ['e2', parseStaffPay({ type: 'piece', pieces: { wash: true } })],
    ]),
    employees: emp,
    ...over,
  });

  it('sof tushum = tushum − chiqim − ishbayi (bloklangan xodim hisoblanmaydi)', () => {
    const f = financeSummary(input());
    expect(f.income.total).toBe(350000);
    expect(f.expenses).toBe(40000);
    expect(f.piece).toBe(25000);
    expect(f.net).toBe(285000);
    expect(f.fixed).toBe(100000); // 3 100 000 / 31
    expect(f.profit).toBe(185000);
    expect(f.previous.income.total).toBe(100000);
    expect(f.previous.net).toBe(100000 - 10000 - 8000);
    expect(f.payrollConfigured).toBe(true);
    expect(f.payrollUnavailable).toBe(false);
  });

  it('maosh o\'qilmasa — ishbayi 0, belgi bilan', () => {
    const f = financeSummary(input({ staff: null }));
    expect(f.piece).toBe(0);
    expect(f.net).toBe(310000);
    expect(f.payrollUnavailable).toBe(true);
  });

  it('ishbayi xodimlar kesimida: hisobga kirganlar yig\'indisi kartadagi bilan teng', () => {
    const inp = input();
    const rows = pieceRows({
      team: tallyByEmployee(inp.workDays, '20261211', '20261211'),
      staff: inp.staff!,
      employees: [...emp, parseEmployee('e3', { firstName: 'Sozlanmagan' })],
      ownerUid: 'owner',
    });
    expect(rows.map((r) => [r.id, r.counted, r.reason ?? null, r.total])).toEqual([
      ['e1', true, null, 25000],
      ['e2', false, 'inactive', 0],
    ]);
    expect(rows.filter((r) => r.counted).reduce((s, r) => s + r.total, 0)).toBe(financeSummary(inp).piece);
  });

  it('dinamika kunlari jami bilan teng', () => {
    const inp = input();
    const series = trendSeries(inp);
    expect(series).toHaveLength(14);
    const last = series.at(-1)!;
    expect(last).toMatchObject({ income: 350000, expenses: 40000, piece: 25000, net: 285000, inPeriod: true });
    expect(series.at(-2)).toMatchObject({ income: 100000, expenses: 10000, piece: 8000, inPeriod: false });
  });

  it('kalendar ranglari: oy ichidagi o\'rni bo\'yicha, tushumsiz kun — rangsiz', () => {
    const lv = heatLevels(new Map([[1, 4_000_000], [2, 4_100_000], [3, 4_200_000], [4, 4_300_000], [5, 0]]));
    expect([1, 2, 3, 4].map((d) => lv.get(d))).toEqual([1, 2, 3, 4]);
    expect(lv.has(5)).toBe(false);
    expect(heatLevels(new Map([[7, 10]])).get(7)).toBe(4);
    expect(heatLevels(new Map()).size).toBe(0);
  });

  it('o\'zgarish: oldin 0 — foiz yo\'q', () => {
    expect(change(150, 100)).toBeCloseTo(0.5);
    expect(change(50, 100)).toBeCloseTo(-0.5);
    expect(change(0, 0)).toBe(0);
    expect(change(10, 0)).toBeNull();
    expect(change(-50, -100)).toBeCloseTo(0.5);
  });
});

describe('savdo va ish jarayoni', () => {
  it('olib kelindi: o\'zi kelgan — yaratilganda, olib kelingan — qabul qilinganda', () => {
    const walkIn = order(1, { deliveryType: 'ozi_keldi', createdAt: T(2026, 12, 11, 9), items: { 0: { productId: 'g', productName: 'Gilam', price: 100000, unit: 'm2', quantity: 10 } } });
    const pickedToday = order(2, { deliveryType: 'olib_kelish', createdAt: T(2026, 12, 10, 18), pickedUpAt: T(2026, 12, 11, 10), items: { 0: { productId: 'g', price: 50000, unit: 'm2', quantity: 5 } } });
    const notYet = order(3, { deliveryType: 'olib_kelish', createdAt: T(2026, 12, 11, 11) });
    expect(broughtAt(walkIn)).toBe(walkIn.createdAt);
    expect(broughtAt(notYet)).toBeUndefined();
    const s = salesSummary({ period: dayPeriod(NOW), created: [walkIn, notYet], picked: [pickedToday], products: new Map([['g', 'Gilam']]) });
    expect(s.created.map((o) => o.id)).toEqual([3, 1]);
    expect(s.brought.map((o) => o.id)).toEqual([2, 1]);
    expect(s.total).toBe(150000);
    expect(s.items).toBe(2);
    expect(s.rows[0]!.parts[0]![0]).toBe('15 m²');
  });

  it('joriy holat faqat bugunni o\'z ichiga olgan davrda', () => {
    const base = { workDays: new Map(), active: [order(1, { status: 'yuvishda' })], delivered: [], policies: DEFAULT_POLICIES, now: NOW };
    expect(workSummary({ ...base, period: dayPeriod(NOW) }).current).not.toBeNull();
    expect(workSummary({ ...base, period: monthPeriod(2026, 12) }).current).not.toBeNull();
    expect(workSummary({ ...base, period: dayPeriod(NOW - DAY) }).current).toBeNull();
  });

  it('faol buyurtmalar chegaraga yetsa — belgilanadi (faqat joriy holatda)', () => {
    const active = [order(1, { status: 'yuvishda' }), order(2, { status: 'yuvishda' })];
    const base = { workDays: new Map(), active, delivered: [], policies: DEFAULT_POLICIES, now: NOW };
    const n = active.length;
    expect(workSummary({ ...base, period: dayPeriod(NOW), activeLimit: n }).activeCapped).toBe(true);
    expect(workSummary({ ...base, period: dayPeriod(NOW), activeLimit: n + 1 }).activeCapped).toBe(false);
    expect(workSummary({ ...base, period: dayPeriod(NOW) }).activeCapped).toBe(false);
    expect(workSummary({ ...base, period: dayPeriod(NOW - DAY), activeLimit: n }).activeCapped).toBe(false);
  });
});

describe('jamoa va kassa', () => {
  const employees = [
    parseEmployee('c1', { firstName: 'Sardor', sections: { yetgazma: true } }),
    parseEmployee('c2', { firstName: 'Jasur', sections: { yetgazma: true } }),
    parseEmployee('w1', { firstName: 'Akmal', sections: { yuvish: true } }),
  ];
  const cash = parseCashBalance({
    kassa: { naqd: 1000000, karta: 500000 },
    hand: { c1: { naqd: 200000, karta: 50000, name: 'Sardor' }, w1: { naqd: 0.0000001 }, gone: { naqd: 30000, name: 'Eski xodim' } },
  });

  it('dastavchiklar: ishsiz va pulsizlar chiqmaydi; ega — "siz"', () => {
    const t = teamSummary({
      period: dayPeriod(NOW),
      workDays: parseWorkDays({ '20261211': { w1: { washN: 2, washPay: 9000, wash: { m2: 12 } } } }),
      employees,
      delivered: [order(1, { status: 'yetgazildi', deliveredAt: NOW - 3_600_000, deliveredBy: SAMPLE_OWNER_UID, totalPrice: 70000 })],
      brought: [],
      cash,
      staff: new Map(),
      ownerUid: SAMPLE_OWNER_UID,
    });
    expect(t.couriers.map((c) => c.name)).toEqual(['Sardor', 'Eski xodim', OWNER_LABEL]);
    expect(t.couriers[0]!.handTotal).toBe(250000);
    expect(t.washers).toHaveLength(1);
    expect(t.washers[0]!.amounts).toBe('12 m²');
  });

  it('ulush "Ishbayi" kartasi qoidasi bilan: sozlanmagan, qat\'iy, boshqa kasb — hisobga kirmaydi', () => {
    const workDays = parseWorkDays({
      '20261211': {
        w1: { washN: 2, washPay: 9000, wash: { m2: 12 } },
        c1: { deliverN: 1, deliverPay: 5000 },
        c2: { deliverN: 1, deliverPay: 4000 },
        x9: { washN: 1, washPay: 30000, wash: { m2: 40 } },
      },
    });
    const delivered = [
      order(1, { status: 'yetgazildi', deliveredAt: NOW - 3_600_000, deliveredBy: 'c1', totalPrice: 70000 }),
      order(2, { status: 'yetgazildi', deliveredAt: NOW - 3_600_000, deliveredBy: 'c2', totalPrice: 50000 }),
    ];
    const staff = parseStaff({ w1: { type: 'piece', pieces: { wash: true } }, c1: { type: 'fixed', monthly: 1 }, c2: { type: 'piece', pieces: { wash: true } } });
    const t = teamSummary({ period: dayPeriod(NOW), workDays, employees, delivered, brought: [], cash: null, staff, ownerUid: SAMPLE_OWNER_UID });

    // Tartib — bajarilgan ish qiymati bo'yicha: x9 (40 m²) birinchi, lekin ulushi yo'q.
    expect(t.washers.map((r) => [r.id, r.counted, r.pay, r.payNote ?? ''])).toEqual([
      ['x9', false, 0, 'maosh turi belgilanmagan'],
      ['w1', true, 9000, ''],
    ]);
    const c = new Map(t.couriers.map((r) => [r.id, r]));
    expect([c.get('c1')!.counted, c.get('c1')!.pay, c.get('c1')!.payNote]).toEqual([false, 0, 'qat\'iy oylik']);
    expect([c.get('c2')!.counted, c.get('c2')!.pay, c.get('c2')!.payNote]).toEqual([false, 0, 'bu ish ishbayiga kirmaydi']);

    // Maosh ma'lumoti ochilmagan — ulush ko'rsatilmaydi, izohsiz.
    const u = teamSummary({ period: dayPeriod(NOW), workDays, employees, delivered, brought: [], cash: null, staff: null, ownerUid: SAMPLE_OWNER_UID });
    expect(u.washers.every((r) => !r.counted && r.pay === 0 && r.payNote === undefined)).toBe(true);
  });

  it('namunaviy biznes: jamoa ulushlari yig\'indisi "Ishbayi" bilan mos', () => {
    const tree = sampleTree(NOW);
    const period = dayPeriod(NOW - DAY);
    const workDays = parseWorkDays(tree.work_days);
    const staff = parseStaff(tree.payroll_staff);
    const emps = parseEmployees(tree.employees);
    const delivered = parseOrders(tree.orders).filter((o) => o.deliveredAt !== undefined);
    const t = teamSummary({ period, workDays, employees: emps, delivered, brought: [], cash: null, staff, ownerUid: SAMPLE_OWNER_UID });
    const rows = pieceRows({ team: tallyByEmployee(workDays, dayKeyOf(period.from), dayKeyOf(period.to)), staff, employees: emps, ownerUid: SAMPLE_OWNER_UID });
    const fines = rows.filter((r) => r.counted).reduce((a, r) => a + r.fine, 0);
    const teamPay = [...t.washers, ...t.packers, ...t.dispatchers, ...t.couriers].reduce((a, r) => a + r.pay, 0);
    const counted = rows.filter((r) => r.counted).reduce((a, r) => a + r.total, 0);
    expect(teamPay - fines).toBeCloseTo(counted, 3);
    // Qat'iy oylikdagi Madina ulush olmaydi.
    expect(t.dispatchers.find((r) => r.id === 'e6')?.counted).toBe(false);
  });

  it('kassa: qo\'lida pul borlar, eng ko\'pi tepada', () => {
    const k = kassaSummary(cash, employees, SAMPLE_OWNER_UID);
    expect(k.hands.map((h) => h.label)).toEqual(['Sardor', 'Eski xodim']);
    expect(k.inHands.naqd).toBeCloseTo(230000, 3);
  });

  it('qarzdorlar va chiqim manbalari', () => {
    const d = debtSummary([order(1, { debtAmount: 5000 }), order(2, { debtAmount: 90000 }), order(3, { debtAmount: 0 })]);
    expect(d.orders.map((o) => o.id)).toEqual([2, 1]);
    expect(d.total).toBe(95000);
    const e = expenseSummary(
      dayPeriod(NOW),
      [
        parseExpense('a', { amount: 100, spentAt: NOW, source: 'kassa' }),
        parseExpense('b', { amount: 50, spentAt: NOW, source: 'hand' }),
        parseExpense('c', { amount: 20, spentAt: NOW }),
        parseExpense('d', { amount: 999, spentAt: NOW - 2 * DAY, source: 'kassa' }),
      ],
      DEFAULT_CATEGORIES,
    );
    expect(e.total).toBe(170);
    expect(e.bySource).toEqual({ kassa: 100, hand: 50, personal: 0, unknown: 20 });
  });
});

describe('namunaviy biznes — butunlik', () => {
  const tree = sampleTree(NOW);
  const orders = parseOrders(tree.orders);
  const history = parseHistoryList(tree.order_history);
  const expenses = parseExpenses(tree.expenses);
  const workDays = parseWorkDays(tree.work_days);
  const staff = parseStaff(tree.payroll_staff);
  const employees = parseEmployees(tree.employees);

  it('kelajakdagi yozuv yo\'q, hammasi o\'qiladi', () => {
    expect(orders.length).toBeGreaterThan(500);
    for (const o of orders) {
      expect(o.createdAt).toBeLessThanOrEqual(NOW);
      if (o.deliveredAt !== undefined) expect(o.deliveredAt).toBeLessThanOrEqual(NOW);
      expect(Number.isFinite(o.totalPrice)).toBe(true);
    }
    for (const h of history) expect(h.at).toBeLessThanOrEqual(NOW);
    for (const e of expenses) expect(e.spentAt).toBeLessThanOrEqual(NOW);
    expect(listOf(tree.employees, parseEmployee)).toHaveLength(8);
  });

  it('30 kunlik dinamika yig\'indisi davr jami bilan aynan teng', () => {
    const period = rangePeriod(dayStartOf(NOW) - 29 * DAY, NOW);
    const delivered = orders.filter((o) => o.deliveredAt !== undefined);
    const input: FinanceInput = { period, now: NOW, delivered, history, expenses, workDays, staff, employees };
    const f = financeSummary(input);
    const series = trendSeries(input);
    expect(series).toHaveLength(trendDays(period).length);
    const sum = (k: 'income' | 'expenses' | 'piece' | 'net') => series.reduce((s, p) => s + p[k], 0);
    expect(sum('income')).toBeCloseTo(f.income.total, 3);
    expect(sum('expenses')).toBeCloseTo(f.expenses, 3);
    expect(sum('piece')).toBeCloseTo(f.piece, 3);
    expect(sum('net')).toBeCloseTo(f.net, 3);
    expect(f.income.total).toBe(incomeForRange(delivered, history, period.from, periodEnd(period)).total);
    expect(f.income.cash).toBeGreaterThan(0);
    expect(f.income.card).toBeGreaterThan(0);
    expect(f.income.other).toBeGreaterThan(0);
    expect(f.piece).toBeGreaterThan(0);
  });

  it('soat o\'zgarsa ham o\'tgan kunlar raqamlari aynan bir xil', () => {
    const later = sampleTree(NOW + 3 * 3_600_000);
    const lOrders = parseOrders(later.orders).filter((o) => o.deliveredAt !== undefined);
    const lHistory = parseHistoryList(later.order_history);
    const lExpenses = parseExpenses(later.expenses);
    const delivered = orders.filter((o) => o.deliveredAt !== undefined);
    for (let i = 1; i <= 30; i++) {
      const from = dayStartOf(NOW) - i * DAY;
      const to = from + DAY - 1;
      expect(incomeForRange(lOrders, lHistory, from, to)).toEqual(incomeForRange(delivered, history, from, to));
      const sum = (list: typeof expenses) => list.filter((e) => e.spentAt >= from && e.spentAt <= to).reduce((a, e) => a + e.amount, 0);
      expect(sum(lExpenses)).toBe(sum(expenses));
    }
  });

  it('hozir: omborda, navbatda va qarzdorlar bor', () => {
    const active = orders.filter((o) => o.active === true);
    const s = currentSections(active, DEFAULT_POLICIES, NOW);
    expect(s.warehouse.length).toBeGreaterThan(0);
    expect(s.inWork).toBeGreaterThan(0);
    expect(debtSummary(orders).total).toBeGreaterThan(0);
  });
});
