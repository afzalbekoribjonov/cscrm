import { useEffect, useRef, useState } from 'react';

import { Icon } from '@/components/Icon';
import '@/styles/videos.css';

import { lessonBotUrl, lessonCaptions, lessonPoster, lessonVideo, type Lesson } from './catalog';

/** Subtitr tanlovi brauzerda eslab qolinadi (barcha darslar uchun bitta). */
const CAPTIONS_KEY = 'cscrm.lessonCaptions';

function savedCaptions(): boolean {
  try {
    return localStorage.getItem(CAPTIONS_KEY) !== 'off';
  } catch {
    return true;
  }
}

function saveCaptions(on: boolean) {
  try {
    localStorage.setItem(CAPTIONS_KEY, on ? 'on' : 'off');
  } catch {
    /* maxfiy rejim — eslab qolinmaydi, xolos */
  }
}

function captionTracks(video: HTMLVideoElement): TextTrack[] {
  return Array.from(video.textTracks).filter((t) => t.kind === 'captions' || t.kind === 'subtitles');
}

/**
 * Dars pleyeri: saytning o'zidagi MP4, muqova va o'zbekcha subtitr.
 * Telefon darslari (9:16) tor ustunda, kompyuter darslari to'liq kenglikda.
 *
 * Subtitr videoga chizilmagan — alohida yo'lak (.vtt). Uni burchakdagi
 * «Subtitr» tugmasi yoki pleyerning o'z menyusi bilan o'chirib-yoqish mumkin;
 * to'liq ekranda ham ko'rinadi.
 *
 * `preload="none"`: sahifa ochilganda video yuklanmaydi — faqat bosilganda
 * (mobil internet tejaladi).
 */
export function LessonPlayer({ lesson, title }: { lesson: Lesson; title?: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  // Prerender'da yoqilgan holda chiqadi; brauzerda saqlangan tanlov o'qiladi.
  const [captions, setCaptions] = useState(true);

  useEffect(() => {
    setCaptions(savedCaptions());
  }, []);

  // Tanlovni subtitr yo'lagiga qo'llash (yo'lak keyinroq qo'shilsa ham).
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const apply = () => {
      for (const track of captionTracks(video)) track.mode = captions ? 'showing' : 'hidden';
    };
    apply();
    video.textTracks.addEventListener('addtrack', apply);
    return () => video.textTracks.removeEventListener('addtrack', apply);
  }, [captions]);

  // Pleyerning o'z menyusidan o'zgartirilsa — tugma ham shunga moslashadi.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const sync = () => {
      const tracks = captionTracks(video);
      if (!tracks.length) return;
      const on = tracks.some((t) => t.mode === 'showing');
      setCaptions((prev) => {
        if (prev !== on) saveCaptions(on);
        return on;
      });
    };
    video.textTracks.addEventListener('change', sync);
    return () => video.textTracks.removeEventListener('change', sync);
  }, []);

  const toggle = () => {
    const next = !captions;
    saveCaptions(next);
    setCaptions(next);
  };

  return (
    <figure className={`lesson-player lesson-player--${lesson.orientation}`}>
      <video
        ref={videoRef}
        controls
        playsInline
        preload="none"
        poster={lessonPoster(lesson)}
        aria-label={title ?? lesson.title}
        // Himoyalangan emas, lekin "yuklab olish" menyusi botga yo'naltiriladi.
        controlsList="nodownload"
      >
        <source src={lessonVideo(lesson)} type="video/mp4" />
        <track kind="captions" src={lessonCaptions(lesson)} srcLang="uz" label="O'zbekcha" default />
        Brauzeringiz videoni ko&apos;rsata olmaydi.{' '}
        <a href={lessonBotUrl(lesson)} rel="noreferrer noopener">
          Telegram bot orqali oching
        </a>
        .
      </video>
      <button
        type="button"
        className="lesson-player__cc"
        aria-pressed={captions}
        title={captions ? "Subtitrni o'chirish" : 'Subtitrni yoqish'}
        onClick={toggle}
      >
        <span className="lesson-player__cc-badge" aria-hidden="true">
          CC
        </span>
        Subtitr
      </button>
    </figure>
  );
}

/** "Botdan yuklab olish" — video Telegram'da himoyalangan holda keladi. */
export function BotDownloadButton({ lesson, block = false }: { lesson: Lesson; block?: boolean }) {
  return (
    <a
      className={`btn btn--ghost${block ? ' btn--block' : ''}`}
      href={lessonBotUrl(lesson)}
      rel="noreferrer noopener"
    >
      <Icon name="send" size={18} />
      Botdan yuklab olish
    </a>
  );
}
