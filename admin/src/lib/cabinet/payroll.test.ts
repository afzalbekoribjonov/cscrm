import { describe, expect, it } from 'vitest';

import { type Actor, increment, SERVER_TIME } from './cash';
import { parseEmployee, parseStaffPay, type StaffPay } from './model';
import {
  accountLines,
  adjustmentAddUpdate,
  adjustmentDeleteUpdate,
  closedMonths,
  closeMonthUpdate,
  closeRemaining,
  dailyPieceSeries,
  employeeClosedMonths,
  isPayrollMonth,
  listAmount,
  monthKeyFrom,
  MonthPayroll,
  monthPayroll,
  parseAdjustment,
  parseAdjustments,
  parseClose,
  parseCloses,
  parseMonthKey,
  parsePayment,
  parsePayments,
  parseRates,
  payrollDepartments,
  payrollTotals,
  paymentAddUpdate,
  paymentDeleteUpdate,
  payStatus,
  primarySection,
  ratesConfigured,
  reopenUpdate,
  shiftMonth,
  todayRanking,
} from './payroll';
import { WorkTally } from './tally';

const OWNER: Actor = { id: 'owner1', name: 'Boshqaruvchi' };
const som = (n: number) => `${n} so'm`;

/** Deterministik kalitlar: yo'l bo'yicha `pp1`, `cm1`, `pa1`… */
function keys() {
  const n: Record<string, number> = {};
  const prefix: Record<string, string> = { payroll_payments: 'pp', payroll_adjustments: 'pa', cash_moves: 'cm', expenses: 'ex' };
  return (path: 'cash_moves' | 'expenses' | 'payroll_payments' | 'payroll_adjustments') => `${prefix[path]}${(n[path] = (n[path] ?? 0) + 1)}`;
}

const emp = (id: string, v: Record<string, unknown> = {}) => parseEmployee(id, { firstName: id.toUpperCase(), ...v });
const work = (v: Record<string, unknown>) => WorkTally.fromMap(v);
const pay = (v: Record<string, unknown>): StaffPay => parseStaffPay(v);

describe('oy kalitlari', () => {
  it('o\'qish, surish va epoxa', () => {
    expect(parseMonthKey('2026-12')).toEqual({ y: 2026, m: 12 });
    expect(parseMonthKey('2026-13')).toBeNull();
    expect(parseMonthKey('2026-1')).toBeNull();
    expect(parseMonthKey(null)).toBeNull();
    expect(monthKeyFrom(2026, 13)).toBe('2027-01');
    expect(monthKeyFrom(2026, 0)).toBe('2025-12');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-12', -14)).toBe('2025-10');
    expect(isPayrollMonth('2026-11')).toBe(false);
    expect(isPayrollMonth('2026-12')).toBe(true);
    expect(isPayrollMonth('2027-01')).toBe(true);
  });
});

describe('o\'qish — ilovadagi fromMap bilan bir xil', () => {
  it('to\'lov: noma\'lum tur — avans; usul bo\'lmasa — null', () => {
    expect(parsePayment('p1', { employeeId: 'e1', amount: 50000, kind: 'salary', month: '2026-12', at: 5, method: 'karta', byName: 'Boshqaruvchi' })).toEqual({
      id: 'p1',
      employeeId: 'e1',
      amount: 50000,
      kind: 'salary',
      month: '2026-12',
      at: 5,
      note: '',
      byName: 'Boshqaruvchi',
      method: 'karta',
    });
    const odd = parsePayment('p2', { employeeId: 'e1', amount: 'x', kind: 'bonus' })!;
    expect([odd.kind, odd.amount, odd.method, odd.at]).toEqual(['advance', 0, null, 0]);
    expect(parsePayment('p3', 'buzuq')).toBeNull();
    // Yangisi tepada.
    expect(parsePayments({ a: { at: 1 }, b: { at: 3 }, c: 5, d: { at: 2 } }).map((p) => p.id)).toEqual(['b', 'd', 'a']);
  });

  it('bonus/jarima: noma\'lum tur tashlanadi', () => {
    expect(parseAdjustment('a1', { employeeId: 'e1', amount: 1000, kind: 'fine', month: '2026-12', at: 1, note: 'kechikdi' })?.kind).toBe('fine');
    expect(parseAdjustment('a2', { employeeId: 'e1', amount: 1000, kind: 'advance' })).toBeNull();
    expect(parseAdjustment('a3', null)).toBeNull();
    expect(parseAdjustments({ x: { kind: 'bonus', at: 1 }, y: { kind: 'nope' }, z: { kind: 'reward', at: 9 } }).map((a) => a.id)).toEqual(['z', 'x']);
  });

  it('yopilgan oy: `at` bo\'lmasa — yopilmagan', () => {
    expect(parseClose({ at: 10, accrued: 500, paid: 500, byName: 'B' })).toEqual({ at: 10, accrued: 500, paid: 500, byName: 'B' });
    expect(parseClose({ accrued: 500, paid: 500 })).toBeNull();
    expect(parseClose({ at: '10' })).toBeNull();
    const c = parseCloses({ '2026-11': { e1: { at: 1, accrued: 1, paid: 1 }, e2: { paid: 3 } }, '2026-10': { e1: { paid: 1 } } });
    expect([...c.keys()]).toEqual(['2026-11']);
    expect([...c.get('2026-11')!.keys()]).toEqual(['e1']);
  });

  it('narxlar: bo\'sh narx hisobga olinmaydi, foiz 50 bilan cheklanadi', () => {
    expect(ratesConfigured(parseRates(null))).toBe(false);
    expect(ratesConfigured(parseRates({ products: { p1: { wash: 0 } } }))).toBe(false);
    expect(ratesConfigured(parseRates({ products: { p1: { noPack: true } } }))).toBe(true);
    expect(ratesConfigured(parseRates({ dispatcherValue: 2000, dispatcherMode: 'fixed' }))).toBe(true);
    const r = parseRates({ courierPct: 500, pickupPct: -3, products: { a: { wash: 100 }, b: {} } });
    expect([r.courierPct, r.pickupPct, r.products, r.dispatcherMode]).toEqual([50, 0, 1, 'percent']);
  });
});

describe('MonthPayroll — ilovadagi formula', () => {
  const w = work({ washN: 10, washPay: 100_000, rewashN: 1, rewashPay: 5_000, packN: 4, packPay: 8_000, deliverN: 2, deliverPay: 7_000, pickupN: 1, pickupPay: 3_000, createN: 5, createPay: 10_000, dispatchN: 2, dispatchPay: 4_000, rewashFine: 2_000 });
  const pays = [
    parsePayment('p1', { employeeId: 'e1', amount: 50_000, kind: 'advance', month: '2026-12', at: 1 })!,
    parsePayment('p2', { employeeId: 'e1', amount: 20_000, kind: 'salary', month: '2026-12', at: 2 })!,
  ];
  const adj = [
    parseAdjustment('a1', { employeeId: 'e1', amount: 15_000, kind: 'bonus', at: 1 })!,
    parseAdjustment('a2', { employeeId: 'e1', amount: 5_000, kind: 'reward', at: 1 })!,
    parseAdjustment('a3', { employeeId: 'e1', amount: 3_000, kind: 'fine', at: 1 })!,
    parseAdjustment('a4', { employeeId: 'e1', amount: 1_000, kind: 'fine', at: 1 })!,
  ];

  it('qat\'iy + ishbayi: faqat belgilangan ish turlari', () => {
    const r = new MonthPayroll('e1', 'Ali', pay({ type: 'mixed', monthly: 2_000_000, pieces: { wash: true, courier: true } }), w, pays, adj);
    expect(r.fixed).toBe(2_000_000);
    // Yuvish (100 000 − 5 000) + dastavka (7 000 + 3 000).
    expect(r.piece).toBe(105_000);
    expect([r.bonus, r.reward, r.fine, r.rewashFine]).toEqual([15_000, 5_000, 4_000, 2_000]);
    expect(r.earned).toBe(2_105_000);
    expect(r.accrued).toBe(2_105_000 + 15_000 + 5_000 - 4_000 - 2_000);
    expect([r.paid, r.advances, r.salaryPaid]).toEqual([70_000, 50_000, 20_000]);
    expect(r.remaining).toBe(r.accrued - 70_000);
  });

  it('ishbayi turida qat\'iy oylik hisoblanmaydi, qat\'iyda — ishbayi', () => {
    expect(new MonthPayroll('e1', '', pay({ type: 'piece', monthly: 999, pieces: { pack: true } }), w, []).earned).toBe(8_000);
    expect(new MonthPayroll('e1', '', pay({ type: 'fixed', monthly: 3_000_000, pieces: { wash: true } }), w, []).earned).toBe(3_000_000);
  });

  it('maosh sozlanmagan: ishbayi 0, lekin bonus va jarimalar hisobda', () => {
    const r = new MonthPayroll('e1', '', null, w, pays, adj);
    expect([r.configured, r.fixed, r.piece]).toEqual([false, 0, 0]);
    expect(r.accrued).toBe(15_000 + 5_000 - 4_000 - 2_000);
    expect(listAmount(r)).toBe(w.allPiecePay);
    expect(payStatus(r)).toBe('unset');
  });

  it('holat: yopilgan, qoldiq, ortiqcha, hisob tugagan', () => {
    const p = pay({ type: 'fixed', monthly: 100_000 });
    const paid = (n: number) => [parsePayment('x', { employeeId: 'e1', amount: n, kind: 'salary', at: 1 })!];
    expect(payStatus(new MonthPayroll('e1', '', p, new WorkTally(), paid(40_000)))).toBe('due');
    expect(payStatus(new MonthPayroll('e1', '', p, new WorkTally(), paid(100_000)))).toBe('settled');
    expect(payStatus(new MonthPayroll('e1', '', p, new WorkTally(), paid(120_000)))).toBe('over');
    expect(payStatus(new MonthPayroll('e1', '', p, new WorkTally(), [], [], { at: 1, accrued: 0, paid: 0, byName: '' }))).toBe('closed');
  });

  it('hisob qatorlari yig\'indisi DOIM "Jami hisoblangan"ga teng (olib kelish ulushi ham)', () => {
    const variants: (StaffPay | null)[] = [
      pay({ type: 'mixed', monthly: 2_000_000, pieces: { wash: true, pack: true, courier: true, dispatch: true } }),
      pay({ type: 'piece', pieces: { courier: true } }),
      pay({ type: 'fixed', monthly: 1_500_000 }),
      pay({ type: 'piece', pieces: { wash: true } }),
      null,
    ];
    for (const p of variants) {
      const r = new MonthPayroll('e1', 'Ali', p, w, pays, adj);
      const lines = accountLines(r, som);
      expect(lines.reduce((s, l) => s + l.value, 0)).toBeCloseTo(r.accrued, 6);
    }
    const courier = accountLines(new MonthPayroll('e1', '', pay({ type: 'piece', pieces: { courier: true } }), w, []), som);
    expect(courier.map((l) => [l.key, l.value])).toEqual([
      ['deliver', 7_000],
      ['pickup', 3_000],
      ['rewashFine', -2_000],
    ]);
  });
});

describe('oylik ro\'yxat (ilovadagi monthPayroll)', () => {
  const employees = [
    emp('e1', { firstName: 'Ali' }),
    emp('e2', { firstName: 'bobur' }),
    emp('e3', { firstName: 'Vali', active: false }),
    emp('e4', { firstName: 'Gani', active: false }),
    emp('e5', { firstName: 'Dilshod', active: false }),
    emp('e6', { firstName: 'Eldor', active: false }),
    emp('e7', { firstName: 'Anvar' }),
  ];
  const staff = new Map<string, StaffPay>([
    ['e1', pay({ type: 'fixed', monthly: 1_000_000 })],
    ['e2', pay({ type: 'fixed', monthly: 1_000_000 })],
    ['e3', pay({ type: 'piece', pieces: { wash: true } })],
  ]);
  const workMap = new Map([
    ['e3', work({ washN: 3, washPay: 30_000 })],
    ['e4', new WorkTally('Gani')],
    ['ghost', work({ name: 'O\'chirilgan', washN: 5, washPay: 50_000 })],
  ]);
  const payments = [
    parsePayment('p1', { employeeId: 'e5', amount: 10_000, kind: 'advance', at: 1 })!,
    parsePayment('p2', { employeeId: 'ghost', amount: 10_000, kind: 'advance', at: 1 })!,
  ];
  const adjustments = [parseAdjustment('a1', { employeeId: 'e6', amount: 7_000, kind: 'bonus', at: 1 })!];

  const rows = monthPayroll({ employees, staff, work: workMap, payments, adjustments, closes: new Map([['e1', { at: 1, accrued: 1, paid: 1, byName: '' }]]) });

  it('faol + ishi/to\'lovi/bonusi bor bloklanganlar; o\'chirilgan va bo\'sh ishli — yo\'q', () => {
    expect(rows.map((r) => r.employeeId).sort()).toEqual(['e1', 'e2', 'e3', 'e5', 'e6', 'e7']);
  });

  it('tartib: ko\'p hisoblangan tepada, teng bo\'lsa — ism (katta-kichik harfsiz)', () => {
    expect(rows.map((r) => r.name)).toEqual(['Ali', 'bobur', 'Vali', 'Eldor', 'Anvar', 'Dilshod']);
    expect(rows.find((r) => r.employeeId === 'e1')!.closed).toBe(true);
  });

  it('jami: tarkib yig\'indisi hisoblanganga teng', () => {
    const t = payrollTotals(rows);
    expect(t.accrued).toBeCloseTo(t.fixed + t.piece + t.bonus + t.reward - t.fine - t.rewashFine, 6);
    expect(t.accrued).toBe(2_000_000 + 30_000 + 7_000);
    expect(t.paid).toBe(10_000);
    expect(t.remaining).toBe(t.accrued - t.paid);
  });
});

describe('bo\'limlar (ilovadagi payrollDepartments)', () => {
  const employees = [
    // Yuvuvchi, lekin buyurtma ham qabul qiladi — "Yuvuvchilar"da.
    emp('w', { sections: { yuvish: true, yangi: true } }),
    // Ishbayi: dastavka va dispetcherlik — ko'proq topgani bo'yicha.
    emp('c', { sections: { yetgazma: true, yangi: true } }),
    // Hali ishlamagan — maoshidagi birinchi tur (qadoqlash).
    emp('p', { sections: { ombor: true } }),
    // Maosh sozlanmagan — vakolati bo'yicha (yangi eng oxirida).
    emp('o', { sections: { yangi: true, ombor: true } }),
    // Hech narsa yo'q — "Boshqalar".
    emp('x'),
  ];
  const staff = new Map<string, StaffPay>([
    ['w', pay({ type: 'piece', pieces: { wash: true, dispatch: true } })],
    ['c', pay({ type: 'piece', pieces: { courier: true, dispatch: true } })],
    ['p', pay({ type: 'piece', pieces: { pack: true, courier: true } })],
  ]);
  const workMap = new Map([
    ['w', work({ washN: 2, washPay: 20_000, createN: 9, createPay: 9_000 })],
    ['c', work({ deliverN: 1, deliverPay: 5_000, createN: 1, createPay: 8_000 })],
  ]);
  const rows = monthPayroll({ employees, staff, work: workMap, payments: [] });
  const deps = payrollDepartments(rows, employees);

  it('asosiy bo\'lim va tartib', () => {
    expect(deps.map((d) => [d.key, d.title, d.rows.map((r) => r.employeeId)])).toEqual([
      ['yangi', 'Dispetcherlar', ['c']],
      ['yuvish', 'Yuvuvchilar', ['w']],
      ['qadoqlash', 'Qadoqlovchilar', ['p']],
      ['ombor', 'Omborxona', ['o']],
      ['other', 'Boshqalar', ['x']],
    ]);
  });

  it('boshqa bo\'limlari — belgi sifatida', () => {
    const roles = (key: string, id: string) => deps.find((d) => d.key === key)!.roles.get(id);
    expect(roles('yuvish', 'w')).toEqual(['Yangi']);
    expect(roles('yangi', 'c')).toEqual(['Yetgazma']);
    expect(roles('ombor', 'o')).toEqual(['Yangi']);
    expect(roles('other', 'x')).toBeUndefined();
  });

  it('manfiy yoki nol ishbayi asosiy bo\'limni belgilamaydi', () => {
    const r = new MonthPayroll('w', '', pay({ type: 'piece', pieces: { wash: true, pack: true } }), work({ rewashN: 1, rewashPay: 1_000, packN: 1, packPay: 0 }), []);
    expect(primarySection(r, new Set())).toBe('yuvish');
  });
});

describe('yashil oylar va bugungi reyting', () => {
  const employees = [emp('a'), emp('b'), emp('c', { active: false }), emp('d')];
  const staff = new Map<string, StaffPay>([
    ['a', pay({ type: 'fixed', monthly: 1 })],
    ['b', pay({ type: 'fixed', monthly: 1 })],
    ['c', pay({ type: 'fixed', monthly: 1 })],
  ]);
  const close = { at: 1, accrued: 1, paid: 1, byName: '' };

  it('faol va sozlangan xodimlarning hammasi yopilgan oy — yashil', () => {
    const closes = parseCloses({ '2026-10': { a: close, b: close }, '2026-11': { a: close, c: close } });
    expect([...closedMonths(closes, employees, staff)]).toEqual(['2026-10']);
    expect([...employeeClosedMonths(closes, 'a')].sort()).toEqual(['2026-10', '2026-11']);
    expect(closedMonths(closes, employees, new Map()).size).toBe(0);
  });

  it('bugun: ishbayi bo\'yicha, teng bo\'lsa — ishlar soni', () => {
    const today = new Map([
      ['a', work({ washN: 1, washPay: 5_000 })],
      ['b', work({ washN: 3, washPay: 5_000 })],
      ['d', work({ packN: 2, packPay: 9_000 })],
      ['ghost', work({ washN: 9, washPay: 90_000 })],
      ['c', new WorkTally()],
    ]);
    const s = new Map<string, StaffPay>([['a', pay({ type: 'piece', pieces: { wash: true } })], ['b', pay({ type: 'piece', pieces: { wash: true } })]]);
    // d — sozlanmagan: barcha ish turlari.
    expect(todayRanking(today, employees, s).map((r) => [r.id, r.earned])).toEqual([
      ['d', 9_000],
      ['b', 5_000],
      ['a', 5_000],
    ]);
  });
});

describe('kunlik ishbayi', () => {
  it('kunlar yig\'indisi oylik ishbayiga teng; sozlanmagan va ro\'yxatda yo\'q — kirmaydi', () => {
    const d1 = new Map([
      ['a', work({ washN: 1, washPay: 10_000, packN: 1, packPay: 500 })],
      ['b', work({ deliverN: 1, deliverPay: 4_000 })],
      ['z', work({ washN: 1, washPay: 99_000 })],
    ]);
    const d2 = new Map([['a', work({ rewashN: 1, rewashPay: 2_000 })]]);
    const days = new Map([
      ['20261201', d1],
      ['20261202', d2],
    ]);
    const staff = new Map<string, StaffPay>([['a', pay({ type: 'piece', pieces: { wash: true } })]]);
    const s = dailyPieceSeries({ days, dayStarts: [1, 2, 3], today: 2, ids: new Set(['a', 'b']), staff, dayKey: (d) => `2026120${d}` });
    expect(s.map((p) => [p.total, p.future])).toEqual([
      [10_000, false],
      [-2_000, false],
      [0, true],
    ]);
    expect(s[0]!.byKind).toEqual({ wash: 10_000, pack: 0, courier: 0, dispatch: 0 });
  });
});

describe('yozuvlar — ilovadagi PayrollService bilan aynan bir xil', () => {
  it('avans kassadan: to\'lov + kassa harakati + qoldiq + xodim xulosasi', () => {
    const u = paymentAddUpdate({ employeeId: 'e1', employeeName: 'Ali', amount: 300_000, kind: 'advance', month: '2026-12', note: '  oldindan ', method: 'karta', cash: true, actor: OWNER, newKey: keys() });
    expect(u).toEqual({
      'payroll_payments/pp1': { employeeId: 'e1', amount: 300_000, kind: 'advance', month: '2026-12', at: SERVER_TIME, note: 'oldindan', byName: 'Boshqaruvchi', method: 'karta' },
      'cash_moves/cm1': {
        at: SERVER_TIME,
        kind: 'salary',
        amount: 300_000,
        method: 'karta',
        source: 'kassa',
        employeeId: 'e1',
        employeeName: 'Ali',
        byId: 'owner1',
        byName: 'Boshqaruvchi',
        paymentId: 'pp1',
        note: 'Avans · 2026-12',
      },
      'cash_balance/kassa/karta': increment(-300_000),
      'payroll_self/e1/2026-12/advance': increment(300_000),
    });
  });

  it('kassa ochilmagan: faqat to\'lov yozuvi (usulsiz, xulosasiz)', () => {
    const u = paymentAddUpdate({ employeeId: 'e1', employeeName: 'Ali', amount: 1_000_000, kind: 'salary', month: '2026-11', note: ' ', method: 'naqd', cash: false, actor: OWNER, newKey: keys() });
    expect(u).toEqual({
      'payroll_payments/pp1': { employeeId: 'e1', amount: 1_000_000, kind: 'salary', month: '2026-11', at: SERVER_TIME, byName: 'Boshqaruvchi' },
    });
  });

  it('to\'lovni o\'chirish: kassadan berilgan — pul qaytadi, xulosa kamayadi', () => {
    const p = parsePayment('pp9', { employeeId: 'e1', amount: 200_000, kind: 'salary', month: '2026-12', at: 1, method: 'naqd' })!;
    expect(paymentDeleteUpdate({ payment: p, employeeName: 'Ali', cash: true, actor: OWNER, newKey: keys() })).toEqual({
      'payroll_payments/pp9': null,
      'cash_moves/cm1': {
        at: SERVER_TIME,
        kind: 'salary_back',
        amount: 200_000,
        method: 'naqd',
        source: 'kassa',
        employeeId: 'e1',
        employeeName: 'Ali',
        byId: 'owner1',
        byName: 'Boshqaruvchi',
        paymentId: 'pp9',
        note: 'Oylik bekor qilindi · 2026-12',
      },
      'cash_balance/kassa/naqd': increment(200_000),
      'payroll_self/e1/2026-12/salary': increment(-200_000),
    });
    // Kassagacha bo'lgan to'lov (usulsiz) — kassaga hech narsa qaytmaydi.
    const old = parsePayment('pp8', { employeeId: 'e1', amount: 50_000, kind: 'advance', month: '2026-11', at: 1 })!;
    expect(paymentDeleteUpdate({ payment: old, employeeName: 'Ali', cash: true, actor: OWNER, newKey: keys() })).toEqual({ 'payroll_payments/pp8': null });
    expect(paymentDeleteUpdate({ payment: p, employeeName: 'Ali', cash: false, actor: OWNER, newKey: keys() })).toEqual({ 'payroll_payments/pp9': null });
  });

  it('bonus va jarima: pul harakati emas, faqat yozuv va xulosa', () => {
    expect(adjustmentAddUpdate({ employeeId: 'e2', amount: 50_000, kind: 'fine', month: '2026-12', note: ' Kechikdi ', actor: OWNER, newKey: keys() })).toEqual({
      'payroll_adjustments/pa1': { employeeId: 'e2', amount: 50_000, kind: 'fine', month: '2026-12', at: SERVER_TIME, note: 'Kechikdi', byName: 'Boshqaruvchi' },
      'payroll_self/e2/2026-12/fine': increment(50_000),
    });
    const a = parseAdjustment('pa7', { employeeId: 'e2', amount: 70_000, kind: 'bonus', month: '2026-12', at: 1 })!;
    expect(adjustmentDeleteUpdate(a)).toEqual({ 'payroll_adjustments/pa7': null, 'payroll_self/e2/2026-12/bonus': increment(-70_000) });
  });

  it('oyni yopish: qolgani kassadan beriladi va oy muzlatiladi', () => {
    const u = closeMonthUpdate({ employeeId: 'e1', employeeName: 'Ali', month: '2026-12', accrued: 2_500_000.4, paidBefore: 1_000_000, method: 'naqd', actor: OWNER, newKey: keys() });
    expect(u).toEqual({
      'payroll_payments/pp1': { employeeId: 'e1', amount: 1_500_000, kind: 'salary', month: '2026-12', at: SERVER_TIME, note: 'Oy yopildi', byName: 'Boshqaruvchi', method: 'naqd' },
      'cash_moves/cm1': {
        at: SERVER_TIME,
        kind: 'salary',
        amount: 1_500_000,
        method: 'naqd',
        source: 'kassa',
        employeeId: 'e1',
        employeeName: 'Ali',
        byId: 'owner1',
        byName: 'Boshqaruvchi',
        paymentId: 'pp1',
        note: 'Oylik · 2026-12 (oy yopildi)',
      },
      'cash_balance/kassa/naqd': increment(-1_500_000),
      'payroll_self/e1/2026-12/salary': increment(1_500_000),
      'payroll_closed/2026-12/e1': { at: SERVER_TIME, accrued: 2_500_000.4, paid: 2_500_000, byName: 'Boshqaruvchi' },
      'payroll_self/e1/2026-12/closedAt': SERVER_TIME,
    });
  });

  it('oyni yopish: qoldiq yo\'q yoki ortiqcha berilgan — pul harakatisiz', () => {
    for (const paidBefore of [800_000, 900_000]) {
      const u = closeMonthUpdate({ employeeId: 'e1', employeeName: 'Ali', month: '2026-12', accrued: 800_000, paidBefore, method: 'karta', actor: OWNER, newKey: keys() });
      expect(u).toEqual({
        'payroll_closed/2026-12/e1': { at: SERVER_TIME, accrued: 800_000, paid: paidBefore, byName: 'Boshqaruvchi' },
        'payroll_self/e1/2026-12/closedAt': SERVER_TIME,
      });
    }
    expect(closeRemaining(800_000, 900_000)).toBe(-100_000);
  });

  it('qayta ochish: faqat yopilganlik belgisi olinadi', () => {
    expect(reopenUpdate('e1', '2026-11')).toEqual({ 'payroll_closed/2026-11/e1': null, 'payroll_self/e1/2026-11/closedAt': null });
  });
});
