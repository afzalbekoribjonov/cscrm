/**
 * Buyurtmalarning HOZIRGI joyi — ilovadagi `order_sections.dart` va
 * `wash_sort.dart` nusxasi ("Ish jarayoni" blokining joriy qismi).
 */
import { isReadyToHand, type Order, type Policies } from './model';
import { DAY } from './time';

export type OrderPlace = 'pickup' | 'workshop' | 'almostReady' | 'ready' | 'warehouse' | 'delivered';

export const PLACE_LABEL: Record<OrderPlace, string> = {
  pickup: 'Olib kelish',
  workshop: 'Sexda',
  almostReady: 'Deyarli tayyor',
  ready: 'Tayyor',
  warehouse: 'Omborda',
  delivered: 'Topshirilgan',
};

/** Tayyor bo'lganiga belgilangan kun o'tgan, olib ketilmagan. */
export function isInWarehouse(readyAt: number | undefined, policies: Policies, now: number): boolean {
  if (!policies.warehouseEnabled || readyAt === undefined || readyAt <= 0) return false;
  return now >= readyAt + policies.warehouseDays * DAY;
}

export function placeOf(o: Order, policies: Policies, now: number): OrderPlace {
  switch (o.status) {
    case 'yetgazildi':
      return 'delivered';
    case 'olib_kelish':
      return 'pickup';
    case 'yetgazishga_tayyor':
      return isInWarehouse(o.readyAt, policies, now) ? 'warehouse' : 'ready';
    default: {
      // Eski yozuvlarda "hammasi tayyor", lekin holat yangilanmagan.
      const unhanded = o.items.filter((i) => i.handedAt === undefined);
      if (o.items.length > 0 && unhanded.length > 0 && unhanded.every((i) => i.status === 'tayyor')) return 'ready';
      return o.items.some(isReadyToHand) ? 'almostReady' : 'workshop';
    }
  }
}

const inWorkshop = (o: Order) => o.status === 'yuvishda' || o.status === 'ishni_boshlash';
const isWashStage = (s: string) => s === 'navbatda' || s === 'yuvilmoqda' || s === 'qayta_yuvildi';

/** Yuvish bo'limida ko'rinadimi (xizmati hali yo'q buyurtma ham). */
export function needsWash(o: Order): boolean {
  if (!inWorkshop(o)) return false;
  return o.items.length === 0 || o.items.some((i) => isWashStage(i.status));
}

export interface CurrentSections {
  pickup: Order[];
  almostReady: Order[];
  ready: Order[];
  warehouse: Order[];
  /** Navbatda — yuvish kutayotgan xizmati bor. */
  queued: Order[];
  /** Hozir yuvilayotgan xizmati bor. */
  washing: Order[];
  /** Qadoqlashdagi xizmati bor. */
  packaging: Order[];
  /** Ishdagi (omborxonasiz) jami. */
  inWork: number;
}

export function currentSections(orders: Order[], policies: Policies, now: number): CurrentSections {
  const s: CurrentSections = {
    pickup: [],
    almostReady: [],
    ready: [],
    warehouse: [],
    queued: [],
    washing: [],
    packaging: [],
    inWork: 0,
  };
  for (const o of orders) {
    const place = placeOf(o, policies, now);
    if (place === 'delivered') continue;
    if (place !== 'warehouse') s.inWork++;
    if (place === 'pickup') s.pickup.push(o);
    else if (place === 'almostReady') s.almostReady.push(o);
    else if (place === 'ready') s.ready.push(o);
    else if (place === 'warehouse') s.warehouse.push(o);

    if (needsWash(o)) {
      if (o.items.length === 0 || o.items.some((i) => i.handedAt === undefined && (i.status === 'navbatda' || i.status === 'qayta_yuvildi'))) {
        s.queued.push(o);
      }
      if (o.items.some((i) => i.handedAt === undefined && i.status === 'yuvilmoqda')) s.washing.push(o);
    }
    if (o.items.some((i) => i.status === 'qadoqlashda')) s.packaging.push(o);
  }
  return s;
}

export function sumOf(orders: Iterable<Order>): number {
  let s = 0;
  for (const o of orders) s += o.totalPrice;
  return s;
}
