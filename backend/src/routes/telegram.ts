import { Router } from 'express';

import { asyncRoute } from '../middleware/error.js';
import { handleUpdate } from '../services/bot.js';
import { TelegramError, type TgUpdate } from '../services/telegram-api.js';
import {
  botContext,
  isValidWebhookSecret,
  telegramEnabled,
} from '../services/telegram.js';

export const telegramRouter: Router = Router();

/**
 * Telegram webhook'i.
 *
 * So'rov CHEKLOVIDAN OLDIN ulanadi (index.ts): yangilanishlar
 * Telegram'ning bir nechta manzilidan keladi va ko'p xodim bir vaqtda
 * "Videoni ko'rish" bossa, umumiy 120/daqiqa cheklovi ularni rad etardi.
 * O'rniga — maxfiy kalit tekshiruvi.
 *
 * Javob HAR DOIM 200 (kalit to'g'ri bo'lsa): xatolik qaytarilsa
 * Telegram o'sha yangilanishni qayta-qayta yuboraveradi va navbat
 * tiqilib qoladi. Xato logga yoziladi.
 */
telegramRouter.post(
  '/telegram/webhook',
  asyncRoute(async (req, res) => {
    if (!telegramEnabled()) {
      res.status(404).json({ ok: false });
      return;
    }
    if (!isValidWebhookSecret(req.header('x-telegram-bot-api-secret-token'))) {
      req.log?.warn('telegram webhook: maxfiy kalit noto\'g\'ri');
      res.status(401).json({ ok: false });
      return;
    }

    const update = req.body as TgUpdate;
    try {
      const ctx = await botContext();
      if (ctx && update && typeof update === 'object') await handleUpdate(update, ctx);
    } catch (err) {
      // Faqat usul va izoh — xatoda token bo'lmasligi kerak.
      req.log?.error(
        err instanceof TelegramError
          ? { method: err.method, code: err.code, message: err.message }
          : { message: err instanceof Error ? err.message : String(err) },
        'telegram yangilanishini qayta ishlab bo\'lmadi',
      );
    }
    res.json({ ok: true });
  }),
);
