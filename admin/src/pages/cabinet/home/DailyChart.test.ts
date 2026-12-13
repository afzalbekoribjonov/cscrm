import { describe, expect, it } from 'vitest';

import { countScale } from '../staff/WorkChart';
import { niceScale } from './DailyChart';

describe("grafik o'qi", () => {
  it('hammasi musbat — noldan pastga ortiqcha qadam yo\'q', () => {
    expect(niceScale(0, 16, 4)).toEqual({ lo: 0, hi: 20, ticks: [0, 5, 10, 15, 20] });
    expect(niceScale(0, 4_489_000, 4).lo).toBe(0);
  });

  it('manfiy qiymat — nol chiziqda, aniq karrali chegara surilmaydi', () => {
    expect(niceScale(-200, 1000, 4)).toEqual({ lo: -500, hi: 1000, ticks: [-500, 0, 500, 1000] });
    expect(niceScale(-500, 1000, 4).lo).toBe(-500);
    expect(niceScale(-1000, 0, 4)).toEqual({ lo: -1000, hi: 0, ticks: [-1000, -750, -500, -250, 0] });
  });

  it("bo'sh qiymatlar", () => {
    expect(niceScale(0, 0, 4)).toEqual({ lo: 0, hi: 1, ticks: [0] });
  });

  it('sanoq o\'qi — butun qadam', () => {
    expect(countScale(0)).toEqual({ lo: 0, hi: 1, ticks: [0, 1] });
    expect(countScale(3)).toEqual({ lo: 0, hi: 3, ticks: [0, 1, 2, 3] });
    expect(countScale(16).ticks).toEqual([0, 5, 10, 15, 20]);
    for (const max of [5, 7, 9, 13, 23, 97, 1234]) {
      const s = countScale(max);
      expect(s.lo).toBe(0);
      expect(s.hi).toBeGreaterThanOrEqual(max);
      expect(s.ticks.every((t) => Number.isInteger(t))).toBe(true);
    }
  });
});
