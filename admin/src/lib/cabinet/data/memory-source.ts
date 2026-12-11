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
 *  * bo'sh natija — `null` (Firebase kabi).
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
  if (value === null || value === undefined) delete node[last];
  else node[last] = value;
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
        const v = evaluate(tree, spec);
        entry.last = JSON.stringify(v);
        listeners.add(entry);
        next(v);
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
      for (const l of listeners) {
        const v = evaluate(tree, l.spec);
        const json = JSON.stringify(v);
        if (json === l.last) continue;
        l.last = json;
        l.next(v);
      }
    },
    setOnline(v) {
      online = v;
      connection.forEach((cb) => cb(v));
    },
    tree: () => tree,
  };
}
