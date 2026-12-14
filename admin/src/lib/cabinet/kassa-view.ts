/**
 * Kassa sahifasi uchun hisob-kitoblar (sof funksiyalar — sinovdan o'tadi).
 */
import { type CashMove, handDelta, kassaDelta, MOVE_KIND_LABEL } from './cash';
import {
  type CashBalance,
  type CashPair,
  type Employee,
  type Expense,
  fullName,
  hasMoney,
  overHandLimit,
  type Policies,
} from './model';
import { dayStartOf, type Period, periodDayStarts } from './time';

/* ------------------------------------------------------------------ */
/* Qo'llardagi pul                                                     */
/* ------------------------------------------------------------------ */

export interface HandRow {
  employeeId: string;
  /** Ko'rsatiladigan ism ("Boshqaruvchi (siz)" — ega). */
  label: string;
  /** Jurnalga yoziladigan ism (ilovadagi kabi: `hand.name`, bo'lmasa xodim ismi). */
  recordName: string;
  money: CashPair;
  total: number;
  /** Faqat musbat qism — qabul qilish mumkin bo'lgan pul. */
  acceptable: CashPair;
  isOwner: boolean;
  /** "Ishxonam qoidalari": qo'ldagi pul chegarasidan oshgan. */
  overLimit: boolean;
  /** Xodim bloklangan yoki ro'yxatda yo'q. */
  inactive: boolean;
  /** Manfiy qoldiq — qo'lidagidan ko'p chiqim qilgan. */
  negative: boolean;
}

export const OWNER_LABEL = 'Boshqaruvchi (siz)';

export function handRows(cash: CashBalance, employees: Employee[], ownerUid: string, policies: Policies): HandRow[] {
  const byId = new Map(employees.map((e) => [e.id, e]));
  const rows: HandRow[] = [];
  for (const h of cash.hands.values()) {
    if (!hasMoney(h)) continue;
    const isOwner = h.employeeId === ownerUid;
    const e = byId.get(h.employeeId);
    const label = isOwner ? OWNER_LABEL : e ? fullName(e) : h.name || 'Xodim';
    const recordName = h.name || (isOwner ? 'Boshqaruvchi' : e ? fullName(e) : 'Xodim');
    const total = h.money.naqd + h.money.karta;
    rows.push({
      employeeId: h.employeeId,
      label,
      recordName,
      money: h.money,
      total,
      acceptable: { naqd: Math.max(0, Math.round(h.money.naqd)), karta: Math.max(0, Math.round(h.money.karta)) },
      isOwner,
      overLimit: overHandLimit(policies, total),
      inactive: !isOwner && (!e || !e.active),
      negative: h.money.naqd <= -1 || h.money.karta <= -1,
    });
  }
  return rows.sort((a, b) => b.total - a.total || a.label.localeCompare(b.label, 'uz'));
}

/* ------------------------------------------------------------------ */
/* Jurnal guruhlari                                                    */
/* ------------------------------------------------------------------ */

/**
 * Har bir harakat BITTA guruhda: kassaga kirdi / kassadan chiqdi /
 * xodim mijozdan oldi / xodim qo'lidagi puldan chiqim (kassaga tegmaydi).
 */
export type MoveGroup = 'in' | 'out' | 'collect' | 'hand';

export function moveGroup(m: CashMove): MoveGroup {
  const k = kassaDelta(m);
  if (k > 0) return 'in';
  if (k < 0) return 'out';
  if (m.kind === 'collect') return 'collect';
  return 'hand';
}

export const MOVE_GROUP_LABEL: Record<MoveGroup, string> = {
  in: 'Kassaga kirdi',
  out: 'Kassadan chiqdi',
  collect: 'Xodimlar mijozdan oldi',
  hand: 'Qo\'ldagi puldan chiqim',
};

export function groupCounts(moves: readonly CashMove[]): Record<MoveGroup | 'all', number> {
  const out = { all: moves.length, in: 0, out: 0, collect: 0, hand: 0 };
  for (const m of moves) out[moveGroup(m)]++;
  return out;
}

/** Harakatning ko'rinadigan ta'siri: kassaga (bo'lmasa — xodim qo'liga). */
export function moveEffect(m: CashMove): { value: number; onKassa: boolean } {
  const k = kassaDelta(m);
  return k !== 0 ? { value: k, onKassa: true } : { value: handDelta(m), onKassa: false };
}

/**
 * Ilovadagi sarlavha: "Chiqim: Benzin" (to'lov olinganda — faqat tur).
 * Bekor qilingan maosh izohi ilovada "Avans bekor qilindi · 2026-12" —
 * tur nomida "bekor qilindi" bor, takrorlanmasin (faqat ko'rinish).
 */
export function moveTitle(m: CashMove): string {
  const label = MOVE_KIND_LABEL[m.kind];
  if (!m.note || m.kind === 'collect') return label;
  const note = m.kind.endsWith('_back') ? m.note.replace(/\s*bekor qilindi(?=\s*(·|$))/u, '').trim() || m.note : m.note;
  return `${label}: ${note}`;
}

const fold = (s: string) => s.toLocaleLowerCase('uz').replace(/[ʻʼ'`‘’]/g, '');

/**
 * Harakat ostidagi qator: turkum · buyurtma · pul turi. Xarajat nomi
 * berilmagan bo'lsa nomi — turkumning o'zi; u holda turkum takrorlanmaydi.
 */
export function moveSub(m: CashMove): string {
  const category = m.category && !(m.note && fold(m.note.trim()) === fold(m.category.trim())) ? m.category : '';
  return [category, m.orderId !== undefined ? `№ ${m.orderId}` : '', m.method === 'karta' ? 'Karta' : 'Naqd'].filter(Boolean).join(' · ');
}

export function matchesMove(m: CashMove, query: string): boolean {
  const q = fold(query.trim());
  if (!q) return true;
  const hay = fold([m.employeeName, m.byName, m.note, m.category, MOVE_KIND_LABEL[m.kind], m.orderId !== undefined ? `№${m.orderId} ${m.orderId}` : ''].join(' '));
  return q.split(/\s+/).every((w) => hay.includes(w));
}

/* ------------------------------------------------------------------ */
/* Kunlik oqim                                                         */
/* ------------------------------------------------------------------ */

export interface FlowPoint {
  day: number;
  inflow: number;
  outflow: number;
  net: number;
  future: boolean;
}

export function flowSeries(moves: readonly CashMove[], period: Period, now: number): FlowPoint[] {
  const today = dayStartOf(now);
  const byDay = new Map<number, { inflow: number; outflow: number }>();
  for (const m of moves) {
    const k = kassaDelta(m);
    if (k === 0) continue;
    const day = dayStartOf(m.at);
    const cur = byDay.get(day) ?? { inflow: 0, outflow: 0 };
    if (k > 0) cur.inflow += k;
    else cur.outflow += -k;
    byDay.set(day, cur);
  }
  return periodDayStarts(period).map((day) => {
    const v = byDay.get(day) ?? { inflow: 0, outflow: 0 };
    return { day, inflow: v.inflow, outflow: v.outflow, net: v.inflow - v.outflow, future: day > today };
  });
}

/* ------------------------------------------------------------------ */
/* Tarkib                                                              */
/* ------------------------------------------------------------------ */

export interface Part {
  key: string;
  label: string;
  value: number;
  count: number;
}

const bump = (map: Map<string, Part>, key: string, label: string, value: number) => {
  const p = map.get(key) ?? { key, label, value: 0, count: 0 };
  p.value += value;
  p.count += 1;
  map.set(key, p);
};

/**
 * Kassaga nima kirdi va nimaga chiqdi. Ilovadagi `CashSummary` kabi
 * YALPI: bekor qilingan chiqim (`expense_back`, `salary_back`) chiqimdan
 * ayirilmaydi — "Bekor qilinganlar qaytdi" bo'lib kirimga yoziladi.
 * Shuning uchun qismlar yig'indisi davr kartochkalaridagi "Kassaga kirdi"
 * va "Kassadan chiqdi"ga aynan teng (ilovadagi raqamlar bilan ham).
 * Har bir harakat bitta qismda bir marta sanaladi. Turkumlar ko'p
 * bo'lsa, kichiklari "Boshqalar"ga yig'iladi — ro'yxat cheksiz o'smaydi.
 */
export function composition(
  moves: readonly CashMove[],
  limits: { inflow: number; outflow: number } = { inflow: 4, outflow: 6 },
): { inflow: Part[]; outflow: Part[] } {
  const inflow = new Map<string, Part>();
  const outflow = new Map<string, Part>();
  for (const m of moves) {
    const k = kassaDelta(m);
    if (k === 0) continue;
    switch (m.kind) {
      case 'accept':
        bump(inflow, 'accept', 'Xodimlardan qabul qilindi', k);
        break;
      case 'income':
        bump(inflow, 'income', 'Qo\'lda kirim', k);
        break;
      case 'expense_back':
      case 'salary_back':
        bump(inflow, 'back', 'Bekor qilinganlar qaytdi', k);
        break;
      case 'withdraw':
        bump(outflow, 'withdraw', 'Pul olindi', -k);
        break;
      case 'salary':
        bump(outflow, 'salary', 'Maosh (avans, oylik)', -k);
        break;
      case 'expense': {
        const name = m.category?.trim() || 'Boshqa';
        bump(outflow, `x:${name}`, `Xarajat — ${name}`, -k);
        break;
      }
      default:
        break;
    }
  }
  return { inflow: topParts(inflow, limits.inflow), outflow: topParts(outflow, limits.outflow) };
}

/** Kattadan kichikka; `max` dan oshsa — oxirgilari bitta "Boshqalar" qismiga. */
function topParts(map: Map<string, Part>, max: number): Part[] {
  const all = [...map.values()].filter((p) => p.value >= 1).sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, 'uz'));
  if (all.length <= max) return all;
  const head = all.slice(0, Math.max(1, max - 1));
  const rest = all.slice(head.length);
  return [
    ...head,
    {
      key: 'rest',
      label: `Boshqalar (${rest.length} tur)`,
      value: rest.reduce((s, p) => s + p.value, 0),
      count: rest.reduce((s, p) => s + p.count, 0),
    },
  ];
}

/* ------------------------------------------------------------------ */
/* Chiqimlar                                                           */
/* ------------------------------------------------------------------ */

export type SourceKey = 'kassa' | 'hand' | 'personal' | 'unknown';

export const SOURCE_LABEL: Record<SourceKey, string> = {
  kassa: 'Kassadan',
  hand: 'Xodim qo\'lidagi puldan',
  personal: 'Shaxsiy puldan',
  unknown: 'Belgilanmagan',
};

export function sourceKey(e: Expense): SourceKey {
  return e.source ?? 'unknown';
}

export function sourceTotals(list: readonly Expense[]): Record<SourceKey, { amount: number; count: number }> {
  const out: Record<SourceKey, { amount: number; count: number }> = {
    kassa: { amount: 0, count: 0 },
    hand: { amount: 0, count: 0 },
    personal: { amount: 0, count: 0 },
    unknown: { amount: 0, count: 0 },
  };
  for (const e of list) {
    const k = sourceKey(e);
    out[k].amount += e.amount;
    out[k].count += 1;
  }
  return out;
}

/** Chiqim ostidagi qator: turkum (nomi bilan bir xil bo'lmasa) · izoh. */
export function expenseSub(e: Expense): string {
  const category = e.categoryName.trim() || 'Boshqa';
  const same = !!e.title.trim() && fold(e.title.trim()) === fold(category);
  return [same ? '' : category, e.note.trim()].filter(Boolean).join(' · ');
}

export function matchesExpense(e: Expense, query: string): boolean {
  const q = fold(query.trim());
  if (!q) return true;
  const hay = fold([e.title, e.categoryName, e.note, e.employeeName, e.createdByName].join(' '));
  return q.split(/\s+/).every((w) => hay.includes(w));
}
