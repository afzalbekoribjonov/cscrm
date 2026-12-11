import { describe, expect, it } from 'vitest';

import {
  comparisonPeriod,
  DAY,
  dayKeyOf,
  dayPeriod,
  dayStartOf,
  extraWindow,
  isFuturePeriod,
  isoDayOf,
  monthKeyOf,
  monthPeriod,
  nextPeriod,
  parseIsoDay,
  periodCaption,
  periodDays,
  periodFromParams,
  periodLabel,
  periodToParams,
  quickPeriods,
  rangePeriod,
  shiftPeriod,
  trendDays,
  weekdayOf,
} from './time';

/** Toshkent vaqti bo'yicha lahza. */
const T = (y: number, m: number, d: number, h = 12, min = 0) => Date.UTC(y, m - 1, d, h, min) - 5 * 3_600_000;
const D = (y: number, m: number, d: number) => T(y, m, d, 0);
const NOW = T(2026, 12, 11, 15, 30); // juma

describe('Toshkent kuni', () => {
  it('kun chegarasi brauzer vaqtiga emas, Toshkentga bog\'liq', () => {
    // 00:30 Toshkent = 19:30 UTC (oldingi kun) — baribir 11-dekabr.
    const lateNight = T(2026, 12, 11, 0, 30);
    expect(dayStartOf(lateNight)).toBe(D(2026, 12, 11));
    expect(dayKeyOf(lateNight)).toBe('20261211');
    // 23:59 Toshkent — hali 11-dekabr.
    expect(dayKeyOf(T(2026, 12, 11, 23, 59))).toBe('20261211');
    expect(dayKeyOf(T(2026, 12, 12, 0, 0))).toBe('20261212');
  });

  it('kalitlar', () => {
    expect(monthKeyOf(NOW)).toBe('2026-12');
    expect(isoDayOf(NOW)).toBe('2026-12-11');
    expect(weekdayOf(NOW)).toBe(4); // juma (dushanba — 0)
  });

  it('sana matni: mavjud bo\'lmagan kun rad etiladi', () => {
    expect(parseIsoDay('2026-12-11')).toBe(D(2026, 12, 11));
    expect(parseIsoDay('2026-02-30')).toBeNull();
    expect(parseIsoDay('2026-13-01')).toBeNull();
    expect(parseIsoDay('11.12.2026')).toBeNull();
    expect(parseIsoDay(null)).toBeNull();
    expect(parseIsoDay('2028-02-29')).toBe(D(2028, 2, 29));
  });
});

describe('davr', () => {
  it('oraliq tartibi to\'g\'rilanadi, bitta kun — kun', () => {
    const p = rangePeriod(D(2026, 12, 9), D(2026, 12, 3));
    expect(p).toEqual({ kind: 'range', from: D(2026, 12, 3), to: D(2026, 12, 9) });
    expect(periodDays(p)).toBe(7);
    expect(rangePeriod(NOW, D(2026, 12, 11)).kind).toBe('day');
  });

  it('taqqoslash: kun → kecha, oraliq → oldingi shuncha kun', () => {
    expect(comparisonPeriod(dayPeriod(NOW), NOW)).toEqual({ kind: 'day', from: D(2026, 12, 10), to: D(2026, 12, 10) });
    const week = rangePeriod(D(2026, 12, 5), D(2026, 12, 11));
    expect(comparisonPeriod(week, NOW)).toEqual({ kind: 'range', from: D(2026, 11, 28), to: D(2026, 12, 4) });
  });

  it('taqqoslash: joriy oy — o\'tgan oyning shuncha kuni bilan', () => {
    expect(comparisonPeriod(monthPeriod(2026, 12), NOW)).toEqual({
      kind: 'range',
      from: D(2026, 11, 1),
      to: D(2026, 11, 11),
    });
    // O'tgan (tugagan) oy — butun oldingi oy bilan.
    expect(comparisonPeriod(monthPeriod(2026, 11), NOW)).toEqual(monthPeriod(2026, 10));
    // 31-mart: fevral 28 kundan oshmaydi.
    const march31 = T(2026, 3, 31);
    expect(comparisonPeriod(monthPeriod(2026, 3), march31)).toEqual({
      kind: 'range',
      from: D(2026, 2, 1),
      to: D(2026, 2, 28),
    });
    // Oyning birinchi kuni — o'tgan oyning birinchi kuni.
    expect(comparisonPeriod(monthPeriod(2026, 12), T(2026, 12, 1, 9))).toEqual({
      kind: 'day',
      from: D(2026, 11, 1),
      to: D(2026, 11, 1),
    });
  });

  it('yanvar ↔ dekabr', () => {
    expect(comparisonPeriod(monthPeriod(2027, 1), T(2027, 2, 3))).toEqual(monthPeriod(2026, 12));
    expect(shiftPeriod(monthPeriod(2026, 12), 1)).toEqual(monthPeriod(2027, 1));
    expect(shiftPeriod(monthPeriod(2027, 1), -1)).toEqual(monthPeriod(2026, 12));
  });

  it('siljitish va kelajak', () => {
    const today = dayPeriod(NOW);
    expect(shiftPeriod(today, -1).from).toBe(D(2026, 12, 10));
    expect(isFuturePeriod(shiftPeriod(today, 1), NOW)).toBe(true);
    expect(isFuturePeriod(today, NOW)).toBe(false);
    expect(isFuturePeriod(monthPeriod(2026, 12), NOW)).toBe(false);
    expect(isFuturePeriod(monthPeriod(2027, 1), NOW)).toBe(true);
  });

  it('keyingi davr: kelajak — yo\'q, oraliq bugunga kesiladi', () => {
    expect(nextPeriod(dayPeriod(NOW), NOW)).toBeNull();
    expect(nextPeriod(dayPeriod(D(2026, 12, 10)), NOW)).toEqual(dayPeriod(NOW));
    expect(nextPeriod(rangePeriod(D(2026, 12, 1), D(2026, 12, 7)), NOW)).toEqual(rangePeriod(D(2026, 12, 8), D(2026, 12, 11)));
    expect(nextPeriod(rangePeriod(D(2026, 12, 5), D(2026, 12, 11)), NOW)).toBeNull();
    expect(nextPeriod(monthPeriod(2026, 12), NOW)).toBeNull();
    expect(nextPeriod(monthPeriod(2026, 11), NOW)).toEqual(monthPeriod(2026, 12));
  });

  it('qo\'shimcha oyna davr bilan kesishmaydi', () => {
    const day = dayPeriod(NOW);
    expect(extraWindow(day, NOW)).toEqual({ kind: 'range', from: D(2026, 11, 28), to: D(2026, 12, 10) });
    // Joriy oy — faqat taqqoslanadigan 11 kun (butun noyabr emas).
    expect(extraWindow(monthPeriod(2026, 12), NOW)).toEqual({ kind: 'range', from: D(2026, 11, 1), to: D(2026, 11, 11) });
    for (const q of quickPeriods(NOW)) {
      const e = extraWindow(q.period, NOW);
      expect(e.to).toBeLessThan(q.period.from);
    }
  });

  it('grafik kunlari: bitta kun — 14 kunlik oyna, oxirgisi tanlangan kun', () => {
    const days = trendDays(dayPeriod(NOW));
    expect(days).toHaveLength(14);
    expect(days.at(-1)).toBe(D(2026, 12, 11));
    expect(days[1]! - days[0]!).toBe(DAY);
    expect(trendDays(monthPeriod(2026, 2))).toHaveLength(28);
  });
});

describe('URL', () => {
  const params = (s: string) => new URLSearchParams(s);

  it('bo\'sh — bugun; kun, oy, oraliq', () => {
    expect(periodFromParams(params(''), NOW)).toEqual(dayPeriod(NOW));
    expect(periodFromParams(params('kun=2026-12-02'), NOW)).toEqual(dayPeriod(D(2026, 12, 2)));
    expect(periodFromParams(params('oy=2026-11'), NOW)).toEqual(monthPeriod(2026, 11));
    expect(periodFromParams(params('dan=2026-12-01&gacha=2026-12-07'), NOW)).toEqual(
      rangePeriod(D(2026, 12, 1), D(2026, 12, 7)),
    );
  });

  it('buzuq yoki kelajakdagi qiymat — bugunga qaytadi', () => {
    const today = dayPeriod(NOW);
    expect(periodFromParams(params('kun=2026-12-12'), NOW)).toEqual(today);
    expect(periodFromParams(params('kun=abc'), NOW)).toEqual(today);
    expect(periodFromParams(params('oy=2027-01'), NOW)).toEqual(today);
    expect(periodFromParams(params('oy=2026-13'), NOW)).toEqual(today);
    expect(periodFromParams(params('dan=2026-12-01&gacha=2026-12-20'), NOW)).toEqual(today);
    // 62 kundan uzun oraliq.
    expect(periodFromParams(params('dan=2026-08-01&gacha=2026-12-01'), NOW)).toEqual(today);
    // Faqat bitta chegara.
    expect(periodFromParams(params('dan=2026-12-01'), NOW)).toEqual(today);
  });

  it('qaytma yo\'l bir xil davr beradi', () => {
    for (const q of quickPeriods(NOW)) {
      const back = periodFromParams(new URLSearchParams(periodToParams(q.period, NOW)), NOW);
      expect(back).toEqual(q.period);
    }
    expect(periodToParams(dayPeriod(NOW), NOW)).toEqual({});
  });
});

describe('yorliqlar', () => {
  it('davr nomi', () => {
    expect(periodLabel(dayPeriod(NOW), NOW)).toBe('Bugun');
    expect(periodLabel(dayPeriod(D(2026, 12, 10)), NOW)).toBe('Kecha');
    expect(periodLabel(dayPeriod(D(2026, 12, 2)), NOW)).toBe('2-dekabr');
    expect(periodLabel(dayPeriod(D(2025, 12, 2)), NOW)).toBe('2-dekabr 2025');
    expect(periodLabel(monthPeriod(2026, 12), NOW)).toBe('Dekabr 2026');
    expect(periodLabel(rangePeriod(D(2026, 12, 1), D(2026, 12, 7)), NOW)).toBe('1–7-dekabr');
    expect(periodLabel(rangePeriod(D(2026, 11, 20), D(2026, 12, 7)), NOW)).toBe('20-noyabr – 7-dekabr');
    expect(periodLabel(rangePeriod(D(2025, 12, 20), D(2026, 1, 7)), NOW)).toBe('20-dekabr 2025 – 7-yanvar 2026');
  });

  it('izoh', () => {
    expect(periodCaption(dayPeriod(NOW), NOW)).toBe('Juma, 11-dekabr');
    expect(periodCaption(monthPeriod(2026, 12), NOW)).toBe('11-kun, oy davom etmoqda');
    expect(periodCaption(monthPeriod(2026, 11), NOW)).toBe('30 kun');
  });
});
