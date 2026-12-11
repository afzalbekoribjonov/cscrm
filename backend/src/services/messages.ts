import { audienceMatches, type AudienceGroup } from './audience.js';
import {
  ACTION_LABELS,
  audienceOf,
  toPublicBroadcast,
  type Broadcast,
  type BroadcastAction,
  type PublicAction,
  type PublicBroadcast,
} from './broadcast.js';
import { latestPublished, type BotRelease, type BotVideo } from './bot-store.js';
import type { BotLinks } from './telegram.js';

/**
 * Ilovaning qo'ng'irog'i uchun javob: `/license/messages`.
 *
 * Sof funksiya — kirish ma'lumotlari tayyor holda beriladi, shuning uchun
 * kim nimani ko'rishi to'liq sinovda tekshiriladi.
 */

export interface PublicGuide {
  id: string;
  title: string;
  url: string;
  /** Soniya. */
  duration: number | null;
  publishedAt: number;
}

export interface PublicRelease {
  id: string;
  version: string;
  build: number;
  notes: string;
  url: string;
  publishedAt: number;
}

export interface MessagesResponse {
  messages: PublicBroadcast[];
  guides: PublicGuide[];
  release: PublicRelease | null;
}

export type AppPlatform = 'web' | 'app';

/** `x-app-platform` sarlavhasi: faqat `web` alohida, qolgani — ilova. */
export function parseAppPlatform(value: unknown): AppPlatform {
  return typeof value === 'string' && value.trim().toLowerCase() === 'web' ? 'web' : 'app';
}

export function buildMessages(input: {
  broadcasts: (Broadcast & { id: string })[];
  videos: readonly BotVideo[];
  releases: readonly BotRelease[];
  /** So'ragan foydalanuvchining guruhlari (`loadViewerGroups`). */
  groups: readonly AudienceGroup[];
  /** `null` — bot o'chiq yoki hozir javob bermayapti. */
  links: BotLinks | null;
  /** Ilova build raqami; eski ilova yubormaydi — `null`. */
  appBuild: number | null;
  /**
   * `web` — work.cscrm.uz: APK o'rnatmaydi va har ochilganda eng yangi
   * versiya, shuning uchun unga "yangi versiya"/"yuklab olish" bormaydi.
   */
  platform?: AppPlatform;
}): MessagesResponse {
  const { links, appBuild } = input;
  const web = input.platform === 'web';
  const latest = web ? null : latestPublished(input.releases);
  /** Ilova shu versiyadan eskimi. Build noma'lum (eski ilova) — eski. */
  const outdated = latest !== null && (appBuild === null || appBuild < latest.build);
  const videos = new Map(input.videos.map((v) => [v.id, v]));

  const resolve = (action: BroadcastAction): PublicAction | null => {
    switch (action.type) {
      case 'link':
        return { type: 'link', label: action.label || ACTION_LABELS.link, url: action.url };
      case 'video':
        if (!links || !videos.has(action.videoId)) return null;
        return { type: 'video', label: ACTION_LABELS.video, url: links.video(action.videoId) };
      case 'release':
        // Yangilangan ilovaga "yuklab olish" tugmasi ma'nosiz.
        if (!links || !outdated) return null;
        return { type: 'release', label: ACTION_LABELS.release, url: links.release };
    }
  };

  const messages = input.broadcasts
    .filter((b) => audienceMatches(audienceOf(b), input.groups))
    .map((b) => toPublicBroadcast(b, resolve));

  // Eski ilovada "Yangi versiya" kartasi yo'q — u faqat oddiy xabarlarni
  // ko'rsatadi. Unga versiya haqida xabar shu ko'rinishda boradi.
  if (appBuild === null && latest && links) {
    messages.unshift({
      id: `release_${latest.id}`,
      title: `Yangi versiya: CSCRM ${latest.version}`,
      body:
        (latest.notes ? `${latest.notes}\n\n` : '') +
        `Yuklab olish: Telegram’da @${links.username} botini oching va «Start» tugmasini bosing.`,
      kind: 'yangilik',
      createdAt: latest.publishedAt ?? latest.createdAt,
      expiresAt: null,
      style: 'normal',
      action: { type: 'release', label: ACTION_LABELS.release, url: links.release },
    });
  }

  const guides: PublicGuide[] = links
    ? input.videos
        .filter((v) => v.published && audienceMatches(v.audience, input.groups))
        .map((v) => ({
          id: v.id,
          title: v.title,
          url: links.video(v.id),
          duration: v.duration,
          publishedAt: v.publishedAt ?? v.createdAt,
        }))
    : [];

  const release: PublicRelease | null =
    links && latest && outdated
      ? {
          id: latest.id,
          version: latest.version,
          build: latest.build,
          notes: latest.notes,
          url: links.release,
          publishedAt: latest.publishedAt ?? latest.createdAt,
        }
      : null;

  return { messages, guides, release };
}
