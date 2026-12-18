import { db } from '../lib/firebase.js';
import { audienceFromDb, audienceToDb, type Audience } from './audience.js';

/**
 * Telegram bot ma'lumotlari — `telegram/` tuguni (faqat server).
 *
 *   telegram/admins/{tgUserId}   botni boshqaruvchilar (video/APK yuklaydi)
 *   telegram/link_codes/{kod}    paneldan berilgan bir martalik bog'lash kodi
 *   telegram/videos/{id}         qo'llanma videolari (Telegram `file_id`)
 *   telegram/releases/{id}       ilova versiyalari (APK `file_id`)
 *
 * Fayllarning O'ZI Telegram serverida turadi — bazada faqat ularning
 * `file_id` si. Bot uni istalgancha qayta yuboradi, hajm chegarasisiz.
 */

export type VideoMethod = 'video' | 'animation' | 'document';

export interface BotVideo {
  id: string;
  title: string;
  fileId: string;
  fileUniqueId: string;
  /** Qaysi Bot API usuli bilan qayta yuboriladi. */
  method: VideoMethod;
  duration: number | null;
  size: number | null;
  audience: Audience;
  /** Ilovadagi "Qo'llanma" ro'yxatida ko'rinadimi. */
  published: boolean;
  publishedAt: number | null;
  /**
   * Saytdagi video dars kaliti — video yuborilganda izohdagi `#teg`
   * (masalan `#umumiy`). Saytdagi "Botdan yuklab olish" tugmasi
   * `/start v_<kalit>` havolasini ochadi: shu kalitli ENG YANGI video keladi.
   */
  key: string | null;
  createdAt: number;
  /** Yuklagan Telegram foydalanuvchisi. */
  by: number;
}

export interface BotRelease {
  id: string;
  version: string;
  build: number;
  notes: string;
  fileId: string;
  fileUniqueId: string;
  fileName: string;
  size: number | null;
  createdAt: number;
  by: number;
  /** E'lon qilingan vaqt. `null` — hali e'lon qilinmagan (faqat saqlangan). */
  publishedAt: number | null;
}

export interface BotAdmin {
  /** Telegram foydalanuvchi ID'si. */
  id: number;
  name: string;
  username: string | null;
  linkedAt: number;
  /** Bog'lash kodini bergan panel foydalanuvchisi (UID). */
  linkedBy: string;
}

export interface BotStore {
  isAdmin(id: number): Promise<boolean>;
  listAdmins(): Promise<BotAdmin[]>;
  addAdmin(admin: BotAdmin): Promise<void>;
  removeAdmin(id: number): Promise<void>;
  saveLinkCode(code: string, by: string, expiresAt: number): Promise<void>;
  /**
   * Kodni BIR MARTA ishlatadi: bor va muddati o'tmagan bo'lsa o'chiradi
   * va kim berganini qaytaradi. Muddati o'tgan kod ham o'chiriladi.
   */
  takeLinkCode(code: string, now: number): Promise<string | null>;
  listVideos(): Promise<BotVideo[]>;
  getVideo(id: string): Promise<BotVideo | null>;
  saveVideo(video: BotVideo): Promise<void>;
  deleteVideo(id: string): Promise<void>;
  listReleases(): Promise<BotRelease[]>;
  getRelease(id: string): Promise<BotRelease | null>;
  saveRelease(release: BotRelease): Promise<void>;
  deleteRelease(id: string): Promise<void>;
}

// --- Bazadan o'qish (sof funksiyalar — sinovda tekshiriladi) ---

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** Video kaliti: kichik lotin harf, raqam va chiziqcha (deep-link'ga sig'adi). */
export const VIDEO_KEY_RE = /^[a-z0-9](?:[a-z0-9-]{0,58}[a-z0-9])?$/;

export function videoKeyOf(raw: unknown): string | null {
  return typeof raw === 'string' && VIDEO_KEY_RE.test(raw) ? raw : null;
}

export function videoFromDb(id: string, raw: unknown): BotVideo | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const fileId = str(r.fileId);
  if (!fileId) return null;
  const method = r.method === 'animation' || r.method === 'document' ? r.method : 'video';
  return {
    id,
    title: str(r.title, 'Video'),
    fileId,
    fileUniqueId: str(r.fileUniqueId),
    method,
    duration: num(r.duration),
    size: num(r.size),
    audience: audienceFromDb(r.audience),
    published: r.published === true,
    publishedAt: num(r.publishedAt),
    key: videoKeyOf(r.key),
    createdAt: num(r.createdAt) ?? 0,
    by: num(r.by) ?? 0,
  };
}

export function videoToDb(v: BotVideo): Record<string, unknown> {
  return {
    title: v.title,
    fileId: v.fileId,
    fileUniqueId: v.fileUniqueId,
    method: v.method,
    duration: v.duration,
    size: v.size,
    audience: audienceToDb(v.audience),
    published: v.published,
    publishedAt: v.publishedAt,
    key: v.key,
    createdAt: v.createdAt,
    by: v.by,
  };
}

export function releaseFromDb(id: string, raw: unknown): BotRelease | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const fileId = str(r.fileId);
  const build = num(r.build);
  if (!fileId || build === null) return null;
  return {
    id,
    version: str(r.version, '?'),
    build,
    notes: str(r.notes),
    fileId,
    fileUniqueId: str(r.fileUniqueId),
    fileName: str(r.fileName),
    size: num(r.size),
    createdAt: num(r.createdAt) ?? 0,
    by: num(r.by) ?? 0,
    publishedAt: num(r.publishedAt),
  };
}

export function releaseToDb(r: BotRelease): Record<string, unknown> {
  return {
    version: r.version,
    build: r.build,
    notes: r.notes,
    fileId: r.fileId,
    fileUniqueId: r.fileUniqueId,
    fileName: r.fileName,
    size: r.size,
    createdAt: r.createdAt,
    by: r.by,
    publishedAt: r.publishedAt,
  };
}

/** Eng yangi E'LON QILINGAN versiya (build raqami bo'yicha). */
export function latestPublished(releases: readonly BotRelease[]): BotRelease | null {
  let best: BotRelease | null = null;
  for (const r of releases) {
    if (r.publishedAt === null) continue;
    if (!best || r.build > best.build) best = r;
  }
  return best;
}

/** Ilovadagi tartib: avval e'lon qilingani, keyin yangisi. */
export function sortVideos(videos: BotVideo[]): BotVideo[] {
  return [...videos].sort(
    (a, b) =>
      (a.publishedAt ?? a.createdAt) - (b.publishedAt ?? b.createdAt) ||
      a.id.localeCompare(b.id),
  );
}

// --- Firebase ---

/**
 * Videolar va versiyalar ro'yxati xotirada qisqa vaqt saqlanadi:
 * `/license/messages` har bir ilova ochilganda chaqiriladi, ro'yxat esa
 * kamdan-kam o'zgaradi. O'zgartiradigan hamma yo'l (bot va panel) SHU
 * jarayonda — yozilganda kesh darhol tozalanadi.
 */
const CACHE_MS = 60_000;

interface Cached<T> {
  at: number;
  value: T;
}

export function rtdbBotStore(): BotStore {
  const root = () => db().ref('telegram');
  let videos: Cached<BotVideo[]> | null = null;
  let releases: Cached<BotRelease[]> | null = null;
  let admins: Cached<BotAdmin[]> | null = null;
  const fresh = <T>(c: Cached<T> | null): c is Cached<T> =>
    c !== null && Date.now() - c.at < CACHE_MS;

  const store: BotStore = {
    async isAdmin(id) {
      return (await store.listAdmins()).some((a) => a.id === id);
    },

    async listAdmins() {
      if (fresh(admins)) return admins.value;
      const snap = await root().child('admins').get();
      const value: BotAdmin[] = [];
      for (const [key, raw] of Object.entries((snap.val() ?? {}) as Record<string, unknown>)) {
        const id = Number(key);
        if (!Number.isSafeInteger(id) || !raw || typeof raw !== 'object') continue;
        const r = raw as Record<string, unknown>;
        value.push({
          id,
          name: str(r.name, String(id)),
          username: typeof r.username === 'string' ? r.username : null,
          linkedAt: num(r.linkedAt) ?? 0,
          linkedBy: str(r.linkedBy),
        });
      }
      admins = { at: Date.now(), value };
      return value;
    },

    async addAdmin(admin) {
      await root().child(`admins/${admin.id}`).set({
        name: admin.name,
        username: admin.username,
        linkedAt: admin.linkedAt,
        linkedBy: admin.linkedBy,
      });
      admins = null;
    },

    async removeAdmin(id) {
      await root().child(`admins/${id}`).remove();
      admins = null;
    },

    async saveLinkCode(code, by, expiresAt) {
      await root().child(`link_codes/${code}`).set({ by, expiresAt });
    },

    async takeLinkCode(code, now) {
      let by: string | null = null;
      const result = await root()
        .child(`link_codes/${code}`)
        .transaction((current: unknown) => {
          by = null;
          if (!current || typeof current !== 'object') return null;
          const c = current as { by?: unknown; expiresAt?: unknown };
          if (typeof c.expiresAt === 'number' && c.expiresAt >= now && typeof c.by === 'string') {
            by = c.by;
          }
          // Har holda o'chiriladi: ishlatilgan ham, eskirgan ham qaytmaydi.
          return null;
        });
      return result.committed ? by : null;
    },

    async listVideos() {
      if (fresh(videos)) return videos.value;
      const snap = await root().child('videos').get();
      const value = sortVideos(
        Object.entries((snap.val() ?? {}) as Record<string, unknown>)
          .map(([id, raw]) => videoFromDb(id, raw))
          .filter((v): v is BotVideo => v !== null),
      );
      videos = { at: Date.now(), value };
      return value;
    },

    async getVideo(id) {
      return (await store.listVideos()).find((v) => v.id === id) ?? null;
    },

    async saveVideo(video) {
      await root().child(`videos/${video.id}`).set(videoToDb(video));
      videos = null;
    },

    async deleteVideo(id) {
      await root().child(`videos/${id}`).remove();
      videos = null;
    },

    async listReleases() {
      if (fresh(releases)) return releases.value;
      const snap = await root().child('releases').get();
      const value = Object.entries((snap.val() ?? {}) as Record<string, unknown>)
        .map(([id, raw]) => releaseFromDb(id, raw))
        .filter((r): r is BotRelease => r !== null)
        .sort((a, b) => b.build - a.build || b.createdAt - a.createdAt);
      releases = { at: Date.now(), value };
      return value;
    },

    async getRelease(id) {
      return (await store.listReleases()).find((r) => r.id === id) ?? null;
    },

    async saveRelease(release) {
      await root().child(`releases/${release.id}`).set(releaseToDb(release));
      releases = null;
    },

    async deleteRelease(id) {
      await root().child(`releases/${id}`).remove();
      releases = null;
    },
  };
  return store;
}
