import lessonsData from '../data/lessons.json' with { type: 'json' };
import { VIDEO_KEY_RE, type BotVideo } from './bot-store.js';

/**
 * Video darslar katalogi — Telegram bot uchun.
 *
 * MANBA — saytdagi katalog (`admin/src/pages/marketing/videos/lessons.json`).
 * Yig'ishdan oldin `scripts/sync-shared.mjs` uni `src/data/` ga ko'chiradi:
 * bot darslarni sayt bilan BIR XIL tartib, nom va bo'limlarda ko'rsatadi.
 *
 * Videoning O'ZI Telegram serverida turadi: boshqaruvchi uni botga
 * `Sarlavha #<dars id>` izohi bilan yuklaydi (`BotVideo.key`). Katalogda
 * bor, lekin botga hali yuklanmagan dars botda ko'rinmaydi — o'rniga
 * saytdagi sahifasiga havola beriladi.
 */

export type LessonGroupId = 'umumiy' | 'boshqaruvchi' | 'xodim';

export interface Lesson {
  id: string;
  title: string;
  summary: string;
  group: LessonGroupId;
  /** Soniya. */
  duration: number;
}

export interface LessonGroup {
  id: LessonGroupId;
  title: string;
  description: string;
}

/**
 * Bo'limlar — saytdagi `LESSON_GROUPS` (admin/.../videos/catalog.ts) bilan
 * AYNAN bir xil nom va tartibda. Birini o'zgartirsangiz, ikkinchisini ham.
 */
export const LESSON_GROUPS: readonly LessonGroup[] = [
  {
    id: 'umumiy',
    title: 'Umumiy tanishuv',
    description: 'CSCRM qanday ishlaydi: Android ilova, iPhone va kompyuterdagi kabinet.',
  },
  {
    id: 'boshqaruvchi',
    title: 'Biznes egasi uchun',
    description: 'Xizmatlar va narxlar, xodimlar va vakolatlar, maosh, kassa va hisobotlar.',
  },
  {
    id: 'xodim',
    title: 'Xodimlar uchun',
    description: 'Ilovaga kirish, buyurtma qabul qilish, sexdagi ish va yetkazib berish.',
  },
];

const GROUP_IDS = new Set<string>(LESSON_GROUPS.map((g) => g.id));

/** Katalogni tekshirib o'qiydi: noto'g'ri yozuv tashlab ketiladi (bot yiqilmaydi). */
export function parseCatalog(raw: unknown): Lesson[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const lessons: Lesson[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const id = typeof r.id === 'string' ? r.id : '';
    if (!VIDEO_KEY_RE.test(id) || seen.has(id)) continue;
    if (typeof r.title !== 'string' || !r.title.trim()) continue;
    if (typeof r.group !== 'string' || !GROUP_IDS.has(r.group)) continue;
    seen.add(id);
    lessons.push({
      id,
      title: r.title.trim(),
      summary: typeof r.summary === 'string' ? r.summary.trim() : '',
      group: r.group as LessonGroupId,
      duration: typeof r.duration === 'number' && r.duration > 0 ? Math.round(r.duration) : 0,
    });
  }
  return lessons;
}

export const LESSONS: readonly Lesson[] = parseCatalog(lessonsData);

export function findGroup(id: string): LessonGroup | undefined {
  return LESSON_GROUPS.find((g) => g.id === id);
}

/** Botga yuklangan dars: katalogdagi yozuv + Telegram'dagi video. */
export interface AvailableLesson {
  lesson: Lesson;
  video: BotVideo;
  /** Bo'lim ichidagi tartib raqami (saytdagidek, 1 dan). */
  number: number;
}

/**
 * Katalog tartibida — botga yuklangan darslar. Bir dars bir necha marta
 * yuklangan bo'lsa, ENG YANGISI olinadi (dars qayta yozilsa havola va
 * tugmalar o'zgarmaydi).
 */
export function availableLessons(
  videos: readonly BotVideo[],
  catalog: readonly Lesson[] = LESSONS,
): AvailableLesson[] {
  const newest = new Map<string, BotVideo>();
  for (const v of videos) {
    if (!v.key) continue;
    const prev = newest.get(v.key);
    if (!prev || v.createdAt > prev.createdAt) newest.set(v.key, v);
  }
  const numbers = new Map<LessonGroupId, number>();
  const result: AvailableLesson[] = [];
  for (const lesson of catalog) {
    const number = (numbers.get(lesson.group) ?? 0) + 1;
    numbers.set(lesson.group, number);
    const video = newest.get(lesson.id);
    if (video) result.push({ lesson, video, number });
  }
  return result;
}

/** 205 → "3:25". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Saytdagi matnlar oddiy apostrof (') bilan yozilgan. Bot xabarlari
 * rasmiy imlo bilan: oʻ, gʻ (U+02BB) va tutuq belgisi ʼ (U+02BC).
 */
export function uzText(text: string): string {
  return text.replace(/([OoGg])['‘’`ʻʼ]/g, '$1ʻ').replace(/['’`]/g, 'ʼ');
}

/** Saytdagi dars sahifasi. */
export function lessonPageUrl(id: string): string {
  return `https://cscrm.uz/video-darslar/${id}`;
}
