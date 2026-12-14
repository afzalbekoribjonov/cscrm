import { describe, expect, it } from 'vitest';

import { cashSummary, kassaDelta, parseMoves } from './cash';
import { debtSummary, expenseSummary, financeSummary, type FinanceInput, kassaSummary, pieceRows, salesSummary, trendSeries } from './dashboard';
import { SAMPLE_OWNER_UID, sampleTree } from './data/sample';
import { parseEmployees, parseExpenses, parseHistoryList, parseOrders, parseProducts, parseStaff } from './data/queries';
import { paymentRows, reportKpis } from './finance';
import { DEFAULT_CATEGORIES, parseCashBalance } from './model';
import { monthPayroll, parseAdjustments, parseCloses, parsePayments } from './payroll';
import {
  buildReport,
  buildSection,
  dailyFinanceRows,
  dateText,
  dateTimeText,
  fileSlug,
  formatCell,
  orderItemsText,
  payrollMonthOf,
  periodText,
  REPORT_IDS,
  reportFileName,
  type ReportInput,
  type ReportSection,
  type ReportTable,
} from './report';
import { reportWorkbook, xCell } from './report-xlsx';
import { parseWorkDays, tallyByEmployee } from './tally';
import { DAY, dayKeyOf, dayPeriod, dayStartOf, monthKeyOf, monthPeriod, type Period, periodEnd, rangePeriod } from './time';
import { excelSerial, sheetNames } from './xlsx';

const T = (y: number, m: number, d: number, h = 12, min = 0) => Date.UTC(y, m - 1, d, h, min) - 5 * 3_600_000;
const NOW = T(2026, 12, 11, 15, 30);

function business(now: number) {
  const tree = sampleTree(now);
  return {
    now,
    orders: parseOrders(tree.orders),
    history: parseHistoryList(tree.order_history),
    expenses: parseExpenses(tree.expenses),
    workDays: parseWorkDays(tree.work_days),
    staff: parseStaff(tree.payroll_staff),
    employees: parseEmployees(tree.employees),
    products: parseProducts(tree.products),
    moves: parseMoves(tree.cash_moves),
    cash: parseCashBalance(tree.cash_balance),
    payments: parsePayments(tree.payroll_payments),
    adjustments: parseAdjustments(tree.payroll_adjustments),
    closes: parseCloses(tree.payroll_closed),
  };
}

const BIZ = business(NOW);
const { orders } = BIZ;

/** Bosh sahifa (`useDashboard`) qanday hisoblasa — xuddi shunday. */
function inputFor(period: Period, b = BIZ): ReportInput {
  const { now: NOW, orders, history, expenses, workDays, staff, employees, products, moves, cash, payments, adjustments, closes } = b;
  const end = periodEnd(period);
  const inP = (t: number | undefined) => t !== undefined && t >= period.from && t <= end;
  const delivered = orders.filter((o) => inP(o.deliveredAt));
  const created = orders.filter((o) => inP(o.createdAt));
  const picked = orders.filter((o) => inP(o.pickedUpAt));
  const fi: FinanceInput = {
    period,
    now: NOW,
    delivered,
    history: history.filter((h) => inP(h.at)),
    expenses: expenses.filter((e) => inP(e.spentAt)),
    workDays,
    staff,
    employees,
  };
  const names = new Map(orders.map((o) => [o.id, o.customerName]));
  const month = payrollMonthOf(period);
  const monthDays = monthPeriod(Number(month.slice(0, 4)), Number(month.slice(5)));
  const monthWork = tallyByEmployee(workDays, dayKeyOf(monthDays.from), dayKeyOf(monthDays.to));
  const monthPayments = payments.filter((p) => p.month === month);
  const monthAdjustments = adjustments.filter((a) => a.month === month);
  return {
    business: 'Toza Gilam',
    period,
    now: NOW,
    ownerUid: SAMPLE_OWNER_UID,
    employees,
    finance: financeSummary(fi),
    kpis: reportKpis(delivered.concat(created.filter((o) => !inP(o.deliveredAt))), period.from, end),
    payments: paymentRows(delivered, fi.history, period.from, end, (id) => names.get(id) ?? ''),
    trend: trendSeries(fi),
    expenses: expenseSummary(period, fi.expenses, DEFAULT_CATEGORIES),
    delivered,
    created,
    sales: salesSummary({ period, created, picked, products }),
    workDays,
    piece: pieceRows({ team: tallyByEmployee(workDays, dayKeyOf(period.from), dayKeyOf(period.to)), staff, employees, ownerUid: SAMPLE_OWNER_UID }),
    moves: moves.filter((m) => inP(m.at)),
    kassa: kassaSummary(cash, employees, SAMPLE_OWNER_UID),
    payroll: {
      month,
      rows: monthPayroll({ employees, staff, work: monthWork, payments: monthPayments, adjustments: monthAdjustments, closes: closes.get(month) }),
      employees,
      payments: monthPayments,
      adjustments: monthAdjustments,
    },
    debts: debtSummary(orders),
  };
}

const col = (t: ReportTable, header: string) => {
  const i = t.columns.findIndex((c) => c.header === header);
  expect(i, header).toBeGreaterThanOrEqual(0);
  return i;
};
const total = (t: ReportTable, header: string) => t.totals![col(t, header)] as number;
const colSum = (t: ReportTable, header: string) => t.rows.reduce((s, r) => s + ((r[col(t, header)] as number | null) ?? 0), 0);
const table = (s: ReportSection, id: string) => s.tables.find((t) => t.id === id)!;
const section = (id: Parameters<typeof buildSection>[0], input: ReportInput) => buildSection(id, input)!;

const PERIODS: [string, Period][] = [
  ['oy', monthPeriod(2026, 12)],
  ['oraliq', rangePeriod(dayStartOf(NOW) - 20 * DAY, NOW)],
  ['kun', dayPeriod(NOW - DAY)],
  ['bugun', dayPeriod(NOW)],
];

describe.each(PERIODS)('hisobot raqamlari — %s', (_, period) => {
  const input = inputFor(period);
  const f = input.finance!;

  it('umumiy: kunlar jadvali yig\'indisi bosh sahifa raqamlari bilan aynan teng', () => {
    const t = table(section('umumiy', input), 'kunlar');
    expect(total(t, 'Tushum')).toBeCloseTo(f.income.total, 3);
    expect(total(t, 'Naqd')).toBeCloseTo(f.income.cash, 3);
    expect(total(t, 'Karta')).toBeCloseTo(f.income.card, 3);
    expect(total(t, 'Boshqa')).toBeCloseTo(f.income.other, 3);
    expect(total(t, 'Chiqim')).toBeCloseTo(f.expenses, 3);
    expect(total(t, 'Ishbayi')).toBeCloseTo(f.piece, 3);
    expect(total(t, 'Sof tushum')).toBeCloseTo(f.net, 3);
    expect(colSum(t, 'Tushum')).toBeCloseTo(total(t, 'Tushum'), 3);
    // Kelajak kunlari yo'q.
    for (const r of t.rows) expect(r[0] as number).toBeLessThanOrEqual(dayStartOf(NOW));
  });

  it('tushum: har bir to\'lov, jami — tushum bilan teng', () => {
    const s = section('tushum', input);
    const t = table(s, 'tushumlar');
    expect(t.rows).toHaveLength(input.payments!.length);
    expect(total(t, 'Summa')).toBeCloseTo(f.income.total, 3);
    expect(s.headline.value).toBeCloseTo(f.income.total, 3);
    // Vaqt bo'yicha o'sib boradi.
    const at = t.rows.map((r) => r[0] as number);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });

  it('chiqim: turkumlar va ro\'yxat yig\'indisi — jami chiqim', () => {
    const s = section('chiqim', input);
    expect(total(table(s, 'turkumlar'), 'Summa')).toBeCloseTo(f.expenses, 3);
    expect(colSum(table(s, 'turkumlar'), 'Summa')).toBeCloseTo(f.expenses, 3);
    expect(colSum(table(s, 'chiqimlar'), 'Summa')).toBeCloseTo(f.expenses, 3);
    const src = s.groups[0]!.items.filter((x) => x.indent).reduce((a, x) => a + (x.value as number), 0);
    expect(src).toBeCloseTo(f.expenses, 3);
  });

  it('buyurtmalar: to\'langan + qarz = yakuniy narx, soni KPI bilan bir xil', () => {
    const s = section('buyurtma', input);
    const t = table(s, 'topshirilganlar');
    expect(t.rows).toHaveLength(input.kpis!.delivered);
    expect(table(s, 'qabul').rows).toHaveLength(input.kpis!.created);
    for (const r of t.rows) {
      const final = r[col(t, 'Yakuniy narx')] as number;
      expect((r[col(t, 'To\'langan')] as number) + ((r[col(t, 'Qarz')] as number | null) ?? 0)).toBeCloseTo(final, 3);
      expect((r[col(t, 'Narxi')] as number) - ((r[col(t, 'Chegirma')] as number | null) ?? 0)).toBeCloseTo(final, 3);
    }
    expect(total(t, 'Yakuniy narx')).toBeCloseTo(input.kpis!.revenue, 3);
    expect(total(t, 'Chegirma')).toBeCloseTo(input.kpis!.discount, 3);
  });

  it('xizmatlar: jami — savdo bilan teng', () => {
    const s = section('xizmat', input);
    expect(total(table(s, 'xizmatlar'), 'Summa')).toBeCloseTo(input.sales!.total, 3);
  });

  it('xodimlar: ishbayi jami — bosh sahifadagi ishbayi bilan aynan teng', () => {
    const s = section('xodim', input);
    const t = table(s, 'xodimlar');
    expect(total(t, 'Ishbayi')).toBeCloseTo(f.piece, 3);
    expect(colSum(t, 'Ishbayi')).toBeCloseTo(f.piece, 3);
    expect(s.headline.value).toBeCloseTo(f.piece, 3);
    // Ega — "Boshqaruvchi", xodim ID emas.
    for (const r of t.rows) expect(r[0]).not.toMatch(/^(e\d+|owner)/);
  });

  it('kassa: jurnal yig\'indisi — kirim minus chiqim', () => {
    const s = section('kassa', input);
    const j = table(s, 'jurnal');
    const sum = cashSummary(input.moves!);
    const net = sum.inflow.naqd + sum.inflow.karta - (sum.outflow.naqd + sum.outflow.karta);
    expect(total(j, 'Kassaga')).toBeCloseTo(net, 3);
    expect(colSum(j, 'Kassaga')).toBeCloseTo(net, 3);
    expect(j.rows).toHaveLength(input.moves!.length);
    expect(input.moves!.reduce((a, m) => a + kassaDelta(m), 0)).toBeCloseTo(net, 3);
    expect(total(table(s, 'tarkib'), 'Summa')).toBeCloseTo(net, 3);
    expect(colSum(table(s, 'tarkib'), 'Summa')).toBeCloseTo(net, 3);
  });

  it('qarzdorlar: jami — qarz bilan teng', () => {
    const s = section('qarz', input);
    expect(total(table(s, 'qarzdorlar'), 'Qarz')).toBeCloseTo(input.debts!.total, 3);
    expect(table(s, 'qarzdorlar').rows).toHaveLength(input.debts!.orders.length);
  });

  it('hech bir katakda NaN yoki cheksiz son yo\'q; ustunlar soni bir xil', () => {
    const doc = buildReport(REPORT_IDS, input);
    expect(doc.sections.map((s) => s.id)).toEqual([...REPORT_IDS]);
    for (const s of doc.sections) {
      for (const t of s.tables) {
        for (const r of [...t.rows, ...(t.totals ? [t.totals] : [])]) {
          expect(r).toHaveLength(t.columns.length);
          for (const v of r) if (typeof v === 'number') expect(Number.isFinite(v), `${s.id}/${t.id}`).toBe(true);
        }
      }
      for (const g of s.groups) for (const x of g.items) if (typeof x.value === 'number') expect(Number.isFinite(x.value)).toBe(true);
    }
  });
});

describe('maosh hisoboti', () => {
  const input = inputFor(monthPeriod(2026, 12));
  const s = section('maosh', input);
  const t = table(s, 'maosh');

  it('har xodim: hisoblangan − berilgan = qoldiq', () => {
    for (const r of t.rows) {
      const paid = ((r[col(t, 'Avans')] as number | null) ?? 0) + ((r[col(t, 'Oylik')] as number | null) ?? 0);
      expect(r[col(t, 'Hisoblangan')] as number).toBeCloseTo((r[col(t, 'Qoldiq')] as number) + paid, -1);
    }
    expect(total(t, 'Hisoblangan')).toBeCloseTo(input.payroll!.rows.reduce((a, r) => a + r.accrued, 0), 3);
  });

  it('to\'lovlar va tuzatishlar — oy bo\'yicha', () => {
    expect(table(s, 'maosh-tolovlar').rows).toHaveLength(input.payroll!.payments.length);
    expect(total(table(s, 'maosh-tolovlar'), 'Summa')).toBeCloseTo(input.payroll!.payments.reduce((a, p) => a + p.amount, 0), 3);
    const adj = table(s, 'maosh-tuzatish');
    // Jarima manfiy, bonus musbat.
    expect(adj.rows.some((r) => (r[col(adj, 'Summa')] as number) < 0)).toBe(true);
    expect(adj.rows.some((r) => (r[col(adj, 'Summa')] as number) > 0)).toBe(true);
  });

  it('qayta yuvish jarimasi: maoshda «Jarimalar»da, umumiyda ishbayidan ayirilgan — farq izohlanadi', () => {
    const fine = input.payroll!.rows.reduce((a, r) => a + r.rewashFine, 0);
    expect(fine).toBeGreaterThan(0);
    const piece = s.groups[0]!.items.find((x) => x.label.startsWith('Ishbayi'))!;
    expect(piece.label).toBe('Ishbayi (qayta yuvish jarimasidan oldin)');
    expect(s.notes.some((n) => n.includes('qayta yuvish jarimasidan oldin') && n.includes('«Jarimalar»'))).toBe(true);
    // Butun oy davri: umumiydagi ishbayi = maoshdagi ishbayi − qayta yuvish jarimasi.
    const u = section('umumiy', input);
    const uPiece = u.groups.flatMap((g) => g.items).find((x) => x.label.startsWith('Ishbayi'))!;
    expect(uPiece.label).toBe('Ishbayi (qayta yuvish jarimasi ayirilgan)');
    expect(uPiece.value as number).toBeCloseTo((piece.value as number) - fine, 3);
    // Jarimasi yo'q oyda izoh chiqmaydi.
    const clean = section('maosh', {
      ...input,
      payroll: { ...input.payroll!, rows: input.payroll!.rows.filter((r) => r.rewashFine === 0) },
    });
    expect(clean.notes.some((n) => n.includes('qayta yuvish jarimasidan oldin'))).toBe(false);
  });

  it('oy yopilgan xodim — "Oy yopilgan"; oy tugamagani aytiladi', () => {
    // Namunada Nodiraning oyi 12-dekabr kechqurun yopiladi.
    const later = inputFor(monthPeriod(2026, 12), business(T(2026, 12, 14, 16)));
    const lt = table(section('maosh', later), 'maosh');
    expect(lt.rows.filter((r) => r[col(lt, 'Holat')] === 'Oy yopilgan')).toHaveLength(1);
    expect(t.rows.some((r) => r[col(t, 'Holat')] === 'Oy yopilgan')).toBe(false);
    expect(s.scope).toBe('Dekabr 2026 — oy hisobi');
    expect(s.notes.some((n) => n.includes('Oy hali tugamagan'))).toBe(true);
    const nov = section('maosh', inputFor(monthPeriod(2026, 11)));
    expect(nov.notes.some((n) => n.includes('Oy hali tugamagan'))).toBe(false);
    expect(nov.notes.some((n) => n.includes('dekabrdan boshlangan'))).toBe(true);
  });

  it('bonus/jarima o\'qilmagan bo\'lsa — izohda aytiladi', () => {
    const off = section('maosh', { ...input, payroll: { ...input.payroll!, adjustments: [], extrasOff: true } });
    expect(off.notes.some((n) => n.includes('Bonus, jarima va oy yopilishi o\'qilmadi'))).toBe(true);
    expect(s.notes.some((n) => n.includes('o\'qilmadi'))).toBe(false);
  });

  it('oraliq davrda — davr oxirgi kunining oyi', () => {
    expect(payrollMonthOf(rangePeriod(T(2026, 11, 20), T(2026, 12, 5)))).toBe('2026-12');
    expect(payrollMonthOf(monthPeriod(2026, 11))).toBe('2026-11');
    expect(payrollMonthOf(dayPeriod(T(2026, 11, 30)))).toBe('2026-11');
  });
});

describe('ma\'lumot yo\'q holatlar', () => {
  const base = inputFor(dayPeriod(NOW));

  it('ma\'lumoti kelmagan bo\'lim tuzilmaydi, hujjat qolganlari bilan', () => {
    const input: ReportInput = { ...base, moves: null, payroll: null };
    expect(buildSection('kassa', input)).toBeNull();
    expect(buildSection('maosh', input)).toBeNull();
    const doc = buildReport(['umumiy', 'kassa', 'maosh'], input, ['Kassa hali yoqilmagan']);
    expect(doc.sections.map((s) => s.id)).toEqual(['umumiy']);
    expect(doc.notes).toEqual(['Kassa hali yoqilmagan']);
    expect(doc.title).toBe('To\'liq hisobot');
  });

  it('maosh sozlamasi o\'qilmasa — ishbayi "hisoblanmadi" (0 emas)', () => {
    const s = section('umumiy', { ...base, piece: null, finance: { ...base.finance!, payrollUnavailable: true } });
    const piece = s.groups[0]!.items.find((x) => x.label.startsWith('Ishbayi'))!;
    expect(piece.value).toBe('hisoblanmadi');
    const t = table(s, 'kunlar');
    expect(t.totals![col(t, 'Ishbayi')]).toBeNull();
    expect(s.notes.some((n) => n.includes('Ishbayi hisoblanmadi'))).toBe(true);
    const x = section('xodim', { ...base, piece: null });
    expect(table(x, 'xodimlar').totals![col(table(x, 'xodimlar'), 'Ishbayi')]).toBeNull();
  });

  it('bo\'sh biznes: jadvallar bo\'sh, raqamlar 0, hujjat buzilmaydi', () => {
    const period = dayPeriod(NOW);
    const empty: FinanceInput = { period, now: NOW, delivered: [], history: [], expenses: [], workDays: new Map(), staff: new Map(), employees: [] };
    const input: ReportInput = {
      ...base,
      employees: [],
      finance: financeSummary(empty),
      kpis: reportKpis([], period.from, periodEnd(period)),
      payments: [],
      trend: trendSeries(empty),
      expenses: expenseSummary(period, [], DEFAULT_CATEGORIES),
      delivered: [],
      created: [],
      sales: salesSummary({ period, created: [], picked: [], products: new Map() }),
      workDays: new Map(),
      piece: [],
      moves: [],
      kassa: null,
      payroll: { month: '2026-12', rows: [], employees: [], payments: [], adjustments: [] },
      debts: debtSummary([]),
    };
    const doc = buildReport(REPORT_IDS, input);
    expect(doc.sections).toHaveLength(REPORT_IDS.length);
    for (const s of doc.sections) {
      for (const t of s.tables) if (t.id !== 'kunlar') expect(t.rows, `${s.id}/${t.id}`).toHaveLength(0);
    }
    const wb = reportWorkbook(doc);
    // Bo'sh jadvalda filtr yo'q (Excel bo'sh oraliqqa filtr qo'ymaydi).
    for (const sh of wb.sheets.slice(1)) if (sh.rows.length <= 5) expect(sh.filter).toBeUndefined();
  });
});

describe('hujjat → Excel', () => {
  const input = inputFor(monthPeriod(2026, 12));
  const doc = buildReport(REPORT_IDS, input);
  const wb = reportWorkbook(doc);

  it('Xulosa + har katta jadval alohida varaq, nomlari takrorsiz', () => {
    const detail = doc.sections.flatMap((s) => s.tables.filter((t) => t.sheet));
    expect(wb.sheets).toHaveLength(1 + detail.length);
    expect(wb.sheets[0]!.name).toBe('Xulosa');
    const names = sheetNames(wb.sheets.map((s) => s.name));
    expect(names).toEqual(wb.sheets.map((s) => s.name));
  });

  it('varaq: sarlavha 4-qatorda, qotirilgan, filtr ma\'lumot oxirigacha, keyin "Jami"', () => {
    const detail = doc.sections.flatMap((s) => s.tables.filter((t) => t.sheet));
    detail.forEach((t, i) => {
      const sh = wb.sheets[i + 1]!;
      expect(sh.freezeRows).toBe(4);
      expect(sh.rows[3]!.cells.map((c) => c?.v)).toEqual(t.columns.map((c) => c.header));
      if (t.rows.length > 0) {
        expect(sh.filter).toEqual({ headerRow: 4, lastRow: 4 + t.rows.length, cols: t.columns.length });
        const totals = sh.rows[4 + t.rows.length]!.cells;
        expect(totals[0]!.v).toBe('Jami');
        // Pul ustunlari jami — filtrga mos SUBTOTAL, qiymati esa hisobotdagidek.
        t.columns.forEach((c, ci) => {
          const v = t.totals?.[ci];
          if (typeof v === 'number' && (c.kind === 'money' || c.kind === 'int')) {
            const L = String.fromCharCode(65 + ci);
            expect(totals[ci]).toEqual({ v, s: 'totalMoney', f: `SUBTOTAL(9,${L}5:${L}${4 + t.rows.length})` });
            const sumRows = t.rows.reduce((a, r) => a + ((r[ci] as number | null) ?? 0), 0);
            expect(sumRows, `${t.id}/${c.header}`).toBeCloseTo(v, 3);
          }
        });
      }
    });
  });

  it('pul — raqam, sana — Excel sanasi, buyurtma raqami — ajratgichsiz', () => {
    expect(xCell('money', 1250000)).toEqual({ v: 1250000, s: 'money' });
    expect(xCell('id', 1811)).toEqual({ v: 1811, s: 'id' });
    expect(formatCell('id', 1811)).toBe('1811');
    expect(xCell('datetime', T(2026, 12, 14, 9, 30))).toEqual({ v: excelSerial(T(2026, 12, 14, 9, 30)), s: 'datetime' });
    expect(xCell('date', 0)).toBeNull();
    expect(xCell('money', null)).toBeNull();
    expect(xCell('text', '')).toBeNull();
    expect(xCell('money', Number.NaN)).toBeNull();
  });

  it('bitta bo\'lim — sarlavha va davr o\'sha bo\'limniki', () => {
    const one = buildReport(['maosh'], inputFor(rangePeriod(T(2026, 12, 1), T(2026, 12, 10))));
    expect(one.title).toBe('Maosh');
    expect(one.period).toBe('Dekabr 2026 — oy hisobi');
  });
});

describe('matn ko\'rinishi', () => {
  it('davr — har doim aniq sana', () => {
    expect(periodText(dayPeriod(T(2026, 12, 14)))).toBe('14-dekabr 2026, dushanba');
    expect(periodText(monthPeriod(2026, 12))).toBe('Dekabr 2026');
    expect(periodText(rangePeriod(T(2026, 12, 1), T(2026, 12, 14)))).toBe('1–14-dekabr 2026');
    expect(periodText(rangePeriod(T(2026, 11, 20), T(2026, 12, 5)))).toBe('20-noyabr – 5-dekabr 2026');
    expect(periodText(rangePeriod(T(2026, 12, 20), T(2027, 1, 5)))).toBe('20-dekabr 2026 – 5-yanvar 2027');
  });

  it('sana va katak matni', () => {
    expect(dateText(T(2026, 12, 4, 0, 5))).toBe('04.12.2026');
    expect(dateTimeText(T(2026, 12, 4, 9, 5))).toBe('04.12.2026 09:05');
    expect(formatCell('money', 1250000)).toBe('1 250 000');
    expect(formatCell('money', -5000)).toBe('−5 000');
    expect(formatCell('percent', 0.256)).toBe('26%');
    expect(formatCell('int', null)).toBe('');
    expect(formatCell('date', T(2026, 12, 4))).toBe('04.12.2026');
  });

  it('buyurtma xizmatlari qisqa', () => {
    const o = orders.find((x) => x.items.length > 1)!;
    expect(orderItemsText(o)).toMatch(/^\d+ xizmat/);
    expect(orderItemsText({ ...o, items: [] })).toBe('Xizmat kiritilmagan');
  });
});

describe('fayl nomi', () => {
  it('biznes nomi — xavfsiz', () => {
    expect(fileSlug('Toza Gilam')).toBe('Toza-Gilam');
    expect(fileSlug('Bo\'ston  gilam/yuvish*')).toBe('Boston-gilam-yuvish');
    expect(fileSlug('Ko‘k «Shahar» MChJ')).toBe('Kok-Shahar-MChJ');
    expect(fileSlug('Чистый ковёр')).toBe('Чистый-ковёр');
    expect(fileSlug('   ')).toBe('CSCRM');
    expect(fileSlug('A'.repeat(60))).toHaveLength(40);
  });

  it('davr va bo\'lim', () => {
    const month = '2026-12';
    expect(reportFileName('Toza Gilam', ['umumiy', 'kassa'], dayPeriod(T(2026, 12, 4)), month, 'xlsx')).toBe('Toza-Gilam_hisobot_2026-12-04.xlsx');
    expect(reportFileName('Toza Gilam', ['tushum'], rangePeriod(T(2026, 12, 1), T(2026, 12, 14)), month, 'xlsx')).toBe('Toza-Gilam_tushumlar_2026-12-01_2026-12-14.xlsx');
    expect(reportFileName('Toza Gilam', ['umumiy'], monthPeriod(2026, 12), month, 'pdf')).toBe('Toza-Gilam_umumiy_2026-12.pdf');
    expect(reportFileName('Toza Gilam', ['maosh'], rangePeriod(T(2026, 11, 20), T(2026, 12, 5)), month, 'xlsx')).toBe('Toza-Gilam_maosh_2026-12.xlsx');
  });
});

describe('kunlar jadvali', () => {
  it('oy tanlanganda — faqat bugungacha', () => {
    const input = inputFor(monthPeriod(2026, 12));
    const rows = dailyFinanceRows(input);
    expect(rows).toHaveLength(11);
    expect(rows[0]!.day).toBe(T(2026, 12, 1, 0));
    expect(rows.at(-1)!.day).toBe(dayStartOf(NOW));
    expect(monthKeyOf(rows.at(-1)!.day)).toBe('2026-12');
  });
});
