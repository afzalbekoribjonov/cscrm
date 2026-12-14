import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import { type CabinetSource, type QuerySpec, specKey } from './source';

export interface QueryState {
  data: unknown;
  error: unknown;
  loading: boolean;
  updatedAt: number | null;
}

const INITIAL: QueryState = { data: undefined, error: null, loading: true, updatedAt: null };

interface Entry {
  spec: QuerySpec;
  state: QueryState;
  listeners: Set<() => void>;
  stop: (() => void) | null;
  timer: ReturnType<typeof setTimeout> | null;
}

/** Ishlatilmay qolgan so'rov shuncha vaqt ochiq turadi (5 daqiqa). */
export const LINGER_MS = 5 * 60_000;
/** Bir vaqtda ochiq turadigan ishlatilmagan so'rovlar chegarasi. */
export const MAX_IDLE = 24;

/**
 * Jonli so'rovlar ombori.
 *
 *  * Bir xil so'rov (masalan "bugungi topshirilganlar") bir nechta blokda
 *    kerak bo'lsa ham bazaga BITTA tinglovchi qo'yiladi.
 *  * Sahifadan chiqilganda yoki davr o'zgartirilganda tinglovchi darhol
 *    yopilmaydi — [graceMs] (5 daqiqa) ochiq turadi. Firebase tinglovchi
 *    ochiq turganda faqat O'ZGARISHni yuboradi, qayta ochilganda esa
 *    hammasini qaytadan yuklaydi. Ya'ni ega Bosh sahifa → Hisobotlar →
 *    Kassa → Bosh sahifa bo'ylab yursa, bir davr ma'lumoti BIR MARTA
 *    yuklanadi (Firebase trafigi va limiti tejaladi).
 *  * Ishlatilmay turgan so'rovlar [maxIdle] tadan oshsa, eng eskisi darhol
 *    yopiladi — kalendarda kunma-kun yurilganda ham ochiq tinglovchilar
 *    soni cheklangan qoladi.
 */
export class LiveStore {
  private readonly entries = new Map<string, Entry>();
  /** Tinglovchisiz, yopilishni kutayotganlar — eng eskisi birinchi. */
  private readonly idle = new Set<Entry>();
  private pending = 0;
  private readonly pendingListeners = new Set<() => void>();

  constructor(
    private readonly source: CabinetSource,
    private readonly graceMs = LINGER_MS,
    private readonly maxIdle = MAX_IDLE,
  ) {}

  private entry(spec: QuerySpec): Entry {
    const key = specKey(spec);
    let e = this.entries.get(key);
    if (!e) {
      e = { spec, state: INITIAL, listeners: new Set(), stop: null, timer: null };
      this.entries.set(key, e);
    }
    return e;
  }

  private start(e: Entry): void {
    e.stop = this.source.listen(
      e.spec,
      (value) => {
        e.state = { data: value, error: null, loading: false, updatedAt: Date.now() };
        e.listeners.forEach((l) => l());
      },
      (error) => {
        e.state = { ...e.state, error, loading: false };
        e.listeners.forEach((l) => l());
      },
    );
  }

  snapshot(spec: QuerySpec): QueryState {
    return this.entries.get(specKey(spec))?.state ?? INITIAL;
  }

  subscribe(spec: QuerySpec, listener: () => void): () => void {
    const e = this.entry(spec);
    e.listeners.add(listener);
    if (e.timer) {
      clearTimeout(e.timer);
      e.timer = null;
    }
    this.idle.delete(e);
    if (!e.stop) this.start(e);
    return () => {
      e.listeners.delete(listener);
      if (e.listeners.size > 0 || e.timer) return;
      e.timer = setTimeout(() => this.close(e), this.graceMs);
      this.idle.add(e);
      // Chegara: eng eski ishlatilmaganini darhol yopamiz.
      while (this.idle.size > this.maxIdle) {
        const oldest = this.idle.values().next().value as Entry;
        this.close(oldest);
      }
    };
  }

  private close(e: Entry): void {
    if (e.timer) clearTimeout(e.timer);
    e.timer = null;
    this.idle.delete(e);
    if (e.listeners.size > 0) return;
    e.stop?.();
    e.stop = null;
    // Shu kalitda boshqa (yangi) yozuv turgan bo'lsa — unga tegilmaydi.
    const key = specKey(e.spec);
    if (this.entries.get(key) === e) this.entries.delete(key);
  }

  /** Ochiq (bazaga ulangan) so'rovlar soni — sinov va kuzatuv uchun. */
  get openCount(): number {
    let n = 0;
    for (const e of this.entries.values()) if (e.stop) n++;
    return n;
  }

  /** Xatoli so'rovlarni qayta boshlaydi (masalan, ruxsat tiklangach). */
  retryFailed(): void {
    for (const e of this.entries.values()) {
      if (!e.state.error) continue;
      e.stop?.();
      e.state = { ...INITIAL, data: e.state.data };
      e.listeners.forEach((l) => l());
      this.start(e);
    }
  }

  /** Hamma tinglovchini yopadi (chiqishda). */
  dispose(): void {
    for (const e of this.entries.values()) {
      if (e.timer) clearTimeout(e.timer);
      e.stop?.();
    }
    this.entries.clear();
    this.idle.clear();
  }

  onConnection(cb: (online: boolean) => void): () => void {
    return this.source.onConnection(cb);
  }

  /**
   * Atomar yozuv. Server tasdig'igacha "kutilayotgan" sanaladi — bu
   * paytda sahifani yopishga urinilsa brauzer ogohlantiradi (pul yozuvi
   * yo'qolmasin).
   */
  async write(updates: Record<string, unknown>): Promise<void> {
    this.setPending(this.pending + 1);
    try {
      await this.source.update(updates);
    } finally {
      this.setPending(this.pending - 1);
    }
  }

  newKey(path: string): string {
    return this.source.newKey(path);
  }

  get pendingWrites(): number {
    return this.pending;
  }

  onPending(cb: () => void): () => void {
    this.pendingListeners.add(cb);
    return () => this.pendingListeners.delete(cb);
  }

  private setPending(n: number): void {
    this.pending = Math.max(0, n);
    this.pendingListeners.forEach((l) => l());
  }
}

/* ------------------------------------------------------------------ */
/* React                                                               */
/* ------------------------------------------------------------------ */

export interface CabinetData {
  store: LiveStore;
  tenantId: string;
  /** Egasining Firebase UID'i — "Boshqaruvchi (siz)" yorlig'i uchun. */
  ownerUid: string;
  /** Sinov uchun "hozir". */
  now?: () => number;
}

const Ctx = createContext<CabinetData | null>(null);

export function CabinetDataProvider({ value, children }: { value: CabinetData; children: ReactNode }) {
  useEffect(() => () => value.store.dispose(), [value.store]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCabinetData(): CabinetData {
  const v = useContext(Ctx);
  if (!v) throw new Error('CabinetDataProvider yo\'q');
  return v;
}

const NOOP_SUBSCRIBE = () => () => {};

export interface Live<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  updatedAt: number | null;
}

/**
 * Jonli so'rov. [parse] faqat xom ma'lumot o'zgarganda chaqiriladi —
 * katta buyurtma ro'yxati har renderda qayta o'qilmaydi.
 * `spec === null` — so'rov hali kerak emas.
 */
export function useLive<T>(spec: QuerySpec | null, parse: (raw: unknown) => T): Live<T> {
  const { store } = useCabinetData();
  const key = spec ? specKey(spec) : '';
  // Spec obyekti har renderda yangi — kalit bo'yicha barqarorlashtiramiz.
  const specRef = useRef(spec);
  if (spec && specKey(specRef.current ?? spec) !== key) specRef.current = spec;
  if (spec && !specRef.current) specRef.current = spec;

  const subscribe = useCallback(
    (cb: () => void) => (key && specRef.current ? store.subscribe(specRef.current, cb) : NOOP_SUBSCRIBE()),
    [store, key],
  );
  const getSnapshot = useCallback(
    () => (key && specRef.current ? store.snapshot(specRef.current) : INITIAL),
    [store, key],
  );
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);

  const parseRef = useRef(parse);
  parseRef.current = parse;
  const data = useMemo(
    () => (state.data === undefined ? undefined : parseRef.current(state.data)),
    [state.data],
  );
  return { data, error: state.error, loading: !key ? false : state.loading, updatedAt: state.updatedAt };
}

/** Bazaga ulanish holati: `null` — hali aniq emas. */
export function useOnline(): boolean | null {
  const { store } = useCabinetData();
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => store.onConnection(setOnline), [store]);
  return online;
}

/** Server tasdig'ini kutayotgan yozuvlar soni. */
export function usePendingWrites(): number {
  const { store } = useCabinetData();
  const subscribe = useCallback((cb: () => void) => store.onPending(cb), [store]);
  const get = useCallback(() => store.pendingWrites, [store]);
  return useSyncExternalStore(subscribe, get, get);
}

/**
 * Yozuv hali serverga yetmagan bo'lsa — sahifani yopish yoki yangilashda
 * brauzer ogohlantiradi (veb-ilovada yuborilmagan yozuv sahifa bilan
 * birga yo'qoladi).
 */
export function useUnsavedGuard(): void {
  const pending = usePendingWrites();
  useEffect(() => {
    if (pending === 0) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      // Eski brauzerlar uchun.
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [pending]);
}
