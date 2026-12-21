import { audienceLabel } from './audience.js';
import {
  LESSON_GROUPS,
  LESSONS,
  availableLessons,
  findGroup,
  formatDuration,
  lessonPageUrl,
  uzText,
  type AvailableLesson,
  type Lesson,
  type LessonGroup,
} from './bot-lessons.js';
import {
  VIDEO_KEY_RE,
  latestPublished,
  type BotRelease,
  type BotStore,
  type BotVideo,
  type VideoMethod,
} from './bot-store.js';
import {
  TelegramError,
  type InlineKeyboard,
  type TelegramApi,
  type TgCallbackQuery,
  type TgFile,
  type TgMessage,
  type TgUpdate,
  type TgUser,
} from './telegram-api.js';

/**
 * CSCRM rasmiy boti — Telegram yangilanishlarini qayta ishlaydi.
 *
 * HAMMA UCHUN (`/start`): bosh menyu — Android ilovasini yuklab olish,
 * video darslar (bo'lim → dars, yoki «Barchasini yuborish»), veb-versiya,
 * sayt va aloqa. Ilova va saytdagi tugmalar to'g'ridan-to'g'ri kerakli
 * joyni ochadi: `/start v_<id>` — video, `/start apk` — ilova,
 * `/start darslar` — darslar menyusi.
 *
 * Videolar HIMOYALANGAN holda yuboriladi (`protect_content`): ularni
 * boshqaga uzatib ham, saqlab ham bo'lmaydi. APK himoyasiz — himoyalangan
 * faylni telefon o'rnatishga ocholmasligi mumkin, APK esa baribir sir emas
 * (begona kalit bilan imzolangan APK o'rnatilgan ilovani almashtira olmaydi).
 *
 * BOSHQARUVCHI (paneldan bir martalik havola bilan bog'langan Telegram
 * hisobi) video yoki APK yuboradi — bot ularni saqlaydi. Boshqa hech
 * kimdan media qabul qilinmaydi.
 *
 * Xabarlar HTML ko'rinishida (`parse_mode: HTML`): tashqaridan kelgan har
 * qanday matn (sarlavha, izoh) [esc] dan o'tadi.
 *
 * Mantiq tashqi narsalarga (Telegram, baza, push, taymer) faqat
 * [BotContext] orqali tegadi — sinovda ularning o'rniga soxtasi qo'yiladi.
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
  /**
   * Uzoq ish (barcha darslarni yuborish) — fonda. Webhook javobi uni
   * kutmaydi: aks holda Telegram so'rovni "javobsiz" deb qayta yuborardi.
   */
  background(task: () => Promise<void>): void;
  /** Hozir darslar yuborilayotgan chatlar — bir chatga bir vaqtda bittadan. */
  bulkChats: Set<number>;
  /** Telegram cheklovlariga rioya qilish uchun pauza. */
  sleep(ms: number): Promise<void>;
  /** Darslar katalogi (sinovda — soxtasi). Sukut: saytdagi katalog. */
  catalog?: readonly Lesson[];
}

// --- Havolalar ---

export const PAYLOAD = {
  video: (id: string) => `v_${id}`,
  release: 'apk',
  lessons: 'darslar',
  link: (code: string) => `link_${code}`,
} as const;

/** Telegram deep-link: `start` parametri faqat [A-Za-z0-9_-], 64 belgigacha. */
export const PAYLOAD_RE = /^[A-Za-z0-9_-]{1,64}$/;

export function deepLink(username: string, payload?: string): string {
  return payload
    ? `https://t.me/${username}?start=${payload}`
    : `https://t.me/${username}`;
}

/**
 * Ochiq manzillar va aloqa — saytdagi `admin/src/lib/branding.ts` bilan bir
 * xil (ilovada: `app/lib/branding/app_branding.dart`).
 */
export const LINKS = {
  site: 'https://cscrm.uz',
  webApp: 'https://work.cscrm.uz',
  lessons: 'https://cscrm.uz/video-darslar',
  support: 'https://t.me/cscrm_uz',
} as const;

export const SUPPORT = {
  telegram: '@cscrm_uz',
  phone: '+998 94 108 09 16',
} as const;

/** `/start` yoki `/start <payload>`. Boshqa matn — `null`. */
export function parseStart(text: string | undefined): string | null {
  if (!text) return null;
  const m = /^\/start(?:@\w+)?(?:\s+(\S+))?\s*$/.exec(text.trim());
  if (!m) return null;
  return m[1] ?? '';
}

/** `/darslar@cscrmuz_bot qo'shimcha` → `darslar`. Buyruq bo'lmasa — `null`. */
export function parseCommand(text: string | undefined): string | null {
  const m = /^\/([A-Za-z0-9_]{1,32})(?:@\w+)?(?:\s|$)/.exec((text ?? '').trim());
  return m ? m[1]!.toLowerCase() : null;
}

/** HTML xabar ichiga tushadigan har qanday tashqi matn uchun. */
export function esc(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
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
    '<b>Assalomu alaykum!</b>\n\n' +
    '<b>CSCRM</b> — gilam yuvish, kimyoviy tozalash va kir yuvish bizneslari uchun ' +
    'boshqaruv tizimi.\n\n' +
    'Ushbu bot orqali siz:\n' +
    '• Android ilovasini yuklab olishingiz;\n' +
    '• ilovadan foydalanish boʻyicha video darslarni koʻrishingiz;\n' +
    '• iPhone va kompyuter uchun veb-versiyaga oʻtishingiz mumkin.\n\n' +
    'Kerakli boʻlimni tanlang.',
  menu: '<b>Bosh menyu</b>\n\nKerakli boʻlimni tanlang.',
  lessonsEmpty:
    '<b>Video darslar</b>\n\n' +
    'Darslar hozircha saytimizda joylangan. Ularni quyidagi havola orqali koʻrishingiz mumkin.',
  lessonOnSite: 'Bu dars hozircha botga joylanmagan. Uni saytimizda koʻrishingiz mumkin.',
  videoMissing:
    'Soʻralgan video topilmadi: u olib tashlangan boʻlishi mumkin. ' +
    'Ilovadagi «Xabarlar» boʻlimini yangilab, qayta urinib koʻring.',
  noRelease:
    'Android ilovasining oʻrnatish fayli tez orada shu yerda eʼlon qilinadi. ' +
    'Hozircha veb-versiyadan foydalanishingiz mumkin.',
  sendFailed: 'Faylni yuborishda xatolik yuz berdi. Iltimos, birozdan soʻng qayta urinib koʻring.',
  contact:
    '<b>Aloqa</b>\n\n' +
    'Savol va takliflaringiz boʻyicha biz bilan bogʻlaning:\n\n' +
    `Telegram: ${SUPPORT.telegram}\n` +
    `Telefon: ${SUPPORT.phone}\n` +
    'Sayt: cscrm.uz',
  bulkStarted: 'Darslar yuborilmoqda',
  bulkBusy: 'Darslar yuborilmoqda. Iltimos, kuting.',
  bulkFull: 'Hozirda soʻrovlar koʻp. Iltimos, bir daqiqadan soʻng qayta urinib koʻring.',
  linkBad:
    'Bu havola eskirgan yoki allaqachon foydalanilgan. ' +
    'Boshqaruv panelining «Telegram bot» boʻlimidan yangi havola oling.',
  adminHelp:
    '<b>Boshqaruvchi rejimi</b>\n\n' +
    '🎬 <b>Video</b> yuboring — u qoʻllanma sifatida saqlanadi. Izohning birinchi qatori — ' +
    'video nomi. Saytdagi darsga bogʻlash uchun izohga dars kalitini yozing, masalan: ' +
    '#boshqaruvchi-08-kassa.\n\n' +
    '📦 <b>APK</b> faylini yuboring — u yangi versiya sifatida saqlanadi. Fayl nomi ' +
    'build_apk.sh bergan koʻrinishda boʻlsin (masalan, cscrm-1.1.0-261210153.apk); ' +
    'izohga yangiliklarni yozing.\n\n' +
    '/videolar — videolar va darslar holati\n' +
    '/versiya — ilova versiyalari\n\n' +
    'Videolarning kimlarga koʻrinishi va eʼlon qilish — paneldagi «Telegram bot» boʻlimida.',
  noVersion:
    'Versiyani aniqlab boʻlmadi. Fayl nomi build_apk.sh bergan koʻrinishda boʻlishi kerak ' +
    '(masalan, cscrm-1.1.0-261210153.apk) yoki izohning birinchi qatoriga versiyani ' +
    'yozing: 1.1.0+261210153.',
  noRights: 'Bu amalni bajarish uchun ruxsat yoʻq.',
} as const;

const BTN = {
  release: '📲 Ilovani yuklab olish',
  lessons: '🎬 Video darslar',
  webApp: '🌐 Veb-versiya: iPhone va kompyuter',
  site: '🌍 Rasmiy sayt',
  contact: '💬 Aloqa',
  writeSupport: '💬 Telegram orqali yozish',
  onSite: '🌐 Saytda koʻrish',
  back: '⬅️ Orqaga',
  menu: '🏠 Bosh menyu',
  list: '📋 Darslar roʻyxati',
  all: (n: number) => `📥 Barchasini yuborish (${n} ta)`,
} as const;

/** Tugma ma'lumoti (`callback_data`, 64 baytgacha). */
const CB = {
  menu: 'm',
  release: 'apk',
  lessons: 'vl',
  contact: 'help',
  all: 'va',
  group: (id: string) => `vg:${id}`,
  lesson: (id: string) => `v:${id}`,
  allIn: (id: string) => `va:${id}`,
  publish: (id: string) => `rel:${id}`,
} as const;

/** Bir vaqtda nechta chatga darslar yuborilishi mumkin (server va Telegram cheklovi). */
export const MAX_BULK_CHATS = 3;

/** Ketma-ket videolar orasidagi pauza: Telegram bir chatga ~1 xabar/soniya tavsiya qiladi. */
export const BULK_PAUSE_MS = 1100;

export function releaseCaption(r: BotRelease): string {
  const head = `📲 <b>CSCRM ${esc(r.version)}</b> — Android ilovasi`;
  const tail =
    '\n\n<b>Oʻrnatish:</b> faylni oching va «Oʻrnatish» tugmasini bosing. Telefon ruxsat ' +
    'soʻrasa, Telegram ilovasiga oʻrnatishga ruxsat bering.\n\n' +
    'iPhone uchun veb-versiya: work.cscrm.uz';
  // Izoh chegarasi — 1024 ko'rinadigan belgi. Teglar bilan hisoblaymiz —
  // ko'rinadigan qism undan baribir qisqa bo'ladi.
  const room = 1024 - head.length - tail.length - 2;
  const notes = r.notes.length > room ? `${r.notes.slice(0, room - 1)}…` : r.notes;
  return notes ? `${head}\n\n${esc(notes)}${tail}` : `${head}${tail}`;
}

// --- Yuborish ---

/**
 * Telegram 429 (juda tez) qaytarsa — so'ralgan vaqtni kutib, qayta urinadi.
 * Boshqa xato — darhol tashlanadi.
 */
async function callWithRetry<T = unknown>(
  ctx: BotContext,
  method: string,
  params: Record<string, unknown>,
  attempts = 3,
): Promise<T> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await ctx.api.call<T>(method, params);
    } catch (err) {
      const limited = err instanceof TelegramError && err.code === 429;
      if (!limited || attempt >= attempts) throw err;
      await ctx.sleep(Math.min(err.retryAfter ?? 3, 60) * 1000);
    }
  }
}

async function reply(
  ctx: BotContext,
  chatId: number,
  text: string,
  keyboard?: InlineKeyboard,
): Promise<void> {
  await callWithRetry(ctx, 'sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    link_preview_options: { is_disabled: true },
    ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
  });
}

/**
 * Menyu tugmasi bosilganda — o'sha xabarning O'ZINI yangilaydi (chat
 * keraksiz xabarlarga to'lmasin). Videoli xabarni matnga aylantirib
 * bo'lmaydi, eskirgan xabar esa tahrirlanmasligi mumkin — u holda yangi
 * xabar yuboriladi.
 */
async function show(
  ctx: BotContext,
  q: TgCallbackQuery,
  chatId: number,
  text: string,
  keyboard: InlineKeyboard,
): Promise<void> {
  const m = q.message;
  if (m && typeof m.text === 'string') {
    try {
      await ctx.api.call('editMessageText', {
        chat_id: m.chat.id,
        message_id: m.message_id,
        text,
        parse_mode: 'HTML',
        link_preview_options: { is_disabled: true },
        reply_markup: { inline_keyboard: keyboard },
      });
      return;
    } catch (err) {
      // Xuddi shu menyu qayta bosildi — hech narsa o'zgarmagan.
      if (err instanceof TelegramError && /not modified/i.test(err.message)) return;
    }
  }
  await reply(ctx, chatId, text, keyboard);
}

/** Tugma bosilganini Telegram'ga bildiradi (aks holda tugmada soat aylanib turadi). */
async function answer(
  ctx: BotContext,
  q: TgCallbackQuery,
  text?: string,
  alert = false,
): Promise<void> {
  await ctx.api
    .call('answerCallbackQuery', {
      callback_query_id: q.id,
      ...(text ? { text, show_alert: alert } : {}),
    })
    .catch(() => undefined);
}

function videoCall(video: BotVideo): { method: string; field: string } {
  if (video.method === 'animation') return { method: 'sendAnimation', field: 'animation' };
  if (video.method === 'document') return { method: 'sendDocument', field: 'document' };
  return { method: 'sendVideo', field: 'video' };
}

/**
 * Video — doim HIMOYALANGAN. Natija: yuborildi, yuborilmadi yoki foydalanuvchi
 * botni to'xtatgan (403 — keyingi videolarni yuborishdan foyda yo'q).
 */
async function sendVideoFile(
  ctx: BotContext,
  chatId: number,
  video: BotVideo,
  caption: string,
  keyboard?: InlineKeyboard,
): Promise<'sent' | 'failed' | 'blocked'> {
  const { method, field } = videoCall(video);
  try {
    await callWithRetry(ctx, method, {
      chat_id: chatId,
      [field]: video.fileId,
      caption,
      parse_mode: 'HTML',
      protect_content: true,
      ...(video.method === 'video' ? { supports_streaming: true } : {}),
      ...(keyboard ? { reply_markup: { inline_keyboard: keyboard } } : {}),
    });
    return 'sent';
  } catch (err) {
    return err instanceof TelegramError && err.code === 403 ? 'blocked' : 'failed';
  }
}

async function sendRelease(ctx: BotContext, chatId: number): Promise<void> {
  const release = latestPublished(await ctx.store.listReleases());
  if (!release) {
    return reply(ctx, chatId, TEXT.noRelease, [[{ text: BTN.webApp, url: LINKS.webApp }]]);
  }
  try {
    await callWithRetry(ctx, 'sendDocument', {
      chat_id: chatId,
      document: release.fileId,
      caption: releaseCaption(release),
      parse_mode: 'HTML',
      protect_content: false,
    });
  } catch {
    await reply(ctx, chatId, TEXT.sendFailed);
  }
}

// --- Menyular ---

function mainKeyboard(release: BotRelease | null): InlineKeyboard {
  return [
    ...(release ? [[{ text: BTN.release, callback_data: CB.release }]] : []),
    [{ text: BTN.lessons, callback_data: CB.lessons }],
    [{ text: BTN.webApp, url: LINKS.webApp }],
    [
      { text: BTN.site, url: LINKS.site },
      { text: BTN.contact, callback_data: CB.contact },
    ],
  ];
}

async function mainMenu(ctx: BotContext): Promise<InlineKeyboard> {
  return mainKeyboard(latestPublished(await ctx.store.listReleases()));
}

async function welcome(ctx: BotContext, chatId: number): Promise<void> {
  await reply(ctx, chatId, TEXT.welcome, await mainMenu(ctx));
}

function contactKeyboard(): InlineKeyboard {
  return [
    [{ text: BTN.writeSupport, url: LINKS.support }],
    [{ text: BTN.back, callback_data: CB.menu }],
  ];
}

async function lessonsOf(ctx: BotContext): Promise<AvailableLesson[]> {
  return availableLessons(await ctx.store.listVideos(), ctx.catalog ?? LESSONS);
}

interface Screen {
  text: string;
  keyboard: InlineKeyboard;
}

function lessonsScreen(items: readonly AvailableLesson[], catalogSize: number): Screen {
  if (items.length === 0) {
    return {
      text: TEXT.lessonsEmpty,
      keyboard: [
        [{ text: BTN.onSite, url: LINKS.lessons }],
        [{ text: BTN.back, callback_data: CB.menu }],
      ],
    };
  }

  const rows: InlineKeyboard = [];
  for (const group of LESSON_GROUPS) {
    const inGroup = items.filter((i) => i.lesson.group === group.id);
    const only = inGroup.length === 1 ? inGroup[0] : undefined;
    if (inGroup.length === 0) continue;
    rows.push([
      {
        text: `${group.title} — ${inGroup.length} ta dars`,
        // Bo'limda bitta dars bo'lsa — ro'yxatsiz, to'g'ridan-to'g'ri o'zi.
        callback_data: only ? CB.lesson(only.lesson.id) : CB.group(group.id),
      },
    ]);
  }
  if (items.length > 1) rows.push([{ text: BTN.all(items.length), callback_data: CB.all }]);
  if (items.length < catalogSize) rows.push([{ text: BTN.onSite, url: LINKS.lessons }]);
  rows.push([{ text: BTN.back, callback_data: CB.menu }]);

  return {
    text:
      '<b>Video darslar</b>\n\n' +
      `CSCRM ilovasidan foydalanish boʻyicha ${items.length} ta qisqa dars. ` +
      'Boʻlimni tanlang yoki barcha darslarni birdaniga oling.',
    keyboard: rows,
  };
}

function lessonLine(item: AvailableLesson): string {
  const time = item.lesson.duration > 0 ? ` — ${formatDuration(item.lesson.duration)}` : '';
  return `${item.number}. ${esc(uzText(item.lesson.title))}${time}`;
}

function groupScreen(group: LessonGroup, items: readonly AvailableLesson[]): Screen {
  const rows: InlineKeyboard = items.map((i) => [
    { text: `${i.number}. ${uzText(i.lesson.title)}`, callback_data: CB.lesson(i.lesson.id) },
  ]);
  if (items.length > 1) rows.push([{ text: BTN.all(items.length), callback_data: CB.allIn(group.id) }]);
  rows.push([{ text: BTN.back, callback_data: CB.lessons }]);
  return {
    text:
      `<b>${esc(group.title)}</b>\n${esc(uzText(group.description))}\n\n` +
      `${items.map(lessonLine).join('\n')}\n\nDarsni tanlang.`,
    keyboard: rows,
  };
}

export function lessonCaption(item: AvailableLesson): string {
  const group = findGroup(item.lesson.group);
  const meta = [
    group?.title,
    `${item.number}-dars`,
    item.lesson.duration > 0 ? formatDuration(item.lesson.duration) : null,
  ]
    .filter(Boolean)
    .join(' · ');
  const summary = uzText(item.lesson.summary).slice(0, 600);
  return (
    `<b>${esc(uzText(item.lesson.title))}</b>\n${esc(meta)}` +
    (summary ? `\n\n${esc(summary)}` : '')
  );
}

/** Dars ostidagi tugmalar: shu bo'limdagi keyingi dars va ro'yxat. */
function lessonKeyboard(items: readonly AvailableLesson[], current: AvailableLesson): InlineKeyboard {
  const sameGroup = items.filter((i) => i.lesson.group === current.lesson.group);
  const next = sameGroup[sameGroup.findIndex((i) => i.lesson.id === current.lesson.id) + 1];
  const rows: InlineKeyboard = [];
  if (next) {
    rows.push([{ text: `▶️ Keyingi: ${uzText(next.lesson.title)}`, callback_data: CB.lesson(next.lesson.id) }]);
  }
  rows.push([
    {
      text: BTN.list,
      callback_data: sameGroup.length > 1 ? CB.group(current.lesson.group) : CB.lessons,
    },
  ]);
  return rows;
}

async function sendLesson(
  ctx: BotContext,
  chatId: number,
  item: AvailableLesson,
  items: readonly AvailableLesson[],
): Promise<void> {
  const result = await sendVideoFile(ctx, chatId, item.video, lessonCaption(item), lessonKeyboard(items, item));
  if (result === 'failed') await reply(ctx, chatId, TEXT.sendFailed);
}

async function openLessons(ctx: BotContext, chatId: number): Promise<void> {
  const screen = lessonsScreen(await lessonsOf(ctx), (ctx.catalog ?? LESSONS).length);
  await reply(ctx, chatId, screen.text, screen.keyboard);
}

/**
 * `/start v_<ref>` — ilovadagi «Videoni koʻrish» (video ID'si) yoki
 * saytdagi «Botdan yuklab olish» (dars kaliti).
 *
 * Tartib: avval ID (eski havolalar buzilmaydi), keyin kalit — shu kalitli
 * ENG YANGI video. Katalogdagi dars bo'lsa — dars ko'rinishida (sarlavha,
 * bo'lim, keyingi dars tugmasi).
 */
async function openVideo(ctx: BotContext, chatId: number, ref: string): Promise<void> {
  const videos = await ctx.store.listVideos();
  const catalog = ctx.catalog ?? LESSONS;
  const items = availableLessons(videos, catalog);

  const byId = videos.find((v) => v.id === ref);
  if (byId) {
    const item = items.find((i) => i.video.id === byId.id);
    if (item) return sendLesson(ctx, chatId, item, items);
    const result = await sendVideoFile(ctx, chatId, byId, `🎬 <b>${esc(byId.title)}</b>`);
    if (result === 'failed') await reply(ctx, chatId, TEXT.sendFailed);
    return;
  }

  const key = ref.toLowerCase();
  if (VIDEO_KEY_RE.test(key)) {
    const item = items.find((i) => i.lesson.id === key);
    if (item) return sendLesson(ctx, chatId, item, items);

    const newest = videos
      .filter((v) => v.key === key)
      .sort((a, b) => b.createdAt - a.createdAt)[0];
    if (newest) {
      const result = await sendVideoFile(ctx, chatId, newest, `🎬 <b>${esc(newest.title)}</b>`);
      if (result === 'failed') await reply(ctx, chatId, TEXT.sendFailed);
      return;
    }

    if (catalog.some((l) => l.id === key)) {
      return reply(ctx, chatId, TEXT.lessonOnSite, [[{ text: BTN.onSite, url: lessonPageUrl(key) }]]);
    }
  }
  return reply(ctx, chatId, TEXT.videoMissing);
}

// --- Barcha darslarni yuborish ---

/**
 * Tanlangan darslarni katalog tartibida, bittadan (har birining o'z
 * sarlavhasi bilan) yuboradi. Fonda ishlaydi; bir chatga bir vaqtda
 * bittadan, butun bot bo'yicha [MAX_BULK_CHATS] tagacha.
 */
async function startBulk(
  ctx: BotContext,
  q: TgCallbackQuery,
  chatId: number,
  items: readonly AvailableLesson[],
): Promise<void> {
  if (ctx.bulkChats.has(chatId)) return answer(ctx, q, TEXT.bulkBusy);
  if (ctx.bulkChats.size >= MAX_BULK_CHATS) return answer(ctx, q, TEXT.bulkFull, true);

  // Navbat darhol band qilinadi: tugma ikki marta bosilsa ham bitta yuborish.
  ctx.bulkChats.add(chatId);
  await answer(ctx, q, TEXT.bulkStarted);
  ctx.background(async () => {
    try {
      await reply(
        ctx,
        chatId,
        `<b>Video darslar yuborilmoqda</b>\n${items.length} ta dars ketma-ket keladi — bu bir necha soniya vaqt oladi.`,
      );
      let sent = 0;
      for (const [index, item] of items.entries()) {
        if (index > 0) await ctx.sleep(BULK_PAUSE_MS);
        const result = await sendVideoFile(ctx, chatId, item.video, lessonCaption(item));
        // Foydalanuvchi botni to'xtatgan — qolganini yuborishdan foyda yo'q.
        if (result === 'blocked') return;
        if (result === 'sent') sent += 1;
      }
      const failed = items.length - sent;
      await reply(
        ctx,
        chatId,
        failed === 0
          ? `✅ ${sent} ta dars yuborildi.`
          : sent === 0
            ? 'Darslarni yuborib boʻlmadi. Iltimos, birozdan soʻng qayta urinib koʻring.'
            : `✅ ${sent} ta dars yuborildi. ${failed} ta darsni yuborib boʻlmadi — iltimos, keyinroq qayta urinib koʻring.`,
        [
          [
            { text: BTN.lessons, callback_data: CB.lessons },
            { text: BTN.menu, callback_data: CB.menu },
          ],
        ],
      );
    } finally {
      ctx.bulkChats.delete(chatId);
    }
  });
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

  const command = parseCommand(msg.text);
  if (command === 'darslar') return openLessons(ctx, chatId);
  if (command === 'ilova') return sendRelease(ctx, chatId);
  if (command === 'aloqa') return reply(ctx, chatId, TEXT.contact, contactKeyboard());

  if (!(await ctx.store.isAdmin(msg.from.id))) {
    return reply(ctx, chatId, TEXT.menu, await mainMenu(ctx));
  }

  const video = videoOf(msg);
  if (video) return saveVideo(msg, video.file, video.method, ctx);
  if (isApk(msg.document)) return saveRelease(msg, msg.document!, ctx);

  if (command === 'videolar') return listVideos(chatId, ctx);
  if (command === 'versiya') return listReleases(chatId, ctx);
  return reply(ctx, chatId, TEXT.adminHelp);
}

async function handleStart(
  from: TgUser,
  chatId: number,
  payload: string,
  ctx: BotContext,
): Promise<void> {
  if (!PAYLOAD_RE.test(payload)) return welcome(ctx, chatId);

  if (payload.startsWith('v_')) return openVideo(ctx, chatId, payload.slice(2));
  if (payload === PAYLOAD.release) return sendRelease(ctx, chatId);
  if (payload === PAYLOAD.lessons) return openLessons(ctx, chatId);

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
  const catalog = ctx.catalog ?? LESSONS;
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
        `Bu video avval saqlangan: «${esc(existing.title)}». Unga #${key} kaliti qoʻshildi.\n` +
          `Saytdagi havola: ${deepLink(ctx.username, PAYLOAD.video(key))}` +
          lessonNote(catalog, key),
      );
    }
    return reply(
      ctx,
      chatId,
      `Bu video avval saqlangan: «${esc(existing.title)}».\n` +
        `Havola: ${deepLink(ctx.username, PAYLOAD.video(existing.key ?? existing.id))}`,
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
    `✅ Video saqlandi: «${esc(video.title)}».\n\n` +
      `Havola: ${deepLink(ctx.username, PAYLOAD.video(video.id))}\n` +
      (key ? `Saytdagi havola (#${key}): ${deepLink(ctx.username, PAYLOAD.video(key))}` : '') +
      (key ? lessonNote(catalog, key) : '') +
      '\n\nIlovadagi «Qoʻllanma» roʻyxatida koʻrinishi uchun panelning «Telegram bot» ' +
      'boʻlimida kimlar uchunligini belgilab, eʼlon qiling.',
  );
}

/** Kalit saytdagi darsga tegishlimi — boshqaruvchiga aniq aytiladi. */
function lessonNote(catalog: readonly Lesson[], key: string): string {
  const lesson = catalog.find((l) => l.id === key);
  return lesson
    ? `\nDars: «${esc(uzText(lesson.title))}» — botning «Video darslar» menyusida koʻrinadi.`
    : `\nDiqqat: #${key} kaliti saytdagi darslar roʻyxatida yoʻq — video «Video darslar» menyusiga tushmaydi.`;
}

async function saveRelease(msg: TgMessage, doc: TgFile, ctx: BotContext): Promise<void> {
  const chatId = msg.chat.id;
  const parsed = parseRelease(msg.caption, doc.file_name);
  if (!parsed) return reply(ctx, chatId, TEXT.noVersion);

  const releases = await ctx.store.listReleases();
  const existing = releases.find((r) => r.fileUniqueId === doc.file_unique_id);
  if (existing) {
    return reply(
      ctx,
      chatId,
      `Bu fayl avval saqlangan: CSCRM ${esc(existing.version)} (${existing.build}).`,
    );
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
  const title = `📦 CSCRM ${esc(release.version)} (${release.build}) saqlandi.`;
  if (latest && latest.build >= release.build) {
    return reply(
      ctx,
      chatId,
      `${title}\n\nLekin uni eʼlon qilib boʻlmaydi: ${esc(latest.version)} (${latest.build}) ` +
        'allaqachon eʼlon qilingan va u bundan yangi.',
    );
  }
  return reply(
    ctx,
    chatId,
    `${title}\n\nEʼlon qilinsa: eski versiyadagi telefonlarga bildirishnoma boradi, ` +
      'ilovada «Yangi versiya» kartasi chiqadi va uni shu botdan yuklab olish mumkin boʻladi.',
    [[{ text: '📣 Eʼlon qilish', callback_data: CB.publish(release.id) }]],
  );
}

/** Ro'yxatdagi eng ko'p yozuv — xabar 4096 belgidan oshmasin. */
const LIST_LIMIT = 15;

async function listVideos(chatId: number, ctx: BotContext): Promise<void> {
  const videos = await ctx.store.listVideos();
  const catalog = ctx.catalog ?? LESSONS;
  if (videos.length === 0) {
    return reply(ctx, chatId, 'Hali video yoʻq. Video yuboring — u qoʻllanma sifatida saqlanadi.');
  }

  const parts: string[] = [];
  if (catalog.length > 0) {
    const ready = new Set(availableLessons(videos, catalog).map((i) => i.lesson.id));
    const missing = catalog.filter((l) => !ready.has(l.id));
    parts.push(
      `<b>Saytdagi darslar:</b> ${ready.size}/${catalog.length} tasi botga yuklangan.` +
        (missing.length > 0
          ? `\nYuklanmaganlar (izohga kalitni yozing):\n${missing
              .map((l) => `• #${l.id} — ${esc(uzText(l.title))}`)
              .join('\n')}`
          : ''),
    );
  }

  const keys = new Set(catalog.map((l) => l.id));
  const others = videos.filter((v) => !v.key || !keys.has(v.key));
  if (others.length > 0) {
    const lines = others.slice(0, LIST_LIMIT).map(
      (v) =>
        `${v.published ? '✅' : '📝'} ${esc(v.title)} — ` +
        `${v.published ? esc(audienceLabel(v.audience)) : 'eʼlon qilinmagan'}\n` +
        deepLink(ctx.username, PAYLOAD.video(v.id)),
    );
    const more = others.length > LIST_LIMIT ? `\n\n… va yana ${others.length - LIST_LIMIT} ta.` : '';
    parts.push(`<b>Qoʻllanma videolari</b> (${others.length}):\n\n${lines.join('\n\n')}${more}`);
  }

  await reply(ctx, chatId, parts.join('\n\n'));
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
        `${r.publishedAt !== null ? '✅' : '📝'} ${esc(r.version)} (${r.build}) — ` +
        (r.publishedAt !== null ? 'eʼlon qilingan' : 'eʼlon qilinmagan'),
    );
  const pending = releases.find((r) => r.publishedAt === null);
  await reply(
    ctx,
    chatId,
    `<b>Ilova versiyalari</b>\n\n${lines.join('\n')}`,
    pending
      ? [[{ text: `📣 ${pending.version} (${pending.build}) ni eʼlon qilish`, callback_data: CB.publish(pending.id) }]]
      : undefined,
  );
}

async function handleCallback(q: TgCallbackQuery, ctx: BotContext): Promise<void> {
  const data = q.data ?? '';
  // Bot faqat shaxsiy suhbatda ishlaydi.
  if (q.message && q.message.chat.type !== 'private') return answer(ctx, q);
  const chatId = q.message?.chat.id ?? q.from.id;

  if (data === CB.menu) {
    await answer(ctx, q);
    return show(ctx, q, chatId, TEXT.menu, await mainMenu(ctx));
  }

  if (data === CB.release) {
    await answer(ctx, q);
    return sendRelease(ctx, chatId);
  }

  if (data === CB.contact) {
    await answer(ctx, q);
    return show(ctx, q, chatId, TEXT.contact, contactKeyboard());
  }

  if (data === CB.lessons) {
    await answer(ctx, q);
    const screen = lessonsScreen(await lessonsOf(ctx), (ctx.catalog ?? LESSONS).length);
    return show(ctx, q, chatId, screen.text, screen.keyboard);
  }

  if (data.startsWith('vg:')) {
    await answer(ctx, q);
    const all = await lessonsOf(ctx);
    const group = LESSON_GROUPS.find((g) => g.id === data.slice(3));
    const items = all.filter((i) => i.lesson.group === group?.id);
    // Bo'lim bo'sh qolgan bo'lsa (videolar o'chirilgan) — umumiy ro'yxat.
    const screen =
      group && items.length > 0
        ? groupScreen(group, items)
        : lessonsScreen(all, (ctx.catalog ?? LESSONS).length);
    return show(ctx, q, chatId, screen.text, screen.keyboard);
  }

  if (data.startsWith('v:')) {
    await answer(ctx, q);
    return openVideo(ctx, chatId, data.slice(2));
  }

  if (data === CB.all || data.startsWith('va:')) {
    const items = await lessonsOf(ctx);
    const group = data === CB.all ? null : data.slice(3);
    const chosen = group ? items.filter((i) => i.lesson.group === group) : items;
    if (chosen.length === 0) return answer(ctx, q, TEXT.lessonOnSite, true);
    return startBulk(ctx, q, chatId, chosen);
  }

  if (data.startsWith('rel:')) {
    if (!(await ctx.store.isAdmin(q.from.id))) return answer(ctx, q, TEXT.noRights);
    const outcome = await publishRelease(ctx.store, data.slice(4), ctx.now());
    if (!outcome.ok) {
      const text =
        outcome.reason === 'already'
          ? 'Bu versiya allaqachon eʼlon qilingan.'
          : outcome.reason === 'not_newer'
            ? `Eʼlon qilib boʻlmaydi: ${outcome.latest?.version} (${outcome.latest?.build}) bundan yangi.`
            : 'Versiya topilmadi.';
      return answer(ctx, q, text, true);
    }
    await answer(ctx, q, 'Eʼlon qilindi');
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
      `✅ CSCRM ${esc(outcome.release.version)} eʼlon qilindi. Bildirishnoma ${sent} ta telefonga yuborildi.`,
    );
  }

  await answer(ctx, q);
}
