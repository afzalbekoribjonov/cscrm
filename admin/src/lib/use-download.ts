import { useEffect, useState } from 'react';

import { env } from './env';

/**
 * Android ilovaning so'nggi versiyasi — saytdagi «Yuklab olish» uchun.
 *
 * Ilova Telegram'dagi rasmiy botdan beriladi: tugma botni `/start apk`
 * bilan ochadi va bot so'nggi E'LON QILINGAN APK'ni darhol yuboradi.
 * Shu sabab tugmaning o'zi kodda (u server javobini kutmaydi va tayyor
 * HTML'da ham ishlaydi); serverdan faqat versiya, hajm va bot holati
 * olinadi.
 */
export interface AppRelease {
  /**
   * `ready` — bot faylni beradi; `off` — bot sozlanmagan; `none` — hali
   * versiya e'lon qilinmagan; `unknown` — server bazani o'qiy olmadi
   * (tugma baribir ko'rsatiladi).
   */
  status: 'ready' | 'off' | 'none' | 'unknown';
  version: string | null;
  sizeMb: number | null;
  publishedAt: number | null;
}

export interface DownloadState {
  /** `null` — javob hali kelmadi yoki server javob bermadi. */
  app: AppRelease | null;
  /** Paneldagi zaxira havola — faqat bot faylni bera olmaganda ko'rsatiladi. Bo'sh — yo'q. */
  fallbackUrl: string;
  loading: boolean;
}

const STATUSES = new Set<AppRelease['status']>(['ready', 'off', 'none', 'unknown']);

/** Server javobini tekshirib o'qiydi — kutilmagan shakl sahifani buzmasin. */
export function parseSiteSettings(json: unknown): Omit<DownloadState, 'loading'> {
  const root = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>;
  const rawApp = root.app as Record<string, unknown> | undefined;
  const rawDownload = root.download as Record<string, unknown> | undefined;

  let app: AppRelease | null = null;
  if (rawApp && typeof rawApp === 'object' && STATUSES.has(rawApp.status as AppRelease['status'])) {
    app = {
      status: rawApp.status as AppRelease['status'],
      version: typeof rawApp.version === 'string' && rawApp.version ? rawApp.version : null,
      sizeMb: typeof rawApp.sizeMb === 'number' && rawApp.sizeMb > 0 ? rawApp.sizeMb : null,
      publishedAt: typeof rawApp.publishedAt === 'number' ? rawApp.publishedAt : null,
    };
  }

  const url = typeof rawDownload?.url === 'string' ? rawDownload.url.trim() : '';
  // Server faqat http(s) saqlaydi; bu — ikkinchi qavat (href'ga tushadi).
  const fallbackUrl = /^https?:\/\/\S+$/i.test(url) ? url : '';

  return { app, fallbackUrl };
}

export function useDownload(): DownloadState {
  const [state, setState] = useState<DownloadState>({ app: null, fallbackUrl: '', loading: true });

  useEffect(() => {
    let alive = true;

    fetch(`${env.apiBaseUrl}/api/v1/site/settings`)
      .then((r) => (r.ok ? r.json() : null))
      .then((json: unknown) => {
        if (alive) setState({ ...parseSiteSettings(json), loading: false });
      })
      .catch(() => {
        // Server javob bermasa ham tugma ishlayveradi — u botga olib boradi.
        if (alive) setState((s) => ({ ...s, loading: false }));
      });

    return () => {
      alive = false;
    };
  }, []);

  return state;
}
