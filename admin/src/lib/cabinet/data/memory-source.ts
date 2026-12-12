import { incrementOf, isServerTime, makePushIdGenerator } from '../cash';
import type { CabinetSource, QuerySpec } from './source';

type Raw = Record<string, unknown>;

/**
 * Xotiradagi manba — Firebase so'rovlarining AYNAN o'sha ma'nosi bilan
 * (ko'rib chiqish sahifasi va sinovlar uchun; jonli bazaga tegilmaydi).
 *
 *  * `orderByChild`: maydoni yo'q yozuvlar eng boshda (null), keyin
 *    false < true < sonlar < matnlar < obyektlar — Firebase tartibi;
 *  * `orderByKey`: raqamli kalitlar son bo'yicha, keyin matnlar;
 *  * `startAt`/`endAt` — chegaralar ichida; `limitToLast` — oxirgi N ta;
 *  * bo'sh natija — `null` (Firebase kabi);
 *  * `update` — atomar: hamma yo'l birga yoziladi, server qiymatlari
 *    (vaqt, `increment`) hisoblanadi, bo'shab qolgan tugun yo'qoladi;
 *    internet yo'q paytda mahalliy ko'rinadi, tasdiq esa aloqa
 *    tiklangach keladi (Firebase SDK kabi).
 */
export interface MemorySource extends CabinetSource {
  /** Biznes ildiziga nisbatan yo'lga yozadi (`null` — o'chiradi). Tinglovchilar yangilanadi. */
  set(path: string, value: unknown): void;
  setOnline(online: boolean): void;
  /** Hozirgi daraxt (sinov uchun). */
  tree(): Raw;
}

const rank = (v: unknown): number => {
  if (v === null || v === undefined) return 0;
  if (v === false) return 1;
  if (v === true) return 2;
  if (typeof v === 'number') return 3;
  if (typeof v === 'string') return 4;
  return 5;
};

function compareValues(a: unknown, b: unknown): number {
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (ra === 3) return (a as number) - (b as number);
  if (ra === 4) return (a as string) < (b as string) ? -1 : (a as string) > (b as string) ? 1 : 0;
  return 0;
}

const INT_KEY = /^-?[1-9]\d{0,9}$|^0$/;

function compareKeys(a: string, b: string): number {
  const ai = INT_KEY.test(a) && Math.abs(Number(a)) <= 2_147_483_647;
  const bi = INT_KEY.test(b) && Math.abs(Number(b)) <= 2_147_483_647;
  if (ai && bi) return Number(a) - Number(b);
  if (ai) return -1;
  if (bi) return 1;
  return a < b ? -1 : a > b ? 1 : 0;
}

function read(tree: Raw, path: string): unknown {
  let node: unknown = tree;
  for (const seg of path.split('/').filter(Boolean)) {
    if (!node || typeof node !== 'object') return null;
    node = (node as Raw)[seg];
  }
  return node ?? null;
}

function write(tree: Raw, path: string, value: unknown): void {
  const segs = path.split('/').filter(Boolean);
  if (segs.length === 0) throw new Error('Bo\'sh yo\'l');
  let node = tree;
  for (const seg of segs.slice(0, -1)) {
    const next = node[seg];
    if (!next || typeof next !== 'object') node[seg] = {};
    node = node[seg] as Raw;
  }
  const last = segs[segs.length - 1]!;
  if (value === null || value === undefined) {
    delete node[last];
    prune(tree, segs.slice(0, -1));
  } else node[last] = value;
}

/** Bolasi qolmagan tugun Firebase'da mavjud emas — olib tashlanadi. */
function prune(tree: Raw, segs: string[]): void {
  for (let n = segs.length; n > 0; n--) {
    const parent = n === 1 ? tree : (read(tree, segs.slice(0, n - 1).join('/')) as Raw | null);
    const key = segs[n - 1]!;
    const node = parent?.[key];
    if (!parent || !node || typeof node !== 'object' || Object.keys(node as Raw).length > 0) return;
    delete parent[key];
  }
}

/** Server qiymatlarini hisoblaydi: vaqt → `now`, `increment` → joriy + n. */
function resolveValue(value: unknown, current: unknown, now: number): unknown {
  if (value === null || value === undefined) return null;
  if (isServerTime(value)) return now;
  const by = incrementOf(value);
  if (by !== null) return (typeof current === 'number' && Number.isFinite(current) ? current : 0) + by;
  if (typeof value !== 'object' || Array.isArray(value)) return structuredClone(value);
  const out: Raw = {};
  const cur = current && typeof current === 'object' ? (current as Raw) : {};
  for (const [k, v] of Object.entries(value as Raw)) {
    const r = resolveValue(v, cur[k], now);
    if (r !== null) out[k] = r;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/** So'rov natijasi — Firebase `snapshot.val()` bilan bir xil shaklda. */
export function evaluate(tree: Raw, spec: QuerySpec): unknown {
  const value = read(tree, spec.path);
  const isQuery =
    spec.orderByKey || spec.orderByChild || spec.startAt !== undefined || spec.endAt !== undefined ||
    spec.equalTo !== undefined || spec.limitToLast !== undefined;
  if (!isQuery) return value;
  if (!value || typeof value !== 'object') return null;

  let entries = Object.entries(value as Raw);
  if (spec.orderByKey) {
    entries.sort(([a], [b]) => compareKeys(a, b));
    const k = (x: number | string | boolean | undefined) => (x === undefined ? undefined : String(x));
    const start = k(spec.startAt);
    const end = k(spec.endAt);
    const eq = k(spec.equalTo as string | undefined);
    entries = entries.filter(([key]) => {
      if (eq !== undefined) return key === eq;
      if (start !== undefined && compareKeys(key, start) < 0) return false;
      if (end !== undefined && compareKeys(key, end) > 0) return false;
      return true;
    });
  } else {
    const child = spec.orderByChild;
    const valueOf = (v: unknown) =>
      child ? (v && typeof v === 'object' ? ((v as Raw)[child] ?? null) : null) : v;
    entries.sort(([ka, a], [kb, b]) => compareValues(valueOf(a), valueOf(b)) || compareKeys(ka, kb));
    entries = entries.filter(([, v]) => {
      const x = valueOf(v);
      if (spec.equalTo !== undefined) return compareValues(x, spec.equalTo) === 0 && rank(x) === rank(spec.equalTo);
      if (spec.startAt !== undefined && compareValues(x, spec.startAt) < 0) return false;
      if (spec.endAt !== undefined && compareValues(x, spec.endAt) > 0) return false;
      return true;
    });
  }
  if (spec.limitToLast !== undefined) entries = entries.slice(-spec.limitToLast);
  return entries.length === 0 ? null : Object.fromEntries(entries);
}

export function memorySource(
  initial: Raw,
  opts: {
    /** Ruxsat berilmagan yo'llar (qoidalar joylanmagan holat). */
    denied?: string[];
    /** Birinchi javob kechikishi — tarmoqni taqlid qiladi. */
    delayMs?: number;
    /** Yozuv tasdig'i kechikishi (server javobi). */
    writeDelayMs?: number;
    /** Hamma yozuv rad etiladi (to'xtatilgan biznes). */
    readOnly?: boolean;
    /** Server vaqti (`{'.sv': 'timestamp'}`). */
    now?: () => number;
  } = {},
): MemorySource {
  const tree: Raw = structuredClone(initial);
  const listeners = new Set<{ spec: QuerySpec; next: (v: unknown) => void; last: string | undefined }>();
  const connection = new Set<(online: boolean) => void>();
  let online = true;
  const delay = opts.delayMs ?? 0;
  const later = (fn: () => void) => (delay > 0 ? setTimeout(fn, delay) : queueMicrotask(fn));

  const isDenied = (path: string) =>
    (opts.denied ?? []).some((p) => path === p || path.startsWith(`${p}/`));
  const clock = opts.now ?? Date.now;
  const pushId = makePushIdGenerator();
  /** Aloqa tiklanishini kutayotgan yozuvlar tasdig'i. */
  let waiting: (() => void)[] = [];

  // Har bir tinglovchiga YANGI nusxa (Firebase'dagi `snap.val()` kabi):
  // ichki daraxtning o'zi berilsa, joyida o'zgargan obyektni React
  // "o'zgarmagan" deb hisoblardi.
  const fresh = (json: string): unknown => JSON.parse(json) as unknown;
  const notify = () => {
    for (const l of listeners) {
      const json = JSON.stringify(evaluate(tree, l.spec));
      if (json === l.last) continue;
      l.last = json;
      l.next(fresh(json));
    }
  };

  return {
    listen(spec, next, fail) {
      let active = true;
      if (isDenied(spec.path)) {
        later(() => active && fail(new Error('PERMISSION_DENIED: Permission denied')));
        return () => {
          active = false;
        };
      }
      const entry = { spec, next, last: undefined as string | undefined };
      later(() => {
        if (!active) return;
        const json = JSON.stringify(evaluate(tree, spec));
        entry.last = json;
        listeners.add(entry);
        next(fresh(json));
      });
      return () => {
        active = false;
        listeners.delete(entry);
      };
    },
    onConnection(cb) {
      connection.add(cb);
      queueMicrotask(() => connection.has(cb) && cb(online));
      return () => connection.delete(cb);
    },
    set(path, value) {
      write(tree, path, value === undefined ? null : structuredClone(value));
      notify();
    },
    update(updates) {
      const paths = Object.keys(updates).map((p) => p.split('/').filter(Boolean).join('/'));
      // Firebase kabi: bir yo'l boshqasining ichida bo'lsa — xato.
      const sorted = [...paths].sort();
      for (let i = 0; i + 1 < sorted.length; i++) {
        if (sorted[i + 1]!.startsWith(`${sorted[i]}/`) || sorted[i + 1] === sorted[i]) {
          return Promise.reject(new Error(`update: ${sorted[i]} yo'li ${sorted[i + 1]} ning ichida`));
        }
      }
      if (paths.some((p) => !p)) return Promise.reject(new Error('update: bo\'sh yo\'l'));
      if (opts.readOnly || paths.some(isDenied)) {
        return Promise.reject(new Error('PERMISSION_DENIED: Permission denied'));
      }
      const ts = clock();
      for (const [path, value] of Object.entries(updates)) {
        write(tree, path, resolveValue(value, read(tree, path), ts));
      }
      notify();
      if (!online) return new Promise<void>((resolve) => waiting.push(resolve));
      const wait = opts.writeDelayMs ?? 0;
      return wait > 0 ? new Promise<void>((resolve) => setTimeout(resolve, wait)) : Promise.resolve();
    },
    newKey() {
      return pushId(clock());
    },
    setOnline(v) {
      online = v;
      connection.forEach((cb) => cb(v));
      if (v && waiting.length > 0) {
        const done = waiting;
        waiting = [];
        done.forEach((resolve) => resolve());
      }
    },
    tree: () => tree,
  };
}
