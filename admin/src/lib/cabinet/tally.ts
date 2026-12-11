/**
 * Ish hisobi va xizmat yig'indilari — ilovadagi `WorkTally`,
 * `UnitAmounts`, `service_tally.dart` ning nusxasi.
 */
import { asMap, hasNumericMeasure, num, UNITS, type Order, type PieceKind, type Unit, unitFromKey } from './model';

/* ------------------------------------------------------------------ */
/* Hajm                                                                */
/* ------------------------------------------------------------------ */

/** "145", "12,5" — bitta kasr xonasi, vergul bilan. */
export function formatQuantity(v: number): string {
  const rounded = Math.round(v * 10) / 10;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace('.', ',');
  // Minglik: "1 250".
  const [int, frac] = text.split(',');
  const grouped = int!.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return frac ? `${grouped},${frac}` : grouped;
}

export const UNIT_WORD: Record<Unit, string> = {
  m2: 'm²',
  metr: 'm',
  kg: 'kg',
  dona: 'dona',
  kichik: 'kichik',
  katta: 'katta',
};

/** Birlik bo'yicha yig'indi: "145 m² · 50 m · 4 kichik". */
export class UnitAmounts {
  private readonly byUnit = new Map<Unit, number>();

  static fromMap(raw: unknown): UnitAmounts {
    const out = new UnitAmounts();
    for (const [k, v] of Object.entries(asMap(raw))) {
      const unit = unitFromKey(k);
      if (unit && typeof v === 'number') out.add(unit, v);
    }
    return out;
  }

  add(unit: Unit | null, quantity: number): void {
    if (!unit || quantity === 0 || Number.isNaN(quantity)) return;
    const next = (this.byUnit.get(unit) ?? 0) + quantity;
    if (Math.abs(next) < 1e-6) this.byUnit.delete(unit);
    else this.byUnit.set(unit, next);
  }

  addAll(o: UnitAmounts): void {
    for (const [u, q] of o.byUnit) this.add(u, q);
  }

  of(unit: Unit): number {
    return this.byUnit.get(unit) ?? 0;
  }

  /** Musbat qiymatlar, birliklar tartibida. */
  entries(): [Unit, number][] {
    return UNITS.filter((u) => (this.byUnit.get(u) ?? 0) > 0).map((u) => [u, this.byUnit.get(u)!]);
  }

  get isEmpty(): boolean {
    return this.entries().length === 0;
  }

  label(separator = ' · ', empty = ''): string {
    const parts = this.entries().map(([u, q]) => `${formatQuantity(q)} ${UNIT_WORD[u]}`);
    return parts.length === 0 ? empty : parts.join(separator);
  }
}

/* ------------------------------------------------------------------ */
/* Xizmat bo'yicha yig'indi                                            */
/* ------------------------------------------------------------------ */

/** Bitta xizmat turining bitta birlikdagi yig'indisi. */
export interface ProductTally {
  /** Soni. */
  n: number;
  /** Hajm. */
  q: number;
  /** Mijoz narxi bo'yicha summa. */
  s: number;
  /** Yozilgan ishbayi. */
  p: number;
}

/** Xizmat → birlik kaliti (`m2`, …, `none`) → yig'indi. */
export type ProductTallies = Map<string, Map<string, ProductTally>>;

const emptyTally = (): ProductTally => ({ n: 0, q: 0, s: 0, p: 0 });
const isEmptyTally = (t: ProductTally) => t.n === 0 && t.q === 0 && t.s === 0 && t.p === 0;

function parseProducts(raw: unknown): ProductTallies {
  const out: ProductTallies = new Map();
  for (const [pid, units] of Object.entries(asMap(raw))) {
    if (!units || typeof units !== 'object') continue;
    const m = new Map<string, ProductTally>();
    for (const [u, v] of Object.entries(asMap(units))) {
      const r = asMap(v);
      const t = { n: Math.round(num(r.n)), q: num(r.q), s: num(r.s), p: num(r.p) };
      if (!isEmptyTally(t)) m.set(u, t);
    }
    if (m.size > 0) out.set(pid, m);
  }
  return out;
}

export function mergeInto(into: ProductTallies, from: ProductTallies): void {
  for (const [pid, units] of from) {
    let target = into.get(pid);
    if (!target) {
      target = new Map();
      into.set(pid, target);
    }
    for (const [u, t] of units) {
      const cur = target.get(u) ?? emptyTally();
      target.set(u, { n: cur.n + t.n, q: cur.q + t.q, s: cur.s + t.s, p: cur.p + t.p });
    }
  }
}

/** Buyurtmalardagi xizmatlar → xizmat → birlik → yig'indi ("Savdo jarayoni"). */
export function tallyItems(orders: Iterable<Order>): ProductTallies {
  const out: ProductTallies = new Map();
  for (const o of orders) {
    for (const i of o.items) {
      const pid = i.productId || '_';
      const unit = hasNumericMeasure(i) ? i.unit! : 'none';
      let units = out.get(pid);
      if (!units) {
        units = new Map();
        out.set(pid, units);
      }
      const t = units.get(unit) ?? emptyTally();
      t.n += 1;
      if (hasNumericMeasure(i)) t.q += i.quantity;
      t.s += i.price;
      units.set(unit, t);
    }
  }
  return out;
}

/** Buyurtmalardagi xizmat nomlari (mahsulot keyin o'chirilgan bo'lsa ham). */
export function itemNames(orders: Iterable<Order>): Map<string, string> {
  const out = new Map<string, string>();
  for (const o of orders) for (const i of o.items) if (i.productName) out.set(i.productId || '_', i.productName);
  return out;
}

export function talliesSum(t: ProductTallies): number {
  let s = 0;
  for (const units of t.values()) for (const u of units.values()) s += u.s;
  return s;
}

export function talliesCount(t: ProductTallies): number {
  let n = 0;
  for (const units of t.values()) for (const u of units.values()) n += u.n;
  return n;
}

const UNIT_ORDER = ['m2', 'metr', 'kg', 'dona', 'kichik', 'katta', 'none'];

/** Bitta birlik bo'lagi: "145 m²", "kichik: 2 ta", "3 ta". */
export function unitPartLabel(unitKey: string, t: ProductTally): string {
  const unit = unitFromKey(unitKey);
  const q = t.q > 0 ? formatQuantity(t.q) : String(t.n);
  switch (unit) {
    case 'm2':
      return `${q} m²`;
    case 'metr':
      return `${q} m`;
    case 'kg':
      return `${q} kg`;
    case 'dona':
      return `${q} dona`;
    case 'kichik':
      return `kichik: ${q} ta`;
    case 'katta':
      return `katta: ${q} ta`;
    default:
      return `${t.n} ta`;
  }
}

export interface ServiceRow {
  productId: string;
  name: string;
  /** Xizmatlar soni. */
  count: number;
  /** [birlik matni, summa] — birliklar tartibida. */
  parts: [string, number][];
  sum: number;
}

/** Yig'indi → qatorlar: eng ko'p summali xizmat tepada. */
export function serviceRows(
  tallies: ProductTallies,
  names: Map<string, string>,
  value: (t: ProductTally) => number = (t) => t.s,
): ServiceRow[] {
  const rows: ServiceRow[] = [];
  for (const [pid, units] of tallies) {
    const list = [...units.entries()]
      .filter(([, t]) => !isEmptyTally(t))
      .sort((a, b) => rank(a[0]) - rank(b[0]));
    if (list.length === 0) continue;
    const parts = list.map(([u, t]) => [unitPartLabel(u, t), value(t)] as [string, number]);
    rows.push({
      productId: pid,
      name: names.get(pid) ?? 'Boshqa xizmat',
      count: list.reduce((s, [, t]) => s + t.n, 0),
      parts,
      sum: parts.reduce((s, [, v]) => s + v, 0),
    });
  }
  return rows.sort((a, b) => b.sum - a.sum || a.name.localeCompare(b.name, 'uz'));
}

function rank(unitKey: string): number {
  const i = UNIT_ORDER.indexOf(unitKey);
  return i < 0 ? UNIT_ORDER.length : i;
}

/* ------------------------------------------------------------------ */
/* Xodimning ishi (`work_days/{kun}/{xodim}`)                          */
/* ------------------------------------------------------------------ */

/** Bitta xodimning bir kunlik (yoki bir necha kunlik yig'indi) ishi. */
export class WorkTally {
  name = '';
  readonly wash = new UnitAmounts();
  washN = 0;
  washPay = 0;
  readonly pack = new UnitAmounts();
  packN = 0;
  packPay = 0;
  /** Topshirishlar (oxirgi va bo'lib) — soni, xizmatlar summasi, ulush. */
  deliverN = 0;
  deliverSum = 0;
  deliverPay = 0;
  /** Olib kelgan buyurtmalari — soni, summa, ulush. */
  pickupN = 0;
  pickupSum = 0;
  pickupPay = 0;
  /** Qabul qilingan (yaratilgan) buyurtmalar; qat'iy rejimdagi ulush. */
  createN = 0;
  createPay = 0;
  /** Foiz rejimi: yaratgan buyurtmasi topshirilganda. */
  dispatchN = 0;
  dispatchSum = 0;
  dispatchPay = 0;
  /** Yuvgan xizmati qayta yuvishga qaytdi — soni va ushlab qolingan summa. */
  rewashN = 0;
  rewashPay = 0;
  /** Qayta yuvish jarimasi ("Ishxonam qoidalari"). */
  rewashFine = 0;
  readonly washBy: ProductTallies = new Map();
  readonly packBy: ProductTallies = new Map();
  readonly rewashBy: ProductTallies = new Map();

  constructor(name = '') {
    this.name = name;
  }

  static fromMap(raw: unknown): WorkTally {
    const m = asMap(raw);
    const w = new WorkTally(typeof m.name === 'string' ? m.name : '');
    w.wash.addAll(UnitAmounts.fromMap(m.wash));
    w.washN = Math.round(num(m.washN));
    w.washPay = num(m.washPay);
    w.pack.addAll(UnitAmounts.fromMap(m.pack));
    w.packN = Math.round(num(m.packN));
    w.packPay = num(m.packPay);
    w.deliverN = Math.round(num(m.deliverN));
    w.deliverSum = num(m.deliverSum);
    w.deliverPay = num(m.deliverPay);
    w.pickupN = Math.round(num(m.pickupN));
    w.pickupSum = num(m.pickupSum);
    w.pickupPay = num(m.pickupPay);
    w.createN = Math.round(num(m.createN));
    w.createPay = num(m.createPay);
    w.dispatchN = Math.round(num(m.dispatchN));
    w.dispatchSum = num(m.dispatchSum);
    w.dispatchPay = num(m.dispatchPay);
    w.rewashN = Math.round(num(m.rewashN));
    w.rewashPay = num(m.rewashPay);
    w.rewashFine = num(m.rewashFine);
    mergeInto(w.washBy, parseProducts(m.wp));
    mergeInto(w.packBy, parseProducts(m.pp));
    mergeInto(w.rewashBy, parseProducts(m.rp));
    return w;
  }

  get isEmpty(): boolean {
    return (
      this.washN === 0 &&
      this.packN === 0 &&
      this.deliverN === 0 &&
      this.pickupN === 0 &&
      this.createN === 0 &&
      this.dispatchN === 0 &&
      this.rewashN === 0
    );
  }

  addAll(o: WorkTally): void {
    if (!this.name) this.name = o.name;
    this.wash.addAll(o.wash);
    this.washN += o.washN;
    this.washPay += o.washPay;
    this.pack.addAll(o.pack);
    this.packN += o.packN;
    this.packPay += o.packPay;
    this.deliverN += o.deliverN;
    this.deliverSum += o.deliverSum;
    this.deliverPay += o.deliverPay;
    this.pickupN += o.pickupN;
    this.pickupSum += o.pickupSum;
    this.pickupPay += o.pickupPay;
    this.createN += o.createN;
    this.createPay += o.createPay;
    this.dispatchN += o.dispatchN;
    this.dispatchSum += o.dispatchSum;
    this.dispatchPay += o.dispatchPay;
    this.rewashN += o.rewashN;
    this.rewashPay += o.rewashPay;
    this.rewashFine += o.rewashFine;
    mergeInto(this.washBy, o.washBy);
    mergeInto(this.packBy, o.packBy);
    mergeInto(this.rewashBy, o.rewashBy);
  }

  /** Yuvish ishbayi (qayta yuvish ushlanmasidan keyin). */
  get washNet(): number {
    return this.washPay - this.rewashPay;
  }

  /** Dastavchik ishbayi: olib kelish + yetkazish. */
  get courierPay(): number {
    return this.deliverPay + this.pickupPay;
  }

  /** Dispetcher ishbayi. */
  get dispatcherPay(): number {
    return this.createPay + this.dispatchPay;
  }

  /** Ishbayi — faqat xodimga belgilangan ish turlari bo'yicha. */
  piecePay(kinds: Set<PieceKind>): number {
    let total = 0;
    if (kinds.has('wash')) total += this.washNet;
    if (kinds.has('pack')) total += this.packPay;
    if (kinds.has('courier')) total += this.courierPay;
    if (kinds.has('dispatch')) total += this.dispatcherPay;
    return total;
  }

  /** Barcha ish turlari bo'yicha (maosh sozlanmagan xodim uchun). */
  get allPiecePay(): number {
    return this.piecePay(new Set<PieceKind>(['wash', 'pack', 'courier', 'dispatch']));
  }
}

/** `work_days` xom tuguni → kun → xodim → ish. Faqat 8 raqamli kun kalitlari. */
export function parseWorkDays(raw: unknown): Map<string, Map<string, WorkTally>> {
  const out = new Map<string, Map<string, WorkTally>>();
  for (const [day, staff] of Object.entries(asMap(raw))) {
    if (!/^\d{8}$/.test(day)) continue;
    const m = new Map<string, WorkTally>();
    for (const [id, v] of Object.entries(asMap(staff))) {
      if (v && typeof v === 'object') m.set(id, WorkTally.fromMap(v));
    }
    out.set(day, m);
  }
  return out;
}

/** Kunlar bo'yicha yozuvlardan har bir xodimning JAMI ishi; [fromKey]–[toKey] oralig'ida. */
export function tallyByEmployee(
  days: Map<string, Map<string, WorkTally>>,
  fromKey?: string,
  toKey?: string,
): Map<string, WorkTally> {
  const out = new Map<string, WorkTally>();
  for (const [day, staff] of days) {
    if (fromKey !== undefined && day < fromKey) continue;
    if (toKey !== undefined && day > toKey) continue;
    for (const [id, w] of staff) {
      let acc = out.get(id);
      if (!acc) {
        acc = new WorkTally(w.name);
        out.set(id, acc);
      }
      acc.addAll(w);
    }
  }
  return out;
}

/** Butun jamoaning yig'indisi. */
export function teamTotal(team: Map<string, WorkTally>): WorkTally {
  const all = new WorkTally();
  for (const w of team.values()) all.addAll(w);
  return all;
}

/** Xodimning qisqa qatorlari: "Yuvdi: 124 m² · 41 m · 4 kichik". */
export function workLines(w: WorkTally, formatSom: (n: number) => string): { label: string; value: string }[] {
  const lines: { label: string; value: string }[] = [];
  if (w.washN > 0) lines.push({ label: 'Yuvdi', value: w.wash.label(' · ', `${w.washN} ta xizmat`) });
  if (w.packN > 0) lines.push({ label: 'Qadoqladi', value: w.pack.label(' · ', `${w.packN} ta xizmat`) });
  if (w.deliverN > 0) {
    lines.push({
      label: 'Topshirdi',
      value: w.deliverSum > 0 ? `${w.deliverN} marta · ${formatSom(w.deliverSum)}` : `${w.deliverN} marta`,
    });
  }
  if (w.pickupN > 0) lines.push({ label: 'Olib keldi', value: `${w.pickupN} ta buyurtma` });
  if (w.createN > 0) lines.push({ label: 'Qabul qildi', value: `${w.createN} ta buyurtma` });
  if (w.dispatchN > 0) lines.push({ label: 'Buyurtmasi topshirildi', value: `${w.dispatchN} ta` });
  if (w.rewashN > 0) lines.push({ label: 'Qayta yuvishga qaytdi', value: `${w.rewashN} ta` });
  return lines;
}
