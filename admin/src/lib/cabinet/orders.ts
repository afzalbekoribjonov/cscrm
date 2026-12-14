/**
 * Buyurtmalar ro'yxati (kabinet) — sof mantiq.
 *
 * Pul va holat qoidalari ilovadagi `Order` modeli bilan AYNAN bir xil:
 *  * topshirilgan buyurtma: yakuniy narx = narx − chegirma; to'langan =
 *    yakuniy − qarz (qarz to'langan sari qarz kamayadi);
 *  * ishdagi buyurtma: to'langan = oldindan olingan pul; qolgani
 *    topshirishda olinadi (`remainingDue`).
 */
import { formatTime } from '../dates';
import { foldText, foldWords } from '../text';
import { formatPhone } from '../format';
import {
  CARD_LABEL,
  CASH_LABEL,
  hasNumericMeasure,
  type HistoryEntry,
  ITEM_STATUS_LABEL,
  type ItemStatus,
  type Order,
  type OrderItem,
  type OrderStatus,
} from './model';
import { UnitAmounts } from './tally';
import { num, som } from './format';
import {
  dateText,
  dateTimeText,
  fileSlug,
  periodSlug,
  periodText,
  type ReportCell,
  type ReportColumn,
  type ReportDoc,
} from './report';
import { DAY, dayLabel, dayStartOf, HOUR, type Period } from './time';

/* ------------------------------------------------------------------ */
/* Bosqich                                                             */
/* ------------------------------------------------------------------ */

export type OrderStage = 'olib' | 'sex' | 'tayyor' | 'topshirildi';
export const ORDER_STAGES: readonly OrderStage[] = ['olib', 'sex', 'tayyor', 'topshirildi'];

export const STAGE_META: Record<OrderStage, { label: string; tone: 'info' | 'warning' | 'success' | 'neutral' }> = {
  olib: { label: 'Olib kelish', tone: 'info' },
  sex: { label: 'Sexda', tone: 'warning' },
  tayyor: { label: 'Tayyor', tone: 'success' },
  topshirildi: { label: 'Topshirilgan', tone: 'neutral' },
};

const STAGE_OF: Record<OrderStatus, OrderStage> = {
  olib_kelish: 'olib',
  ishni_boshlash: 'sex',
  yuvishda: 'sex',
  yetgazishga_tayyor: 'tayyor',
  yetgazildi: 'topshirildi',
};

export function orderStage(o: Order): OrderStage {
  return STAGE_OF[o.status];
}

export const isDelivered = (o: Order): boolean => o.status === 'yetgazildi';

/** Muddat o'tgan, lekin hali topshirilmagan. */
export function isOverdue(o: Order, now: number): boolean {
  return !isDelivered(o) && o.deadline !== undefined && o.deadline > 0 && o.deadline < now;
}

/* ------------------------------------------------------------------ */
/* Pul                                                                 */
/* ------------------------------------------------------------------ */

/** Yakuniy narx: topshirilganda chegirma ayiriladi (ishdagida chegirma yo'q). */
export function finalPrice(o: Order): number {
  return o.totalPrice - (isDelivered(o) ? o.discountAmount : 0);
}

/** Shu paytgacha olingan pul. */
export function paidOf(o: Order): number {
  if (isDelivered(o)) return Math.max(0, finalPrice(o) - o.debtAmount);
  return Math.max(0, o.prepaidAmount);
}

/**
 * Hali olinmagan pul: topshirilganda — qarz, ishdagida — topshirishda
 * olinadigan qolgan summa (ilovadagi `remainingDue`).
 */
export function dueOf(o: Order): number {
  if (isDelivered(o)) return Math.max(0, o.debtAmount);
  return Math.max(0, o.totalPrice - o.prepaidAmount);
}

/** To'lov usuli — bazadagi yorliqdan qisqa matn. */
export function methodText(method: string | undefined): string {
  if (!method) return '';
  if (method === CASH_LABEL) return 'Naqd';
  if (method === CARD_LABEL) return 'Karta';
  return method;
}

/* ------------------------------------------------------------------ */
/* Xizmatlar                                                           */
/* ------------------------------------------------------------------ */

export interface ItemsProgress {
  total: number;
  ready: number;
  handed: number;
  rewash: number;
}

export function itemsProgress(o: Order): ItemsProgress {
  const p = { total: o.items.length, ready: 0, handed: 0, rewash: 0 };
  for (const i of o.items) {
    if (i.handedAt !== undefined) p.handed++;
    if (i.status === 'tayyor') p.ready++;
    if (i.status === 'qayta_yuvildi') p.rewash++;
  }
  return p;
}

/** "3 ta xizmat · 12,4 m² · 2 dona". */
export function itemsSummary(o: Order): string {
  if (o.items.length === 0) return 'Xizmat kiritilmagan';
  const u = new UnitAmounts();
  for (const i of o.items) if (hasNumericMeasure(i)) u.add(i.unit, i.quantity);
  const amounts = u.label(' · ');
  return `${num(o.items.length)} ta xizmat${amounts ? ` · ${amounts}` : ''}`;
}

/** Bitta xizmat hajmi: "12,1 m²", "4 kg" (raqamsiz eski yozuvda — asl matn). */
export function itemMeasure(i: OrderItem): string {
  if (hasNumericMeasure(i)) {
    const u = new UnitAmounts();
    u.add(i.unit, i.quantity);
    const label = u.label();
    if (label) return label;
  }
  return i.hajm.replace(/^\((.*)\)$/, '$1').trim();
}

/** Ro'yxatdagi qisqa holat: "2/3 tayyor", "1 tasi qayta yuvishda". */
export function progressText(o: Order): string {
  const p = itemsProgress(o);
  if (p.total === 0) return isDelivered(o) ? 'Topshirilgan' : 'Xizmat kiritilmagan';
  if (isDelivered(o)) return p.total === 1 ? 'Topshirilgan' : `${num(p.total)} tasi topshirilgan`;
  if (p.rewash > 0) return `${num(p.rewash)} tasi qayta yuvishda`;
  if (p.handed > 0) return `${num(p.handed)}/${num(p.total)} topshirilgan`;
  if (orderStage(o) === 'olib') return 'Hali olib kelinmagan';
  return p.ready === p.total ? 'Hammasi tayyor' : `${num(p.ready)}/${num(p.total)} tayyor`;
}

export const itemStatusText = (s: ItemStatus): string => ITEM_STATUS_LABEL[s];

/* ------------------------------------------------------------------ */
/* Qidiruv                                                             */
/* ------------------------------------------------------------------ */

export type OrderQuery =
  | { kind: 'none' }
  /**
   * Buyurtma raqami — bazadan bitta yozuv o'qiladi. `marked` — "№"/"#"
   * bilan yozilgan: faqat shu raqam; aks holda telefon qismi ham mos.
   */
  | { kind: 'id'; id: number; text: string; marked: boolean }
  /** To'liq telefon — shu mijozning buyurtmalari (indeks bo'yicha). */
  | { kind: 'phone'; phone: string; text: string }
  /** Ism, manzil, xizmat yoki raqam qismi — yuklangan ro'yxat ichida. */
  | { kind: 'text'; text: string };

/** Buyurtma raqami 6 xonagacha; undan uzun raqam — telefon qismi. */
const MAX_ID_DIGITS = 6;

/**
 * Qidiruv matnini tahlil qiladi:
 *  * "№ 125", "#125", "125"  → buyurtma raqami;
 *  * 9 va undan ko'p raqam   → telefon ("+998 90 123 45 67", "901234567");
 *  * "+" bilan boshlangan    → hech qachon raqam emas (telefon yozilmoqda);
 *  * qolgani                 → matn (ism, manzil, xizmat, telefon qismi).
 */
export function parseOrderQuery(input: string): OrderQuery {
  const text = input.trim();
  if (!text) return { kind: 'none' };
  const marked = /^[№#]\s*(\d{1,9})$/.exec(text);
  if (marked) {
    const id = Number.parseInt(marked[1]!, 10);
    return id > 0 ? { kind: 'id', id, text, marked: true } : { kind: 'text', text };
  }
  if (!/^[\d\s\-()+.]+$/.test(text)) return { kind: 'text', text };
  const digits = text.replace(/\D/g, '');
  if (digits.length >= 9) return { kind: 'phone', phone: `998${digits.slice(-9)}`, text };
  if (!text.startsWith('+') && digits.length > 0 && digits.length <= MAX_ID_DIGITS) {
    const id = Number.parseInt(digits, 10);
    if (id > 0) return { kind: 'id', id, text, marked: false };
  }
  return { kind: 'text', text };
}

/** Faqat raqam, bo'sh joy va telefon belgilari. */
const PHONE_LIKE = /^[\d\s\-()+.]+$/;

/** Matn bo'yicha moslik: har bir so'z ism, manzil, xizmat yoki xodimda; raqam — telefonda. */
export function matchesOrderText(o: Order, query: string): boolean {
  const q = query.trim();
  if (!q) return true;
  const phone = o.customerPhone.replace(/\D/g, '');
  if (PHONE_LIKE.test(q)) {
    const digits = q.replace(/\D/g, '');
    if (digits.length === 0) return true;
    return String(o.id) === digits || (digits.length >= 3 && phone.includes(digits));
  }
  const words = foldWords(q);
  if (words.length === 0) return true;
  const hay = foldText(
    [
      o.customerName,
      o.address,
      o.createdByName,
      o.courierName,
      o.deliveredByName,
      o.pickedUpByName,
      ...o.items.map((i) => i.productName),
    ].join(' '),
  );
  return words.every((w) => hay.includes(w) || (/^\d{3,}$/.test(w) && phone.includes(w)));
}

/** Yuklangan ro'yxat ichida qidiruv (bazadan o'qilgan natija alohida qo'shiladi). */
export function matchesOrderQuery(o: Order, q: OrderQuery): boolean {
  switch (q.kind) {
    case 'none':
      return true;
    case 'id': {
      if (o.id === q.id) return true;
      if (q.marked) return false;
      const digits = q.text.replace(/\D/g, '');
      return digits.length >= 3 && o.customerPhone.includes(digits);
    }
    case 'phone':
      return o.customerPhone === q.phone;
    case 'text':
      return matchesOrderText(o, q.text);
  }
}

/* ------------------------------------------------------------------ */
/* Mijoz                                                               */
/* ------------------------------------------------------------------ */

export interface CustomerSummary {
  name: string;
  phone: string;
  orders: number;
  inWork: number;
  delivered: number;
  /** Topshirilganlar yakuniy narxi. */
  spent: number;
  debt: number;
  firstAt: number;
  lastAt: number;
}

/** Telefon bo'yicha topilgan buyurtmalardan mijoz xulosasi. */
export function customerSummary(list: readonly Order[]): CustomerSummary | null {
  if (list.length === 0) return null;
  const sorted = [...list].sort((a, b) => a.createdAt - b.createdAt || a.id - b.id);
  const last = sorted[sorted.length - 1]!;
  const s: CustomerSummary = {
    name: [...sorted].reverse().find((o) => o.customerName.trim())?.customerName ?? '',
    phone: last.customerPhone,
    orders: list.length,
    inWork: 0,
    delivered: 0,
    spent: 0,
    debt: 0,
    firstAt: sorted[0]!.createdAt,
    lastAt: last.createdAt,
  };
  for (const o of list) {
    if (isDelivered(o)) {
      s.delivered++;
      s.spent += finalPrice(o);
      s.debt += Math.max(0, o.debtAmount);
    } else s.inWork++;
  }
  return s;
}

/* ------------------------------------------------------------------ */
/* Vaqt matni                                                          */
/* ------------------------------------------------------------------ */

/** "Bugun, 18:00", "Ertaga, 09:30", "Kecha, 14:05", "16-dekabr, 18:00". */
export function whenText(ms: number, now: number): string {
  const day = dayStartOf(ms);
  const today = dayStartOf(now);
  const time = formatTime(ms);
  if (day === today) return `Bugun, ${time}`;
  if (day === today + DAY) return `Ertaga, ${time}`;
  if (day === today - DAY) return `Kecha, ${time}`;
  return `${dayLabel(ms, now)}, ${time}`;
}

/** Muddat: "Bugun, 18:00" yoki "5 soat kechikdi", "2 kun kechikdi". */
export function deadlineText(o: Order, now: number): string | null {
  if (!o.deadline) return null;
  if (isOverdue(o, now)) {
    const late = now - o.deadline;
    return late < DAY ? `${Math.max(1, Math.floor(late / HOUR))} soat kechikdi` : `${Math.floor(late / DAY)} kun kechikdi`;
  }
  return whenText(o.deadline, now);
}

/* ------------------------------------------------------------------ */
/* Filtr                                                               */
/* ------------------------------------------------------------------ */

export type OrderView = 'ishda' | 'davr' | 'qarz';
export const ORDER_VIEWS: readonly OrderView[] = ['ishda', 'davr', 'qarz'];

/** Ishdagilar filtri. */
export type ActiveFilter = 'all' | OrderStage | 'kech';
/** Davr filtri. */
export type PeriodFilter = 'all' | 'ishda' | 'topshirildi' | 'qarz' | 'chegirma';

export function matchesActiveFilter(o: Order, f: ActiveFilter, now: number): boolean {
  if (f === 'all') return true;
  if (f === 'kech') return isOverdue(o, now);
  return orderStage(o) === f;
}

export function matchesPeriodFilter(o: Order, f: PeriodFilter): boolean {
  switch (f) {
    case 'all':
      return true;
    case 'ishda':
      return !isDelivered(o);
    case 'topshirildi':
      return isDelivered(o);
    case 'qarz':
      return isDelivered(o) && o.debtAmount > 0;
    case 'chegirma':
      return isDelivered(o) && o.discountAmount > 0;
  }
}

/** Takrorsiz birlashtiradi (bir buyurtma ikki so'rovda bo'lishi mumkin). */
export function uniqueOrders(...lists: readonly (readonly Order[] | undefined)[]): Order[] {
  const byId = new Map<number, Order>();
  for (const list of lists) for (const o of list ?? []) byId.set(o.id, o);
  return [...byId.values()];
}

/** Ishdagilar: muddati o'tgani birinchi, keyin muddati yaqini, keyin yangisi. */
export function sortActive(list: readonly Order[], now: number): Order[] {
  const key = (o: Order) => (isOverdue(o, now) ? 0 : o.deadline ? 1 : 2);
  return [...list].sort((a, b) => key(a) - key(b) || (a.deadline ?? Infinity) - (b.deadline ?? Infinity) || b.createdAt - a.createdAt);
}

/** Qarz necha kundan beri (topshirilgan kundan). */
export function debtDays(o: Order, now: number): number | null {
  if (!o.deliveredAt) return null;
  return Math.max(0, Math.floor((now - o.deliveredAt) / 86_400_000));
}

/* ------------------------------------------------------------------ */
/* Ko'rsatkichlar                                                      */
/* ------------------------------------------------------------------ */

export interface ActiveStats {
  total: number;
  byStage: Record<OrderStage, number>;
  overdue: number;
  /** Bugun muddati tugaydiganlar (hali o'tmagan). */
  dueToday: number;
  /** Ishdagi buyurtmalar summasi (narx). */
  amount: number;
  /** Oldindan olingan. */
  prepaid: number;
}

export function activeStats(list: readonly Order[], now: number, todayEnd: number): ActiveStats {
  const s: ActiveStats = {
    total: 0,
    byStage: { olib: 0, sex: 0, tayyor: 0, topshirildi: 0 },
    overdue: 0,
    dueToday: 0,
    amount: 0,
    prepaid: 0,
  };
  for (const o of list) {
    if (isDelivered(o)) continue;
    s.total++;
    s.byStage[orderStage(o)]++;
    if (isOverdue(o, now)) s.overdue++;
    else if (o.deadline && o.deadline <= todayEnd) s.dueToday++;
    s.amount += o.totalPrice;
    s.prepaid += o.prepaidAmount;
  }
  return s;
}

export interface ListTotals {
  count: number;
  delivered: number;
  amount: number;
  discount: number;
  paid: number;
  due: number;
}

export function listTotals(list: readonly Order[]): ListTotals {
  const t: ListTotals = { count: list.length, delivered: 0, amount: 0, discount: 0, paid: 0, due: 0 };
  for (const o of list) {
    if (isDelivered(o)) {
      t.delivered++;
      t.discount += o.discountAmount;
    }
    t.amount += finalPrice(o);
    t.paid += paidOf(o);
    t.due += dueOf(o);
  }
  return t;
}

export interface DebtStats {
  total: number;
  orders: number;
  /** Turli mijozlar (telefon bo'yicha). */
  customers: number;
  /** 30 kundan oshgan qarzlar. */
  stale: { count: number; amount: number };
  oldest: { days: number; name: string } | null;
}

export const STALE_DEBT_DAYS = 30;

export function debtStats(list: readonly Order[], now: number): DebtStats {
  const s: DebtStats = { total: 0, orders: 0, customers: 0, stale: { count: 0, amount: 0 }, oldest: null };
  const who = new Set<string>();
  for (const o of list) {
    if (o.debtAmount <= 0) continue;
    s.orders++;
    s.total += o.debtAmount;
    who.add(o.customerPhone || `#${o.customerName}`);
    const days = debtDays(o, now);
    if (days === null) continue;
    if (days >= STALE_DEBT_DAYS) {
      s.stale.count++;
      s.stale.amount += o.debtAmount;
    }
    if (!s.oldest || days > s.oldest.days) s.oldest = { days, name: o.customerName };
  }
  s.customers = who.size;
  return s;
}

/* ------------------------------------------------------------------ */
/* Tarix                                                               */
/* ------------------------------------------------------------------ */

export type EventTone = 'brand' | 'info' | 'warning' | 'success' | 'danger' | 'neutral';

export interface OrderEvent {
  key: string;
  at: number;
  text: string;
  by: string;
  tone: EventTone;
  /** Sahifadagi `Icon` nomi. */
  icon: 'plus' | 'truck' | 'sparkle' | 'box' | 'check' | 'refresh' | 'edit' | 'trash' | 'money' | 'wallet' | 'info';
}

const ORDER_STATUS_TEXT: Record<string, string> = {
  olib_kelish: 'Olib kelish',
  ishni_boshlash: 'Ishni boshlash',
  yuvishda: 'Yuvishda',
  yetgazishga_tayyor: 'Yetgazishga tayyor',
  yetgazildi: 'Yetgazildi',
};

const itemLabel = (key: string | undefined) =>
  key && key in ITEM_STATUS_LABEL ? ITEM_STATUS_LABEL[key as ItemStatus] : '—';

// Usul bazadagi ko'rinishda ("Naqd pul") — ilovadagi tarix bilan bir xil.
const amountText = (h: HistoryEntry) => `${som(h.amount ?? 0)}${h.method ? ` (${h.method})` : ''}`;

/**
 * Tarix yozuvining matni — ilovadagi `historyVisual` bilan bir xil:
 * egasi ilovada ham, kabinetda ham bir xil so'zlarni ko'radi.
 */
export function historyEvent(h: HistoryEntry): OrderEvent {
  const base = { key: h.key, at: h.at, by: h.byName };
  const note = h.note?.trim() ?? '';
  switch (h.type) {
    case 'order_created':
      return { ...base, tone: 'brand', icon: 'plus', text: `Buyurtma yaratildi (${ORDER_STATUS_TEXT[h.toStatus ?? ''] ?? '—'})` };
    case 'item_status_changed': {
      const product = h.itemProductName || 'Xizmat';
      const reason = note ? ` — sabab: ${note}` : '';
      switch (h.toStatus) {
        case 'yuvilmoqda':
          return { ...base, tone: 'info', icon: 'sparkle', text: `${product}: yuvish boshlandi${reason}` };
        case 'qadoqlashda':
          return { ...base, tone: 'info', icon: 'box', text: `${product}: qadoqlashga o'tdi${reason}` };
        case 'tayyor':
          return { ...base, tone: 'success', icon: 'check', text: `${product}: qadoqlandi, tayyor${reason}` };
        case 'qayta_yuvildi':
          return { ...base, tone: 'danger', icon: 'refresh', text: `${product}: qayta yuvishga qaytarildi${reason}` };
        default:
          return { ...base, tone: 'neutral', icon: 'info', text: `${product}: ${itemLabel(h.fromStatus)} → ${itemLabel(h.toStatus)}${reason}` };
      }
    }
    case 'item_updated':
      return { ...base, tone: 'warning', icon: 'edit', text: `${h.itemProductName || 'Xizmat'} yangilandi${note ? `: ${note}` : ''}` };
    case 'item_deleted':
      return { ...base, tone: 'danger', icon: 'trash', text: note || `${h.itemProductName || 'Xizmat'} o'chirildi` };
    case 'partial_delivery':
      return { ...base, tone: 'success', icon: 'box', text: note || 'Xizmatlarning bir qismi topshirildi' };
    case 'prepayment':
      return { ...base, tone: 'success', icon: 'money', text: note || `Oldindan to'lov: ${amountText(h)}` };
    case 'debt_settled':
      return { ...base, tone: 'success', icon: 'wallet', text: `Qarz to'landi: ${amountText(h)}` };
    case 'delivered':
      return { ...base, tone: 'success', icon: 'check', text: `Mijozga topshirildi${note ? ` · ${note}` : ''}` };
    default:
      if (h.toStatus === 'yetgazildi') {
        return { ...base, tone: 'success', icon: 'check', text: `Mijozga topshirildi${note ? ` · ${note}` : ''}` };
      }
      if (h.fromStatus === 'olib_kelish' && h.toStatus === 'yuvishda') {
        return { ...base, tone: 'info', icon: 'truck', text: 'Mijozdan olib kelindi, sexga qabul qilindi' };
      }
      if (note) return { ...base, tone: 'neutral', icon: 'info', text: note };
      if (h.fromStatus || h.toStatus) {
        return {
          ...base,
          tone: 'neutral',
          icon: 'info',
          text: `${ORDER_STATUS_TEXT[h.fromStatus ?? ''] ?? '—'} → ${ORDER_STATUS_TEXT[h.toStatus ?? ''] ?? '—'}`,
        };
      }
      return { ...base, tone: 'neutral', icon: 'info', text: 'Buyurtmada o\'zgarish' };
  }
}

/**
 * Asosiy bosqichlar buyurtmaning O'ZIDAN (tarix yuklanmasa ham doim bor):
 * qabul, olib kelish, tayyor, topshirish.
 */
export function milestones(o: Order): OrderEvent[] {
  const out: OrderEvent[] = [];
  if (o.createdAt) out.push({ key: 'm-created', at: o.createdAt, by: o.createdByName, tone: 'brand', icon: 'plus', text: 'Buyurtma qabul qilindi' });
  if (o.pickedUpAt) out.push({ key: 'm-picked', at: o.pickedUpAt, by: o.pickedUpByName, tone: 'info', icon: 'truck', text: 'Mijozdan olib kelindi' });
  if (o.readyAt) out.push({ key: 'm-ready', at: o.readyAt, by: '', tone: 'success', icon: 'check', text: 'Hamma xizmat tayyor bo\'ldi' });
  if (o.deliveredAt) out.push({ key: 'm-delivered', at: o.deliveredAt, by: o.deliveredByName, tone: 'success', icon: 'check', text: 'Mijozga topshirildi' });
  return out;
}

/**
 * Karta tarixi: bazadagi tarix + undagi YO'Q asosiy bosqichlar (eski yoki
 * qisman yozilgan tarixda qabul, olib kelish, topshirish yo'qolmasin).
 */
export function orderTimeline(o: Order, history: readonly HistoryEntry[] | undefined): OrderEvent[] {
  const list = history ?? [];
  const has = (pred: (h: HistoryEntry) => boolean) => list.some(pred);
  const orderLevel = (h: HistoryEntry) => h.type !== 'item_status_changed';
  const covered: Record<string, boolean> = {
    'm-created': has((h) => h.type === 'order_created'),
    'm-picked': has((h) => h.fromStatus === 'olib_kelish' && h.toStatus === 'yuvishda'),
    'm-ready': has((h) => orderLevel(h) && h.toStatus === 'yetgazishga_tayyor'),
    'm-delivered': has((h) => h.type === 'delivered' || (orderLevel(h) && h.toStatus === 'yetgazildi')),
  };
  return [...list.map(historyEvent), ...milestones(o).filter((m) => !covered[m.key])].sort(
    (a, b) => a.at - b.at || a.key.localeCompare(b.key),
  );
}

/* ------------------------------------------------------------------ */
/* Excel                                                               */
/* ------------------------------------------------------------------ */

const COLUMNS: ReportColumn[] = [
  { header: '№', kind: 'id', width: 8 },
  { header: 'Mijoz', kind: 'text', width: 22 },
  { header: 'Telefon', kind: 'text', width: 17 },
  { header: 'Manzil', kind: 'text', width: 22 },
  { header: 'Holat', kind: 'text', width: 13 },
  { header: 'Xizmatlar', kind: 'text', width: 30 },
  { header: 'Qabul qilindi', kind: 'datetime', width: 17 },
  { header: 'Qabul qildi', kind: 'text', width: 16 },
  { header: 'Muddat', kind: 'datetime', width: 17 },
  { header: 'Topshirildi', kind: 'datetime', width: 17 },
  { header: 'Topshirdi', kind: 'text', width: 16 },
  { header: 'Narxi', kind: 'money', width: 13 },
  { header: 'Chegirma', kind: 'money', width: 11 },
  { header: 'Yakuniy narx', kind: 'money', width: 13 },
  { header: 'To\'langan', kind: 'money', width: 13 },
  { header: 'Qoldiq / qarz', kind: 'money', width: 13 },
  { header: 'To\'lov usuli', kind: 'text', width: 11 },
];

const sumOf = (list: readonly Order[], f: (o: Order) => number) => list.reduce((s, o) => s + f(o), 0);

/**
 * Ekrandagi ro'yxat (filtr va qidiruv qo'llangan) — Excel hujjati.
 * Bazadan QO'SHIMCHA hech narsa o'qilmaydi: sahifadagi ma'lumotdan tuziladi.
 */
export function ordersDoc(params: {
  business: string;
  title: string;
  scope: string;
  orders: readonly Order[];
  now: number;
  notes?: string[];
}): ReportDoc {
  const list = [...params.orders].sort((a, b) => a.createdAt - b.createdAt || a.id - b.id);
  const t = listTotals(list);
  const rows: ReportCell[][] = list.map((o) => [
    o.id,
    o.customerName,
    formatPhone(o.customerPhone),
    o.address,
    STAGE_META[orderStage(o)].label + (isOverdue(o, params.now) ? ' (kechikkan)' : ''),
    itemsSummary(o),
    o.createdAt || null,
    o.createdByName,
    o.deadline ?? null,
    o.deliveredAt ?? null,
    o.deliveredByName,
    o.totalPrice,
    isDelivered(o) && o.discountAmount ? o.discountAmount : null,
    finalPrice(o),
    paidOf(o) || null,
    dueOf(o) || null,
    methodText(o.paymentMethod),
  ]);
  return {
    title: params.title,
    business: params.business,
    period: params.scope,
    generatedAt: params.now,
    sections: [
      {
        id: 'buyurtma',
        title: params.title,
        scope: params.scope,
        headline: { label: 'Buyurtmalar', value: list.length, kind: 'int' },
        count: `${num(list.length)} ta buyurtma`,
        groups: [
          {
            title: 'Jami',
            items: [
              { label: 'Buyurtmalar', value: t.count, kind: 'int', strong: true },
              // Hammasi ishda yoki hammasi topshirilgan bo'lsa — bu qator ma'nosiz.
              ...(t.delivered > 0 && t.delivered < t.count ? [{ label: 'Shundan topshirilgan', value: t.delivered, kind: 'int' as const }] : []),
              { label: 'Yakuniy narx', value: t.amount, kind: 'money', strong: true },
              ...(t.discount > 0 ? [{ label: 'Chegirmalar', value: t.discount, kind: 'money' as const }] : []),
              { label: 'To\'langan', value: t.paid, kind: 'money' },
              { label: 'Qoldiq va qarz', value: t.due, kind: 'money' },
            ],
          },
        ],
        tables: [
          {
            id: 'buyurtmalar',
            title: 'Buyurtmalar',
            sheet: 'Buyurtmalar',
            columns: COLUMNS,
            rows,
            totals: [
              'Jami',
              `${num(list.length)} ta`,
              null,
              null,
              null,
              null,
              null,
              null,
              null,
              null,
              null,
              sumOf(list, (o) => o.totalPrice),
              sumOf(list, (o) => (isDelivered(o) ? o.discountAmount : 0)),
              t.amount,
              t.paid,
              t.due,
              null,
            ],
            empty: 'Buyurtma yo\'q',
          },
        ],
        notes: [
          'Ishdagi buyurtmada «To\'langan» — oldindan olingan pul, «Qoldiq» — topshirishda olinadigan summa. Topshirilganda «Qarz» — mijoz keyin to\'laydigan summa.',
          ...(params.notes ?? []),
        ],
        wide: true,
      },
    ],
    notes: [],
  };
}

export function ordersFileName(business: string, what: string, period: Period | null, now: number): string {
  const when = period ? periodSlug(period) : dateText(now).split('.').reverse().join('-');
  return `${fileSlug(business)}_${what}_${when}.xlsx`;
}

export { dateText, dateTimeText, periodText };
