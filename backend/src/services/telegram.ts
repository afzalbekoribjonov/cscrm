import { createHmac, timingSafeEqual } from 'node:crypto';

import { nanoid } from 'nanoid';

import { env } from '../config/env.js';
import { deepLink, PAYLOAD, type BotContext } from './bot.js';
import { latestPublished, rtdbBotStore, type BotRelease, type BotStore } from './bot-store.js';
import { sendPush } from './push.js';
import { createTelegramApi, type TelegramApi, type TgWebhookInfo } from './telegram-api.js';

/**
 * Bot serverda qanday ulanadi.
 *
 * Telegram yangilanishlarni WEBHOOK orqali yuboradi: Render bepul
 * tarifida uzoq so'rov (long polling) uchun doimiy jarayon yo'q, webhook
 * esa oddiy HTTP so'rov — servis uxlab qolsa ham u uyg'otadi, Telegram
 * esa javob kelmaguncha qayta urinadi.
 *
 * So'rov haqiqatan Telegram'danligi maxfiy kalit bilan tekshiriladi:
 * `setWebhook` da berilgan `secret_token` har yangilanish sarlavhasida
 * qaytadi. Kalit alohida sozlama emas — litsenziya kalitidan hosil
 * qilinadi (bitta sozlama kam).
 */

export const WEBHOOK_PATH = '/api/v1/telegram/webhook';

/** Bot profilidagi tavsif — bo'sh suhbatda «Boshlash»dan oldin ko'rinadi (512 belgigacha). */
export const BOT_DESCRIPTION =
  'CSCRM — gilam yuvish, kimyoviy tozalash va kir yuvish bizneslari uchun boshqaruv tizimining ' +
  'rasmiy boti.\n\n' +
  'Bot orqali:\n' +
  '• Android ilovasini yuklab olish;\n' +
  '• ilovadan foydalanish boʻyicha video darslarni koʻrish;\n' +
  '• iPhone va kompyuter uchun veb-versiyaga oʻtish mumkin.\n\n' +
  'Sayt: cscrm.uz';

/** Profil va ulashishdagi qisqa tavsif (120 belgigacha). */
export const BOT_SHORT_DESCRIPTION =
  'CSCRM rasmiy boti: Android ilovasi, video darslar va veb-versiya. Sayt: cscrm.uz';

/** Hamma uchun buyruqlar menyusi. */
export const PUBLIC_COMMANDS = [
  { command: 'start', description: 'Bosh menyu' },
  { command: 'darslar', description: 'Video darslar' },
  { command: 'ilova', description: 'Android ilovasini yuklab olish' },
  { command: 'aloqa', description: 'Aloqa' },
];

/** Boshqaruvchi chatida — qo'shimcha buyruqlar bilan. */
export const ADMIN_COMMANDS = [
  ...PUBLIC_COMMANDS,
  { command: 'videolar', description: 'Videolar va darslar holati' },
  { command: 'versiya', description: 'Ilova versiyalari' },
];

export function telegramEnabled(): boolean {
  return env.TELEGRAM_BOT_TOKEN.trim().length > 0;
}

let api: TelegramApi | null = null;
let store: BotStore | null = null;

export function telegramApi(): TelegramApi {
  if (!telegramEnabled()) throw new Error('Telegram bot sozlanmagan');
  api ??= createTelegramApi(env.TELEGRAM_BOT_TOKEN.trim());
  return api;
}

export function botStore(): BotStore {
  store ??= rtdbBotStore();
  return store;
}

let username: string | null = null;
let lastTry = 0;

/**
 * Bot foydalanuvchi nomi (`getMe`). Bir marta so'raladi; ishlamasa —
 * bir daqiqadan keyin yana. Ungacha tugmalar chiqmaydi, xabarlar esa
 * ko'rinaveradi.
 */
export async function botUsername(): Promise<string | null> {
  if (!telegramEnabled()) return null;
  if (username) return username;
  if (Date.now() - lastTry < 60_000) return null;
  lastTry = Date.now();
  try {
    const me = await telegramApi().call<{ username?: string }>('getMe');
    username = me.username ?? null;
  } catch {
    username = null;
  }
  return username;
}

/**
 * Webhook maxfiy kaliti — BOT TOKENIDAN olinadi (token faqat serverda).
 *
 * Avval `LICENSE_SIGNING_SECRET` dan olinardi — lekin o'sha kalit ilova
 * ichida ham turadi (APK'dan chiqarib olish mumkin), uni topgan odam
 * botga soxta yangilanish yubora olardi. Token almashtirilsa (BotFather
 * /revoke) kalit ham o'zgaradi: server qayta ishga tushganda webhook yangi
 * kalit bilan o'rnatiladi (`initTelegram`).
 */
export function webhookSecretFor(botToken: string): string {
  return createHmac('sha256', botToken).update('cscrm-telegram-webhook').digest('base64url');
}

export function webhookSecret(): string {
  return webhookSecretFor(env.TELEGRAM_BOT_TOKEN);
}

/** Doimiy vaqtli solishtirish — kalitni belgi-belgi taxmin qilib bo'lmasin. */
export function isValidWebhookSecret(given: string | undefined): boolean {
  const expected = Buffer.from(webhookSecret());
  const got = Buffer.from(given ?? '');
  return got.length === expected.length && timingSafeEqual(got, expected);
}

/**
 * Webhook manzili. Mahalliy kompyuterda (`RENDER_EXTERNAL_URL` yo'q)
 * `null`: u yerdan webhook o'rnatilsa, jonli botning xabarlari mahalliy
 * serverga ketib qolardi.
 */
export function webhookUrl(): string | null {
  const base = env.TELEGRAM_WEBHOOK_BASE ?? env.RENDER_EXTERNAL_URL;
  if (!base) return null;
  return `${base.replace(/\/+$/, '')}${WEBHOOK_PATH}`;
}

export interface BotLinks {
  /** `@` siz bot nomi. */
  username: string;
  bot: string;
  video(id: string): string;
  release: string;
  link(code: string): string;
}

export function linksFor(name: string): BotLinks {
  return {
    username: name,
    bot: deepLink(name),
    video: (id) => deepLink(name, PAYLOAD.video(id)),
    release: deepLink(name, PAYLOAD.release),
    link: (code) => deepLink(name, PAYLOAD.link(code)),
  };
}

export async function botLinks(): Promise<BotLinks | null> {
  const name = await botUsername();
  return name ? linksFor(name) : null;
}

/**
 * Saytdagi «Yuklab olish» sahifasi uchun: bot o'rnatish faylini bera
 * oladimi va qaysi versiyani.
 *
 * - `ready` — bot sozlangan va e'lon qilingan versiya bor;
 * - `off` — bot sozlanmagan (token yo'q): bot javob bermaydi;
 * - `none` — hali birorta versiya e'lon qilinmagan: bot "versiya yo'q" deydi;
 * - `unknown` — bazani o'qib bo'lmadi. Sahifa bu holda tugmani
 *   ko'rsataveradi — vaqtinchalik xato uchun odamni boshqa yo'lga
 *   jo'natmaymiz.
 */
export interface PublicAppRelease {
  status: 'ready' | 'off' | 'none' | 'unknown';
  version: string | null;
  /** Telegram ko'rsatadigandek: 1 MB = 1024² bayt, bir xona aniqlikda. */
  sizeMb: number | null;
  publishedAt: number | null;
}

export function summarizeRelease(enabled: boolean, latest: BotRelease | null): PublicAppRelease {
  if (!enabled) return { status: 'off', version: null, sizeMb: null, publishedAt: null };
  if (!latest) return { status: 'none', version: null, sizeMb: null, publishedAt: null };
  return {
    status: 'ready',
    version: latest.version,
    sizeMb: latest.size && latest.size > 0 ? Math.round((latest.size / 1_048_576) * 10) / 10 : null,
    publishedAt: latest.publishedAt,
  };
}

/** Ro'yxat bot omborining xotira keshidan o'qiladi — bazaga daqiqasiga ko'pi bilan bir marta boriladi. */
export async function publicAppRelease(): Promise<PublicAppRelease> {
  if (!telegramEnabled()) return summarizeRelease(false, null);
  try {
    return summarizeRelease(true, latestPublished(await botStore().listReleases()));
  } catch {
    return { status: 'unknown', version: null, sizeMb: null, publishedAt: null };
  }
}

/**
 * Versiya e'lon qilindi — ESKI versiyadagi telefonlarga bildirishnoma.
 * Build raqamini yubormaydigan (eski) ilovalar ham eski hisoblanadi.
 */
export async function announceRelease(release: BotRelease): Promise<number> {
  const result = await sendPush({
    title: `CSCRM yangilandi: ${release.version}`,
    body: 'Yangi versiyani yuklab olish uchun bosing.',
    data: { type: 'release', build: String(release.build) },
    // Veb-ilova (iPhone) APK yuklamaydi — u o'zi yangilanadi.
    filter: (t) => t.platform !== 'web' && (t.build === undefined || t.build < release.build),
  });
  return result.sent;
}

/**
 * Hozir darslar yuborilayotgan chatlar. Kontekst har yangilanishda yangidan
 * yaratiladi, shu sabab ro'yxat modul darajasida — jarayon bo'yicha bitta.
 */
const bulkChats = new Set<number>();

function setAdminCommands(chatId: number): Promise<unknown> {
  return telegramApi()
    .call('setMyCommands', {
      commands: ADMIN_COMMANDS,
      scope: { type: 'chat', chat_id: chatId },
    })
    .catch(() => undefined);
}

export async function botContext(): Promise<BotContext | null> {
  const name = await botUsername();
  if (!name) return null;
  return {
    api: telegramApi(),
    store: botStore(),
    username: name,
    now: () => Date.now(),
    newId: () => nanoid(10),
    announceRelease,
    onAdminLinked: async (chatId) => {
      await setAdminCommands(chatId);
    },
    background: (task) => {
      task().catch((err: unknown) => {
        // Faqat usul va izoh — xatoda token bo'lmasligi kerak.
        // eslint-disable-next-line no-console
        console.error(
          '[cscrm] telegram: fondagi ish tugamadi —',
          err instanceof Error ? err.message : String(err),
        );
      });
    },
    bulkChats,
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}

/**
 * Server ishga tushganda (faqat prod): webhook, buyruqlar va tavsif.
 * Qayta chaqirish xavfsiz — bepul tarifda server tez-tez qayta turadi.
 */
export async function initTelegram(): Promise<string> {
  if (!telegramEnabled()) return 'o\'chiq (TELEGRAM_BOT_TOKEN yo\'q)';
  const name = await botUsername();
  if (!name) return 'getMe ishlamadi — token to\'g\'rimi?';

  const tg = telegramApi();
  const url = webhookUrl();
  if (url) {
    await tg.call('setWebhook', {
      url,
      secret_token: webhookSecret(),
      allowed_updates: ['message', 'callback_query'],
      max_connections: 10,
    });
  }
  await tg.call('setMyCommands', { commands: PUBLIC_COMMANDS });
  // Bog'langan boshqaruvchilarning menyusi ham yangilanadi (buyruqlar
  // ro'yxati o'zgargan bo'lishi mumkin).
  const admins = await botStore()
    .listAdmins()
    .catch(() => []);
  await Promise.all(admins.map((a) => setAdminCommands(a.id)));

  const desc = await tg.call<{ description?: string }>('getMyDescription');
  if (desc.description !== BOT_DESCRIPTION) {
    await tg.call('setMyDescription', { description: BOT_DESCRIPTION });
  }
  const short = await tg.call<{ short_description?: string }>('getMyShortDescription');
  if (short.short_description !== BOT_SHORT_DESCRIPTION) {
    await tg.call('setMyShortDescription', { short_description: BOT_SHORT_DESCRIPTION });
  }
  return url ? `@${name}, webhook o'rnatildi` : `@${name}, webhook manzili yo'q`;
}

export interface TelegramStatus {
  configured: boolean;
  username: string | null;
  botUrl: string | null;
  webhook: {
    ok: boolean;
    pending: number;
    lastError: string | null;
    lastErrorAt: number | null;
  } | null;
}

/** Panel uchun holat. Token va maxfiy kalit chiqmaydi. */
export async function telegramStatus(): Promise<TelegramStatus> {
  if (!telegramEnabled()) {
    return { configured: false, username: null, botUrl: null, webhook: null };
  }
  const name = await botUsername();
  let webhook: TelegramStatus['webhook'] = null;
  try {
    const info = await telegramApi().call<TgWebhookInfo>('getWebhookInfo');
    const expected = webhookUrl();
    webhook = {
      ok: Boolean(info.url) && (expected === null || info.url === expected),
      pending: info.pending_update_count ?? 0,
      lastError: info.last_error_message ?? null,
      lastErrorAt: info.last_error_date ? info.last_error_date * 1000 : null,
    };
  } catch {
    webhook = null;
  }
  return {
    configured: true,
    username: name,
    botUrl: name ? deepLink(name) : null,
    webhook,
  };
}
