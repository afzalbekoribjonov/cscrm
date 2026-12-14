/**
 * Kabinet ma'lumot modeli — ilovadagi Dart modellarining (app/lib/models)
 * AYNAN nusxasi. Bazadagi xom JSON'dan HIMOYALANGAN holda o'qiladi:
 * maydon yo'q, turi boshqa yoki eski yozuv — sahifa yiqilmaydi, qiymat
 * ilovadagidek standartga tushadi.
 */

/* ------------------------------------------------------------------ */
/* Yordamchilar                                                        */
/* ------------------------------------------------------------------ */

export type Raw = Record<string, unknown>;

export function asMap(v: unknown): Raw {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Raw) : arrayAsMap(v);
}

/** Firebase ketma-ket raqamli kalitlarni massiv qilib qaytarishi mumkin. */
function arrayAsMap(v: unknown): Raw {
  if (!Array.isArray(v)) return {};
  const out: Raw = {};
  v.forEach((item, i) => {
    if (item !== null && item !== undefined) out[String(i)] = item;
  });
  return out;
}

export function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

function optNum(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
}

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

/** Musbat vaqt belgisi bo'lmasa — undefined (ilovadagi `ActorStamp.read`). */
function stamp(v: unknown): number | undefined {
  const n = optNum(v);
  return n !== undefined && n > 0 ? Math.trunc(n) : undefined;
}

/** Ilovadagi to'lov yorliqlari (app/lib/utils/delivery_stats.dart). */
export const CASH_LABEL = 'Naqd pul';
export const CARD_LABEL = 'Karta';

/* ------------------------------------------------------------------ */
/* O'lchov birligi                                                     */
/* ------------------------------------------------------------------ */

export const UNITS = ['m2', 'metr', 'kg', 'dona', 'kichik', 'katta'] as const;
export type Unit = (typeof UNITS)[number];

export function unitFromKey(key: unknown): Unit | null {
  return typeof key === 'string' && (UNITS as readonly string[]).includes(key) ? (key as Unit) : null;
}

/**
 * Eski yozuvlar: raqamli maydon yo'q, faqat formatlangan matn
 * ("2×3 m (6 m²)", "katta", "5 kg"). `parseLegacyHajm` ning nusxasi.
 */
export function parseLegacyHajm(hajm: string): { unit: Unit; quantity: number } | null {
  const text = hajm.trim();
  if (!text) return null;
  const area = /\(([\d.]+)\s*m²\)/.exec(text);
  if (area) {
    const v = Number.parseFloat(area[1]!);
    if (Number.isFinite(v)) return { unit: 'm2', quantity: v };
  }
  const lower = text.toLowerCase();
  if (lower === 'katta') return { unit: 'katta', quantity: 1 };
  if (lower === 'kichik') return { unit: 'kichik', quantity: 1 };
  const simple = /^([\d.]+)\s*(kg|dona|m)$/.exec(text);
  if (simple) {
    const v = Number.parseFloat(simple[1]!);
    if (!Number.isFinite(v)) return null;
    return { unit: simple[2] === 'kg' ? 'kg' : simple[2] === 'dona' ? 'dona' : 'metr', quantity: v };
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Buyurtma                                                            */
/* ------------------------------------------------------------------ */

export type OrderStatus = 'olib_kelish' | 'ishni_boshlash' | 'yuvishda' | 'yetgazishga_tayyor' | 'yetgazildi';
const ORDER_STATUSES: readonly OrderStatus[] = ['olib_kelish', 'ishni_boshlash', 'yuvishda', 'yetgazishga_tayyor', 'yetgazildi'];

export type DeliveryType = 'olib_kelish' | 'ozi_keldi';

export type ItemStatus = 'navbatda' | 'yuvilmoqda' | 'qadoqlashda' | 'tayyor' | 'qayta_yuvildi';
const ITEM_STATUSES: readonly ItemStatus[] = ['navbatda', 'yuvilmoqda', 'qadoqlashda', 'tayyor', 'qayta_yuvildi'];

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  olib_kelish: 'Olib kelish',
  ishni_boshlash: 'Sexda',
  yuvishda: 'Sexda',
  yetgazishga_tayyor: 'Tayyor',
  yetgazildi: 'Topshirilgan',
};

export const ITEM_STATUS_LABEL: Record<ItemStatus, string> = {
  navbatda: 'Navbatda',
  yuvilmoqda: 'Yuvilmoqda',
  qadoqlashda: 'Qadoqlashda',
  tayyor: 'Tayyor',
  qayta_yuvildi: 'Qayta yuvishda',
};

export interface OrderItem {
  key: string;
  productId: string;
  productName: string;
  hajm: string;
  price: number;
  status: ItemStatus;
  rewashReason?: string;
  unit: Unit | null;
  quantity: number;
  handedAt?: number;
}

/** Hisobot uchun RAQAMLI o'lchov bormi (`hasNumericMeasure`). */
export function hasNumericMeasure(i: OrderItem): boolean {
  return i.unit !== null && i.quantity > 0;
}

export function parseItem(key: string, v: Raw): OrderItem {
  const hajm = str(v.hajm);
  let unit = unitFromKey(v.unit);
  let quantity = num(v.quantity);
  if (unit === null || quantity <= 0) {
    const legacy = parseLegacyHajm(hajm);
    if (legacy) {
      unit ??= legacy.unit;
      if (quantity <= 0) quantity = legacy.quantity;
    }
  }
  const status = ITEM_STATUSES.includes(v.status as ItemStatus) ? (v.status as ItemStatus) : 'navbatda';
  return {
    key,
    productId: str(v.productId),
    productName: str(v.productName),
    hajm,
    price: num(v.price),
    status,
    ...(typeof v.rewashReason === 'string' ? { rewashReason: v.rewashReason } : {}),
    unit,
    quantity,
    ...(stamp(v.handedAt) !== undefined ? { handedAt: stamp(v.handedAt) } : {}),
  };
}

export interface Order {
  id: number;
  customerName: string;
  customerPhone: string;
  address: string;
  deadline?: number;
  deliveryType: DeliveryType;
  status: OrderStatus;
  createdBy: string;
  createdByName: string;
  createdAt: number;
  items: OrderItem[];
  totalPrice: number;
  pickedUpAt?: number;
  pickedUpBy: string;
  pickedUpByName: string;
  readyAt?: number;
  deliveredAt?: number;
  deliveredBy: string;
  deliveredByName: string;
  paymentMethod?: string;
  paymentAmount?: number;
  deliveryPaidAmount?: number;
  debtAmount: number;
  discountAmount: number;
  prepaidAmount: number;
  courierId: string;
  courierName: string;
  /** `true` — ishda; topshirilganda `false`. Eski yozuvlarda yo'q. */
  active?: boolean;
  /** Xodimlar izohlari (eskisi birinchi). Bo'lmasa — maydon yo'q. */
  comments?: OrderComment[];
}

export interface OrderComment {
  key: string;
  text: string;
  authorName: string;
  at: number;
}

function parseComments(v: unknown): OrderComment[] {
  const out: OrderComment[] = [];
  for (const [key, raw] of Object.entries(asMap(v))) {
    if (!raw || typeof raw !== 'object') continue;
    const c = raw as Raw;
    const text = str(c.text).trim();
    if (!text) continue;
    out.push({ key, text, authorName: str(c.authorName), at: Math.trunc(num(c.createdAt)) });
  }
  return out.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key));
}

export function parseOrder(id: string, v: Raw): Order {
  const items: OrderItem[] = [];
  for (const [k, raw] of Object.entries(asMap(v.items))) {
    if (raw && typeof raw === 'object') items.push(parseItem(k, raw as Raw));
  }
  items.sort((a, b) => (Number.parseInt(a.key, 10) || 0) - (Number.parseInt(b.key, 10) || 0));
  const status = ORDER_STATUSES.includes(v.status as OrderStatus) ? (v.status as OrderStatus) : 'olib_kelish';
  return {
    id: Number.parseInt(id, 10) || 0,
    customerName: str(v.customerName),
    customerPhone: str(v.customerPhone),
    address: str(v.address),
    ...(optNum(v.deadline) !== undefined ? { deadline: Math.trunc(num(v.deadline)) } : {}),
    deliveryType: v.deliveryType === 'olib_kelish' ? 'olib_kelish' : 'ozi_keldi',
    status,
    createdBy: str(v.createdBy),
    createdByName: str(v.createdByName),
    createdAt: Math.trunc(num(v.createdAt)),
    items,
    totalPrice: num(v.totalPrice),
    ...(stamp(v.pickedUpAt) !== undefined ? { pickedUpAt: stamp(v.pickedUpAt) } : {}),
    pickedUpBy: str(v.pickedUpBy),
    pickedUpByName: str(v.pickedUpByName),
    ...(stamp(v.readyAt) !== undefined ? { readyAt: stamp(v.readyAt) } : {}),
    ...(stamp(v.deliveredAt) !== undefined ? { deliveredAt: stamp(v.deliveredAt) } : {}),
    deliveredBy: str(v.deliveredBy),
    deliveredByName: str(v.deliveredByName),
    ...(typeof v.paymentMethod === 'string' ? { paymentMethod: v.paymentMethod } : {}),
    ...(optNum(v.paymentAmount) !== undefined ? { paymentAmount: num(v.paymentAmount) } : {}),
    ...(optNum(v.deliveryPaidAmount) !== undefined ? { deliveryPaidAmount: num(v.deliveryPaidAmount) } : {}),
    debtAmount: num(v.debtAmount),
    discountAmount: num(v.discountAmount),
    prepaidAmount: num(v.prepaidAmount),
    courierId: str(v.courierId),
    courierName: str(v.courierName),
    ...(typeof v.active === 'boolean' ? { active: v.active } : {}),
    ...(v.comments && typeof v.comments === 'object' ? { comments: parseComments(v.comments) } : {}),
  };
}

/** Yetkazishda olingan pul — eski yozuvlarga chidamli (`paidAtDelivery`). */
export function paidAtDelivery(o: Order): number {
  return o.deliveryPaidAmount ?? o.paymentAmount ?? 0;
}

export function orderCode(o: Order): string {
  return `№ ${o.id}`;
}

/** Mijozga hali berilmagan, tayyor xizmat. */
export function isReadyToHand(i: OrderItem): boolean {
  return i.status === 'tayyor' && i.handedAt === undefined;
}

/* ------------------------------------------------------------------ */
/* Tarix                                                               */
/* ------------------------------------------------------------------ */

export interface HistoryEntry {
  key: string;
  orderId: number;
  type: string;
  byEmployeeId: string;
  byName: string;
  at: number;
  amount?: number;
  method?: string;
  /** Holat o'zgarishi (buyurtma yoki xizmat holati kaliti). */
  fromStatus?: string;
  toStatus?: string;
  /** Xizmat yozuvlarida — xizmat nomi. */
  itemProductName?: string;
  note?: string;
}

export function parseHistory(key: string, v: Raw): HistoryEntry {
  return {
    key,
    orderId: Math.trunc(num(v.orderId)),
    type: str(v.type),
    byEmployeeId: str(v.byEmployeeId),
    byName: str(v.byName),
    at: Math.trunc(num(v.at)),
    ...(optNum(v.amount) !== undefined ? { amount: num(v.amount) } : {}),
    ...(typeof v.method === 'string' ? { method: v.method } : {}),
    ...(typeof v.fromStatus === 'string' ? { fromStatus: v.fromStatus } : {}),
    ...(typeof v.toStatus === 'string' ? { toStatus: v.toStatus } : {}),
    ...(typeof v.itemProductName === 'string' ? { itemProductName: v.itemProductName } : {}),
    ...(typeof v.note === 'string' ? { note: v.note } : {}),
  };
}

/* ------------------------------------------------------------------ */
/* Chiqim                                                              */
/* ------------------------------------------------------------------ */

export type ExpenseSource = 'kassa' | 'hand' | 'personal';

export const EXPENSE_SOURCE_LABEL: Record<ExpenseSource, string> = {
  kassa: 'Kassadan',
  hand: 'Xodim qo\'lidagi puldan',
  personal: 'Xodimning shaxsiy pulidan',
};

export interface Expense {
  id: string;
  title: string;
  amount: number;
  spentAt: number;
  note: string;
  createdBy: string;
  createdByName: string;
  createdAt: number;
  categoryId: string;
  categoryName: string;
  source?: ExpenseSource;
  method?: 'naqd' | 'karta';
  employeeId: string;
  employeeName: string;
  /** Kassa jurnaliga yozilgan (o'chirilsa/tahrirlansa pul qaytariladi). */
  cash: boolean;
}

export function parseExpense(id: string, v: Raw): Expense {
  const source = v.source === 'kassa' || v.source === 'hand' || v.source === 'personal' ? v.source : undefined;
  return {
    id,
    title: str(v.title),
    amount: num(v.amount),
    spentAt: Math.trunc(optNum(v.spentAt) ?? optNum(v.createdAt) ?? 0),
    note: str(v.note),
    createdBy: str(v.createdBy),
    createdByName: str(v.createdByName),
    createdAt: Math.trunc(num(v.createdAt)),
    categoryId: str(v.categoryId),
    categoryName: str(v.categoryName),
    ...(source ? { source } : {}),
    ...(typeof v.method === 'string' ? { method: v.method === 'karta' ? 'karta' : 'naqd' } : {}),
    employeeId: str(v.employeeId),
    employeeName: str(v.employeeName),
    cash: v.cash === true,
  };
}

export interface ExpenseCategory {
  id: string;
  name: string;
  sort: number;
}

/** Eski (turkumsiz) chiqimlar va o'chirilgan turkumlar shu yerga tushadi. */
export const OTHER_CATEGORY = 'boshqa';

/** Biznes o'z ro'yxatini saqlamaguncha — ilovadagi standart turkumlar. */
export const DEFAULT_CATEGORIES: ExpenseCategory[] = [
  { id: 'ijara', name: 'Ijara', sort: 1 },
  { id: 'kommunal', name: 'Kommunal to\'lovlar', sort: 2 },
  { id: 'yoqilgi', name: 'Yoqilg\'i', sort: 3 },
  { id: 'kimyo', name: 'Kimyoviy vositalar', sort: 4 },
  { id: 'tamirlash', name: 'Ta\'mirlash', sort: 5 },
  { id: 'oziq', name: 'Oziq-ovqat', sort: 6 },
  { id: 'reklama', name: 'Reklama', sort: 7 },
  { id: 'soliq', name: 'Soliq', sort: 8 },
  { id: OTHER_CATEGORY, name: 'Boshqa', sort: 99 },
];

export function parseCategories(raw: unknown): ExpenseCategory[] {
  const list: ExpenseCategory[] = [];
  for (const [id, v] of Object.entries(asMap(raw))) {
    const m = asMap(v);
    const name = str(m.name).trim();
    if (name) list.push({ id, name, sort: Math.trunc(optNum(m.sort) ?? 50) });
  }
  const base = list.length > 0 ? list : DEFAULT_CATEGORIES;
  const out = [...base];
  if (!out.some((c) => c.id === OTHER_CATEGORY)) out.push({ id: OTHER_CATEGORY, name: 'Boshqa', sort: 99 });
  return out.sort((a, b) => {
    if (a.id === OTHER_CATEGORY) return 1;
    if (b.id === OTHER_CATEGORY) return -1;
    return a.sort - b.sort || a.name.localeCompare(b.name, 'uz');
  });
}

/** Ko'rsatiladigan turkum kaliti — eski yozuvlar "Boshqa". */
export function expenseCategoryKey(e: Expense): string {
  return e.categoryId || OTHER_CATEGORY;
}

/* ------------------------------------------------------------------ */
/* Xodim, xizmat, qonuniyatlar                                         */
/* ------------------------------------------------------------------ */

export const SECTIONS = ['yangi', 'yuvish', 'qadoqlash', 'yetgazma', 'ombor'] as const;
export type Section = (typeof SECTIONS)[number];

export interface Employee {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  active: boolean;
  createdAt: number;
  sections: Set<Section>;
  permissions: Set<string>;
  /** Ko'p xato PIN — kirish shu vaqtgacha yopiq (server yozadi; PIN almashtirilsa ochiladi). */
  lockedUntil?: number;
}

export function fullName(e: Pick<Employee, 'firstName' | 'lastName'>): string {
  return `${e.firstName} ${e.lastName}`.trim() || 'Xodim';
}

export function parseEmployee(id: string, v: Raw): Employee {
  const sections = new Set<Section>();
  for (const [k, on] of Object.entries(asMap(v.sections))) {
    if (on === true && (SECTIONS as readonly string[]).includes(k)) sections.add(k as Section);
  }
  const permissions = new Set<string>();
  for (const [k, on] of Object.entries(asMap(v.permissions))) if (on === true) permissions.add(k);
  return {
    id,
    firstName: str(v.firstName),
    lastName: str(v.lastName),
    phone: str(v.phone),
    active: typeof v.active === 'boolean' ? v.active : true,
    createdAt: Math.trunc(num(v.createdAt)),
    sections,
    permissions,
    ...(num(v.lockedUntil) > 0 ? { lockedUntil: Math.trunc(num(v.lockedUntil)) } : {}),
  };
}

export interface Product {
  id: string;
  name: string;
}

export interface Policies {
  warehouseEnabled: boolean;
  warehouseDays: number;
  /** Xodim qo'lidagi pul chegarasi yoqilgan ("Ishxonam qoidalari"). */
  handLimitEnabled: boolean;
  /** Qo'ldagi pul (naqd + karta) shundan OSHSA — ogohlantirish. */
  handLimit: number;
}

export const DEFAULT_POLICIES: Policies = { warehouseEnabled: true, warehouseDays: 15, handLimitEnabled: false, handLimit: 1_000_000 };

/** Ilovadagi `BusinessPolicies.fromMap` dagi `number`: son bo'lmasa — standart, aks holda chegaraga qisiladi. */
function bounded(v: unknown, fallback: number, min: number, max: number): number {
  const n = optNum(v);
  if (n === undefined) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

export function parsePolicies(raw: unknown): Policies {
  const m = asMap(raw);
  return {
    warehouseEnabled: typeof m.warehouseEnabled === 'boolean' ? m.warehouseEnabled : true,
    warehouseDays: bounded(m.warehouseDays, 15, 3, 90),
    handLimitEnabled: typeof m.handLimitEnabled === 'boolean' ? m.handLimitEnabled : false,
    handLimit: bounded(m.handLimit, 1_000_000, 10_000, 1_000_000_000),
  };
}

/** Qo'ldagi pul chegaradan oshganmi (ilovadagi `overHandLimit`). */
export function overHandLimit(p: Policies, total: number): boolean {
  return p.handLimitEnabled && total > p.handLimit;
}

/* ------------------------------------------------------------------ */
/* Maosh sozlamasi                                                     */
/* ------------------------------------------------------------------ */

export type SalaryType = 'piece' | 'fixed' | 'mixed';
export type PieceKind = 'wash' | 'pack' | 'courier' | 'dispatch';
export const PIECE_KINDS: readonly PieceKind[] = ['wash', 'pack', 'courier', 'dispatch'];

export interface StaffPay {
  type: SalaryType;
  monthly: number;
  pieces: Set<PieceKind>;
}

export function parseStaffPay(raw: unknown): StaffPay {
  const m = asMap(raw);
  const pieces = new Set<PieceKind>();
  for (const [k, on] of Object.entries(asMap(m.pieces))) {
    if (on === true && (PIECE_KINDS as readonly string[]).includes(k)) pieces.add(k as PieceKind);
  }
  const type: SalaryType = m.type === 'fixed' || m.type === 'mixed' ? m.type : 'piece';
  return { type, monthly: num(m.monthly), pieces };
}

export function fixedMonthly(p: StaffPay): number {
  return p.type === 'piece' ? 0 : p.monthly;
}

export function activePieces(p: StaffPay): Set<PieceKind> {
  return p.type === 'fixed' ? new Set() : p.pieces;
}

/* ------------------------------------------------------------------ */
/* Kassa                                                               */
/* ------------------------------------------------------------------ */

export type PayMethod = 'naqd' | 'karta';

export interface CashPair {
  naqd: number;
  karta: number;
}

export const ZERO_PAIR: CashPair = { naqd: 0, karta: 0 };

export function pairTotal(p: CashPair): number {
  return p.naqd + p.karta;
}

export function parsePair(raw: unknown): CashPair {
  const m = asMap(raw);
  return { naqd: num(m.naqd), karta: num(m.karta) };
}

export interface HandBalance {
  employeeId: string;
  name: string;
  money: CashPair;
}

/** Yaxlitlash qoldig'i (0.0000001) "pul bor" deb ko'rinmasin. */
export function hasMoney(h: HandBalance): boolean {
  return Math.abs(h.money.naqd) >= 1 || Math.abs(h.money.karta) >= 1;
}

export interface CashBalance {
  kassa: CashPair;
  hands: Map<string, HandBalance>;
}

export function parseCashBalance(raw: unknown): CashBalance {
  const m = asMap(raw);
  const hands = new Map<string, HandBalance>();
  for (const [id, v] of Object.entries(asMap(m.hand))) {
    hands.set(id, { employeeId: id, name: str(asMap(v).name), money: parsePair(v) });
  }
  return { kassa: parsePair(m.kassa), hands };
}

export function inHands(b: CashBalance): CashPair {
  let naqd = 0;
  let karta = 0;
  for (const h of b.hands.values()) {
    naqd += h.money.naqd;
    karta += h.money.karta;
  }
  return { naqd, karta };
}

/* ------------------------------------------------------------------ */
/* Ro'yxat o'qish                                                      */
/* ------------------------------------------------------------------ */

/** `{id: {...}}` → obyektlar; buzuq yozuvlar tashlanadi. */
export function listOf<T>(raw: unknown, parse: (id: string, v: Raw) => T): T[] {
  const out: T[] = [];
  for (const [id, v] of Object.entries(asMap(raw))) {
    if (v && typeof v === 'object') out.push(parse(id, v as Raw));
  }
  return out;
}
