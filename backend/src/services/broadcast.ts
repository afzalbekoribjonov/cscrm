import { db } from '../lib/firebase.js';
import { ApiError } from '../middleware/error.js';
import { audienceFromDb, audienceToDb, type Audience } from './audience.js';

/**
 * CSCRM'dan barcha bizneslarga yuboriladigan xabarlar.
 *
 * Yangilik, eslatma yoki taklif — bir marta yoziladi, hamma ko'radi.
 *
 * ILDIZDA saqlanadi, har bir tenant ichida EMAS. Sabab: xabar hammaga
 * bir xil. Har bir biznesga nusxa yozilsa, 500 ta mijozda 500 ta nusxa
 * bo'lardi va matnni tuzatish uchun 500 tasini yangilash kerak bo'lardi.
 *
 * Kim o'qiganini biz kuzatmaymiz — bu qurilmaning o'z ishi. Server
 * tomonda "o'qildi" belgisini saqlash har bir xabar uchun har bir
 * foydalanuvchidan yozuv talab qilardi, foydasi esa deyarli yo'q.
 */

export type BroadcastKind = 'yangilik' | 'eslatma' | 'taklif';

/**
 * `promo` — "reklama" ko'rinishi: ilovada rangli banner va ilova
 * ochilganda bir marta chiqadigan oyna. `normal` — oddiy karta.
 */
export type BroadcastStyle = 'normal' | 'promo';

/** Xabardagi tugma. Havola SERVERDA yasaladi — ilova bot nomini bilmaydi. */
export type BroadcastAction =
  | { type: 'video'; videoId: string }
  | { type: 'release' }
  | { type: 'link'; url: string; label?: string };

export interface Broadcast {
  title: string;
  body: string;
  kind: BroadcastKind;
  createdAt: number;
  createdBy: string;
  /** Muddati o'tgach ilovada ko'rsatilmaydi. `null` — muddatsiz. */
  expiresAt: number | null;
  /** Bazadagi ko'rinish (qarang: `audience.ts`). Eski xabarlarda yo'q — hammaga. */
  audience?: 'all' | Record<string, true>;
  style?: BroadcastStyle;
  action?: BroadcastAction;
}

/** Ilovadagi tugma: matni va havolasi. */
export interface PublicAction {
  type: BroadcastAction['type'];
  label: string;
  url: string;
}

/** Ilovaga ketadigan ko'rinish — ichki maydonlarsiz. */
export interface PublicBroadcast {
  id: string;
  title: string;
  body: string;
  kind: BroadcastKind;
  createdAt: number;
  expiresAt: number | null;
  style: BroadcastStyle;
  action: PublicAction | null;
}

export function audienceOf(b: Pick<Broadcast, 'audience'>): Audience {
  return audienceFromDb(b.audience);
}

export const ACTION_LABELS = {
  video: 'Videoni koʻrish',
  release: 'Yuklab olish',
  link: 'Batafsil',
} as const;

/**
 * Xabarni mijozga beriladigan ko'rinishga keltiradi.
 *
 * `createdBy` — super-admin UID'i. U mijozga kerak emas va oshkor
 * bo'lishi xavfli: UID ma'lum bo'lsa, uni boshqa joyga "ega" deb
 * yozib, hisobni egallashga urinish mumkin (qarang:
 * `credentials.ts` → `isVerifiedOwner`). Shuning uchun ro'yxatdan
 * olib tashlanadi — ichki maydon qo'shilsa ham tashqariga chiqmaydi.
 */
export function toPublicBroadcast(
  b: Broadcast & { id: string },
  /**
   * Tugmaning havolasi. Berilmasa yoki `null` qaytarsa (bot o'chiq,
   * video o'chirilgan) — tugma chiqmaydi, xabarning o'zi qoladi.
   */
  resolveAction?: (action: BroadcastAction) => PublicAction | null,
): PublicBroadcast {
  return {
    id: b.id,
    title: b.title,
    body: b.body,
    kind: b.kind,
    createdAt: b.createdAt,
    expiresAt: b.expiresAt ?? null,
    style: b.style === 'promo' ? 'promo' : 'normal',
    action: b.action && resolveAction ? resolveAction(b.action) : null,
  };
}

const MAX_TITLE = 120;
const MAX_BODY = 2000;
const MAX_URL = 500;
const MAX_LABEL = 30;

/**
 * Tugmani tekshiradi. Havola faqat `https://` — ilova uni tashqi
 * ilovada ochadi, `intent:`/`javascript:` kabi sxemalar xavfli.
 */
export function cleanAction(action: BroadcastAction | undefined): BroadcastAction | undefined {
  if (!action) return undefined;
  if (action.type === 'release') return { type: 'release' };
  if (action.type === 'video') {
    const videoId = action.videoId.trim();
    if (!/^[A-Za-z0-9_-]{1,40}$/.test(videoId)) throw ApiError.badRequest('Videoni tanlang.');
    return { type: 'video', videoId };
  }
  const url = action.url.trim();
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw ApiError.badRequest('Havola notoʻgʻri.');
  }
  if (parsed.protocol !== 'https:' || url.length > MAX_URL) {
    throw ApiError.badRequest('Havola https:// bilan boshlanishi kerak.');
  }
  const label = action.label?.trim().slice(0, MAX_LABEL);
  return { type: 'link', url, ...(label ? { label } : {}) };
}

/** Ilova bir marta o'qiydigan eng ko'p xabar soni. */
const FEED_LIMIT = 50;

export async function createBroadcast(params: {
  title: string;
  body: string;
  kind: BroadcastKind;
  expiresAt?: number | null;
  audience?: Audience;
  style?: BroadcastStyle;
  action?: BroadcastAction;
  byUid: string;
  now: number;
}): Promise<{ id: string; broadcast: Broadcast }> {
  const title = params.title.trim();
  const body = params.body.trim();

  if (title.length === 0) throw ApiError.badRequest('Sarlavhani yozing.');
  if (body.length === 0) throw ApiError.badRequest('Xabar matnini yozing.');

  const action = cleanAction(params.action);
  const broadcast: Broadcast = {
    title: title.slice(0, MAX_TITLE),
    body: body.slice(0, MAX_BODY),
    kind: params.kind,
    createdAt: params.now,
    createdBy: params.byUid,
    expiresAt: params.expiresAt ?? null,
    audience: audienceToDb(params.audience ?? 'all'),
    style: params.style === 'promo' ? 'promo' : 'normal',
    ...(action ? { action } : {}),
  };

  const id = db().ref('broadcasts').push().key!;
  await db().ref(`broadcasts/${id}`).set(broadcast);

  return { id, broadcast };
}

export async function deleteBroadcast(id: string): Promise<void> {
  await db().ref(`broadcasts/${id}`).remove();
}

/**
 * Xabarlar ro'yxati, eng yangisi birinchi.
 *
 * [activeOnly] — muddati o'tganlarini tashlab ketadi (ilova uchun).
 * Panelda esa hammasi ko'rinadi, shu jumladan muddati o'tganlari.
 */
export async function listBroadcasts(params: {
  now: number;
  activeOnly: boolean;
}): Promise<(Broadcast & { id: string })[]> {
  const snap = await db()
    .ref('broadcasts')
    .orderByChild('createdAt')
    .limitToLast(FEED_LIMIT)
    .get();

  if (!snap.exists()) return [];

  const rows = Object.entries(snap.val() as Record<string, Broadcast>).map(
    ([id, b]) => ({ id, ...b }),
  );

  const filtered = params.activeOnly
    ? rows.filter((b) => b.expiresAt === null || b.expiresAt > params.now)
    : rows;

  return filtered.sort((a, b) => b.createdAt - a.createdAt);
}
