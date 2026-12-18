import { branding } from '@/lib/branding';

import data from './lessons.json';

/**
 * Video darslar katalogi — YAGONA manba.
 *
 * Ma'lumot `lessons.json` da: undan sahifalar ham, yig'ishdagi yuklab
 * olish skripti ham (`tools/fetch-videos.mjs`) foydalanadi. Faqat TAYYOR
 * (joylangan) darslar yoziladi.
 *
 * Fayllar saytning o'zidan beriladi: `/videos/<id>.mp4` (+ `.jpg` muqova,
 * `.vtt` subtitr). Ular gitga tushmaydi — Render yig'ish paytida GitHub
 * Release'dan yuklab oladi.
 *
 * `id` — bot kaliti ham: video botga `#<id>` izohi bilan yuklanadi va
 * saytdagi "Botdan yuklab olish" tugmasi `?start=v_<id>` ni ochadi.
 */

export type LessonGroup = 'umumiy' | 'boshqaruvchi' | 'xodim';
export type Orientation = 'landscape' | 'portrait';

export interface Lesson {
  id: string;
  title: string;
  /** 1–2 gap: kartada va qidiruv tizimlari tavsifida. */
  summary: string;
  group: LessonGroup;
  /** Kompyuter (16:9) yoki telefon (9:16). */
  orientation: Orientation;
  /** Soniya. */
  duration: number;
  /** Yordam markazidagi tegishli maqola — video o'sha maqolada ham chiqadi. */
  article?: string;
}

export interface LessonGroupInfo {
  id: LessonGroup;
  title: string;
  description: string;
}

export const LESSON_GROUPS: readonly LessonGroupInfo[] = [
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

/** Bot kaliti bilan bir xil qoida: kichik lotin harf, raqam, chiziqcha. */
export const LESSON_ID_RE = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;

export const LESSONS: readonly Lesson[] = data as Lesson[];

export const lessonHref = (l: Pick<Lesson, 'id'>) => `/video-darslar/${l.id}`;
export const lessonVideo = (l: Pick<Lesson, 'id'>) => `/videos/${l.id}.mp4`;
export const lessonPoster = (l: Pick<Lesson, 'id'>) => `/videos/${l.id}.jpg`;
export const lessonCaptions = (l: Pick<Lesson, 'id'>) => `/videos/${l.id}.vtt`;

/** Telegram bot: videoni himoyalangan holda yuboradi. */
export const lessonBotUrl = (l: Pick<Lesson, 'id'>) => `${branding.appBotUrl}?start=v_${l.id}`;

export function findLesson(id: string | undefined): Lesson | undefined {
  return LESSONS.find((l) => l.id === id);
}

export function lessonsIn(group: LessonGroup): Lesson[] {
  return LESSONS.filter((l) => l.group === group);
}

export function lessonsForArticle(slug: string): Lesson[] {
  return LESSONS.filter((l) => l.article === slug);
}

/** 205 → "3:25". */
export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** 205 → "3 daqiqa 25 soniya" (ekran o'quvchilari va tavsif uchun). */
export function durationLabel(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (!m) return `${r} soniya`;
  return r ? `${m} daqiqa ${r} soniya` : `${m} daqiqa`;
}
