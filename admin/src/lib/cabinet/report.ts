/**
 * Hisobotlar — yuklab olinadigan hujjat modeli.
 *
 * Excel ham, PDF ham shu BITTA modeldan quriladi; model esa bosh sahifa,
 * Kassa va Maosh sahifalaridagi hisob-kitobning O'ZIDAN (financeSummary,
 * paymentRows, expenseSummary, cashSummary, MonthPayroll…). Shuning uchun
 * hujjatdagi har bir raqam ekrandagi va ilovadagi bilan aynan bir xil.
 *
 * Hujjat — sof ma'lumot (React'siz, bazasiz): sinovda to'liq tekshiriladi.
 */
import { type CashMove, cashSummary, handDelta, kassaDelta } from './cash';
import type { DebtSummary, ExpenseSummary, FinanceSummary, KassaSummary, PieceRow, SalesSummary, TrendPoint } from './dashboard';
import { formatDays, PAYMENT_KIND_LABEL, type PaymentRow, type ReportKpis } from './finance';
import { num } from './format';
import { composition, moveSub, moveTitle, SOURCE_LABEL, sourceKey } from './kassa-view';
import { CASH_LABEL, type Employee, fullName, hasNumericMeasure, ORDER_STATUS_LABEL, type Order } from './model';
import {
  ADJUSTMENT_META,
  isPayrollMonth,
  type MonthPayroll,
  PAY_STATUS_LABEL,
  PAYMENT_KIND_LABEL as SALARY_KIND_LABEL,
  parseMonthKey,
  payrollDepartments,
  payStatus,
  type PayrollAdjustment,
  type PayrollPayment,
} from './payroll';
import { payLabel } from './staff';
import { tallyByEmployee, UnitAmounts, type WorkTally } from './tally';
import {
  DAY,
  dayKeyOf,
  dayStartOf,
  MONTH_NAMES,
  monthKeyOf,
  monthLabel,
  type Period,
  periodDayStarts,
  TZ,
  WEEKDAY_NAMES,
  weekdayOf,
  ymdOf,
} from './time';
import { formatPhone } from '../format';

/* ------------------------------------------------------------------ */
/* Model                                                               */
/* ------------------------------------------------------------------ */

export type ReportId = 'umumiy' | 'tushum' | 'chiqim' | 'buyurtma' | 'xizmat' | 'xodim' | 'kassa' | 'maosh' | 'qarz';

export const REPORT_IDS: readonly ReportId[] = ['umumiy', 'tushum', 'chiqim', 'buyurtma', 'xizmat', 'xodim', 'kassa', 'maosh', 'qarz'];

export const REPORT_META: Record<ReportId, { title: string; description: string; slug: string }> = {
  umumiy: { title: 'Umumiy hisobot', description: 'Tushum, chiqim, ishbayi, sof tushum va foyda — kunlar bo\'yicha', slug: 'umumiy' },
  tushum: { title: 'Tushumlar', description: 'Har bir to\'lov: qachon, qaysi buyurtma, qanday usulda', slug: 'tushumlar' },
  chiqim: { title: 'Chiqimlar', description: 'Turkumlar bo\'yicha va har bir chiqim alohida', slug: 'chiqimlar' },
  buyurtma: { title: 'Buyurtmalar', description: 'Topshirilgan va qabul qilingan buyurtmalar, chegirma va qarz', slug: 'buyurtmalar' },
  xizmat: { title: 'Xizmatlar', description: 'Qaysi xizmatdan qancha savdo bo\'ldi', slug: 'xizmatlar' },
  xodim: { title: 'Xodimlar ishi', description: 'Kim qancha yuvdi, qadoqladi, yetkazdi va ishbayisi', slug: 'xodimlar' },
  kassa: { title: 'Kassa jurnali', description: 'Kassaga kirgan va chiqqan har bir so\'m', slug: 'kassa' },
  maosh: { title: 'Maosh', description: 'Oylik hisob, avans va oyliklar, bonus va jarimalar', slug: 'maosh' },
  qarz: { title: 'Qarzdorlar', description: 'Hozirgi qarzlar — kim, qancha, qachondan beri', slug: 'qarzdorlar' },
};

/** `id` — buyurtma raqami: minglik ajratgichsiz. */
export type ColKind = 'text' | 'id' | 'money' | 'int' | 'percent' | 'date' | 'datetime';
export type ReportCell = string | number | null;

export interface ReportColumn {
  header: string;
  kind: ColKind;
  /** Excel ustun kengligi (belgi hisobida). */
  width: number;
}

export interface ReportTable {
  id: string;
  title: string;
  /** Excelda alohida varaq (nomi); berilmasa — "Xulosa" varag'ida. */
  sheet?: string;
  columns: ReportColumn[];
  rows: ReportCell[][];
  /** "Jami" qatori (birinchi katak — "Jami"). */
  totals?: ReportCell[];
  /** Qator yo'q bo'lsa ko'rsatiladigan matn. */
  empty: string;
}

export interface ReportFigure {
  label: string;
  value: number | string | null;
  kind: 'money' | 'int' | 'percent' | 'text';
  strong?: boolean;
  indent?: boolean;
}

export interface FigureGroup {
  title: string;
  items: ReportFigure[];
}

export interface ReportSection {
  id: ReportId;
  title: string;
  /** Qaysi davr: "1–14-dekabr 2026", "Dekabr 2026 — oy hisobi", "Hozirgi holat". */
  scope: string;
  /** Kartochkadagi asosiy raqam. */
  headline: { label: string; value: number; kind: 'money' | 'int' };
  /** Kartochkadagi izoh: "245 ta to'lov". */
  count: string;
  groups: FigureGroup[];
  tables: ReportTable[];
  notes: string[];
  /** Keng jadval — PDF da yotiq sahifa (qo'llaydigan brauzerlarda). */
  wide?: boolean;
}

export interface ReportDoc {
  title: string;
  business: string;
  /** Hujjat davri (sarlavha ostida). */
  period: string;
  generatedAt: number;
  sections: ReportSection[];
  /** Kiritilmagan bo'limlar va sababi. */
  notes: string[];
}

export interface PayrollInput {
  month: string;
  rows: MonthPayroll[];
  employees: Employee[];
  payments: PayrollPayment[];
  adjustments: PayrollAdjustment[];
  /** Bonus/jarima va yopilgan oylar o'qilmadi (qoidalar joylanmagan) — bo'sh deb olindi. */
  extrasOff?: boolean;
}

/** Hisobot uchun ma'lumot — sahifalardagi hisob-kitob natijalari. */
export interface ReportInput {
  business: string;
  period: Period;
  now: number;
  ownerUid: string;
  employees: Employee[];
  finance: FinanceSummary | null;
  kpis: ReportKpis | null;
  payments: PaymentRow[] | null;
  trend: TrendPoint[] | null;
  expenses: ExpenseSummary | null;
  delivered: Order[] | null;
  created: Order[] | null;
  sales: SalesSummary | null;
  workDays: Map<string, Map<string, WorkTally>> | null;
  /** `null` — maosh sozlamasi o'qilmadi (ishbayi hisoblanmaydi). */
  piece: PieceRow[] | null;
  moves: CashMove[] | null;
  kassa: KassaSummary | null;
  payroll: PayrollInput | null;
  debts: DebtSummary | null;
}

/* ------------------------------------------------------------------ */
/* Matn ko'rinishi (PDF va ekran)                                      */
/* ------------------------------------------------------------------ */

const pad = (n: number) => String(n).padStart(2, '0');
const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** "14.12.2026" (Toshkent vaqti). */
export function dateText(ms: number): string {
  const { y, m, d } = ymdOf(ms);
  return `${pad(d)}.${pad(m)}.${y}`;
}

/** "14.12.2026 16:05" (Toshkent vaqti). */
export function dateTimeText(ms: number): string {
  const t = new Date(ms + TZ);
  return `${dateText(ms)} ${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`;
}

/** Katak → matn: pul "1 250 000", sana "14.12.2026", ulush "12%". */
export function formatCell(kind: ColKind, v: ReportCell): string {
  if (v === null) return '';
  if (typeof v === 'string') return v;
  if (!Number.isFinite(v)) return '';
  switch (kind) {
    case 'money':
    case 'int':
      return num(v);
    case 'id':
      return String(v);
    case 'percent':
      return `${Math.round(v * 100)}%`;
    case 'date':
      return dateText(v);
    case 'datetime':
      return dateTimeText(v);
    default:
      return String(v);
  }
}

export function figureText(f: ReportFigure): string {
  if (f.value === null) return '—';
  if (typeof f.value === 'string') return f.value;
  if (f.kind === 'percent') return `${Math.round(f.value * 100)}%`;
  if (f.kind === 'money') return `${num(f.value)} so'm`;
  return num(f.value);
}

/** Hujjatdagi davr — har doim aniq sana ("Bugun" emas): "14-dekabr 2026, dushanba". */
export function periodText(p: Period): string {
  const a = ymdOf(p.from);
  if (p.kind === 'day') return `${a.d}-${MONTH_NAMES[a.m - 1]} ${a.y}, ${WEEKDAY_NAMES[weekdayOf(p.from)]}`;
  if (p.kind === 'month') return monthLabel(a.y, a.m);
  const b = ymdOf(p.to);
  if (a.y === b.y && a.m === b.m) return `${a.d}–${b.d}-${MONTH_NAMES[b.m - 1]} ${b.y}`;
  if (a.y === b.y) return `${a.d}-${MONTH_NAMES[a.m - 1]} – ${b.d}-${MONTH_NAMES[b.m - 1]} ${b.y}`;
  return `${a.d}-${MONTH_NAMES[a.m - 1]} ${a.y} – ${b.d}-${MONTH_NAMES[b.m - 1]} ${b.y}`;
}

/* ------------------------------------------------------------------ */
/* Fayl nomi                                                           */
/* ------------------------------------------------------------------ */

/** Fayl nomiga yaroqli: harf va raqamlar, qolgani "-". */
export function fileSlug(s: string, fallback = 'CSCRM'): string {
  const slug = s
    .normalize('NFC')
    .replace(/['ʻʼ`‘’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40)
    .replace(/-+$/g, '');
  return slug || fallback;
}

export function periodSlug(p: Period): string {
  const day = (ms: number) => {
    const { y, m, d } = ymdOf(ms);
    return `${y}-${pad(m)}-${pad(d)}`;
  };
  if (p.kind === 'day') return day(p.from);
  if (p.kind === 'month') return monthKeyOf(p.from);
  return `${day(p.from)}_${day(p.to)}`;
}

/** "Toza-Gilam_hisobot_2026-12-01_2026-12-14.xlsx". */
export function reportFileName(business: string, ids: readonly ReportId[], period: Period, payrollMonth: string, ext: string): string {
  const what = ids.length === 1 ? REPORT_META[ids[0]!].slug : 'hisobot';
  const when = ids.length === 1 && ids[0] === 'maosh' ? payrollMonth : periodSlug(period);
  return `${fileSlug(business)}_${what}_${when}.${ext}`;
}

/* ------------------------------------------------------------------ */
/* Yordamchilar                                                        */
/* ------------------------------------------------------------------ */

const METHOD_TEXT: Record<'naqd' | 'karta' | 'boshqa', string> = { naqd: 'Naqd', karta: 'Karta', boshqa: 'Boshqa' };
const sum = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0);
const OWNER_NAME = 'Boshqaruvchi';

function nameOf(input: Pick<ReportInput, 'employees' | 'ownerUid'>) {
  const byId = new Map(input.employees.map((e) => [e.id, e]));
  return (id: string, fallback = '') => {
    if (id && id === input.ownerUid) return OWNER_NAME;
    const e = byId.get(id);
    return e ? fullName(e) : fallback || 'Xodim';
  };
}

/** "3 xizmat · 12,5 m² · 2 dona". */
export function orderItemsText(o: Order): string {
  if (o.items.length === 0) return 'Xizmat kiritilmagan';
  const u = new UnitAmounts();
  for (const i of o.items) if (hasNumericMeasure(i)) u.add(i.unit, i.quantity);
  const amounts = u.label(' · ');
  return `${o.items.length} xizmat${amounts ? ` · ${amounts}` : ''}`;
}

const finalPrice = (o: Order) => o.totalPrice - o.discountAmount;

/** Hisobotda kelajak kunlari bo'lmaydi (joriy oyning qolgan kunlari). */
function pastDays(p: Period, now: number): number[] {
  const today = dayStartOf(now);
  return periodDayStarts(p).filter((d) => d <= today);
}

const byTime = <T,>(at: (x: T) => number | undefined) => (a: T, b: T) => (at(a) ?? 0) - (at(b) ?? 0);

/* ------------------------------------------------------------------ */
/* Bo'limlar                                                           */
/* ------------------------------------------------------------------ */

/** Kunlar bo'yicha moliya: tushum (usullar bo'yicha), chiqim, ishbayi, sof tushum. */
export function dailyFinanceRows(input: Pick<ReportInput, 'period' | 'now' | 'payments' | 'expenses' | 'trend'>): {
  day: number;
  income: number;
  cash: number;
  card: number;
  other: number;
  expenses: number;
  piece: number;
  net: number;
}[] {
  const days = pastDays(input.period, input.now);
  const index = new Map(days.map((d, i) => [d, i]));
  const rows = days.map((day) => ({ day, income: 0, cash: 0, card: 0, other: 0, expenses: 0, piece: 0, net: 0 }));
  for (const p of input.payments ?? []) {
    const r = rows[index.get(dayStartOf(p.at)) ?? -1];
    if (!r) continue;
    r.income += p.amount;
    if (p.method === 'naqd') r.cash += p.amount;
    else if (p.method === 'karta') r.card += p.amount;
    else r.other += p.amount;
  }
  for (const e of input.expenses?.list ?? []) {
    const r = rows[index.get(dayStartOf(e.spentAt)) ?? -1];
    if (r) r.expenses += e.amount;
  }
  for (const t of input.trend ?? []) {
    const r = rows[index.get(t.day) ?? -1];
    if (r) r.piece = t.piece;
  }
  for (const r of rows) r.net = r.income - r.expenses - r.piece;
  return rows;
}

function umumiy(input: ReportInput, scope: string): ReportSection | null {
  const f = input.finance;
  if (!f || !input.payments || !input.expenses) return null;
  const payrollOff = f.payrollUnavailable;
  const money: ReportFigure[] = [
    { label: 'Tushum (jami)', value: f.income.total, kind: 'money', strong: true },
    { label: 'Naqd', value: f.income.cash, kind: 'money', indent: true },
    { label: 'Karta', value: f.income.card, kind: 'money', indent: true },
    ...(f.income.other !== 0 ? [{ label: 'Boshqa usul', value: f.income.other, kind: 'money' as const, indent: true }] : []),
    ...(f.income.debtPayments > 0 ? [{ label: 'shundan qarz to\'lovlari', value: f.income.debtPayments, kind: 'money' as const, indent: true }] : []),
    { label: 'Chiqimlar', value: f.expenses, kind: 'money' },
    { label: 'Ishbayi (qayta yuvish jarimasi ayirilgan)', value: payrollOff ? 'hisoblanmadi' : f.piece, kind: payrollOff ? 'text' : 'money' },
    { label: 'Sof tushum (tushum − chiqim − ishbayi)', value: f.net, kind: 'money', strong: true },
    { label: 'Qat\'iy oyliklar ulushi', value: payrollOff ? 'hisoblanmadi' : f.fixed, kind: payrollOff ? 'text' : 'money' },
    { label: 'Sof foyda (qat\'iy oyliklar ham ayirilgan)', value: f.profit, kind: 'money', strong: true },
  ];
  const groups: FigureGroup[] = [{ title: 'Pul', items: money }];
  const k = input.kpis;
  if (k) {
    groups.push({
      title: 'Buyurtmalar',
      items: [
        { label: 'Qabul qilindi', value: k.created, kind: 'int' },
        { label: 'Topshirildi', value: k.delivered, kind: 'int' },
        { label: 'Topshirilganlar summasi (chegirmadan keyin)', value: k.revenue, kind: 'money' },
        { label: 'O\'rtacha chek', value: Math.round(k.averageCheck), kind: 'money' },
        { label: 'Chegirmalar', value: k.discount, kind: 'money' },
        { label: 'Qarzga qoldi', value: k.debt, kind: 'money' },
      ],
    });
  }
  const now: ReportFigure[] = [];
  if (input.kassa) {
    now.push({ label: 'Kassadagi pul', value: input.kassa.kassa.naqd + input.kassa.kassa.karta, kind: 'money' });
    now.push({ label: 'Xodimlar qo\'lida', value: input.kassa.inHands.naqd + input.kassa.inHands.karta, kind: 'money' });
  }
  if (input.debts) now.push({ label: 'Mijozlarning qarzi', value: input.debts.total, kind: 'money' });
  if (now.length > 0) groups.push({ title: `Hozirgi holat (${dateTimeText(input.now)})`, items: now });

  const days = dailyFinanceRows(input);
  const daily: ReportTable = {
    id: 'kunlar',
    title: 'Kunlar bo\'yicha',
    sheet: 'Kunlar',
    columns: [
      { header: 'Kun', kind: 'date', width: 12 },
      { header: 'Hafta kuni', kind: 'text', width: 12 },
      { header: 'Tushum', kind: 'money', width: 14 },
      { header: 'Naqd', kind: 'money', width: 13 },
      { header: 'Karta', kind: 'money', width: 13 },
      { header: 'Boshqa', kind: 'money', width: 11 },
      { header: 'Chiqim', kind: 'money', width: 13 },
      { header: 'Ishbayi', kind: 'money', width: 13 },
      { header: 'Sof tushum', kind: 'money', width: 14 },
    ],
    rows: days.map((d) => [d.day, cap(WEEKDAY_NAMES[weekdayOf(d.day)]!), d.income, d.cash, d.card, d.other, d.expenses, payrollOff ? null : d.piece, d.net]),
    totals: [
      'Jami',
      null,
      sum(days.map((d) => d.income)),
      sum(days.map((d) => d.cash)),
      sum(days.map((d) => d.card)),
      sum(days.map((d) => d.other)),
      sum(days.map((d) => d.expenses)),
      payrollOff ? null : sum(days.map((d) => d.piece)),
      sum(days.map((d) => d.net)),
    ],
    empty: 'Bu davrda kun yo\'q',
  };
  const notes = [
    'Sof tushum — tushumdan chiqimlar va ishbayi ayirilgan; sof foydada qat\'iy oyliklarning shu kunlarga ulushi ham ayirilgan.',
    'Tushum — pul qaysi kuni olingan bo\'lsa, o\'sha kunga yoziladi (qarz to\'lovi va oldindan to\'lov ham).',
  ];
  if (payrollOff) notes.push('Ishbayi hisoblanmadi — maosh sozlamalari bazada hali ochilmagan.');
  return {
    id: 'umumiy',
    title: REPORT_META.umumiy.title,
    scope,
    headline: { label: 'Sof tushum', value: f.net, kind: 'money' },
    count: `Tushum ${num(f.income.total)} so'm`,
    groups,
    tables: [daily],
    notes,
  };
}

function tushum(input: ReportInput, scope: string): ReportSection | null {
  const list = input.payments;
  if (!list) return null;
  const rows = [...list].sort(byTime((p) => p.at));
  const byMethod = { naqd: 0, karta: 0, boshqa: 0 };
  const byKind = new Map<string, number>();
  for (const p of rows) {
    byMethod[p.method] += p.amount;
    byKind.set(p.kind, (byKind.get(p.kind) ?? 0) + p.amount);
  }
  const total = sum(rows.map((p) => p.amount));
  return {
    id: 'tushum',
    title: REPORT_META.tushum.title,
    scope,
    headline: { label: 'Jami tushum', value: total, kind: 'money' },
    count: `${num(rows.length)} ta to'lov`,
    groups: [
      {
        title: 'Usullar bo\'yicha',
        items: [
          { label: 'Jami tushum', value: total, kind: 'money', strong: true },
          { label: 'Naqd', value: byMethod.naqd, kind: 'money', indent: true },
          { label: 'Karta', value: byMethod.karta, kind: 'money', indent: true },
          ...(byMethod.boshqa !== 0 ? [{ label: 'Boshqa', value: byMethod.boshqa, kind: 'money' as const, indent: true }] : []),
        ],
      },
      {
        title: 'Turlari bo\'yicha',
        items: (['delivery', 'partial', 'prepayment', 'debt'] as const)
          .filter((kind) => byKind.has(kind))
          .map((kind) => ({ label: PAYMENT_KIND_LABEL[kind], value: byKind.get(kind) ?? 0, kind: 'money' as const })),
      },
    ],
    tables: [
      {
        id: 'tushumlar',
        title: 'Tushumlar',
        sheet: 'Tushumlar',
        columns: [
          { header: 'Sana va vaqt', kind: 'datetime', width: 17 },
          { header: 'Buyurtma №', kind: 'id', width: 11 },
          { header: 'Mijoz', kind: 'text', width: 24 },
          { header: 'Turi', kind: 'text', width: 19 },
          { header: 'Usul', kind: 'text', width: 9 },
          { header: 'Kim oldi', kind: 'text', width: 18 },
          { header: 'Summa', kind: 'money', width: 14 },
        ],
        rows: rows.map((p) => [p.at, p.orderId || null, p.customerName, PAYMENT_KIND_LABEL[p.kind], METHOD_TEXT[p.method], p.byName, p.amount]),
        totals: ['Jami', null, `${num(rows.length)} ta to'lov`, null, null, null, total],
        empty: 'Bu davrda pul tushumi yo\'q',
      },
    ],
    notes: [],
  };
}

function chiqim(input: ReportInput, scope: string): ReportSection | null {
  const x = input.expenses;
  if (!x) return null;
  const list = [...x.list].sort(byTime((e) => e.spentAt));
  const src = x.bySource;
  return {
    id: 'chiqim',
    title: REPORT_META.chiqim.title,
    scope,
    headline: { label: 'Jami chiqim', value: x.total, kind: 'money' },
    count: `${num(list.length)} ta chiqim`,
    groups: [
      {
        title: 'Qayerdan to\'langan',
        items: [
          { label: 'Jami chiqim', value: x.total, kind: 'money', strong: true },
          { label: SOURCE_LABEL.kassa, value: src.kassa, kind: 'money', indent: true },
          { label: SOURCE_LABEL.hand, value: src.hand, kind: 'money', indent: true },
          ...(src.personal !== 0 ? [{ label: SOURCE_LABEL.personal, value: src.personal, kind: 'money' as const, indent: true }] : []),
          ...(src.unknown !== 0 ? [{ label: SOURCE_LABEL.unknown, value: src.unknown, kind: 'money' as const, indent: true }] : []),
        ],
      },
    ],
    tables: [
      {
        id: 'turkumlar',
        title: 'Turkumlar bo\'yicha',
        columns: [
          { header: 'Turkum', kind: 'text', width: 30 },
          { header: 'Soni', kind: 'int', width: 8 },
          { header: 'Summa', kind: 'money', width: 14 },
          { header: 'Ulushi', kind: 'percent', width: 9 },
        ],
        rows: x.byCategory.map((c) => [c.name, c.count, c.amount, x.total > 0 ? c.amount / x.total : null]),
        totals: ['Jami', list.length, x.total, x.total > 0 ? 1 : null],
        empty: 'Bu davrda chiqim yo\'q',
      },
      {
        id: 'chiqimlar',
        title: 'Barcha chiqimlar',
        sheet: 'Chiqimlar',
        columns: [
          { header: 'Sana va vaqt', kind: 'datetime', width: 17 },
          { header: 'Nomi', kind: 'text', width: 24 },
          { header: 'Turkum', kind: 'text', width: 18 },
          { header: 'Qayerdan', kind: 'text', width: 20 },
          { header: 'Xodim', kind: 'text', width: 16 },
          { header: 'Usul', kind: 'text', width: 8 },
          { header: 'Kim yozdi', kind: 'text', width: 16 },
          { header: 'Izoh', kind: 'text', width: 24 },
          { header: 'Summa', kind: 'money', width: 14 },
        ],
        rows: list.map((e) => [
          e.spentAt,
          e.title || e.categoryName || 'Chiqim',
          e.categoryName || 'Boshqa',
          SOURCE_LABEL[sourceKey(e)],
          sourceKey(e) === 'hand' ? e.employeeName : '',
          e.method === 'karta' ? 'Karta' : e.method === 'naqd' ? 'Naqd' : '',
          e.createdByName,
          e.note,
          e.amount,
        ]),
        totals: ['Jami', `${num(list.length)} ta`, null, null, null, null, null, null, x.total],
        empty: 'Bu davrda chiqim yo\'q',
      },
    ],
    notes: [],
    wide: true,
  };
}

function buyurtma(input: ReportInput, scope: string): ReportSection | null {
  const delivered = input.delivered;
  const created = input.created;
  if (!delivered || !created) return null;
  const k = input.kpis;
  const dl = [...delivered].sort(byTime((o) => o.deliveredAt));
  const cr = [...created].sort(byTime((o) => o.createdAt));
  const groups: FigureGroup[] = [];
  if (k) {
    groups.push({
      title: 'Ko\'rsatkichlar',
      items: [
        { label: 'Qabul qilindi', value: k.created, kind: 'int' },
        { label: 'Topshirildi', value: k.delivered, kind: 'int', strong: true },
        { label: 'Topshirilganlar summasi (chegirmadan keyin)', value: k.revenue, kind: 'money', strong: true },
        { label: 'O\'rtacha chek', value: Math.round(k.averageCheck), kind: 'money' },
        { label: 'Chegirmalar', value: k.discount, kind: 'money' },
        { label: 'Qarzga qoldi', value: k.debt, kind: 'money' },
        { label: 'O\'rtacha bajarilish muddati', value: k.averageDays === null ? null : formatDays(k.averageDays), kind: 'text' },
        ...(k.onTimeShare !== null ? [{ label: 'Muddatida topshirildi', value: k.onTimeShare, kind: 'percent' as const }] : []),
      ],
    });
  }
  return {
    id: 'buyurtma',
    title: REPORT_META.buyurtma.title,
    scope,
    headline: { label: 'Topshirildi', value: dl.length, kind: 'int' },
    count: `${num(cr.length)} ta qabul qilindi`,
    groups,
    tables: [
      {
        id: 'topshirilganlar',
        title: 'Topshirilgan buyurtmalar',
        sheet: 'Topshirilganlar',
        columns: [
          { header: '№', kind: 'id', width: 8 },
          { header: 'Mijoz', kind: 'text', width: 22 },
          { header: 'Telefon', kind: 'text', width: 17 },
          { header: 'Qabul qilindi', kind: 'date', width: 12 },
          { header: 'Topshirildi', kind: 'datetime', width: 17 },
          { header: 'Xizmatlar', kind: 'text', width: 28 },
          { header: 'Narxi', kind: 'money', width: 13 },
          { header: 'Chegirma', kind: 'money', width: 11 },
          { header: 'Yakuniy narx', kind: 'money', width: 13 },
          { header: 'To\'langan', kind: 'money', width: 13 },
          { header: 'Qarz', kind: 'money', width: 12 },
          { header: 'To\'lov usuli', kind: 'text', width: 11 },
          { header: 'Topshirdi', kind: 'text', width: 16 },
        ],
        rows: dl.map((o) => [
          o.id,
          o.customerName,
          formatPhone(o.customerPhone),
          o.createdAt || null,
          o.deliveredAt ?? null,
          orderItemsText(o),
          o.totalPrice,
          o.discountAmount || null,
          finalPrice(o),
          finalPrice(o) - o.debtAmount,
          o.debtAmount || null,
          o.paymentMethod === CASH_LABEL ? 'Naqd' : o.paymentMethod ?? '',
          o.deliveredByName,
        ]),
        totals: [
          'Jami',
          `${num(dl.length)} ta`,
          null,
          null,
          null,
          null,
          sum(dl.map((o) => o.totalPrice)),
          sum(dl.map((o) => o.discountAmount)),
          sum(dl.map(finalPrice)),
          sum(dl.map((o) => finalPrice(o) - o.debtAmount)),
          sum(dl.map((o) => o.debtAmount)),
          null,
          null,
        ],
        empty: 'Bu davrda topshirilgan buyurtma yo\'q',
      },
      {
        id: 'qabul',
        title: 'Qabul qilingan buyurtmalar',
        sheet: 'Qabul qilinganlar',
        columns: [
          { header: '№', kind: 'id', width: 8 },
          { header: 'Mijoz', kind: 'text', width: 22 },
          { header: 'Telefon', kind: 'text', width: 17 },
          { header: 'Manzil', kind: 'text', width: 24 },
          { header: 'Qabul qilindi', kind: 'datetime', width: 17 },
          { header: 'Qabul qildi', kind: 'text', width: 16 },
          { header: 'Holati', kind: 'text', width: 13 },
          { header: 'Xizmatlar', kind: 'text', width: 28 },
          { header: 'Narxi', kind: 'money', width: 13 },
        ],
        rows: cr.map((o) => [
          o.id,
          o.customerName,
          formatPhone(o.customerPhone),
          o.address,
          o.createdAt || null,
          o.createdByName,
          ORDER_STATUS_LABEL[o.status],
          orderItemsText(o),
          o.totalPrice,
        ]),
        totals: ['Jami', `${num(cr.length)} ta`, null, null, null, null, null, null, sum(cr.map((o) => o.totalPrice))],
        empty: 'Bu davrda buyurtma qabul qilinmagan',
      },
    ],
    notes: ['Yakuniy narx = narx − chegirma; to\'langan = yakuniy narx − hozirgi qarz (oldindan va bo\'lib to\'langani ham shu ichida).'],
    wide: true,
  };
}

function xizmat(input: ReportInput, scope: string): ReportSection | null {
  const s = input.sales;
  if (!s) return null;
  return {
    id: 'xizmat',
    title: REPORT_META.xizmat.title,
    scope,
    headline: { label: 'Jami hisoblangan', value: s.total, kind: 'money' },
    count: `${num(s.items)} ta xizmat`,
    groups: [
      {
        title: 'Sexga kelgan buyurtmalar',
        items: [
          { label: 'Buyurtmalar', value: s.brought.length, kind: 'int' },
          { label: 'Xizmatlar', value: s.items, kind: 'int' },
          { label: 'Jami hisoblangan', value: s.total, kind: 'money', strong: true },
        ],
      },
    ],
    tables: [
      {
        id: 'xizmatlar',
        title: 'Xizmatlar bo\'yicha savdo',
        sheet: 'Xizmatlar',
        columns: [
          { header: 'Xizmat', kind: 'text', width: 28 },
          { header: 'Soni', kind: 'int', width: 8 },
          { header: 'Hajmi', kind: 'text', width: 34 },
          { header: 'Summa', kind: 'money', width: 14 },
          { header: 'Ulushi', kind: 'percent', width: 9 },
        ],
        rows: s.rows.map((r) => [r.name, r.count, r.parts.map(([label]) => label).join(' · '), r.sum, s.total > 0 ? r.sum / s.total : null]),
        totals: ['Jami', sum(s.rows.map((r) => r.count)), null, sum(s.rows.map((r) => r.sum)), s.total > 0 ? 1 : null],
        empty: 'Bu davrda sexga buyurtma kelmagan',
      },
    ],
    notes: ['Sexga kelgan buyurtmalar: olib kelingan kuni yoki mijozning o\'zi olib kelgan kuni hisoblanadi (bosh sahifadagi "Savdo" bilan bir xil).'],
  };
}

const PIECE_REASON: Record<NonNullable<PieceRow['reason']>, string> = {
  'not-configured': 'maosh turi belgilanmagan',
  inactive: 'bloklangan — hisobga kirmaydi',
  fixed: 'qat\'iy oylik',
};

function xodim(input: ReportInput, scope: string): ReportSection | null {
  if (!input.workDays) return null;
  const team = tallyByEmployee(input.workDays, dayKeyOf(input.period.from), dayKeyOf(input.period.to));
  const piece = input.piece ? new Map(input.piece.map((r) => [r.id, r])) : null;
  const name = nameOf(input);
  const rows = [...team.entries()]
    .filter(([, w]) => !w.isEmpty || w.rewashFine !== 0)
    .map(([id, w]) => {
      const p = piece?.get(id);
      const pay = p?.counted ? p.total : null;
      // Nega ishbayi hisobga kirmagani (ega uchun — izohsiz).
      const note = id === input.ownerUid || !piece ? '' : !p ? PIECE_REASON['not-configured'] : p.reason ? PIECE_REASON[p.reason] : '';
      return { id, name: name(id, w.name), w, pay, note };
    })
    .sort((a, b) => {
      const work = (x: WorkTally) => x.washN + x.packN + x.deliverN + x.createN;
      return (b.pay ?? -1e15) - (a.pay ?? -1e15) || work(b.w) - work(a.w) || a.name.localeCompare(b.name, 'uz');
    });
  const totalPay = sum(rows.map((r) => r.pay ?? 0));
  const t = (f: (w: WorkTally) => number) => sum(rows.map((r) => f(r.w)));
  return {
    id: 'xodim',
    title: REPORT_META.xodim.title,
    scope,
    headline: { label: 'Ishbayi (jami)', value: totalPay, kind: 'money' },
    count: `${num(rows.length)} ta xodim ishlagan`,
    groups: [
      {
        title: 'Jamoa',
        items: [
          { label: 'Yuvildi (xizmat)', value: t((w) => w.washN), kind: 'int' },
          { label: 'Qadoqlandi (xizmat)', value: t((w) => w.packN), kind: 'int' },
          { label: 'Yetkazildi (buyurtma)', value: t((w) => w.deliverN), kind: 'int' },
          { label: 'Olib kelindi (buyurtma)', value: t((w) => w.pickupN), kind: 'int' },
          { label: 'Qabul qilindi (buyurtma)', value: t((w) => w.createN), kind: 'int' },
          { label: 'Qayta yuvishga qaytdi', value: t((w) => w.rewashN), kind: 'int' },
          input.piece === null
            ? { label: 'Ishbayi (hisobga kirgan)', value: 'hisoblanmadi', kind: 'text' }
            : { label: 'Ishbayi (hisobga kirgan)', value: totalPay, kind: 'money', strong: true },
        ],
      },
    ],
    tables: [
      {
        id: 'xodimlar',
        title: 'Xodimlar kesimida',
        sheet: 'Xodimlar',
        columns: [
          { header: 'Xodim', kind: 'text', width: 22 },
          { header: 'Yuvdi', kind: 'int', width: 8 },
          { header: 'Yuvish hajmi', kind: 'text', width: 30 },
          { header: 'Qadoqladi', kind: 'int', width: 10 },
          { header: 'Qadoqlash hajmi', kind: 'text', width: 24 },
          { header: 'Yetkazdi', kind: 'int', width: 9 },
          { header: 'Olib keldi', kind: 'int', width: 10 },
          { header: 'Qabul qildi', kind: 'int', width: 11 },
          { header: 'Qayta yuvishga qaytdi', kind: 'int', width: 12 },
          { header: 'Ishbayi', kind: 'money', width: 14 },
          { header: 'Izoh', kind: 'text', width: 26 },
        ],
        rows: rows.map((r) => [
          r.name,
          r.w.washN || null,
          r.w.wash.label(' · '),
          r.w.packN || null,
          r.w.pack.label(' · '),
          r.w.deliverN || null,
          r.w.pickupN || null,
          r.w.createN || null,
          r.w.rewashN || null,
          r.pay,
          r.note,
        ]),
        totals: [
          'Jami',
          t((w) => w.washN),
          null,
          t((w) => w.packN),
          null,
          t((w) => w.deliverN),
          t((w) => w.pickupN),
          t((w) => w.createN),
          t((w) => w.rewashN),
          input.piece === null ? null : totalPay,
          null,
        ],
        empty: 'Bu davrda ish yozilmagan',
      },
    ],
    notes: [
      'Ishbayi — faqat maosh turi belgilangan faol xodimlar (bosh sahifadagi "Ishbayi" bilan bir xil); qayta yuvish jarimasi ayirilgan.',
      ...(input.piece === null ? ['Ishbayi hisoblanmadi — maosh sozlamalari bazada hali ochilmagan.'] : []),
    ],
    wide: true,
  };
}

function kassa(input: ReportInput, scope: string): ReportSection | null {
  const moves = input.moves;
  if (!moves) return null;
  const list = [...moves].sort(byTime((m) => m.at));
  const s = cashSummary(list);
  const inflow = s.inflow.naqd + s.inflow.karta;
  const outflow = s.outflow.naqd + s.outflow.karta;
  const parts = composition(list, { inflow: 50, outflow: 50 });
  const groups: FigureGroup[] = [
    {
      title: 'Davrda',
      items: [
        { label: 'Kassaga kirdi', value: inflow, kind: 'money', strong: true },
        { label: 'Naqd', value: s.inflow.naqd, kind: 'money', indent: true },
        { label: 'Karta', value: s.inflow.karta, kind: 'money', indent: true },
        { label: 'Kassadan chiqdi', value: outflow, kind: 'money', strong: true },
        { label: 'Naqd', value: s.outflow.naqd, kind: 'money', indent: true },
        { label: 'Karta', value: s.outflow.karta, kind: 'money', indent: true },
        { label: 'Sof o\'zgarish', value: inflow - outflow, kind: 'money', strong: true },
        { label: 'Xodimlar mijozdan oldi', value: s.collected.naqd + s.collected.karta, kind: 'money' },
        { label: 'Qo\'ldagi puldan chiqim', value: s.handSpent.naqd + s.handSpent.karta, kind: 'money' },
      ],
    },
  ];
  const tables: ReportTable[] = [
    {
      id: 'tarkib',
      title: 'Kassaga nima kirdi va nimaga chiqdi',
      columns: [
        { header: 'Yo\'nalish', kind: 'text', width: 12 },
        { header: 'Nima', kind: 'text', width: 34 },
        { header: 'Soni', kind: 'int', width: 8 },
        { header: 'Summa', kind: 'money', width: 14 },
      ],
      rows: [
        ...parts.inflow.map((p): ReportCell[] => ['Kirdi', p.label, p.count, p.value]),
        ...parts.outflow.map((p): ReportCell[] => ['Chiqdi', p.label, p.count, -p.value]),
      ],
      totals: ['Sof', null, null, inflow - outflow],
      empty: 'Bu davrda kassaga pul kirmagan va chiqmagan',
    },
  ];
  if (input.kassa) {
    const k = input.kassa;
    groups.push({
      title: `Hozirgi holat (${dateTimeText(input.now)})`,
      items: [
        { label: 'Kassada', value: k.kassa.naqd + k.kassa.karta, kind: 'money', strong: true },
        { label: 'Naqd', value: k.kassa.naqd, kind: 'money', indent: true },
        { label: 'Karta', value: k.kassa.karta, kind: 'money', indent: true },
        { label: 'Xodimlar qo\'lida', value: k.inHands.naqd + k.inHands.karta, kind: 'money' },
      ],
    });
    tables.push({
      id: 'qollar',
      title: 'Xodimlar qo\'lidagi pul (hozir)',
      columns: [
        { header: 'Xodim', kind: 'text', width: 24 },
        { header: 'Naqd', kind: 'money', width: 13 },
        { header: 'Karta', kind: 'money', width: 13 },
        { header: 'Jami', kind: 'money', width: 14 },
      ],
      rows: k.hands.map((h) => [h.employeeId === input.ownerUid ? OWNER_NAME : h.label, h.money.naqd, h.money.karta, h.total]),
      totals: ['Jami', k.inHands.naqd, k.inHands.karta, k.inHands.naqd + k.inHands.karta],
      empty: 'Hamma pul kassada',
    });
  }
  tables.push({
    id: 'jurnal',
    title: 'Kassa jurnali',
    sheet: 'Kassa jurnali',
    columns: [
      { header: 'Sana va vaqt', kind: 'datetime', width: 17 },
      { header: 'Harakat', kind: 'text', width: 34 },
      { header: 'Tafsilot', kind: 'text', width: 24 },
      { header: 'Xodim', kind: 'text', width: 16 },
      { header: 'Kim yozdi', kind: 'text', width: 16 },
      { header: 'Kassaga', kind: 'money', width: 13 },
      { header: 'Xodim qo\'liga', kind: 'money', width: 13 },
    ],
    rows: list.map((m) => [m.at, moveTitle(m), moveSub(m), m.employeeName, m.byName, kassaDelta(m) || null, handDelta(m) || null]),
    totals: ['Jami', `${num(list.length)} ta harakat`, null, null, null, sum(list.map(kassaDelta)), sum(list.map(handDelta))],
    empty: 'Bu davrda kassa harakati yo\'q',
  });
  return {
    id: 'kassa',
    title: REPORT_META.kassa.title,
    scope,
    headline: { label: 'Sof o\'zgarish', value: inflow - outflow, kind: 'money' },
    count: `${num(list.length)} ta harakat`,
    groups,
    tables,
    notes: ['"Kassaga" ustuni — kassa qoldig\'iga ta\'siri, "Xodim qo\'liga" — xodim topshirishi kerak bo\'lgan pulga ta\'siri (musbat — ko\'paydi, manfiy — kamaydi).'],
    wide: true,
  };
}

function maosh(input: ReportInput): ReportSection | null {
  const p = input.payroll;
  if (!p) return null;
  const ym = parseMonthKey(p.month);
  const monthName = ym ? monthLabel(ym.y, ym.m) : p.month;
  const dept = new Map<string, string>();
  for (const d of payrollDepartments(p.rows, p.employees)) for (const r of d.rows) dept.set(r.employeeId, d.title);
  const names = new Map(p.rows.map((r) => [r.employeeId, r.name]));
  const name = nameOf(input);
  const who = (id: string) => names.get(id) || name(id);

  const rows = p.rows;
  let due = 0;
  let over = 0;
  for (const r of rows) {
    const st = payStatus(r);
    if (st === 'due') due += r.remaining;
    if (st === 'over') over += -r.remaining;
  }
  const target = rows.filter((r) => r.configured && p.employees.find((e) => e.id === r.employeeId)?.active !== false);
  const closed = target.filter((r) => r.closed).length;
  const t = (f: (r: MonthPayroll) => number) => sum(rows.map(f));
  const accrued = t((r) => r.accrued);
  const payments = [...p.payments].sort(byTime((x) => x.at));
  const adjustments = [...p.adjustments].sort(byTime((x) => x.at));

  const notes = ['Qoldiq — faqat qoldig\'i bor xodimlar yig\'indisi; ortiqcha berilgan pul alohida ko\'rsatilgan (birining ortiqchasi boshqasining qoldig\'ini yopmaydi).'];
  if (!isPayrollMonth(p.month)) notes.push('Maosh hisobi 2026-yil dekabrdan boshlangan — bu oyda bonus, jarima va oyni yopish yo\'q.');
  if (p.month === monthKeyOf(input.now)) notes.push('Oy hali tugamagan — raqamlar bugungacha.');
  if (p.extrasOff) notes.push('Bonus, jarima va oy yopilishi o\'qilmadi — baza qoidalari hali joylanmagan (ilovadagidek bo\'sh deb olindi).');
  // Bosh sahifa va «Xodimlar ishi» ishbayidan qayta yuvish jarimasini ayirib
  // ko'rsatadi, maosh esa uni «Jarimalar»ga yozadi — o'quvchi farqni bilsin.
  const rewashFine = t((r) => r.rewashFine);
  if (rewashFine !== 0) {
    notes.push(
      `Bu yerda ishbayi qayta yuvish jarimasidan oldin; jarima (${num(rewashFine)} so'm) «Jarimalar» qatorida. Umumiy hisobot va «Xodimlar ishi» bo'limida ishbayi shu jarima ayirilgan holda ko'rsatiladi.`,
    );
  }

  return {
    id: 'maosh',
    title: REPORT_META.maosh.title,
    scope: `${monthName} — oy hisobi`,
    headline: { label: 'Hisoblangan', value: accrued, kind: 'money' },
    count: `${num(rows.length)} ta xodim`,
    groups: [
      {
        title: 'Oy hisobi',
        items: [
          { label: 'Qat\'iy oyliklar', value: t((r) => r.fixed), kind: 'money' },
          { label: 'Ishbayi (qayta yuvish jarimasidan oldin)', value: t((r) => r.piece), kind: 'money' },
          { label: 'Bonus va mukofotlar', value: t((r) => r.bonus + r.reward), kind: 'money' },
          { label: 'Jarimalar (qayta yuvish jarimasi bilan)', value: -t((r) => r.fine + r.rewashFine), kind: 'money' },
          { label: 'Jami hisoblangan', value: accrued, kind: 'money', strong: true },
        ],
      },
      {
        title: 'To\'lovlar',
        items: [
          { label: 'Berilgan', value: t((r) => r.paid), kind: 'money', strong: true },
          { label: 'Avans', value: t((r) => r.advances), kind: 'money', indent: true },
          { label: 'Oylik', value: t((r) => r.salaryPaid), kind: 'money', indent: true },
          { label: 'Qoldiq (beriladi)', value: due, kind: 'money', strong: true },
          { label: 'Ortiqcha berilgan', value: over, kind: 'money' },
          { label: 'Oy yopildi', value: `${closed} / ${target.length}`, kind: 'text' },
        ],
      },
    ],
    tables: [
      {
        id: 'maosh',
        title: 'Xodimlar hisobi',
        sheet: 'Maosh',
        columns: [
          { header: 'Xodim', kind: 'text', width: 22 },
          { header: 'Bo\'lim', kind: 'text', width: 15 },
          { header: 'Maosh turi', kind: 'text', width: 24 },
          { header: 'Qat\'iy', kind: 'money', width: 12 },
          { header: 'Ishbayi', kind: 'money', width: 12 },
          { header: 'Bonus va mukofot', kind: 'money', width: 12 },
          { header: 'Jarimalar', kind: 'money', width: 11 },
          { header: 'Hisoblangan', kind: 'money', width: 13 },
          { header: 'Avans', kind: 'money', width: 12 },
          { header: 'Oylik', kind: 'money', width: 12 },
          { header: 'Qoldiq', kind: 'money', width: 13 },
          { header: 'Holat', kind: 'text', width: 16 },
        ],
        rows: rows.map((r) => [
          r.name,
          dept.get(r.employeeId) ?? '',
          payLabel(r.pay ?? undefined, (n) => `${num(n)} so'm`),
          r.fixed || null,
          r.piece || null,
          r.bonus + r.reward || null,
          r.fine + r.rewashFine ? -(r.fine + r.rewashFine) : null,
          r.accrued,
          r.advances || null,
          r.salaryPaid || null,
          Math.round(r.remaining),
          PAY_STATUS_LABEL[payStatus(r)],
        ]),
        totals: [
          'Jami',
          null,
          null,
          t((r) => r.fixed),
          t((r) => r.piece),
          t((r) => r.bonus + r.reward),
          -t((r) => r.fine + r.rewashFine),
          accrued,
          t((r) => r.advances),
          t((r) => r.salaryPaid),
          t((r) => Math.round(r.remaining)),
          null,
        ],
        empty: 'Bu oyda maosh hisobi yo\'q',
      },
      {
        id: 'maosh-tolovlar',
        title: 'To\'lovlar (avans va oylik)',
        sheet: 'Maosh to\'lovlari',
        columns: [
          { header: 'Sana va vaqt', kind: 'datetime', width: 17 },
          { header: 'Xodim', kind: 'text', width: 22 },
          { header: 'Turi', kind: 'text', width: 9 },
          { header: 'Usul', kind: 'text', width: 10 },
          { header: 'Kim berdi', kind: 'text', width: 16 },
          { header: 'Izoh', kind: 'text', width: 26 },
          { header: 'Summa', kind: 'money', width: 14 },
        ],
        rows: payments.map((x) => [
          x.at,
          who(x.employeeId),
          SALARY_KIND_LABEL[x.kind],
          x.method === null ? 'Kassasiz' : x.method === 'karta' ? 'Karta' : 'Naqd',
          x.byName,
          x.note,
          x.amount,
        ]),
        totals: ['Jami', `${num(payments.length)} ta to'lov`, null, null, null, null, sum(payments.map((x) => x.amount))],
        empty: 'Bu oy hisobidan hali to\'lov yo\'q',
      },
      {
        id: 'maosh-tuzatish',
        title: 'Bonus, mukofot va jarimalar',
        sheet: 'Bonus va jarimalar',
        columns: [
          { header: 'Sana va vaqt', kind: 'datetime', width: 17 },
          { header: 'Xodim', kind: 'text', width: 22 },
          { header: 'Turi', kind: 'text', width: 10 },
          { header: 'Sabab', kind: 'text', width: 30 },
          { header: 'Kim yozdi', kind: 'text', width: 16 },
          { header: 'Summa', kind: 'money', width: 14 },
        ],
        rows: adjustments.map((a) => [a.at, who(a.employeeId), ADJUSTMENT_META[a.kind].label, a.note, a.byName, ADJUSTMENT_META[a.kind].sign * a.amount]),
        totals: ['Jami', `${num(adjustments.length)} ta`, null, null, null, sum(adjustments.map((a) => ADJUSTMENT_META[a.kind].sign * a.amount))],
        empty: 'Bu oyda bonus, mukofot yoki jarima yo\'q',
      },
    ],
    notes,
    wide: true,
  };
}

function qarz(input: ReportInput): ReportSection | null {
  const d = input.debts;
  if (!d) return null;
  const today = dayStartOf(input.now);
  const days = (o: Order) => (o.deliveredAt ? Math.max(0, Math.round((today - dayStartOf(o.deliveredAt)) / DAY)) : null);
  return {
    id: 'qarz',
    title: REPORT_META.qarz.title,
    scope: `Hozirgi holat (${dateTimeText(input.now)})`,
    headline: { label: 'Jami qarz', value: d.total, kind: 'money' },
    count: `${num(d.orders.length)} ta buyurtma`,
    groups: [
      {
        title: 'Qarzlar',
        items: [
          { label: 'Qarzdor buyurtmalar', value: d.orders.length, kind: 'int' },
          { label: 'Jami qarz', value: d.total, kind: 'money', strong: true },
        ],
      },
    ],
    tables: [
      {
        id: 'qarzdorlar',
        title: 'Qarzdor mijozlar',
        sheet: 'Qarzdorlar',
        columns: [
          { header: '№', kind: 'id', width: 8 },
          { header: 'Mijoz', kind: 'text', width: 22 },
          { header: 'Telefon', kind: 'text', width: 17 },
          { header: 'Manzil', kind: 'text', width: 24 },
          { header: 'Topshirilgan', kind: 'date', width: 12 },
          { header: 'Necha kun', kind: 'int', width: 10 },
          { header: 'Yakuniy narx', kind: 'money', width: 13 },
          { header: 'Qarz', kind: 'money', width: 13 },
        ],
        rows: d.orders.map((o) => [o.id, o.customerName, formatPhone(o.customerPhone), o.address, o.deliveredAt ?? null, days(o), finalPrice(o), o.debtAmount]),
        totals: ['Jami', `${num(d.orders.length)} ta`, null, null, null, null, sum(d.orders.map(finalPrice)), d.total],
        empty: 'Qarzdor mijoz yo\'q',
      },
    ],
    notes: [],
    wide: true,
  };
}

/** Bitta bo'lim; ma'lumot hali yo'q bo'lsa — `null`. */
export function buildSection(id: ReportId, input: ReportInput): ReportSection | null {
  const scope = periodText(input.period);
  switch (id) {
    case 'umumiy':
      return umumiy(input, scope);
    case 'tushum':
      return tushum(input, scope);
    case 'chiqim':
      return chiqim(input, scope);
    case 'buyurtma':
      return buyurtma(input, scope);
    case 'xizmat':
      return xizmat(input, scope);
    case 'xodim':
      return xodim(input, scope);
    case 'kassa':
      return kassa(input, scope);
    case 'maosh':
      return maosh(input);
    case 'qarz':
      return qarz(input);
  }
}

/**
 * Hujjat: tanlangan bo'limlar (tayyorlari) — bitta bo'lim bo'lsa sarlavha
 * va davr o'sha bo'limniki. [notes] — kiritilmagan bo'limlar sababi.
 */
export function buildReport(ids: readonly ReportId[], input: ReportInput, notes: string[] = []): ReportDoc {
  const sections = ids.map((id) => buildSection(id, input)).filter((s): s is ReportSection => s !== null);
  return assembleReport(sections, input, notes, ids.length);
}

/** Tayyor bo'limlardan hujjat. [asked] — nechta bo'lim so'ralgan (1 ta bo'lsa — hujjat o'sha bo'lim nomida). */
export function assembleReport(
  sections: ReportSection[],
  input: Pick<ReportInput, 'business' | 'period' | 'now'>,
  notes: string[] = [],
  asked = sections.length,
): ReportDoc {
  const single = asked === 1 && sections.length === 1 ? sections[0]! : null;
  return {
    title: single ? single.title : 'To\'liq hisobot',
    business: input.business,
    period: single ? single.scope : periodText(input.period),
    generatedAt: input.now,
    sections,
    notes,
  };
}

/** Oy hisobi qaysi oy: davr oy bo'lsa — o'sha; aks holda davrning oxirgi kuni oyi. */
export function payrollMonthOf(p: Period): string {
  return monthKeyOf(p.kind === 'month' ? p.from : p.to);
}

