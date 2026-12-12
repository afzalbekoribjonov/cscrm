/**
 * Kabinet davrlari — TOSHKENT kuni bo'yicha (UTC+5, yozgi vaqt yo'q).
 *
 * Nega alohida: ilova kunni telefon vaqti bilan hisoblaydi (O'zbekistonda
 * — Toshkent). Ega kabinetni boshqa mamlakatdan ochsa ham "bugun" va kun
 * chegaralari ilovadagi bilan AYNAN bir xil bo'lishi kerak — aks holda
 * kechki savdo "ertangi" kunga tushib, raqamlar ilovadan farq qiladi.
 *
 * Barcha vaqt — epoxadan millisekund (UTC); "kun boshi" — Toshkentdagi
 * 00:00 ning UTC qiymati.
 */

export const TZ = 5 * 3_600_000;
export const DAY = 86_400_000;
export const HOUR = 3_600_000;

/**
 * Ixtiyoriy oraliqning eng uzuni (kun). Taqqoslash davri ham shuncha —
 * brauzer eng ko'pi ~4 oylik yozuvni yuklaydi (ilovadagi oylik
 * hisobotdan og'ir emas). Uzoqroq davrlar — "Hisobotlar" bo'limida.
 */
export const MAX_RANGE_DAYS = 62;

export const MONTH_NAMES = [
  'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun',
  'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr',
] as const;

export const WEEKDAY_NAMES = [
  'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba', 'yakshanba',
] as const;

export const WEEKDAY_SHORT = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'] as const;

export interface Ymd {
  y: number;
  /** 1..12 */
  m: number;
  d: number;
}

const pad = (n: number) => String(n).padStart(2, '0');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function ymdOf(ms: number): Ymd {
  const d = new Date(ms + TZ);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate() };
}

/** Toshkentdagi kun boshi (00:00) — UTC millisekundda. */
export function dayStartOf(ms: number): number {
  return Math.floor((ms + TZ) / DAY) * DAY - TZ;
}

export function dayStartFromYmd(y: number, m: number, d: number): number {
  return Date.UTC(y, m - 1, d) - TZ;
}

export function addDays(dayStart: number, n: number): number {
  return dayStart + n * DAY;
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** `work_days` kaliti: "20261211". */
export function dayKeyOf(ms: number): string {
  const p = ymdOf(ms);
  return `${p.y}${pad(p.m)}${pad(p.d)}`;
}

/** Maosh oyi kaliti: "2026-12". */
export function monthKeyOf(ms: number): string {
  const p = ymdOf(ms);
  return `${p.y}-${pad(p.m)}`;
}

/** URL uchun: "2026-12-11". */
export function isoDayOf(ms: number): string {
  const p = ymdOf(ms);
  return `${p.y}-${pad(p.m)}-${pad(p.d)}`;
}

/** "2026-12-11" → kun boshi; noto'g'ri yoki mavjud bo'lmagan sana — null. */
export function parseIsoDay(value: string | null | undefined): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value ?? '');
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
  return dayStartFromYmd(y, mo, d);
}

/** Dushanba — 0, yakshanba — 6. */
export function weekdayOf(ms: number): number {
  return (new Date(ms + TZ).getUTCDay() + 6) % 7;
}

/** "11-dekabr" (joriy yilda) yoki "11-dekabr 2025". */
export function dayLabel(ms: number, now: number): string {
  const p = ymdOf(ms);
  const base = `${p.d}-${MONTH_NAMES[p.m - 1]}`;
  return p.y === ymdOf(now).y ? base : `${base} ${p.y}`;
}

/** "Dekabr 2026". */
export function monthLabel(y: number, m: number): string {
  return `${cap(MONTH_NAMES[m - 1]!)} ${y}`;
}

/* ------------------------------------------------------------------ */
/* Davr                                                                */
/* ------------------------------------------------------------------ */

export type PeriodKind = 'day' | 'range' | 'month';

/**
 * Tanlangan davr. `from` va `to` — KUN BOSHLARI, ikkalasi ham ichida
 * (bitta kun: `from === to`).
 */
export interface Period {
  kind: PeriodKind;
  from: number;
  to: number;
}

export function dayPeriod(ms: number): Period {
  const d = dayStartOf(ms);
  return { kind: 'day', from: d, to: d };
}

export function monthPeriod(y: number, m: number): Period {
  return { kind: 'month', from: dayStartFromYmd(y, m, 1), to: dayStartFromYmd(y, m, daysInMonth(y, m)) };
}

/** Oraliq — tartibi to'g'rilanadi; bitta kun bo'lsa `day`. */
export function rangePeriod(a: number, b: number): Period {
  const from = dayStartOf(Math.min(a, b));
  const to = dayStartOf(Math.max(a, b));
  return from === to ? { kind: 'day', from, to } : { kind: 'range', from, to };
}

/** Davrning oxirgi millisekundi (oxirgi kun 23:59:59.999). */
export function periodEnd(p: Period): number {
  return p.to + DAY - 1;
}

export function periodDays(p: Period): number {
  return Math.round((p.to - p.from) / DAY) + 1;
}

export function periodContains(p: Period, ms: number): boolean {
  return ms >= p.from && ms <= periodEnd(p);
}

export function samePeriod(a: Period, b: Period): boolean {
  return a.kind === b.kind && a.from === b.from && a.to === b.to;
}

/** Davr kunlari (kun boshlari) — eng ko'pi [MAX_RANGE_DAYS] + oy. */
export function periodDayStarts(p: Period): number[] {
  const n = Math.min(periodDays(p), 400);
  return Array.from({ length: n }, (_, i) => addDays(p.from, i));
}

/** Davrda hali kelmagan kun bormi (joriy oy, bugungi kun). */
export function periodReachesNow(p: Period, now: number): boolean {
  return periodEnd(p) >= now;
}

/**
 * Taqqoslash davri — o'sish/kamayishni hisoblash uchun.
 *
 *  * kun → oldingi kun;
 *  * N kunlik oraliq → undan oldingi N kun;
 *  * oy → o'tgan oy; joriy (tugamagan) oy esa o'tgan oyning XUDDI SHUNCHA
 *    kuni bilan (1–11-dekabr ↔ 1–11-noyabr) — aks holda yarim oy to'liq
 *    oy bilan solishtirilib, har doim "pasayish" ko'rinardi.
 */
export function comparisonPeriod(p: Period, now: number): Period {
  if (p.kind === 'month') {
    const { y, m } = ymdOf(p.from);
    const py = m === 1 ? y - 1 : y;
    const pm = m === 1 ? 12 : m - 1;
    const prev = monthPeriod(py, pm);
    if (!periodReachesNow(p, now)) return prev;
    const elapsed = Math.round((dayStartOf(now) - p.from) / DAY) + 1;
    const span = Math.min(elapsed, periodDays(prev));
    return { kind: span === 1 ? 'day' : 'range', from: prev.from, to: addDays(prev.from, span - 1) };
  }
  const n = periodDays(p);
  const to = addDays(p.from, -1);
  const from = addDays(p.from, -n);
  return { kind: n === 1 ? 'day' : 'range', from, to };
}

/** Oldingi/keyingi davr (kalendardagi ‹ › tugmalari). */
export function shiftPeriod(p: Period, dir: -1 | 1): Period {
  if (p.kind === 'month') {
    const { y, m } = ymdOf(p.from);
    const total = y * 12 + (m - 1) + dir;
    return monthPeriod(Math.floor(total / 12), (total % 12) + 1);
  }
  const n = periodDays(p);
  return { ...p, from: addDays(p.from, dir * n), to: addDays(p.to, dir * n) };
}

/**
 * Keyingi davr (› tugmasi). Kelajakda boshlansa — null (tugma o'chadi).
 * Oraliq bugundan oshib ketsa, oxiri BUGUNGA kesiladi: kelajak kunli
 * oraliq bo'lmaydi (URL'dan ham shunday davr qabul qilinmaydi).
 */
export function nextPeriod(p: Period, now: number): Period | null {
  const next = shiftPeriod(p, 1);
  const today = dayStartOf(now);
  if (next.from > today) return null;
  if (next.kind === 'range' && next.to > today) return rangePeriod(next.from, today);
  return next;
}

/** Keyingi davr kelajakda boshlanadimi (› tugmasi o'chiriladi). */
export function isFuturePeriod(p: Period, now: number): boolean {
  return p.from > dayStartOf(now);
}

/** "Bugun", "Kecha", "9-dekabr", "Dekabr 2026", "1–11-dekabr". */
export function periodLabel(p: Period, now: number): string {
  const today = dayStartOf(now);
  if (p.kind === 'day') {
    if (p.from === today) return 'Bugun';
    if (p.from === addDays(today, -1)) return 'Kecha';
    return dayLabel(p.from, now);
  }
  if (p.kind === 'month') {
    const { y, m } = ymdOf(p.from);
    return monthLabel(y, m);
  }
  const a = ymdOf(p.from);
  const b = ymdOf(p.to);
  const year = ymdOf(now).y;
  if (a.y === b.y && a.m === b.m) {
    const tail = `${b.d}-${MONTH_NAMES[b.m - 1]}`;
    return `${a.d}–${tail}${b.y === year ? '' : ` ${b.y}`}`;
  }
  if (a.y === b.y && b.y === year) return `${dayLabel(p.from, now)} – ${dayLabel(p.to, now)}`;
  return `${a.d}-${MONTH_NAMES[a.m - 1]} ${a.y} – ${b.d}-${MONTH_NAMES[b.m - 1]} ${b.y}`;
}

/** Davr ostidagi izoh: "Payshanba, 11-dekabr", "11 kun". */
export function periodCaption(p: Period, now: number): string {
  if (p.kind === 'day') return `${cap(WEEKDAY_NAMES[weekdayOf(p.from)]!)}, ${dayLabel(p.from, now)}`;
  const n = periodDays(p);
  if (p.kind === 'month' && periodReachesNow(p, now)) {
    const elapsed = Math.round((dayStartOf(now) - p.from) / DAY) + 1;
    return `${elapsed}-kun, oy davom etmoqda`;
  }
  return `${n} kun`;
}

export interface QuickPeriod {
  id: string;
  label: string;
  period: Period;
}

/** Tezkor tanlovlar. */
export function quickPeriods(now: number): QuickPeriod[] {
  const today = dayStartOf(now);
  const { y, m } = ymdOf(now);
  const prevY = m === 1 ? y - 1 : y;
  const prevM = m === 1 ? 12 : m - 1;
  return [
    { id: 'bugun', label: 'Bugun', period: dayPeriod(today) },
    { id: 'kecha', label: 'Kecha', period: dayPeriod(addDays(today, -1)) },
    { id: '7', label: '7 kun', period: rangePeriod(addDays(today, -6), today) },
    { id: '30', label: '30 kun', period: rangePeriod(addDays(today, -29), today) },
    { id: 'oy', label: 'Shu oy', period: monthPeriod(y, m) },
    { id: 'otgan-oy', label: 'O\'tgan oy', period: monthPeriod(prevY, prevM) },
  ];
}

/**
 * URL'dagi davr: `?kun=2026-12-11`, `?oy=2026-12`, `?dan=…&gacha=…`.
 *
 * Kelajakdagi kun, juda uzun oraliq yoki buzuq qiymat — "Bugun"ga
 * qaytadi: havola qo'lda o'zgartirilsa ham sahifa buzilmaydi.
 */
export function periodFromParams(params: URLSearchParams, now: number): Period {
  const today = dayStartOf(now);
  const fallback = dayPeriod(today);

  const month = /^(\d{4})-(\d{2})$/.exec(params.get('oy') ?? '');
  if (month) {
    const y = Number(month[1]);
    const m = Number(month[2]);
    if (m < 1 || m > 12) return fallback;
    const p = monthPeriod(y, m);
    return p.from > today ? fallback : p;
  }

  const from = parseIsoDay(params.get('dan'));
  const to = parseIsoDay(params.get('gacha'));
  if (from !== null && to !== null) {
    const p = rangePeriod(from, to);
    if (p.to > today || periodDays(p) > MAX_RANGE_DAYS) return fallback;
    return p;
  }

  const day = parseIsoDay(params.get('kun'));
  if (day !== null && day <= today) return dayPeriod(day);
  return fallback;
}

/** Davr → URL parametrlari. "Bugun" — bo'sh (toza havola). */
export function periodToParams(p: Period, now: number): Record<string, string> {
  if (p.kind === 'month') {
    const { y, m } = ymdOf(p.from);
    return { oy: `${y}-${pad(m)}` };
  }
  if (p.kind === 'range') return { dan: isoDayOf(p.from), gacha: isoDayOf(p.to) };
  if (p.from === dayStartOf(now)) return {};
  return { kun: isoDayOf(p.from) };
}

/**
 * Davrdan OLDINGI qo'shimcha oyna — taqqoslash va dinamika uchun.
 *
 *  * kun → oldingi 13 kun (14 kunlik grafik; kecha ham shu ichida);
 *  * oraliq va oy → faqat taqqoslash davri (joriy oyda — o'tgan oyning
 *    shuncha kuni, butun oy emas).
 *
 * Davrning o'zi bilan KESISHMAYDI: bir yozuv ikki marta yuklanmaydi va
 * joriy raqamlar qo'shimcha ma'lumotni kutmasdan chiqadi.
 */
export function extraWindow(p: Period, now: number): Period {
  if (p.kind === 'day') return { kind: 'range', from: addDays(p.from, -13), to: addDays(p.from, -1) };
  return comparisonPeriod(p, now);
}

/** Grafikda ko'rsatiladigan kunlar: bitta kun — 14 kunlik oyna, aks holda davrning o'zi. */
export function trendDays(p: Period): number[] {
  if (p.kind === 'day') return Array.from({ length: 14 }, (_, i) => addDays(p.from, i - 13));
  return periodDayStarts(p);
}
