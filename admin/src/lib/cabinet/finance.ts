/**
 * Moliyaviy hisoblar — ilovadagi `income_stats.dart`, `report_kpis.dart`,
 * `payroll_math.dart` ning AYNAN nusxasi. Kabinetdagi raqam ilovadagi
 * bilan bir xil chiqishi shart: ega ikkalasini solishtiradi.
 */
import {
  activePieces,
  CARD_LABEL,
  CASH_LABEL,
  type Employee,
  type Expense,
  expenseCategoryKey,
  type ExpenseCategory,
  fixedMonthly,
  type HistoryEntry,
  type Order,
  OTHER_CATEGORY,
  paidAtDelivery,
  type StaffPay,
} from './model';
import { itemNames, serviceRows, type ServiceRow, tallyItems, type WorkTally } from './tally';
import { DAY, dayStartOf, daysInMonth, ymdOf } from './time';

const within = (t: number | undefined, start: number, end: number): t is number =>
  typeof t === 'number' && t >= start && t <= end;

/* ------------------------------------------------------------------ */
/* Tushum — pul QAYSI KUNI olingan bo'lsa, o'sha kunga                 */
/* ------------------------------------------------------------------ */

export interface Income {
  cash: number;
  card: number;
  /** Naqd ham, karta ham bo'lmagan usul — jami tushumdan yo'qolmasin. */
  other: number;
  /** Shu davrda qarz hisobiga tushgan pul (yuqoridagilar ichida). */
  debtPayments: number;
  total: number;
}

export const ZERO_INCOME: Income = { cash: 0, card: 0, other: 0, debtPayments: 0, total: 0 };

/** Tarixdagi pul yozuvlari: qarz to'lovi, bo'lib topshirish, oldindan to'lov. */
const MONEY_HISTORY = new Set(['debt_settled', 'partial_delivery', 'prepayment']);

/** Topshirishda olingan pul (manfiy yoki nol — hisobga kirmaydi). */
export function deliveryIncome(o: Order): number {
  const a = paidAtDelivery(o);
  return a > 0 ? a : 0;
}

/** Tarixdagi pul yozuvi summasi; boshqa yozuvlar — 0. */
export function historyIncome(h: HistoryEntry): number {
  if (!MONEY_HISTORY.has(h.type)) return 0;
  const a = h.amount ?? 0;
  return a > 0 ? a : 0;
}

export function incomeForRange(orders: Order[], history: HistoryEntry[], start: number, end: number): Income {
  let cash = 0;
  let card = 0;
  let other = 0;
  let debtPayments = 0;
  const add = (method: string | undefined, amount: number) => {
    if (method === CASH_LABEL) cash += amount;
    else if (method === CARD_LABEL) card += amount;
    else other += amount;
  };
  // 1) Yetkazishda olingan pul — yetkazilgan kunga.
  for (const o of orders) {
    if (within(o.deliveredAt, start, end)) add(o.paymentMethod, deliveryIncome(o));
  }
  // 2) Qarz to'lovlari, bo'lib topshirishda va oldindan olingan pul — o'z
  //    kunida, o'z usuli bilan. Ular `deliveryPaidAmount` ga kirmaydi —
  //    ikki marta sanalmaydi.
  for (const h of history) {
    if (!within(h.at, start, end)) continue;
    const amount = historyIncome(h);
    if (amount === 0) continue;
    add(h.method, amount);
    if (h.type === 'debt_settled') debtPayments += amount;
  }
  return { cash, card, other, debtPayments, total: cash + card + other };
}

export type PaymentKind = 'delivery' | 'partial' | 'prepayment' | 'debt';

export const PAYMENT_KIND_LABEL: Record<PaymentKind, string> = {
  delivery: 'Topshirishda',
  partial: 'Bo\'lib topshirishda',
  prepayment: 'Oldindan to\'lov',
  debt: 'Qarz to\'lovi',
};

/** "Tushum tafsiloti" qatori — har bir pul tushumi alohida. */
export interface PaymentRow {
  key: string;
  at: number;
  amount: number;
  method: 'naqd' | 'karta' | 'boshqa';
  kind: PaymentKind;
  orderId: number;
  byName: string;
  customerName: string;
}

const methodOf = (label: string | undefined): PaymentRow['method'] =>
  label === CASH_LABEL ? 'naqd' : label === CARD_LABEL ? 'karta' : 'boshqa';

/** Davrdagi barcha pul tushumlari — eng yangisi birinchi. Jami [incomeForRange] bilan teng. */
export function paymentRows(
  orders: Order[],
  history: HistoryEntry[],
  start: number,
  end: number,
  customerOf: (orderId: number) => string = () => '',
): PaymentRow[] {
  const rows: PaymentRow[] = [];
  for (const o of orders) {
    if (!within(o.deliveredAt, start, end)) continue;
    const amount = paidAtDelivery(o);
    if (!(amount > 0)) continue;
    rows.push({
      key: `o${o.id}`,
      at: o.deliveredAt,
      amount,
      method: methodOf(o.paymentMethod),
      kind: 'delivery',
      orderId: o.id,
      byName: o.deliveredByName,
      customerName: o.customerName,
    });
  }
  for (const h of history) {
    if (!MONEY_HISTORY.has(h.type) || !within(h.at, start, end)) continue;
    const amount = h.amount ?? 0;
    if (!(amount > 0)) continue;
    rows.push({
      key: `h${h.key}`,
      at: h.at,
      amount,
      method: methodOf(h.method),
      kind: h.type === 'debt_settled' ? 'debt' : h.type === 'partial_delivery' ? 'partial' : 'prepayment',
      orderId: h.orderId,
      byName: h.byName,
      customerName: customerOf(h.orderId),
    });
  }
  return rows.sort((a, b) => b.at - a.at);
}

/* ------------------------------------------------------------------ */
/* Chiqimlar                                                           */
/* ------------------------------------------------------------------ */

export function expensesIn(expenses: Expense[], start: number, end: number): Expense[] {
  return expenses.filter((e) => within(e.spentAt, start, end) && e.amount > 0);
}

export function expensesTotal(expenses: Expense[], start: number, end: number): number {
  return expensesIn(expenses, start, end).reduce((s, e) => s + e.amount, 0);
}

export interface CategoryTotal {
  id: string;
  name: string;
  amount: number;
  count: number;
}

/** Turkumlar bo'yicha — eng kattasi tepada. O'chirilgan turkum "Boshqa"ga tushadi. */
export function expensesByCategory(list: Expense[], categories: ExpenseCategory[]): CategoryTotal[] {
  const known = new Map(categories.map((c) => [c.id, c.name]));
  const out = new Map<string, CategoryTotal>();
  for (const e of list) {
    const raw = expenseCategoryKey(e);
    const id = known.has(raw) ? raw : OTHER_CATEGORY;
    const name = known.get(id) ?? 'Boshqa';
    const t = out.get(id) ?? { id, name, amount: 0, count: 0 };
    t.amount += e.amount;
    t.count += 1;
    out.set(id, t);
  }
  return [...out.values()].sort((a, b) => b.amount - a.amount);
}

/* ------------------------------------------------------------------ */
/* Maosh xarajati                                                      */
/* ------------------------------------------------------------------ */

/**
 * Qat'iy oylikning [fromDay]–[toDay] kunlariga to'g'ri keladigan qismi:
 * har kun o'z oyining 1/kunlar_soni ulushi. Kelajak kunlari ([today]
 * dan keyin) hisoblanmaydi — hali ishlanmagan.
 */
export function fixedShare(monthly: number, fromDay: number, toDay: number, now: number): number {
  if (monthly <= 0) return 0;
  const last = Math.min(dayStartOf(toDay), dayStartOf(now));
  let day = dayStartOf(fromDay);
  let total = 0;
  let guard = 0;
  while (day <= last && guard++ < 3700) {
    const { y, m } = ymdOf(day);
    total += monthly / daysInMonth(y, m);
    day += DAY;
  }
  return Math.round(total);
}

export interface SalaryCost {
  fixed: number;
  piece: number;
}

/**
 * Davr uchun maosh xarajati: qat'iy oylikning shu kunlarga ulushi +
 * shu kunlardagi ishbayi (qayta yuvish jarimasi ayirilgan). Faqat
 * maoshi SOZLANGAN va FAOL xodimlar — ilovadagi `salaryCost`.
 *
 * [team] — davr kunlari bo'yicha allaqachon jamlangan ish.
 */
export function salaryCost(params: {
  fromDay: number;
  toDay: number;
  staff: Map<string, StaffPay>;
  team: Map<string, WorkTally>;
  employees: Employee[];
  now: number;
}): SalaryCost {
  const active = new Set(params.employees.filter((e) => e.active).map((e) => e.id));
  let fixed = 0;
  let piece = 0;
  for (const [id, pay] of params.staff) {
    if (!active.has(id)) continue;
    fixed += fixedShare(fixedMonthly(pay), params.fromDay, params.toDay, params.now);
    const t = params.team.get(id);
    if (!t) continue;
    piece += t.piecePay(activePieces(pay)) - t.rewashFine;
  }
  return { fixed, piece };
}

/** Bitta kun/davrning ishbayi xarajati (qat'iy oyliksiz). */
export function pieceCost(staff: Map<string, StaffPay>, team: Map<string, WorkTally>, activeIds: Set<string>): number {
  let piece = 0;
  for (const [id, pay] of staff) {
    if (!activeIds.has(id)) continue;
    const t = team.get(id);
    if (t) piece += t.piecePay(activePieces(pay)) - t.rewashFine;
  }
  return piece;
}

/* ------------------------------------------------------------------ */
/* Topshirilgan buyurtmalar ko'rsatkichlari                            */
/* ------------------------------------------------------------------ */

export interface ReportKpis {
  created: number;
  delivered: number;
  /** Topshirilganlarning yakuniy narxi (skidkadan keyin). */
  revenue: number;
  averageCheck: number;
  /** Qabul qilingandan topshirilgunicha o'rtacha kun; ma'lumot yo'q — null. */
  averageDays: number | null;
  /** Muddatida topshirilganlar ulushi (0..1) — muddati borlar orasida. */
  onTimeShare: number | null;
  withDeadline: number;
  rewashShare: number | null;
  items: number;
  debtShare: number | null;
  discountShare: number | null;
  debt: number;
  discount: number;
}

export function reportKpis(orders: Order[], start: number, end: number): ReportKpis {
  const created = orders.filter((o) => within(o.createdAt, start, end)).length;
  const delivered = orders.filter((o) => within(o.deliveredAt, start, end));
  let gross = 0;
  let discount = 0;
  let debt = 0;
  let daysSum = 0;
  let daysN = 0;
  let withDeadline = 0;
  let onTime = 0;
  let items = 0;
  let rewashed = 0;
  for (const o of delivered) {
    gross += o.totalPrice;
    discount += o.discountAmount;
    debt += o.debtAmount;
    const at = o.deliveredAt!;
    const startAt = o.pickedUpAt ?? o.createdAt;
    if (startAt > 0 && at >= startAt) {
      daysSum += (at - startAt) / DAY;
      daysN++;
    }
    if (o.deadline !== undefined) {
      withDeadline++;
      if (at <= dayStartOf(o.deadline) + DAY - 1) onTime++;
    }
    for (const i of o.items) {
      items++;
      if (i.rewashReason !== undefined) rewashed++;
    }
  }
  const revenue = gross - discount;
  return {
    created,
    delivered: delivered.length,
    revenue,
    averageCheck: delivered.length === 0 ? 0 : revenue / delivered.length,
    averageDays: daysN === 0 ? null : daysSum / daysN,
    onTimeShare: withDeadline === 0 ? null : onTime / withDeadline,
    withDeadline,
    rewashShare: items === 0 ? null : rewashed / items,
    items,
    debtShare: revenue <= 0 ? null : debt / revenue,
    discountShare: gross <= 0 ? null : discount / gross,
    debt,
    discount,
  };
}

/** Davrda topshirilganlardagi xizmatlar: eng ko'p tushum keltirgani tepada. */
export function deliveredServiceRows(orders: Order[], start: number, end: number, names: Map<string, string>): ServiceRow[] {
  const delivered = orders.filter((o) => within(o.deliveredAt, start, end));
  const merged = new Map([...names, ...itemNames(delivered)]);
  return serviceRows(tallyItems(delivered), merged);
}

/** "0,8 kun", "2,5 kun", "3 kun". */
export function formatDays(days: number): string {
  const r = Math.round(days * 10) / 10;
  return `${Number.isInteger(r) ? r : String(r).replace('.', ',')} kun`;
}

/** "87%". */
export function formatShare(share: number): string {
  return `${Math.round(share * 100)}%`;
}
