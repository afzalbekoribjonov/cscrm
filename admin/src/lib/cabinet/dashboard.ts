/**
 * "Asosiy" sahifa ko'rsatkichlari — SOF funksiyalar (bazasiz sinovdan
 * o'tadi). Har bir blok faqat O'Z ma'lumotiga tayanadi: sahifa ma'lumot
 * kelgan sari bo'lak-bo'lak chiziladi, bitta sekin so'rov hammasini
 * kutdirib qo'ymaydi.
 */
import {
  activePieces,
  type CashBalance,
  type CashPair,
  type Employee,
  type Expense,
  type ExpenseCategory,
  fullName,
  type HandBalance,
  hasMoney,
  type HistoryEntry,
  inHands,
  type Order,
  type PieceKind,
  type Policies,
  type StaffPay,
} from './model';
import {
  type CategoryTotal,
  expensesByCategory,
  deliveryIncome,
  expensesIn,
  historyIncome,
  type Income,
  incomeForRange,
  pieceCost,
  salaryCost,
  ZERO_INCOME,
} from './finance';
import { currentSections, type CurrentSections, sumOf } from './sections';
import {
  itemNames,
  type ProductTallies,
  serviceRows,
  type ServiceRow,
  talliesSum,
  tallyByEmployee,
  tallyItems,
  teamTotal,
  WorkTally,
} from './tally';
import {
  comparisonPeriod,
  DAY,
  dayKeyOf,
  type Period,
  periodContains,
  periodEnd,
  periodReachesNow,
  trendDays,
} from './time';

/* ------------------------------------------------------------------ */
/* Moliya: tushum, chiqim, ishbayi, sof tushum                          */
/* ------------------------------------------------------------------ */

export interface FinanceFigures {
  income: Income;
  expenses: number;
  /** Ishbayi (qayta yuvish jarimasi ayirilgan) — faqat maoshi sozlangan faol xodimlar. */
  piece: number;
  /** Qat'iy oyliklarning shu kunlarga ulushi. */
  fixed: number;
  /** SOF TUSHUM = tushum − chiqim − ishbayi (foydalanuvchi ta'rifi). */
  net: number;
  /** Sof foyda = sof tushum − qat'iy oylik ulushi (ilovadagi "Sof foyda"). */
  profit: number;
}

export interface FinanceSummary extends FinanceFigures {
  previous: FinanceFigures;
  /** Maosh sozlamasi o'qildi va kamida bitta faol xodimda bor. */
  payrollConfigured: boolean;
  /** Maosh sozlamasi umuman o'qilmadi (qoidalar yoki ruxsat). */
  payrollUnavailable: boolean;
}

export interface FinanceInput {
  period: Period;
  now: number;
  delivered: Order[];
  history: HistoryEntry[];
  expenses: Expense[];
  workDays: Map<string, Map<string, WorkTally>>;
  /** `null` — maosh sozlamasi o'qilmadi. */
  staff: Map<string, StaffPay> | null;
  employees: Employee[];
}

function figuresFor(input: FinanceInput, from: number, to: number): FinanceFigures {
  const end = to + DAY - 1;
  const income = incomeForRange(input.delivered, input.history, from, end);
  const expenses = expensesIn(input.expenses, from, end).reduce((s, e) => s + e.amount, 0);
  let piece = 0;
  let fixed = 0;
  if (input.staff) {
    const team = tallyByEmployee(input.workDays, dayKeyOf(from), dayKeyOf(to));
    const cost = salaryCost({ fromDay: from, toDay: to, staff: input.staff, team, employees: input.employees, now: input.now });
    piece = cost.piece;
    fixed = cost.fixed;
  }
  const net = income.total - expenses - piece;
  return { income, expenses, piece, fixed, net, profit: net - fixed };
}

export function financeSummary(input: FinanceInput): FinanceSummary {
  const current = figuresFor(input, input.period.from, input.period.to);
  const cmp = comparisonPeriod(input.period, input.now);
  const previous = figuresFor(input, cmp.from, cmp.to);
  const activeIds = new Set(input.employees.filter((e) => e.active).map((e) => e.id));
  return {
    ...current,
    previous,
    // Faol xodim umuman yo'q bo'lsa — sozlanadigan narsa ham yo'q (izoh
    // ko'rsatilmaydi).
    payrollConfigured: activeIds.size === 0 || (!!input.staff && [...input.staff.keys()].some((id) => activeIds.has(id))),
    payrollUnavailable: input.staff === null,
  };
}

/* ------------------------------------------------------------------ */
/* Dinamika — kunlar bo'yicha                                          */
/* ------------------------------------------------------------------ */

export interface TrendPoint {
  day: number;
  income: number;
  expenses: number;
  piece: number;
  net: number;
  /** Tanlangan davr ichidami (bitta kun tanlanganda — faqat o'sha kun). */
  inPeriod: boolean;
  /** Hali kelmagan kun (joriy oyning keyingi kunlari). */
  future: boolean;
}

/** Bir o'tishda kunlarga taqsimlaydi — oylik oynada ham tez. */
export function trendSeries(input: FinanceInput): TrendPoint[] {
  const days = trendDays(input.period);
  if (days.length === 0) return [];
  const first = days[0]!;
  const index = (t: number | undefined) => {
    if (typeof t !== 'number') return -1;
    const i = Math.floor((t - first) / DAY);
    return i >= 0 && i < days.length ? i : -1;
  };
  const income = new Array<number>(days.length).fill(0);
  const expenses = new Array<number>(days.length).fill(0);

  for (const o of input.delivered) {
    const i = index(o.deliveredAt);
    if (i >= 0) income[i]! += deliveryIncome(o);
  }
  for (const h of input.history) {
    const i = index(h.at);
    if (i >= 0) income[i]! += historyIncome(h);
  }
  for (const e of input.expenses) {
    const i = index(e.spentAt);
    if (i >= 0 && e.amount > 0) expenses[i]! += e.amount;
  }

  const activeIds = new Set(input.employees.filter((e) => e.active).map((e) => e.id));
  return days.map((day, i) => {
    const team = input.workDays.get(dayKeyOf(day));
    const piece = input.staff && team ? pieceCost(input.staff, team, activeIds) : 0;
    const inc = income[i]!;
    const exp = expenses[i]!;
    return {
      day,
      income: inc,
      expenses: exp,
      piece,
      net: inc - exp - piece,
      inPeriod: periodContains(input.period, day),
      future: day > input.now,
    };
  });
}

/* ------------------------------------------------------------------ */
/* Savdo jarayoni                                                      */
/* ------------------------------------------------------------------ */

export interface SalesSummary {
  /** Davrda qabul qilingan (yaratilgan) buyurtmalar. */
  created: Order[];
  /** Sexga kelgan: olib kelingan yoki mijozning o'zi olib kelgan. */
  brought: Order[];
  rows: ServiceRow[];
  /** "Jami hisoblangan" — olib kelingan xizmatlar narxi. */
  total: number;
  /** Olib kelingan xizmatlar soni. */
  items: number;
}

/** Sexga kelgan payt: o'zi kelgan — yaratilgan kuni, olib kelingan — qabul qilingan kuni. */
export function broughtAt(o: Order): number | undefined {
  return o.deliveryType === 'ozi_keldi' ? o.createdAt : o.pickedUpAt;
}

export function salesSummary(input: {
  period: Period;
  created: Order[];
  picked: Order[];
  products: Map<string, string>;
}): SalesSummary {
  const start = input.period.from;
  const end = periodEnd(input.period);
  const inP = (t: number | undefined) => typeof t === 'number' && t >= start && t <= end;
  const created = input.created.filter((o) => inP(o.createdAt)).sort((a, b) => b.createdAt - a.createdAt);
  const brought = new Map<number, Order>();
  for (const o of [...input.picked, ...input.created]) if (inP(broughtAt(o))) brought.set(o.id, o);
  const list = [...brought.values()].sort((a, b) => (broughtAt(b) ?? 0) - (broughtAt(a) ?? 0));
  const tallies: ProductTallies = tallyItems(list);
  const names = new Map([...input.products, ...itemNames(list)]);
  return {
    created,
    brought: list,
    rows: serviceRows(tallies, names),
    total: talliesSum(tallies),
    items: list.reduce((s, o) => s + o.items.length, 0),
  };
}

/* ------------------------------------------------------------------ */
/* Ish jarayoni                                                        */
/* ------------------------------------------------------------------ */

export interface WorkSummary {
  /** Davrdagi butun jamoaning ishi (yuvildi, qadoqlandi, qayta yuvildi). */
  team: WorkTally;
  /** Joriy holat — davr bugunni o'z ichiga olsa. */
  current: CurrentSections | null;
  /** Faol buyurtmalar chegaraga yetdi — eng eskilari ko'rinmasligi mumkin. */
  activeCapped: boolean;
  /** Davrda topshirilganlar. */
  delivered: Order[];
  deliveredSum: number;
}

export function workSummary(input: {
  period: Period;
  now: number;
  workDays: Map<string, Map<string, WorkTally>>;
  active: Order[] | null;
  /** Faol buyurtmalar so'rovi chegarasi (ilovadagidek 500). */
  activeLimit?: number;
  delivered: Order[];
  policies: Policies;
}): WorkSummary {
  const team = teamTotal(tallyByEmployee(input.workDays, dayKeyOf(input.period.from), dayKeyOf(input.period.to)));
  const delivered = input.delivered
    .filter((o) => periodContains(input.period, o.deliveredAt ?? -1))
    .sort((a, b) => (b.deliveredAt ?? 0) - (a.deliveredAt ?? 0));
  const showCurrent = periodReachesNow(input.period, input.now) && input.active !== null;
  return {
    team,
    current: showCurrent ? currentSections(input.active!, input.policies, input.now) : null,
    activeCapped: showCurrent && input.activeLimit !== undefined && input.active!.length >= input.activeLimit,
    delivered,
    deliveredSum: sumOf(delivered),
  };
}

/* ------------------------------------------------------------------ */
/* Jamoa                                                               */
/* ------------------------------------------------------------------ */

export interface StaffRow {
  id: string;
  name: string;
  /** Asosiy ko'rsatkich matni ("124 m² · 4 kichik"). */
  amounts: string;
  /** Soni (xizmat/buyurtma). */
  count: number;
  /** Shu ish turi bo'yicha HISOBGA KIRGAN ishbayi (`counted` bo'lmasa 0). */
  pay: number;
  /** "Ishbayi" kartasidagi qoida bo'yicha hisobga kiradimi. */
  counted: boolean;
  /** Nega hisobga kirmagani ("qat'iy oylik", "maosh turi belgilanmagan"…). */
  payNote?: string;
  note?: string;
  active: boolean;
}

export interface CourierRow {
  id: string;
  name: string;
  hand: CashPair;
  handTotal: number;
  delivered: number;
  deliveredSum: number;
  brought: number;
  /** Hisobga kirgan yetkazish ulushi (`counted` bo'lmasa 0). */
  pay: number;
  counted: boolean;
  payNote?: string;
  isOwner: boolean;
}

export interface TeamSummary {
  washers: StaffRow[];
  packers: StaffRow[];
  dispatchers: StaffRow[];
  couriers: CourierRow[];
}

export const OWNER_LABEL = 'Boshqaruvchi (siz)';

function nameResolver(employees: Employee[], ownerUid: string, fallback: (id: string) => string) {
  const byId = new Map(employees.map((e) => [e.id, e]));
  return (id: string) => {
    if (id === ownerUid) return OWNER_LABEL;
    const e = byId.get(id);
    return e ? fullName(e) : fallback(id) || 'Xodim';
  };
}

export function teamSummary(input: {
  period: Period;
  workDays: Map<string, Map<string, WorkTally>>;
  employees: Employee[];
  delivered: Order[];
  brought: Order[];
  cash: CashBalance | null;
  /** Maosh sozlamalari; null — o'qib bo'lmadi (qoidalar hali joylanmagan). */
  staff: Map<string, StaffPay> | null;
  ownerUid: string;
}): TeamSummary {
  const team = tallyByEmployee(input.workDays, dayKeyOf(input.period.from), dayKeyOf(input.period.to));
  const byId = new Map(input.employees.map((e) => [e.id, e]));
  const handName = (id: string) => input.cash?.hands.get(id)?.name ?? '';
  const name = nameResolver(input.employees, input.ownerUid, (id) => team.get(id)?.name || handName(id));

  // Ulush "Ishbayi" kartasi (salaryCost/pieceRows) bilan AYNAN bir xil
  // qoida bo'yicha: xodim faol, maosh turi belgilangan va shu ish turi
  // uning ishbayisiga kiradi. Aks holda 0 — sababi bilan.
  const gate = (id: string, kind: PieceKind): { counted: boolean; payNote?: string } => {
    if (id === input.ownerUid || input.staff === null) return { counted: false };
    const pay = input.staff.get(id);
    if (!pay) return { counted: false, payNote: 'maosh turi belgilanmagan' };
    const e = byId.get(id);
    if (!e) return { counted: false, payNote: 'xodimlar ro\'yxatida yo\'q' };
    if (!e.active) return { counted: false, payNote: 'bloklangan — hisobga kirmaydi' };
    if (pay.type === 'fixed') return { counted: false, payNote: 'qat\'iy oylik' };
    if (!activePieces(pay).has(kind)) return { counted: false, payNote: 'bu ish ishbayiga kirmaydi' };
    return { counted: true };
  };

  // Tartib — bajarilgan ish qiymati bo'yicha (ulush hisobga kirmasa ham).
  const rows = (
    kind: PieceKind,
    pick: (w: WorkTally) => boolean,
    map: (w: WorkTally) => { amounts: string; count: number; value: number; note?: string },
  ): StaffRow[] =>
    [...team.entries()]
      .filter(([, w]) => pick(w))
      .map(([id, w]) => {
        const m = map(w);
        const g = gate(id, kind);
        const row: StaffRow = {
          id,
          name: name(id),
          active: byId.get(id)?.active ?? true,
          amounts: m.amounts,
          count: m.count,
          pay: g.counted ? m.value : 0,
          counted: g.counted,
          ...(g.payNote ? { payNote: g.payNote } : {}),
          ...(m.note ? { note: m.note } : {}),
        };
        return { row, value: m.value };
      })
      .sort((a, b) => b.value - a.value || b.row.count - a.row.count || a.row.name.localeCompare(b.row.name, 'uz'))
      .map((x) => x.row);

  const washers = rows(
    'wash',
    (w) => w.washN > 0 || w.rewashN > 0,
    (w) => ({
      amounts: w.wash.label(' · ', w.washN > 0 ? `${w.washN} ta xizmat` : '—'),
      count: w.washN,
      value: w.washNet,
      ...(w.rewashN > 0 ? { note: `Qayta yuvishga qaytdi: ${w.rewashN} ta` } : {}),
    }),
  );
  const packers = rows(
    'pack',
    (w) => w.packN > 0,
    (w) => ({ amounts: w.pack.label(' · ', `${w.packN} ta xizmat`), count: w.packN, value: w.packPay }),
  );
  const dispatchers = rows(
    'dispatch',
    (w) => w.createN > 0 || w.dispatchN > 0,
    (w) => ({
      amounts: `${w.createN} ta qabul qildi${w.dispatchN > 0 ? ` · ${w.dispatchN} tasi topshirildi` : ''}`,
      count: w.createN,
      value: w.dispatcherPay,
    }),
  );

  // Dastavchiklar: ishlagan, pul olib yurgan yoki yetkazmada ro'yxatda turgan.
  const ids = new Set<string>();
  for (const e of input.employees) if (e.active && e.sections.has('yetgazma')) ids.add(e.id);
  for (const h of input.cash?.hands.values() ?? []) if (hasMoney(h)) ids.add(h.employeeId);
  for (const o of input.delivered) if (o.deliveredBy) ids.add(o.deliveredBy);
  for (const o of input.brought) if (o.pickedUpBy) ids.add(o.pickedUpBy);

  const couriers: CourierRow[] = [];
  for (const id of ids) {
    const hand = input.cash?.hands.get(id)?.money ?? { naqd: 0, karta: 0 };
    const delivered = input.delivered.filter((o) => o.deliveredBy === id);
    const brought = input.brought.filter((o) => o.pickedUpBy === id).length;
    const handTotal = hand.naqd + hand.karta;
    if (delivered.length === 0 && brought === 0 && Math.abs(handTotal) < 1) continue;
    const g = gate(id, 'courier');
    couriers.push({
      id,
      name: name(id),
      hand,
      handTotal,
      delivered: delivered.length,
      deliveredSum: sumOf(delivered),
      brought,
      pay: g.counted ? (team.get(id)?.courierPay ?? 0) : 0,
      counted: g.counted,
      ...(g.payNote ? { payNote: g.payNote } : {}),
      isOwner: id === input.ownerUid,
    });
  }
  couriers.sort((a, b) => b.handTotal - a.handTotal || b.delivered - a.delivered || a.name.localeCompare(b.name, 'uz'));

  return { washers, packers, dispatchers, couriers };
}

/* ------------------------------------------------------------------ */
/* Ishbayi — xodimlar kesimida                                         */
/* ------------------------------------------------------------------ */

export interface PieceRow {
  id: string;
  name: string;
  /** Maosh turi belgilangan va xodim faol — ishbayi hisobga kiradi. */
  counted: boolean;
  reason?: 'not-configured' | 'inactive' | 'fixed';
  wash: number;
  pack: number;
  courier: number;
  dispatch: number;
  /** Qayta yuvish jarimasi. */
  fine: number;
  /** Hisobga kirgan ishbayi (sozlamaga ko'ra, jarima ayirilgan). */
  total: number;
}

/**
 * Davrda ishlagan har bir xodimning ishbayisi. `counted` qatorlar
 * yig'indisi "Ishbayi" kartasidagi raqamga AYNAN teng; qolganlari nega
 * hisobga kirmagani bilan ko'rsatiladi (maosh turi yo'q, bloklangan,
 * faqat qat'iy oylik).
 */
export function pieceRows(input: {
  team: Map<string, WorkTally>;
  staff: Map<string, StaffPay>;
  employees: Employee[];
  ownerUid: string;
}): PieceRow[] {
  const byId = new Map(input.employees.map((e) => [e.id, e]));
  const rows: PieceRow[] = [];
  for (const [id, w] of input.team) {
    if (w.isEmpty && w.rewashFine === 0) continue;
    const e = byId.get(id);
    const pay = input.staff.get(id);
    const kinds = pay ? activePieces(pay) : new Set<PieceKind>();
    const counted = !!pay && !!e?.active;
    const reason: PieceRow['reason'] = !pay ? 'not-configured' : !e?.active ? 'inactive' : pay.type === 'fixed' ? 'fixed' : undefined;
    const pick = (k: PieceKind, v: number) => (kinds.has(k) ? v : 0);
    rows.push({
      id,
      name: id === input.ownerUid ? OWNER_LABEL : e ? fullName(e) : w.name || 'Xodim',
      counted,
      ...(reason ? { reason } : {}),
      wash: pick('wash', w.washNet),
      pack: pick('pack', w.packPay),
      courier: pick('courier', w.courierPay),
      dispatch: pick('dispatch', w.dispatcherPay),
      fine: w.rewashFine,
      total: counted ? w.piecePay(kinds) - w.rewashFine : 0,
    });
  }
  return rows.sort((a, b) => Number(b.counted) - Number(a.counted) || b.total - a.total || a.name.localeCompare(b.name, 'uz'));
}

/* ------------------------------------------------------------------ */
/* Chiqimlar                                                           */
/* ------------------------------------------------------------------ */

export interface ExpenseSummary {
  list: Expense[];
  total: number;
  byCategory: CategoryTotal[];
  /** Kassadan / xodim qo'lidagi puldan / shaxsiy puldan / eski yozuvlar. */
  bySource: { kassa: number; hand: number; personal: number; unknown: number };
}

export function expenseSummary(period: Period, expenses: Expense[], categories: ExpenseCategory[]): ExpenseSummary {
  const list = expensesIn(expenses, period.from, periodEnd(period)).sort((a, b) => b.spentAt - a.spentAt);
  const bySource = { kassa: 0, hand: 0, personal: 0, unknown: 0 };
  for (const e of list) bySource[e.source ?? 'unknown'] += e.amount;
  return {
    list,
    total: list.reduce((s, e) => s + e.amount, 0),
    byCategory: expensesByCategory(list, categories),
    bySource,
  };
}

/* ------------------------------------------------------------------ */
/* Kassa va qarzlar (joriy holat)                                      */
/* ------------------------------------------------------------------ */

export interface KassaSummary {
  kassa: CashPair;
  inHands: CashPair;
  /** Qo'lida pul bor xodimlar — eng ko'pi tepada. */
  hands: (HandBalance & { label: string; total: number })[];
}

export function kassaSummary(cash: CashBalance, employees: Employee[], ownerUid: string): KassaSummary {
  const name = nameResolver(employees, ownerUid, (id) => cash.hands.get(id)?.name ?? '');
  const hands = [...cash.hands.values()]
    .filter(hasMoney)
    .map((h) => ({ ...h, label: name(h.employeeId), total: h.money.naqd + h.money.karta }))
    .sort((a, b) => b.total - a.total);
  return { kassa: cash.kassa, inHands: inHands(cash), hands };
}

export interface DebtSummary {
  orders: Order[];
  total: number;
}

export function debtSummary(debtors: Order[]): DebtSummary {
  const orders = debtors.filter((o) => o.debtAmount > 0).sort((a, b) => b.debtAmount - a.debtAmount);
  return { orders, total: orders.reduce((s, o) => s + o.debtAmount, 0) };
}

/* ------------------------------------------------------------------ */
/* Kalendar                                                            */
/* ------------------------------------------------------------------ */

/**
 * Rang darajalari (0..4, yorug'dan to'qqa, bitta rang) — oy ICHIDAGI
 * o'rni bo'yicha (kvartil): kunlar tushumi bir-biriga yaqin bo'lsa ham
 * oyning kuchli va kuchsiz kunlari ajralib turadi. Tushumsiz kun — 0.
 */
export function heatLevels(values: Map<number, number>): Map<number, number> {
  const days = [...values.entries()].filter(([, v]) => v > 0).sort((a, b) => a[1] - b[1]);
  const out = new Map<number, number>();
  days.forEach(([d], i) => out.set(d, days.length === 1 ? 4 : 1 + Math.min(3, Math.floor((i / days.length) * 4))));
  return out;
}

/* ------------------------------------------------------------------ */
/* Taqqoslash                                                          */
/* ------------------------------------------------------------------ */

/** O'zgarish ulushi: oldin 0 bo'lsa — null (cheksiz foiz ko'rsatilmaydi). */
export function change(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return (current - previous) / Math.abs(previous);
}

export const EMPTY_FINANCE: FinanceFigures = { income: ZERO_INCOME, expenses: 0, piece: 0, fixed: 0, net: 0, profit: 0 };
