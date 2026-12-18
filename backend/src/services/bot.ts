import { audienceLabel } from './audience.js';
import {
  VIDEO_KEY_RE,
  latestPublished,
  type BotRelease,
  type BotStore,
  type BotVideo,
  type VideoMethod,
} from './bot-store.js';
import type {
  InlineKeyboard,
  TelegramApi,
  TgCallbackQuery,
  TgFile,
  TgMessage,
  TgUpdate,
  TgUser,
} from './telegram-api.js';

/**
 * CSCRM boti — Telegram yangilanishlarini qayta ishlaydi.
 *
 * ODDIY FOYDALANUVCHI botga faqat ilovadagi tugma (deep-link) orqali
 * kiradi: `/start v_<id>` — qo'llanma videosi, `/start apk` — ilovaning
 * so'nggi versiyasi. Video HIMOYALANGAN holda yuboriladi
 * (`protect_content`): uni boshqaga uzatib ham, saqlab ham bo'lmaydi.
 * APK himoyasiz — himoyalangan faylni telefon o'rnatishga ocholmasligi
 * mumkin, APK esa baribir sir emas (begona kalit bilan imzolangan APK
 * o'rnatilgan ilovani almashtira olmaydi).
 *
 * BOSHQARUVCHI (paneldan bir martalik kod bilan bog'langan Telegram
 * hisobi) video yoki APK yuboradi — bot ularni saqlaydi. Boshqa
 * hech kimdan media qabul qilinmaydi.
 *
 * Mantiq tashqi narsalarga (Telegram, baza, push) faqat [BotContext]
 * orqali tegadi — sinovda ularning o'rniga soxtasi qo'yiladi.
 */
export interface BotContext {
  api: TelegramApi;
  store: BotStore;
  /** Bot foydalanuvchi nomi (`@` siz) — havolalar uchun. */
  username: string;
  now(): number;
  newId(): string;
  /** Versiya e'lon qilinganda telefonlarga bildirishnoma; nechtasiga ketdi. */
  announceRelease(release: BotRelease): Promise<number>;
  /** Boshqaruvchi bog'langanda — unga maxsus buyruqlar menyusi. */
  onAdminLinked?(chatId: number): Promise<void>;
}

// --- Havolalar ---

export const PAYLOAD = {
  video: (id: string) => `v_${id}`,
  release: 'apk',
  link: (code: string) => `link_${code}`,
} as const;

/** Telegram deep-link: `start` parametri faqat [A-Za-z0-9_-], 64 belgigacha. */
export const PAYLOAD_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function deepLink(username: string, payload?: string): string {
  return payload
    ? `https://t.me/${username}?start=${payload}`
    : `https://t.me/${username}`;
}

/** `/start` yoki `/start <payload>`. Boshqa matn — `null`. */
export function parseStart(text: string | undefined): string | null {
  if (!text) return null;
  const m = /^\/start(?:@\w+)?(?:\s+(\S+))?\s*$/.exec(text.trim());
  if (!m) return null;
  return m[1] ?? '';
}

// --- Versiya ---

const VERSION_RE = /(\d+\.\d+\.\d+)\s*[+_-]\s*b?(\d{1,10})(?!\d)/;

/** Android `versionCode` chegarasi. */
const MAX_BUILD = 2_100_000_000;

export interface ParsedRelease {
  version: string;
  build: number;
  notes: string;
}

/**
 * APK versiyasini izohning birinchi qatoridan yoki fayl nomidan oladi:
 * `1.1.0+261210153`, `cscrm-1.1.0-261210153.apk`.
 *
 * Faylni o'zidan o'qib bo'lmaydi: Bot API bot yuklab oladigan faylni 20
 * MB bilan cheklaydi, APK esa ~60 MB. Shu sabab `build_apk.sh` versiyani
 * fayl nomiga yozadi.
 */
export function parseRelease(
  caption: string | undefined,
  fileName: string | undefined,
): ParsedRelease | null {
  const text = (caption ?? '').trim();
  const [first = '', ...rest] = text.split('\n');
  const fromCaption = VERSION_RE.exec(first);
  const match = fromCaption ?? VERSION_RE.exec(fileName ?? '');
  if (!match) return null;
  const build = Number(match[2]);
  if (!Number.isSafeInteger(build) || build <= 0 || build > MAX_BUILD) return null;

  let notes = text;
  if (fromCaption) {
    const head = first.replace(match[0], '').replace(/^[\s—–:,.-]+/, '').trim();
    notes = [head, ...rest].join('\n').trim();
  }
  return { version: match[1]!, build, notes: notes.slice(0, 900) };
}

export function isApk(doc: TgFile | undefined): boolean {
  if (!doc) return false;
  return (
    doc.mime_type === 'application/vnd.android.package-archive' ||
    /\.apk$/i.test(doc.file_name ?? '')
  );
}

/** Xabardagi video va uni qaysi usul bilan qayta yuborish. */
export function videoOf(msg: TgMessage): { file: TgFile; method: VideoMethod } | null {
  if (msg.video) return { file: msg.video, method: 'video' };
  if (msg.animation) return { file: msg.animation, method: 'animation' };
  if (msg.document && (msg.document.mime_type ?? '').startsWith('video/')) {
    return { file: msg.document, method: 'document' };
  }
  return null;
}

const HASHTAG_RE = /(^|\s)#([A-Za-z0-9][A-Za-z0-9-]*)/g;

/**
 * Saytdagi dars kaliti: izohdagi birinchi `#teg` (masalan `#umumiy`).
 * Noto'g'ri ko'rinishdagi teg hisobga olinmaydi.
 */
export function captionKey(caption: string | undefined): string | null {
  for (const m of (caption ?? '').matchAll(HASHTAG_RE)) {
    const key = m[2]!.toLowerCase();
    if (VIDEO_KEY_RE.test(key)) return key;
  }
  return null;
}

function videoTitle(msg: TgMessage, file: TgFile, now: number): string {
  // Birinchi bo'sh bo'lmagan qator, #teglarsiz.
  const first =
    (msg.caption ?? '')
      .split('\n')
      .map((line) => line.replace(HASHTAG_RE, ' ').replace(/\s+/g, ' ').trim())
      .find(Boolean) ?? '';
  if (first) return first.slice(0, 120);
  const name = (file.file_name ?? '').replace(/\.[a-z0-9]{2,4}$/i, '').trim();
  if (name) return name.slice(0, 120);
  const d = new Date(now);
  return `Video ${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()}`;
}

function fullName(user: TgUser): string {
  return [user.first_name, user.last_name].filter(Boolean).join(' ').trim() || String(user.id);
}

// --- Matnlar ---

export const TEXT = {
  welcome:
    'Assalomu alaykum! 👋\n\n' +
    'Bu — CSCRM ilovasining rasmiy boti. Bu yerda ilovadan foydalanish boʻyicha ' +
    'qoʻllanma videolari va ilovaning yangi versiyasi bor.\n\n' +
    'Videolar ilovadagi 🔔 Xabarlar boʻlimidan «Videoni koʻrish» tugmasi orqali ochiladi.',
  videoMissing:
    'Bu video topilmadi — u oʻchirilgan boʻlishi mumkin. Ilovadagi 🔔 Xabarlar ' +
    'boʻlimini yangilab, qaytadan urinib koʻring.',
  noRelease: 'Hozircha yuklab olish uchun versiya yoʻq.',
  sendFailed: 'Faylni yuborib boʻlmadi. Birozdan keyin qaytadan urinib koʻring.',
  linkBad:
    'Bu havola eskirgan yoki allaqachon ishlatilgan. Paneldagi «Telegram bot» ' +
    'boʻlimidan yangisini oling.',
  adminHelp:
    'Siz CSCRM botini boshqarasiz.\n\n' +
    '🎬 Video yuboring — qoʻllanma sifatida saqlanadi. Izohning birinchi qatori — video nomi.\n' +
    '📦 APK yuboring — yangi versiya sifatida saqlanadi. Fayl nomi build_apk.sh ' +
    'bergandek boʻlsin (masalan, cscrm-1.1.0-261210153.apk), izohga yangiliklarni yozing.\n\n' +
    '/videolar — saqlangan videolar\n' +
    '/versiya — ilova versiyalari\n\n' +
    'Video kimlarga koʻrinishi va eʼlon qilish — paneldagi «Telegram bot» boʻlimida.',
  noVersion:
    'Versiyani aniqlab boʻlmadi. Fayl nomi build_apk.sh bergandek boʻlsin ' +
    '(masalan, cscrm-1.1.0-261210153.apk) yoki izohning birinchi qatoriga ' +
    '1.1.0+261210153 deb yozing.',
  noRights: 'Bu amal uchun ruxsat yoʻq.',
} as const;

export function releaseCaption(r: BotRelease): string {
  const tail =
    '\n\nOʻrnatish: faylni bosing → «Oʻrnatish». Telefon ruxsat soʻrasa, ' +
    'Telegram’ga ilova oʻrnatishga ruxsat bering.';
  const head = `📲 CSCRM ${r.version}`;
  // Izoh chegarasi — 1024 belgi.
  const room = 1024 - head.length - tail.length - 2;
  const notes = r.notes.length > room ? `${r.notes.slice(0, room - 1)}…` : r.notes;
  return notes ? `${head}\n\n${notes}${tail}` : `${head}${tail}`;
}

// --- Yuborish ---

async function reply(
  ctx: BotContext,
  chatId: number,
  text: string,
  keyboard?: InlineKeyboard,
): Promise<void> {
  await ctx.api.call('sendMessage', {
    chat_id: chatId,
    text: text.slice(0, 4096),
    link_preview_options: { is_disabled: true },
    ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
  });
}

async function sendVideo(ctx: BotContext, chatId: number, video: BotVideo): Promise<void> {
  const field = video.method === 'animation' ? 'animation' : video.method === 'document' ? 'document' : 'video';
  const method = video.method === 'animation' ? 'sendAnimation' : video.method === 'document' ? 'sendDocument' : 'sendVideo';
  try {
    await ctx.api.call(method, {
      chat_id: chatId,
      [field]: video.fileId,
      caption: `🎬 ${video.title}`,
      protect_content: true,
      ...(video.method === 'video' ? { supports_streaming: true } : {}),
    });
  } catch {
    await reply(ctx, chatId, TEXT.sendFailed);
  }
}

async function sendRelease(ctx: BotContext, chatId: number): Promise<void> {
  const release = latestPublished(await ctx.store.listReleases());
  if (!release) return reply(ctx, chatId, TEXT.noRelease);
  try {
    await ctx.api.call('sendDocument', {
      chat_id: chatId,
      document: release.fileId,
      caption: releaseCaption(release),
      protect_content: false,
    });
  } catch {
    await reply(ctx, chatId, TEXT.sendFailed);
  }
}

async function welcome(ctx: BotContext, chatId: number): Promise<void> {
  const release = latestPublished(await ctx.store.listReleases());
  await reply(
    ctx,
    chatId,
    TEXT.welcome,
    release
      ? [[{ text: `📲 Ilovani yuklab olish (${release.version})`, callback_data: 'apk' }]]
      : undefined,
  );
}

// --- Versiyani e'lon qilish (bot va panel uchun umumiy) ---

export type PublishOutcome =
  | { ok: true; release: BotRelease }
  | { ok: false; reason: 'not_found' | 'already' | 'not_newer'; latest?: BotRelease };

/**
 * Versiyani e'lon qiladi. Faqat e'lon qilinganlardan YANGIROG'i —
 * aks holda yangilangan telefonlarga "eski versiyani o'rnating" degan
 * ma'nosiz xabar chiqardi.
 */
export async function publishRelease(
  store: BotStore,
  id: string,
  now: number,
): Promise<PublishOutcome> {
  const releases = await store.listReleases();
  const release = releases.find((r) => r.id === id);
  if (!release) return { ok: false, reason: 'not_found' };
  if (release.publishedAt !== null) return { ok: false, reason: 'already' };
  const latest = latestPublished(releases);
  if (latest && latest.build >= release.build) {
    return { ok: false, reason: 'not_newer', latest };
  }
  const published = { ...release, publishedAt: now };
  await store.saveRelease(published);
  return { ok: true, release: published };
}

// --- Yangilanishlar ---

export async function handleUpdate(update: TgUpdate, ctx: BotContext): Promise<void> {
  if (update.callback_query) return handleCallback(update.callback_query, ctx);

  const msg = update.message;
  // Faqat shaxsiy suhbat: botni guruhga qo'shib, u yerdan boshqarib bo'lmaydi.
  if (!msg || !msg.from || msg.from.is_bot || msg.chat.type !== 'private') return;
  const chatId = msg.chat.id;

  const start = parseStart(msg.text);
  if (start !== null) return handleStart(msg.from, chatId, start, ctx);

  if (!(await ctx.store.isAdmin(msg.from.id))) return welcome(ctx, chatId);

  const video = videoOf(msg);
  if (video) return saveVideo(msg, video.file, video.method, ctx);
  if (isApk(msg.document)) return saveRelease(msg, msg.document!, ctx);

  const command = (msg.text ?? '').trim().split(/\s|@/)[0]?.toLowerCase();
  if (command === '/videolar') return listVideos(chatId, ctx);
  if (command === '/versiya') return listReleases(chatId, ctx);
  return reply(ctx, chatId, TEXT.adminHelp);
}

/** Kalit bo'yicha ENG YANGI video (dars qayta yozilsa, havola o'zgarmaydi). */
async function videoByKey(ctx: BotContext, ref: string): Promise<BotVideo | null> {
  const key = ref.toLowerCase();
  if (!VIDEO_KEY_RE.test(key)) return null;
  const matches = (await ctx.store.listVideos()).filter((v) => v.key === key);
  return matches.sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;
}

async function handleStart(
  from: TgUser,
  chatId: number,
  payload: string,
  ctx: BotContext,
): Promise<void> {
  if (!PAYLOAD_RE.test(payload)) return welcome(ctx, chatId);

  if (payload.startsWith('v_')) {
    const ref = payload.slice(2);
    const video = (await ctx.store.getVideo(ref)) ?? (await videoByKey(ctx, ref));
    if (!video) return reply(ctx, chatId, TEXT.videoMissing);
    return sendVideo(ctx, chatId, video);
  }

  if (payload === PAYLOAD.release) return sendRelease(ctx, chatId);

  if (payload.startsWith('link_')) {
    const by = await ctx.store.takeLinkCode(payload.slice(5), ctx.now());
    if (!by) return reply(ctx, chatId, TEXT.linkBad);
    await ctx.store.addAdmin({
      id: from.id,
      name: fullName(from),
      username: from.username ?? null,
      linkedAt: ctx.now(),
      linkedBy: by,
    });
    await ctx.onAdminLinked?.(chatId);
    return reply(
      ctx,
      chatId,
      `✅ Telegram hisobingiz CSCRM boti boshqaruvchisi sifatida bogʻlandi.\n\n${TEXT.adminHelp}`,
    );
  }

  return welcome(ctx, chatId);
}

async function saveVideo(
  msg: TgMessage,
  file: TgFile,
  method: VideoMethod,
  ctx: BotContext,
): Promise<void> {
  const chatId = msg.chat.id;
  const existing = (await ctx.store.listVideos()).find(
    (v) => v.fileUniqueId === file.file_unique_id,
  );
  const key = captionKey(msg.caption);
  if (existing) {
    // Avval kalitsiz yuborilgan bo'lsa — kalit qo'shiladi (videoni qayta yuklamasdan).
    if (key && existing.key !== key) {
      await ctx.store.saveVideo({ ...existing, key });
      return reply(
        ctx,
        chatId,
        `Bu video avval saqlangan: «${existing.title}». Unga #${key} kaliti qoʻshildi.\n` +
          `Saytdagi havola: ${deepLink(ctx.username, PAYLOAD.video(key))}`,
      );
    }
    return reply(
      ctx,
      chatId,
      `Bu video avval saqlangan: «${existing.title}»\nHavola: ${deepLink(ctx.username, PAYLOAD.video(existing.key ?? existing.id))}`,
    );
  }

  const now = ctx.now();
  const video: BotVideo = {
    id: ctx.newId(),
    title: videoTitle(msg, file, now),
    fileId: file.file_id,
    fileUniqueId: file.file_unique_id,
    method,
    duration: file.duration ?? null,
    size: file.file_size ?? null,
    audience: 'all',
    published: false,
    publishedAt: null,
    key,
    createdAt: now,
    by: msg.from!.id,
  };
  await ctx.store.saveVideo(video);
  await reply(
    ctx,
    chatId,
    `✅ Video saqlandi: «${video.title}»\n\n` +
      `Havola: ${deepLink(ctx.username, PAYLOAD.video(video.id))}\n` +
      (key ? `Saytdagi havola (#${key}): ${deepLink(ctx.username, PAYLOAD.video(key))}\n` : '') +
      '\n' +
      'Ilovada koʻrinishi uchun panelning «Telegram bot» boʻlimida kimlar uchunligini ' +
      'belgilab, eʼlon qiling.',
  );
}

async function saveRelease(msg: TgMessage, doc: TgFile, ctx: BotContext): Promise<void> {
  const chatId = msg.chat.id;
  const parsed = parseRelease(msg.caption, doc.file_name);
  if (!parsed) return reply(ctx, chatId, TEXT.noVersion);

  const releases = await ctx.store.listReleases();
  const existing = releases.find((r) => r.fileUniqueId === doc.file_unique_id);
  if (existing) {
    return reply(ctx, chatId, `Bu fayl avval saqlangan: CSCRM ${existing.version} (${existing.build}).`);
  }

  const release: BotRelease = {
    id: ctx.newId(),
    version: parsed.version,
    build: parsed.build,
    notes: parsed.notes,
    fileId: doc.file_id,
    fileUniqueId: doc.file_unique_id,
    fileName: doc.file_name ?? 'cscrm.apk',
    size: doc.file_size ?? null,
    createdAt: ctx.now(),
    by: msg.from!.id,
    publishedAt: null,
  };
  await ctx.store.saveRelease(release);

  const latest = latestPublished(releases);
  const title = `📦 CSCRM ${release.version} (${release.build}) saqlandi.`;
  if (latest && latest.build >= release.build) {
    return reply(
      ctx,
      chatId,
      `${title}\n\nLekin uni eʼlon qilib boʻlmaydi: ${latest.version} (${latest.build}) ` +
        'allaqachon eʼlon qilingan va u bundan yangi.',
    );
  }
  return reply(
    ctx,
    chatId,
    `${title}\n\nEʼlon qilinsa: eski versiyadagi telefonlarga bildirishnoma boradi, ` +
      'ilovada «Yangi versiya» kartasi chiqadi va uni shu botdan yuklab olish mumkin boʻladi.',
    [[{ text: '📣 Eʼlon qilish', callback_data: `rel:${release.id}` }]],
  );
}

async function listVideos(chatId: number, ctx: BotContext): Promise<void> {
  const videos = await ctx.store.listVideos();
  if (videos.length === 0) {
    return reply(ctx, chatId, 'Hali video yoʻq. Video yuboring — u qoʻllanma sifatida saqlanadi.');
  }
  const lines = videos.map(
    (v) =>
      `${v.published ? '✅' : '📝'} ${v.title}\n` +
      `${v.published ? audienceLabel(v.audience) : 'eʼlon qilinmagan'} · ${deepLink(ctx.username, PAYLOAD.video(v.id))}`,
  );
  await reply(ctx, chatId, `Saqlangan videolar (${videos.length}):\n\n${lines.join('\n\n')}`);
}

async function listReleases(chatId: number, ctx: BotContext): Promise<void> {
  const releases = await ctx.store.listReleases();
  if (releases.length === 0) {
    return reply(ctx, chatId, 'Hali versiya yoʻq. APK yuboring — u yangi versiya sifatida saqlanadi.');
  }
  const lines = releases
    .slice(0, 8)
    .map(
      (r) =>
        `${r.publishedAt !== null ? '✅' : '📝'} ${r.version} (${r.build}) — ` +
        (r.publishedAt !== null ? 'eʼlon qilingan' : 'eʼlon qilinmagan'),
    );
  const pending = releases.find((r) => r.publishedAt === null);
  await reply(
    ctx,
    chatId,
    `Ilova versiyalari:\n\n${lines.join('\n')}`,
    pending
      ? [[{ text: `📣 ${pending.version} (${pending.build}) ni eʼlon qilish`, callback_data: `rel:${pending.id}` }]]
      : undefined,
  );
}

async function handleCallback(q: TgCallbackQuery, ctx: BotContext): Promise<void> {
  const data = q.data ?? '';
  const chatId = q.message?.chat.id ?? q.from.id;

  if (data === 'apk') {
    await ctx.api.call('answerCallbackQuery', { callback_query_id: q.id });
    return sendRelease(ctx, chatId);
  }

  if (data.startsWith('rel:')) {
    if (!(await ctx.store.isAdmin(q.from.id))) {
      await ctx.api.call('answerCallbackQuery', { callback_query_id: q.id, text: TEXT.noRights });
      return;
    }
    const outcome = await publishRelease(ctx.store, data.slice(4), ctx.now());
    if (!outcome.ok) {
      const text =
        outcome.reason === 'already'
          ? 'Bu versiya allaqachon eʼlon qilingan.'
          : outcome.reason === 'not_newer'
            ? `Eʼlon qilib boʻlmaydi: ${outcome.latest?.version} (${outcome.latest?.build}) bundan yangi.`
            : 'Versiya topilmadi.';
      await ctx.api.call('answerCallbackQuery', { callback_query_id: q.id, text, show_alert: true });
      return;
    }
    await ctx.api.call('answerCallbackQuery', { callback_query_id: q.id, text: 'Eʼlon qilindi' });
    if (q.message) {
      // Tugma ikkinchi marta bosilmasin.
      await ctx.api
        .call('editMessageReplyMarkup', {
          chat_id: q.message.chat.id,
          message_id: q.message.message_id,
          reply_markup: { inline_keyboard: [] },
        })
        .catch(() => undefined);
    }
    const sent = await ctx.announceRelease(outcome.release);
    return reply(
      ctx,
      chatId,
      `✅ CSCRM ${outcome.release.version} eʼlon qilindi. Bildirishnoma ${sent} ta telefonga yuborildi.`,
    );
  }

  await ctx.api.call('answerCallbackQuery', { callback_query_id: q.id });
}
