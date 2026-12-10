import { describe, expect, it } from 'vitest';

import {
  audienceLabel,
  formatDuration,
  formatFileSize,
  isAudienceValid,
  isHttpsUrl,
  toggleGroup,
} from './audience';

describe('audienceLabel', () => {
  it('hammaga va guruhlar', () => {
    expect(audienceLabel('all')).toBe('Hammaga');
    expect(audienceLabel(['managers', 'yetgazma'])).toBe('Boshqaruvchilar, Yetgazma');
    expect(audienceLabel([])).toBe('Hech kimga');
  });
});

describe('toggleGroup', () => {
  it('"Hammaga"dan guruh tanlansa — faqat shu guruh', () => {
    expect(toggleGroup('all', 'yuvish', true)).toEqual(['yuvish']);
  });

  it('tartib doimiy, takrorlanmaydi', () => {
    expect(toggleGroup(['yetgazma'], 'managers', true)).toEqual(['managers', 'yetgazma']);
    expect(toggleGroup(['yuvish'], 'yuvish', true)).toEqual(['yuvish']);
  });

  it("o'chirish va hammasi tanlansa — yana Hammaga", () => {
    expect(toggleGroup(['yuvish', 'ombor'], 'ombor', false)).toEqual(['yuvish']);
    const almost = toggleGroup(['managers', 'yangi', 'yuvish', 'qadoqlash', 'yetgazma'], 'ombor', true);
    expect(almost).toBe('all');
  });

  it("bo'sh tanlov — noto'g'ri", () => {
    expect(isAudienceValid(toggleGroup(['yuvish'], 'yuvish', false))).toBe(false);
    expect(isAudienceValid('all')).toBe(true);
  });
});

describe('formatDuration / formatFileSize', () => {
  it('davomiylik', () => {
    expect(formatDuration(95)).toBe('1:35');
    expect(formatDuration(5)).toBe('0:05');
    expect(formatDuration(3725)).toBe('1:02:05');
    expect(formatDuration(null)).toBe('');
  });

  it('hajm', () => {
    expect(formatFileSize(61_000_000)).toBe('58,2 MB');
    expect(formatFileSize(2048)).toBe('2 KB');
    expect(formatFileSize(null)).toBe('');
  });
});

describe('isHttpsUrl', () => {
  it('faqat https', () => {
    expect(isHttpsUrl('https://cscrm.uz')).toBe(true);
    expect(isHttpsUrl('http://cscrm.uz')).toBe(false);
    expect(isHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(isHttpsUrl('cscrm.uz')).toBe(false);
  });
});
