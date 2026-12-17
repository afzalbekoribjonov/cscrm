import { Router } from 'express';

import { asyncRoute } from '../middleware/error.js';
import { getSiteSettings } from '../services/site-settings.js';
import { publicAppRelease } from '../services/telegram.js';

/**
 * Websaytning ochiq sozlamalari.
 *
 * ATAYLAB ochiq (tizimga kirish talab qilinmaydi): bu ma'lumotni
 * saytga kelgan har bir odam ko'radi — ilovaning so'nggi versiyasi va
 * zaxira yuklab olish manzili. Maxfiy hech narsa yo'q.
 *
 * `app` — Telegram botdagi so'nggi E'LON QILINGAN versiya: saytdagi
 * «Yuklab olish» tugmasi ilovani shu botdan beradi. `download` — panelda
 * kiritiladigan zaxira havola (sahifa uni faqat bot faylni bera olmaganda
 * ko'rsatadi).
 */
export const siteRouter: Router = Router();

siteRouter.get(
  '/settings',
  asyncRoute(async (_req, res) => {
    const [settings, app] = await Promise.all([getSiteSettings(), publicAppRelease()]);
    res.json({
      ok: true,
      app,
      download: {
        url: settings.downloadUrl,
        version: settings.version,
        sizeMb: settings.sizeMb,
        note: settings.note,
        updatedAt: settings.updatedAt,
      },
    });
  }),
);
