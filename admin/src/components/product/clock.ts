import { useEffect, useState } from 'react';

import { formatDay, formatMonth } from '@/lib/dates';

/**
 * Ilova ekranlari nusxalaridagi sana — faqat brauzerda.
 *
 * Sahifa tayyor HTML bo'lib yig'iladi (prerender). Sana serverda
 * yozilsa, u yig'ilgan kunda qotib qolardi — shuning uchun serverda va
 * birinchi chizishda `null`, sana esa sahifa ochilgach qo'yiladi.
 */
export function useNow(): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
  }, []);
  return now;
}

const WEEKDAYS = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
const DAY = 86_400_000;

/** Toshkent bo'yicha hafta kuni: "Payshanba". */
export function weekday(ms: number): string {
  return WEEKDAYS[new Date(ms + 5 * 3_600_000).getUTCDay()] ?? '';
}

/** Ilovadagi davr tanlagichi: "Bugun · 20-dekabr" va hafta kuni. */
export function todayLabel(now: number | null): { title: string; sub: string } {
  if (now === null) return { title: 'Bugun', sub: 'Kunlik ko‘rinish' };
  return { title: `Bugun · ${formatDay(now)}`, sub: weekday(now) };
}

/** "Seshanba, 23-dekabr" — bugundan `days` kun keyin. */
export function dayAfter(now: number | null, days: number): string | null {
  if (now === null) return null;
  const ms = now + days * DAY;
  return `${weekday(ms)}, ${formatDay(ms, now)}`;
}

/** "Dekabr 2026" yoki sana hali bo'lmasa — umumiy nom. */
export function monthLabel(now: number | null, fallback: string): string {
  return now === null ? fallback : formatMonth(now);
}

/** "20-dekabr, 2026-yil" — Faoliyatim sahifasining ko'k kartasidagidek. */
export function longDate(ms: number): string {
  const d = new Date(ms + 5 * 3_600_000);
  return `${formatDay(ms, ms)}, ${d.getUTCFullYear()}-yil`;
}

/** "20.12.2026" — kabinet hisobotidagi "Yaratildi" sanasi. */
export function numericDate(ms: number): string {
  const d = new Date(ms + 5 * 3_600_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}`;
}
