// Ssenariylar uchun: namunaviy biznesdagi buyurtmalarni (emulyatordan) topish.
// Raqamlar snapshotga bog'liq — ssenariy ularni yozib qo'ymaydi, holati
// bo'yicha shu yerdan oladi.

import { readState, rtdb } from './studio.mjs';

const DAY = 24 * 60 * 60 * 1000;

/** Toshkent vaqti bo'yicha bugunning boshi (ms). */
export function todayStart(now = Date.now()) {
  const local = now + 5 * 3600_000;
  return local - (local % DAY) - 5 * 3600_000;
}

export async function allOrders() {
  const { tenantId } = readState();
  const raw = (await rtdb(`tenants/${tenantId}/orders`)) ?? {};
  return Object.entries(raw)
    .filter(([, v]) => v && typeof v === 'object')
    .map(([k, v]) => ({ ...v, id: Number(k), items: (v.items ?? []).filter(Boolean) }));
}

/**
 * Shartga mos buyurtma. Bir nechta bo'lsa — xizmatlari ko'prog'i (videoda
 * boyroq ko'rinadi), teng bo'lsa — raqami kichigi.
 */
export async function findOrder(pred, { label = 'buyurtma' } = {}) {
  const list = (await allOrders()).filter(pred);
  if (!list.length) throw new Error(`Namunada mos ${label} topilmadi`);
  list.sort((a, b) => b.items.length - a.items.length || a.id - b.id);
  return list[0];
}

export const isToday = (o) => (o.createdAt ?? 0) >= todayStart();
export const allItems = (o, ...statuses) => o.items.length > 0 && o.items.every((i) => statuses.includes(i.status));

/** Ro'yxatdagi qator matni: "57 Dildora" — `flows.openOrder` shu bilan ochadi. */
export const rowOf = (o) => ({ id: o.id, name: o.customerName });
