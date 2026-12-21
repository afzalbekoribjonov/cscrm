/**
 * Servisni ish vaqtida uyg'oq tutish (Render bepul tarifi).
 *
 * MUAMMO: Render bepul servisni 15 daqiqa davomida kiruvchi so'rov
 * bo'lmasa to'xtatadi. Keyingi so'rov servis qayta ko'tarilguncha ~1
 * daqiqa kutadi — ilova, sayt va bot "sekin" bo'lib ko'rinadi.
 *
 * ASOSIY YECHIM — tashqi kuzatuv: UptimeRobot har 10 daqiqada
 * `/api/v1/ping` ni tekshiradi (kecha-kunduz) va servis uxlamaydi.
 *
 * BU MODUL — ZAXIRA: server o'zining OCHIQ manziliga (`RENDER_EXTERNAL_URL`)
 * har 5 daqiqada `/api/v1/ping` yuboradi. So'rov internet orqali Render'ning
 * kirish nuqtasidan o'tadi — tashqaridan kelgan so'rov hisoblanadi. Kerakligi:
 * UptimeRobot bitta tekshiruvni o'tkazib yuborsa, oraliq 20 daqiqa bo'ladi
 * (15 dan ko'p) va servis uxlab qolardi — ish vaqtida bu ping bunga yo'l
 * qo'ymaydi. Servis baribir uyg'oq bo'lgani uchun qo'shimcha soat sarflanmaydi.
 *
 * NEGA FAQAT ISH VAQTIDA (sukut bo'yicha Toshkent vaqti 06:00–24:00): bepul
 * tarifda ish maydoniga oyiga 750 soat beriladi, kecha-kunduz ishlash 31
 * kunlik oyda 744 soat. Tashqi kuzatuv o'chirilsa, zaxira ping servisni
 * o'zi 24/7 ushlab turmasin: oshib ketsa Render BARCHA bepul servislarni
 * oy oxirigacha to'xtatadi.
 *
 * Pullik tarifda servis uxlamaydi — u yerda `KEEP_AWAKE=off`.
 */

/** Soatlar oralig'i, Toshkent vaqti: `[from, to)`. `from > to` — yarim tundan o'tadi. */
export interface AwakeWindow {
  from: number;
  to: number;
}

/** Toshkent: UTC+5, yozgi vaqt yo'q. */
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

export const DEFAULT_KEEP_AWAKE = '6-24';

/**
 * `KEEP_AWAKE` sozlamasi:
 *  * `6-24` — 06:00 dan 24:00 gacha (sukut);
 *  * `22-6` — yarim tundan o'tuvchi oraliq ham bo'ladi;
 *  * `always` (`0-24`) — kecha-kunduz;
 *  * `off` — o'chiq.
 *
 * `null` — o'chiq; `'invalid'` — tushunarsiz qiymat (server ishga
 * tushmaydi: xato sozlama jimgina e'tiborsiz qolmasin).
 */
export function parseAwakeWindow(raw: string): AwakeWindow | null | 'invalid' {
  const value = raw.trim().toLowerCase();
  if (['off', 'false', 'no', '0', 'none'].includes(value)) return null;
  if (['always', 'on', 'true', '24/7'].includes(value)) return { from: 0, to: 24 };
  const m = /^(\d{1,2})\s*-\s*(\d{1,2})$/.exec(value);
  if (!m) return 'invalid';
  const from = Number(m[1]);
  // `6-0` — "yarim tungacha" degani: `6-24` bilan bir xil.
  const to = Number(m[2]) === 0 ? 24 : Number(m[2]);
  if (from > 23 || to > 24 || from === to) return 'invalid';
  return { from, to };
}

export function tashkentHour(now: number): number {
  return new Date(now + TASHKENT_OFFSET_MS).getUTCHours();
}

export function isAwakeTime(now: number, window: AwakeWindow): boolean {
  const hour = tashkentHour(now);
  return window.from < window.to
    ? hour >= window.from && hour < window.to
    : hour >= window.from || hour < window.to;
}

export function describeWindow(window: AwakeWindow): string {
  if (window.from === 0 && window.to === 24) return 'kecha-kunduz';
  const hh = (h: number) => `${String(h).padStart(2, '0')}:00`;
  return `${hh(window.from)}–${hh(window.to)} (Toshkent vaqti)`;
}

/** Oyiga taxminan necha soat uyg'oq turadi (31 kun) — jurnal uchun. */
export function hoursPerMonth(window: AwakeWindow): number {
  const perDay = window.from < window.to ? window.to - window.from : 24 - window.from + window.to;
  return perDay * 31;
}

type FetchLike = (
  url: string,
  init: { signal: AbortSignal; headers: Record<string, string> },
) => Promise<{ ok: boolean; status: number }>;

export interface KeepAwakeOptions {
  /** To'liq manzil: `https://<servis>.onrender.com/api/v1/ping`. */
  url: string;
  window: AwakeWindow;
  intervalMs?: number;
  fetchImpl?: FetchLike;
  now?: () => number;
  onError?: (message: string) => void;
}

export interface KeepAwake {
  /** Bitta ping (oraliqdan tashqarida — hech narsa qilmaydi). Sinov uchun ochiq. */
  tick(): Promise<void>;
  stop(): void;
}

export function startKeepAwake(options: KeepAwakeOptions): KeepAwake {
  const {
    url,
    window,
    intervalMs = 5 * 60_000,
    fetchImpl = fetch as unknown as FetchLike,
    now = Date.now,
    onError = () => undefined,
  } = options;

  async function tick(): Promise<void> {
    if (!isAwakeTime(now(), window)) return;
    try {
      const res = await fetchImpl(url, {
        signal: AbortSignal.timeout(30_000),
        headers: { 'user-agent': 'cscrm-keep-awake' },
      });
      if (!res.ok) onError(`ping javobi ${res.status}`);
    } catch (err) {
      onError(err instanceof Error ? err.message : String(err));
    }
  }

  const timer = setInterval(() => {
    void tick();
  }, intervalMs);
  // Jarayonni faqat shu taymer tirik ushlab turmasin (to'xtash paytida).
  timer.unref();

  return {
    tick,
    stop: () => clearInterval(timer),
  };
}
