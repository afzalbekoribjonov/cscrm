/**
 * Maosh — ilovadagi maosh hisobining AYNAN nusxasi:
 *
 *  * `app/lib/models/payroll.dart` — to'lov, bonus/jarima, yopilgan oy,
 *    `MonthPayroll`;
 *  * `app/lib/utils/payroll_math.dart` — oylik ro'yxat (`monthPayroll`)
 *    va bugungi reyting (`todayRanking`);
 *  * `app/lib/screens/payroll/payroll_widgets.dart` — bo'limlar;
 *  * `app/lib/services/payroll_service.dart` — bazaga yozuvlar.
 *
 * Hisob qoidalari O'ZGARMAYDI — ular xodimlarning puliga to'g'ridan-to'g'ri
 * ta'sir qiladi (foydalanuvchi qarori):
 *
 *   Qat'iy oylik + Ishbayi + Bonus + Mukofot − Jarima − Qayta yuvish jarimasi = Jami hisoblangan
 *   Jami hisoblangan − Avans − Berilgan oylik                                = Qoldiq
 */
import { type Actor, CashBatch, increment, type NewKey, SERVER_TIME, type Updates } from './cash';
import {
  activePieces,
  asMap,
  type Employee,
  fixedMonthly,
  num,
  type PayMethod,
  type PieceKind,
  PIECE_KINDS,
  type Section,
  type StaffPay,
} from './model';
import { SECTION_META } from './staff';
import { WorkTally } from './tally';

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const pad = (n: number) => String(n).padStart(2, '0');

/* ------------------------------------------------------------------ */
/* Oy                                                                  */
/* ------------------------------------------------------------------ */

/**
 * Maosh hisobi shu oydan boshlanadi (foydalanuvchi qarori, 2026-12-09):
 * bonus, jarima, oyni yopish faqat shundan keyingi oylarda.
 */
export const PAYROLL_EPOCH = '2026-12';

/** "2026-12" → `{ y: 2026, m: 12 }`; noto'g'ri bo'lsa `null`. */
export function parseMonthKey(key: string | null | undefined): { y: number; m: number } | null {
  const match = /^(\d{4})-(\d{2})$/.exec(key ?? '');
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  return m >= 1 && m <= 12 && y >= 2000 ? { y, m } : null;
}

export function monthKeyFrom(y: number, m: number): string {
  const total = y * 12 + (m - 1);
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

/** Oy kalitini `n` oyga suradi: ("2026-01", −1) → "2025-12". */
export function shiftMonth(key: string, n: number): string {
  const p = parseMonthKey(key);
  return p ? monthKeyFrom(p.y, p.m + n) : key;
}

/** Oy maosh hisobiga kiradimi (epoxadan oldingi emas) — ilovadagi `isPayrollMonth`. */
export function isPayrollMonth(key: string): boolean {
  return key >= PAYROLL_EPOCH;
}

/* ------------------------------------------------------------------ */
/* To'lovlar: avans va oylik                                           */
/* ------------------------------------------------------------------ */

export type PaymentKind = 'advance' | 'salary';
export const PAYMENT_KIND_LABEL: Record<PaymentKind, string> = { advance: 'Avans', salary: 'Oylik' };

export interface PayrollPayment {
  id: string;
  employeeId: string;
  amount: number;
  kind: PaymentKind;
  /** Qaysi oy hisobidan: "2026-12". */
  month: string;
  at: number;
  note: string;
  byName: string;
  /**
   * Kassadan qaysi usulda berildi. Kassa joriy etilishidan oldingi
   * to'lovlarda yo'q — o'chirilganda kassaga hech narsa qaytmaydi.
   */
  method: string | null;
}

/** Ilovadagi `PayrollPayment.fromMap` (noma'lum tur — avans). */
export function parsePayment(id: string, raw: unknown): PayrollPayment | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = asMap(raw);
  return {
    id,
    employeeId: str(m.employeeId),
    amount: num(m.amount),
    kind: m.kind === 'salary' ? 'salary' : 'advance',
    month: str(m.month),
    at: Math.trunc(num(m.at)),
    note: str(m.note),
    byName: str(m.byName),
    method: typeof m.method === 'string' ? m.method : null,
  };
}

/** Yangisi tepada (ilovadagi `streamPayments`). */
export function parsePayments(raw: unknown): PayrollPayment[] {
  const out: PayrollPayment[] = [];
  for (const [id, v] of Object.entries(asMap(raw))) {
    const p = parsePayment(id, v);
    if (p) out.push(p);
  }
  return out.sort((a, b) => b.at - a.at);
}

/** Ilovadagi `PayMethod.fromKey`: "karta" bo'lmasa — naqd. */
export function methodOf(key: string | null): PayMethod {
  return key === 'karta' ? 'karta' : 'naqd';
}

/* ------------------------------------------------------------------ */
/* Bonus, mukofot, jarima                                              */
/* ------------------------------------------------------------------ */

export type AdjustmentKind = 'bonus' | 'reward' | 'fine';
export const ADJUSTMENT_KINDS: readonly AdjustmentKind[] = ['bonus', 'reward', 'fine'];

/** Oylikka ta'siri: +1 qo'shiladi, −1 ayiriladi. Pul harakati EMAS — kassaga tegmaydi. */
export const ADJUSTMENT_META: Record<AdjustmentKind, { label: string; sign: 1 | -1; hint: string }> = {
  bonus: { label: 'Bonus', sign: 1, hint: 'Hisoblangan maoshga qo\'shiladi' },
  reward: { label: 'Mukofot', sign: 1, hint: 'Hisoblangan maoshga qo\'shiladi' },
  fine: { label: 'Jarima', sign: -1, hint: 'Hisoblangan maoshdan ayiriladi' },
};

export interface PayrollAdjustment {
  id: string;
  employeeId: string;
  amount: number;
  kind: AdjustmentKind;
  month: string;
  at: number;
  note: string;
  byName: string;
}

const isAdjustmentKind = (v: unknown): v is AdjustmentKind => typeof v === 'string' && (ADJUSTMENT_KINDS as readonly string[]).includes(v);

/** Noma'lum tur — tashlanadi (ilovadagi `PayrollAdjustment.fromMap`). */
export function parseAdjustment(id: string, raw: unknown): PayrollAdjustment | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = asMap(raw);
  if (!isAdjustmentKind(m.kind)) return null;
  return {
    id,
    employeeId: str(m.employeeId),
    amount: num(m.amount),
    kind: m.kind,
    month: str(m.month),
    at: Math.trunc(num(m.at)),
    note: str(m.note),
    byName: str(m.byName),
  };
}

export function parseAdjustments(raw: unknown): PayrollAdjustment[] {
  const out: PayrollAdjustment[] = [];
  for (const [id, v] of Object.entries(asMap(raw))) {
    const a = parseAdjustment(id, v);
    if (a) out.push(a);
  }
  return out.sort((a, b) => b.at - a.at);
}

/* ------------------------------------------------------------------ */
/* Yopilgan oylar                                                      */
/* ------------------------------------------------------------------ */

/** Yopilgan paytdagi hisob (muzlatilgan). */
export interface MonthClose {
  at: number;
  accrued: number;
  paid: number;
  byName: string;
}

/** `at` bo'lmasa — yopilmagan (ilovadagi `MonthClose.fromMap`). */
export function parseClose(raw: unknown): MonthClose | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = asMap(raw);
  if (typeof m.at !== 'number' || !Number.isFinite(m.at)) return null;
  return { at: Math.trunc(m.at), accrued: num(m.accrued), paid: num(m.paid), byName: str(m.byName) };
}

/** Oy → xodim → yopilgan hisob. */
export type Closes = Map<string, Map<string, MonthClose>>;

export function parseCloses(raw: unknown): Closes {
  const out: Closes = new Map();
  for (const [month, staff] of Object.entries(asMap(raw))) {
    const byEmployee = new Map<string, MonthClose>();
    for (const [id, v] of Object.entries(asMap(staff))) {
      const c = parseClose(v);
      if (c) byEmployee.set(id, c);
    }
    if (byEmployee.size > 0) out.set(month, byEmployee);
  }
  return out;
}

/**
 * Oylar kalendarida yashil: maoshi sozlangan FAOL xodimlarning HAMMASI
 * uchun yopilgan oylar (ilovadagi `PayrollScreen._greenMonths`).
 */
export function closedMonths(closes: Closes, employees: readonly Employee[], staff: ReadonlyMap<string, StaffPay>): Set<string> {
  const ids = employees.filter((e) => e.active && staff.has(e.id)).map((e) => e.id);
  const out = new Set<string>();
  if (ids.length === 0) return out;
  for (const [month, byEmployee] of closes) if (ids.every((id) => byEmployee.has(id))) out.add(month);
  return out;
}

/** Bitta xodimning yopilgan oylari (uning kalendari). */
export function employeeClosedMonths(closes: Closes, employeeId: string): Set<string> {
  const out = new Set<string>();
  for (const [month, byEmployee] of closes) if (byEmployee.has(employeeId)) out.add(month);
  return out;
}

/* ------------------------------------------------------------------ */
/* Ishbayi narxlari                                                    */
/* ------------------------------------------------------------------ */

/** Ulush foizining yuqori chegarasi (ilovadagi `PayrollRates.maxPercent`). */
export const MAX_PERCENT = 50;

export interface PayrollRates {
  /** Narxi kiritilgan xizmatlar soni. */
  products: number;
  courierPct: number;
  pickupPct: number;
  dispatcherMode: 'percent' | 'fixed';
  dispatcherValue: number;
}

const RATE_FIELDS = ['wash', 'pack', 'washSmall', 'washLarge', 'packSmall', 'packLarge'] as const;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Ilovadagi `PayrollRates.fromMap` (bo'sh narx — hisobga olinmaydi). */
export function parseRates(raw: unknown): PayrollRates {
  const m = asMap(raw);
  let products = 0;
  for (const v of Object.values(asMap(m.products))) {
    if (!v || typeof v !== 'object') continue;
    const r = asMap(v);
    if (RATE_FIELDS.some((f) => num(r[f]) !== 0) || r.noPack === true) products++;
  }
  return {
    products,
    courierPct: clamp(num(m.courierPct), 0, MAX_PERCENT),
    pickupPct: clamp(num(m.pickupPct), 0, MAX_PERCENT),
    dispatcherMode: m.dispatcherMode === 'fixed' ? 'fixed' : 'percent',
    dispatcherValue: clamp(num(m.dispatcherValue), 0, 1e9),
  };
}

/** Narxlar kiritilganmi (ilovadagi `isConfigured`). */
export function ratesConfigured(r: PayrollRates): boolean {
  return r.products > 0 || r.courierPct > 0 || r.pickupPct > 0 || r.dispatcherValue > 0;
}

/* ------------------------------------------------------------------ */
/* Xodimning oylik hisobi                                              */
/* ------------------------------------------------------------------ */

/** Ilovadagi `Employee.fullName` — bo'sh bo'lishi mumkin (ko'rsatishda "Xodim"). */
export function rawName(e: Pick<Employee, 'firstName' | 'lastName'>): string {
  return `${e.firstName} ${e.lastName}`.trim();
}

const sumOf = <T>(list: readonly T[], value: (x: T) => number) => list.reduce((s, x) => s + value(x), 0);

/** Xodimning bir oylik hisob-kitobi (ilovadagi `MonthPayroll`). */
export class MonthPayroll {
  constructor(
    readonly employeeId: string,
    readonly name: string,
    readonly pay: StaffPay | null,
    readonly work: WorkTally,
    readonly payments: readonly PayrollPayment[],
    readonly adjustments: readonly PayrollAdjustment[] = [],
    /** Oy yopilgan bo'lsa — yopilgan paytdagi hisob. */
    readonly close: MonthClose | null = null,
  ) {}

  get configured(): boolean {
    return this.pay !== null;
  }

  get closed(): boolean {
    return this.close !== null;
  }

  get fixed(): number {
    return this.pay ? fixedMonthly(this.pay) : 0;
  }

  get piece(): number {
    return this.pay ? this.work.piecePay(activePieces(this.pay)) : 0;
  }

  private adj(kind: AdjustmentKind): number {
    return sumOf(
      this.adjustments.filter((a) => a.kind === kind),
      (a) => a.amount,
    );
  }

  get bonus(): number {
    return this.adj('bonus');
  }

  get reward(): number {
    return this.adj('reward');
  }

  get fine(): number {
    return this.adj('fine');
  }

  /** Qat'iy + ishbayi (bonus va jarimasiz). */
  get earned(): number {
    return this.fixed + this.piece;
  }

  /** Qayta yuvish jarimalari (ish hisobidan, avtomatik yozilgan). */
  get rewashFine(): number {
    return this.work.rewashFine;
  }

  /** Jami hisoblangan. */
  get accrued(): number {
    return this.earned + this.bonus + this.reward - this.fine - this.rewashFine;
  }

  get paid(): number {
    return sumOf(this.payments, (p) => p.amount);
  }

  get advances(): number {
    return sumOf(
      this.payments.filter((p) => p.kind === 'advance'),
      (p) => p.amount,
    );
  }

  get salaryPaid(): number {
    return sumOf(
      this.payments.filter((p) => p.kind === 'salary'),
      (p) => p.amount,
    );
  }

  get remaining(): number {
    return this.accrued - this.paid;
  }
}

/** Dart `String.compareTo` — kod birliklari bo'yicha (ilovadagi tartib bilan bir xil). */
const compareText = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/**
 * Oy bo'yicha har bir xodimning hisobi (ilovadagi `monthPayroll`).
 *
 * Ro'yxatda: barcha FAOL xodimlar + bloklangan bo'lsa ham shu oyda ishi,
 * to'lovi yoki bonus/jarimasi bor xodimlar (hisob yo'qolmasin).
 * O'chirilgan xodim — ro'yxatda yo'q. Tartib: ko'p hisoblangan tepada.
 */
export function monthPayroll(input: {
  employees: readonly Employee[];
  staff: ReadonlyMap<string, StaffPay>;
  work: ReadonlyMap<string, WorkTally>;
  payments: readonly PayrollPayment[];
  adjustments?: readonly PayrollAdjustment[];
  closes?: ReadonlyMap<string, MonthClose>;
}): MonthPayroll[] {
  const adjustments = input.adjustments ?? [];
  const byId = new Map(input.employees.map((e) => [e.id, e]));
  const ids = new Set<string>();
  for (const e of input.employees) if (e.active) ids.add(e.id);
  for (const [id, w] of input.work) if (byId.has(id) && !w.isEmpty) ids.add(id);
  for (const p of input.payments) if (byId.has(p.employeeId)) ids.add(p.employeeId);
  for (const a of adjustments) if (byId.has(a.employeeId)) ids.add(a.employeeId);

  const rows = [...ids].map((id) => {
    const e = byId.get(id);
    return new MonthPayroll(
      id,
      e ? rawName(e) : (input.work.get(id)?.name ?? ''),
      input.staff.get(id) ?? null,
      input.work.get(id) ?? new WorkTally(),
      input.payments.filter((p) => p.employeeId === id),
      adjustments.filter((a) => a.employeeId === id),
      input.closes?.get(id) ?? null,
    );
  });
  return rows.sort((a, b) => b.accrued - a.accrued || compareText(a.name.toLowerCase(), b.name.toLowerCase()));
}

/** Oy jami (ilovadagi xulosa kartasi + tarkib). */
export interface PayrollTotals {
  fixed: number;
  piece: number;
  bonus: number;
  reward: number;
  fine: number;
  rewashFine: number;
  accrued: number;
  advances: number;
  salaryPaid: number;
  paid: number;
  /** Musbat — beriladi; manfiy — ortiqcha berilgan. */
  remaining: number;
}

export function payrollTotals(rows: readonly MonthPayroll[]): PayrollTotals {
  const t: PayrollTotals = { fixed: 0, piece: 0, bonus: 0, reward: 0, fine: 0, rewashFine: 0, accrued: 0, advances: 0, salaryPaid: 0, paid: 0, remaining: 0 };
  for (const r of rows) {
    t.fixed += r.fixed;
    t.piece += r.piece;
    t.bonus += r.bonus;
    t.reward += r.reward;
    t.fine += r.fine;
    t.rewashFine += r.rewashFine;
    t.accrued += r.accrued;
    t.advances += r.advances;
    t.salaryPaid += r.salaryPaid;
    t.paid += r.paid;
  }
  t.remaining = t.accrued - t.paid;
  return t;
}

/* ------------------------------------------------------------------ */
/* Holat va bo'limlar                                                  */
/* ------------------------------------------------------------------ */

/** Ro'yxatdagi holat (filtr uchun). Yarim so'mdan kichik farq — hisob tugagan. */
export type PayStatus = 'closed' | 'due' | 'over' | 'settled' | 'unset';

/** Holat nomi — ro'yxatda, hisobotda va Excelda bir xil. */
export const PAY_STATUS_LABEL: Record<PayStatus, string> = {
  closed: 'Oy yopilgan',
  due: 'Beriladi',
  over: 'Ortiqcha berilgan',
  settled: 'To\'liq berilgan',
  unset: 'Sozlanmagan',
};

export function payStatus(r: MonthPayroll): PayStatus {
  if (r.closed) return 'closed';
  if (!r.configured) return 'unset';
  if (r.remaining >= 0.5) return 'due';
  if (r.remaining <= -0.5) return 'over';
  return 'settled';
}

/** Ish turi → bo'lim. */
const PIECE_SECTION: Record<PieceKind, Section> = { wash: 'yuvish', pack: 'qadoqlash', courier: 'yetgazma', dispatch: 'yangi' };

/** Maosh sozlanmagan xodim uchun — vakolatlar bo'yicha ("Yangi" eng oxirida). */
const SECTION_FALLBACK: readonly Section[] = ['yuvish', 'qadoqlash', 'yetgazma', 'ombor', 'yangi'];

/** Bo'limlar tartibi. */
export const DEPARTMENT_ORDER: readonly Section[] = ['yangi', 'yuvish', 'qadoqlash', 'yetgazma', 'ombor'];

export type DepartmentKey = Section | 'other';

export const DEPARTMENT_LABEL: Record<DepartmentKey, string> = {
  yangi: 'Dispetcherlar',
  yuvish: 'Yuvuvchilar',
  qadoqlash: 'Qadoqlovchilar',
  yetgazma: 'Dastavchiklar',
  ombor: 'Omborxona',
  other: 'Boshqalar',
};

/** Ish turining shu oydagi ishbayisi. */
export function kindPay(w: WorkTally, kind: PieceKind): number {
  switch (kind) {
    case 'wash':
      return w.washNet;
    case 'pack':
      return w.packPay;
    case 'courier':
      return w.courierPay;
    case 'dispatch':
      return w.dispatcherPay;
  }
}

/**
 * Xodimning asosiy bo'limi (ilovadagi `_primarySection`):
 *  1. shu oy qaysi ishidan ko'proq ishlab topgan bo'lsa — o'sha;
 *  2. hali ishlamagan bo'lsa — maoshida yoqilgan ish turi;
 *  3. maosh sozlanmagan bo'lsa — vakolatlari.
 */
export function primarySection(r: MonthPayroll, sections: ReadonlySet<Section>): Section | null {
  const kinds = r.pay ? activePieces(r.pay) : new Set<PieceKind>();
  let best: PieceKind | null = null;
  for (const k of PIECE_KINDS) {
    const v = kindPay(r.work, k);
    if (!kinds.has(k) || v <= 0) continue;
    if (best === null || v > kindPay(r.work, best)) best = k;
  }
  if (best !== null) return PIECE_SECTION[best];
  for (const k of PIECE_KINDS) if (kinds.has(k)) return PIECE_SECTION[k];
  for (const s of SECTION_FALLBACK) if (sections.has(s)) return s;
  return null;
}

export interface PayrollDepartment {
  key: DepartmentKey;
  title: string;
  rows: MonthPayroll[];
  /** Xodim → uning BOSHQA bo'limlari (qisqa nom). */
  roles: Map<string, string[]>;
}

/** Oylik hisoblarni xodimlarning asosiy bo'limi bo'yicha guruhlaydi (ilovadagi `payrollDepartments`). */
export function payrollDepartments(rows: readonly MonthPayroll[], employees: readonly Employee[]): PayrollDepartment[] {
  const byId = new Map(employees.map((e) => [e.id, e]));
  const grouped = new Map<DepartmentKey, MonthPayroll[]>();
  const roles = new Map<DepartmentKey, Map<string, string[]>>();
  for (const r of rows) {
    const sections = byId.get(r.employeeId)?.sections ?? new Set<Section>();
    const primary = primarySection(r, sections);
    const key: DepartmentKey = primary ?? 'other';
    let list = grouped.get(key);
    if (!list) grouped.set(key, (list = []));
    list.push(r);
    const others = DEPARTMENT_ORDER.filter((s) => s !== primary && sections.has(s)).map((s) => SECTION_META[s].short);
    if (others.length > 0) {
      let m = roles.get(key);
      if (!m) roles.set(key, (m = new Map()));
      m.set(r.employeeId, others);
    }
  }
  return ([...DEPARTMENT_ORDER, 'other'] as DepartmentKey[])
    .filter((k) => grouped.has(k))
    .map((k) => ({ key: k, title: DEPARTMENT_LABEL[k], rows: grouped.get(k)!, roles: roles.get(k) ?? new Map() }));
}

/** Ro'yxatda ko'rsatiladigan summa: sozlangan — hisoblangan; sozlanmagan — barcha ish turlari (taxminiy). */
export function listAmount(r: MonthPayroll): number {
  return r.configured ? r.accrued : r.work.allPiecePay;
}

/* ------------------------------------------------------------------ */
/* Bugun                                                               */
/* ------------------------------------------------------------------ */

export interface TodayRow {
  id: string;
  name: string;
  work: WorkTally;
  earned: number;
}

/**
 * Bugungi ishbayi bo'yicha reyting (ilovadagi `todayRanking`): eng ko'p
 * ishlagan birinchi. Maoshi sozlanmagan xodimda — barcha ish turlari.
 */
export function todayRanking(
  today: ReadonlyMap<string, WorkTally>,
  employees: readonly Employee[],
  staff: ReadonlyMap<string, StaffPay> | null,
): TodayRow[] {
  const byId = new Map(employees.map((e) => [e.id, e]));
  const out: TodayRow[] = [];
  for (const [id, w] of today) {
    const e = byId.get(id);
    if (!e || w.isEmpty) continue;
    const pay = staff?.get(id);
    out.push({ id, name: rawName(e), work: w, earned: pay ? w.piecePay(activePieces(pay)) : w.allPiecePay });
  }
  const jobs = (w: WorkTally) => w.washN + w.packN + w.deliverN + w.createN;
  return out.sort((a, b) => b.earned - a.earned || jobs(b.work) - jobs(a.work));
}

/* ------------------------------------------------------------------ */
/* Hisob qatorlari (xodim sahifasi)                                    */
/* ------------------------------------------------------------------ */

export interface AccountLine {
  key: string;
  label: string;
  detail?: string;
  /** Hisobga ta'siri (ayiriladigani — manfiy). */
  value: number;
}

/**
 * "Oylik hisob" qatorlari. Ilovadagi kartadan farqi bitta: olib kelish
 * ulushi alohida qator (ilovada "Yetkazish" faqat topshirish ulushini
 * ko'rsatadi) — shunda qatorlar yig'indisi DOIM "Jami hisoblangan"ga teng.
 * Hisobning o'zi o'zgarmaydi.
 */
export function accountLines(r: MonthPayroll, formatSom: (n: number) => string): AccountLine[] {
  const lines: AccountLine[] = [];
  const pay = r.pay;
  const w = r.work;
  if (pay) {
    const kinds = activePieces(pay);
    if (pay.type !== 'piece') lines.push({ key: 'fixed', label: 'Qat\'iy oylik', value: fixedMonthly(pay) });
    if (kinds.has('wash')) {
      lines.push({ key: 'wash', label: 'Yuvish', detail: w.washN > 0 ? w.wash.label(' · ', `${w.washN} ta xizmat`) : 'Ish yo\'q', value: w.washPay });
      if (w.rewashN > 0 || w.rewashPay !== 0) {
        lines.push({ key: 'rewash', label: 'Qayta yuvish ushlanmasi', detail: `${w.rewashN} ta xizmat qaytdi`, value: -w.rewashPay });
      }
    }
    if (kinds.has('pack')) {
      lines.push({ key: 'pack', label: 'Qadoqlash', detail: w.packN > 0 ? w.pack.label(' · ', `${w.packN} ta xizmat`) : 'Ish yo\'q', value: w.packPay });
    }
    if (kinds.has('courier')) {
      lines.push({
        key: 'deliver',
        label: 'Yetkazish',
        detail: w.deliverN > 0 ? `${w.deliverN} marta · ${formatSom(w.deliverSum)}` : 'Ish yo\'q',
        value: w.deliverPay,
      });
      if (w.pickupN > 0 || w.pickupPay !== 0) {
        lines.push({ key: 'pickup', label: 'Olib kelish', detail: `${w.pickupN} ta buyurtma`, value: w.pickupPay });
      }
    }
    if (kinds.has('dispatch')) {
      lines.push({
        key: 'dispatch',
        label: 'Dispetcherlik',
        detail:
          [w.createN > 0 ? `${w.createN} ta buyurtma qabul qildi` : '', w.dispatchN > 0 ? `${w.dispatchN} tasi topshirildi` : ''].filter(Boolean).join(' · ') ||
          'Ish yo\'q',
        value: w.dispatcherPay,
      });
    }
  }
  if (r.bonus !== 0) lines.push({ key: 'bonus', label: 'Bonus', value: r.bonus });
  if (r.reward !== 0) lines.push({ key: 'reward', label: 'Mukofot', value: r.reward });
  if (r.fine !== 0) lines.push({ key: 'fine', label: 'Jarima', value: -r.fine });
  if (r.rewashFine !== 0) {
    lines.push({ key: 'rewashFine', label: 'Qayta yuvish jarimasi', detail: `${w.rewashN} ta qaytgan xizmat`, value: -r.rewashFine });
  }
  return lines;
}

/* ------------------------------------------------------------------ */
/* Kunlik ishbayi (grafik)                                             */
/* ------------------------------------------------------------------ */

export type KindAmounts = Record<PieceKind, number>;

export interface PayPoint {
  day: number;
  byKind: KindAmounts;
  /** Shu kungi ishbayi (manfiy bo'lishi mumkin — qayta yuvish ushlanmasi). */
  total: number;
  future: boolean;
}

/**
 * Kunlar bo'yicha ishbayi — ish turlari kesimida. Faqat ro'yxatdagi
 * ([ids]) va maoshi SOZLANGAN xodimlar, faqat ularga belgilangan ish
 * turlari: kunlar yig'indisi oylik "Ishbayi" bilan aynan teng.
 */
export function dailyPieceSeries(input: {
  days: ReadonlyMap<string, ReadonlyMap<string, WorkTally>>;
  dayStarts: readonly number[];
  today: number;
  ids: ReadonlySet<string>;
  staff: ReadonlyMap<string, StaffPay>;
  dayKey: (ms: number) => string;
}): PayPoint[] {
  return input.dayStarts.map((day) => {
    const byKind: KindAmounts = { wash: 0, pack: 0, courier: 0, dispatch: 0 };
    for (const [id, w] of input.days.get(input.dayKey(day)) ?? []) {
      const pay = input.staff.get(id);
      if (!pay || !input.ids.has(id)) continue;
      const kinds = activePieces(pay);
      for (const k of PIECE_KINDS) if (kinds.has(k)) byKind[k] += kindPay(w, k);
    }
    return { day, byKind, total: byKind.wash + byKind.pack + byKind.courier + byKind.dispatch, future: day > input.today };
  });
}

/* ------------------------------------------------------------------ */
/* Tekshiruv                                                           */
/* ------------------------------------------------------------------ */

/** RTDB qoidasi: summa 0 dan katta, 1 mlrd dan oshmaydi. */
export const MAX_PAY = 1_000_000_000;
/** Ilovadagi to'lov oynasidagi izoh chegarasi. */
export const NOTE_MAX = 120;

export function amountProblem(amount: number): string | null {
  if (!(amount > 0)) return 'Summani kiriting';
  if (amount > MAX_PAY) return 'Summa juda katta';
  return null;
}

/* ------------------------------------------------------------------ */
/* Yozuvlar (ilovadagi `PayrollService` bilan AYNAN bir xil)           */
/* ------------------------------------------------------------------ */

const cleanNote = (note: string) => {
  const t = note.trim();
  return t.length <= 300 ? t : t.slice(0, 300);
};

/**
 * Avans yoki oylik berish. Kassa yoqilgan bo'lsa — pul kassadan chiqim
 * bo'lib yoziladi va xodim xulosasi (`payroll_self`) yangilanadi —
 * hammasi BITTA yozuvda.
 */
export function paymentAddUpdate(input: {
  employeeId: string;
  employeeName: string;
  amount: number;
  kind: PaymentKind;
  month: string;
  note: string;
  method: PayMethod;
  /** Kassa ochiqmi (ilovadagi `CashService.enabled`). */
  cash: boolean;
  actor: Actor;
  newKey: NewKey;
}): Updates {
  const { employeeId, kind, month, method, cash, actor } = input;
  const amount = Math.round(input.amount);
  const key = input.newKey('payroll_payments');
  const note = cleanNote(input.note);
  const record: Record<string, unknown> = { employeeId, amount, kind, month, at: SERVER_TIME };
  if (note) record.note = note;
  if (actor.name) record.byName = actor.name;
  if (cash) record.method = method;
  const updates: Updates = { [`payroll_payments/${key}`]: record };
  if (cash) {
    const batch = new CashBatch();
    batch.move({
      key: input.newKey('cash_moves'),
      kind: 'salary',
      amount,
      method,
      source: 'kassa',
      employeeId,
      employeeName: input.employeeName,
      byId: actor.id,
      byName: actor.name,
      paymentId: key,
      note: `${PAYMENT_KIND_LABEL[kind]} · ${month}`,
    });
    Object.assign(updates, batch.toUpdate());
    updates[`payroll_self/${employeeId}/${month}/${kind}`] = increment(amount);
  }
  return updates;
}

/** To'lovni o'chirish: kassadan berilgan bo'lsa pul kassaga qaytadi. */
export function paymentDeleteUpdate(input: {
  payment: PayrollPayment;
  employeeName: string;
  cash: boolean;
  actor: Actor;
  newKey: NewKey;
}): Updates {
  const p = input.payment;
  const updates: Updates = { [`payroll_payments/${p.id}`]: null };
  if (input.cash && p.method !== null) {
    const batch = new CashBatch();
    batch.move({
      key: input.newKey('cash_moves'),
      kind: 'salary_back',
      amount: p.amount,
      method: methodOf(p.method),
      source: 'kassa',
      employeeId: p.employeeId,
      employeeName: input.employeeName,
      byId: input.actor.id,
      byName: input.actor.name,
      paymentId: p.id,
      note: `${PAYMENT_KIND_LABEL[p.kind]} bekor qilindi · ${p.month}`,
    });
    Object.assign(updates, batch.toUpdate());
    updates[`payroll_self/${p.employeeId}/${p.month}/${p.kind}`] = increment(-p.amount);
  }
  return updates;
}

/** Bonus, mukofot yoki jarima (pul harakati emas). */
export function adjustmentAddUpdate(input: {
  employeeId: string;
  amount: number;
  kind: AdjustmentKind;
  month: string;
  note: string;
  actor: Actor;
  newKey: NewKey;
}): Updates {
  const { employeeId, kind, month, actor } = input;
  const amount = Math.round(input.amount);
  const key = input.newKey('payroll_adjustments');
  const note = cleanNote(input.note);
  const record: Record<string, unknown> = { employeeId, amount, kind, month, at: SERVER_TIME };
  if (note) record.note = note;
  if (actor.name) record.byName = actor.name;
  return {
    [`payroll_adjustments/${key}`]: record,
    [`payroll_self/${employeeId}/${month}/${kind}`]: increment(amount),
  };
}

export function adjustmentDeleteUpdate(a: PayrollAdjustment): Updates {
  return {
    [`payroll_adjustments/${a.id}`]: null,
    [`payroll_self/${a.employeeId}/${a.month}/${a.kind}`]: increment(-a.amount),
  };
}

/** Oyni yopishda beriladigan qolgan oylik (yaxlitlangan; manfiy — ortiqcha berilgan). */
export function closeRemaining(accrued: number, paidBefore: number): number {
  return Math.round(accrued - paidBefore);
}

/**
 * Oyni yopish: qolgan oylik kassadan beriladi (agar qolgan bo'lsa) va oy
 * yopilgan deb belgilanadi — hammasi BITTA yozuvda.
 */
export function closeMonthUpdate(input: {
  employeeId: string;
  employeeName: string;
  month: string;
  accrued: number;
  paidBefore: number;
  method: PayMethod;
  actor: Actor;
  newKey: NewKey;
}): Updates {
  const { employeeId, month, accrued, paidBefore, method, actor } = input;
  const remaining = closeRemaining(accrued, paidBefore);
  const updates: Updates = {};
  if (remaining > 0) {
    const payKey = input.newKey('payroll_payments');
    updates[`payroll_payments/${payKey}`] = {
      employeeId,
      amount: remaining,
      kind: 'salary',
      month,
      at: SERVER_TIME,
      note: 'Oy yopildi',
      ...(actor.name ? { byName: actor.name } : {}),
      method,
    };
    const batch = new CashBatch();
    batch.move({
      key: input.newKey('cash_moves'),
      kind: 'salary',
      amount: remaining,
      method,
      source: 'kassa',
      employeeId,
      employeeName: input.employeeName,
      byId: actor.id,
      byName: actor.name,
      paymentId: payKey,
      note: `Oylik · ${month} (oy yopildi)`,
    });
    Object.assign(updates, batch.toUpdate());
    updates[`payroll_self/${employeeId}/${month}/salary`] = increment(remaining);
  }
  updates[`payroll_closed/${month}/${employeeId}`] = {
    at: SERVER_TIME,
    accrued,
    paid: paidBefore + Math.max(remaining, 0),
    ...(actor.name ? { byName: actor.name } : {}),
  };
  updates[`payroll_self/${employeeId}/${month}/closedAt`] = SERVER_TIME;
  return updates;
}

/** Yopilgan oyni qayta ochish (xato yopilganda). To'lovlar qoladi. */
export function reopenUpdate(employeeId: string, month: string): Updates {
  return {
    [`payroll_closed/${month}/${employeeId}`]: null,
    [`payroll_self/${employeeId}/${month}/closedAt`]: null,
  };
}
