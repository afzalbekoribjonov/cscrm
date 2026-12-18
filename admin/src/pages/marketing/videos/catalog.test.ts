import { describe, expect, it } from 'vitest';

import { ARTICLES } from '../help/content';
import {
  LESSON_GROUPS,
  LESSON_ID_RE,
  LESSONS,
  durationLabel,
  formatDuration,
  lessonBotUrl,
  lessonsForArticle,
  type Lesson,
} from './catalog';

/**
 * Katalogdagi xato saytda buzuq havola yoki bo'sh pleyer bo'lib chiqadi —
 * yig'ishdan oldin shu yerda ushlanadi.
 */
describe('video darslar katalogi', () => {
  it("id'lar takrorlanmaydi va bot kalitiga yaroqli", () => {
    const ids = LESSONS.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(LESSON_ID_RE);
  });

  it("har bir dars to'liq: guruh, yo'nalish, davomiylik, sarlavha", () => {
    const groups = new Set(LESSON_GROUPS.map((g) => g.id));
    for (const l of LESSONS) {
      expect(groups.has(l.group), l.id).toBe(true);
      expect(['landscape', 'portrait']).toContain(l.orientation);
      expect(l.duration, l.id).toBeGreaterThan(0);
      expect(l.title.trim(), l.id).not.toBe('');
      expect(l.summary.trim(), l.id).not.toBe('');
    }
  });

  it("maqola havolasi — mavjud maqolaga", () => {
    const slugs = new Set(ARTICLES.map((a) => a.slug));
    for (const l of LESSONS) if (l.article) expect(slugs.has(l.article), `${l.id} → ${l.article}`).toBe(true);
  });

  it('bot havolasi deep-link chegarasiga sig\'adi (64 belgi)', () => {
    for (const l of LESSONS) {
      const payload = new URL(lessonBotUrl(l)).searchParams.get('start')!;
      expect(payload).toMatch(/^[A-Za-z0-9_-]{1,64}$/);
    }
  });
});

describe('yordamchilar', () => {
  const lesson: Lesson = {
    id: 'umumiy',
    title: 'CSCRM bilan tanishuv',
    summary: 'Qisqa tanishuv.',
    group: 'umumiy',
    orientation: 'landscape',
    duration: 205,
  };

  it('davomiylik', () => {
    expect(formatDuration(205)).toBe('3:25');
    expect(formatDuration(59.6)).toBe('1:00');
    expect(durationLabel(205)).toBe('3 daqiqa 25 soniya');
    expect(durationLabel(120)).toBe('2 daqiqa');
    expect(durationLabel(42)).toBe('42 soniya');
  });

  it('bot havolasi', () => {
    expect(lessonBotUrl(lesson)).toBe('https://t.me/cscrmuz_bot?start=v_umumiy');
  });

  it("maqolaga bog'lanmagan dars maqolada chiqmaydi", () => {
    expect(lessonsForArticle('mavjud-emas')).toEqual([]);
  });
});
