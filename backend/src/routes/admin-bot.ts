import { Router } from 'express';
import { nanoid } from 'nanoid';
import { z } from 'zod';

import { hasPermission } from '../lib/permissions.js';
import { actorOf, requirePermission } from '../middleware/auth.js';
import { ApiError, asyncRoute } from '../middleware/error.js';
import { audienceLabel, parseAudience } from '../services/audience.js';
import { writeAudit } from '../services/audit.js';
import { publishRelease } from '../services/bot.js';
import { latestPublished, type BotRelease, type BotVideo } from '../services/bot-store.js';
import { createBroadcast } from '../services/broadcast.js';
import { sendToAudience } from '../services/push.js';
import {
  announceRelease,
  botLinks,
  botStore,
  telegramApi,
  telegramEnabled,
  telegramStatus,
  type BotLinks,
} from '../services/telegram.js';

/**
 * Panel: Telegram bot — holat, bog'langan boshqaruvchilar, qo'llanma
 * videolari va ilova versiyalari.
 *
 * Telegram hisobini bog'lash va uzish — FAQAT bosh admin
 * (`admins.manage`): bog'langan hisob botga APK yuklay oladi, u esa
 * hamma telefonga "yangi versiya" bo'lib tarqaladi. Videolar va
 * versiyani e'lon qilish — xabar yuboruvchilar (`broadcasts.manage`).
 */
export const adminBotRouter: Router = Router();

/** Bog'lash havolasi shuncha vaqt amal qiladi. */
const LINK_TTL_MS = 15 * 60_000;

function publicVideo(v: BotVideo, links: BotLinks | null) {
  return {
    id: v.id,
    title: v.title,
    audience: v.audience,
    published: v.published,
    publishedAt: v.publishedAt,
    createdAt: v.createdAt,
    duration: v.duration,
    size: v.size,
    url: links ? links.video(v.id) : null,
    /** Saytdagi dars kaliti (izohdagi #teg). */
    key: v.key,
  };
}

function publicRelease(r: BotRelease) {
  return {
    id: r.id,
    version: r.version,
    build: r.build,
    notes: r.notes,
    fileName: r.fileName,
    size: r.size,
    createdAt: r.createdAt,
    publishedAt: r.publishedAt,
  };
}

function requireBot(): void {
  if (!telegramEnabled()) {
    throw new ApiError(409, 'Telegram bot sozlanmagan: serverda TELEGRAM_BOT_TOKEN yo\'q.', 'bot_disabled');
  }
}

adminBotRouter.get(
  '/bot',
  requirePermission('broadcasts.manage'),
  asyncRoute(async (req, res) => {
    const status = await telegramStatus();
    const enabled = status.configured;
    const store = botStore();
    const [admins, videos, releases, links] = await Promise.all([
      enabled ? store.listAdmins() : Promise.resolve([]),
      enabled ? store.listVideos() : Promise.resolve([]),
      enabled ? store.listReleases() : Promise.resolve([]),
      enabled ? botLinks() : Promise.resolve(null),
    ]);
    res.json({
      ok: true,
      status,
      admins: admins.map((a) => ({
        id: a.id,
        name: a.name,
        username: a.username,
        linkedAt: a.linkedAt,
      })),
      videos: videos.map((v) => publicVideo(v, links)),
      releases: releases.map(publicRelease),
      latestBuild: latestPublished(releases)?.build ?? null,
      canLink: hasPermission(req.user, 'admins.manage'),
    });
  }),
);

/** Bir martalik havola: bosilsa Telegram hisobi bot boshqaruvchisi bo'ladi. */
adminBotRouter.post(
  '/bot/link',
  requirePermission('admins.manage'),
  asyncRoute(async (req, res) => {
    requireBot();
    const links = await botLinks();
    if (!links) throw new ApiError(502, 'Telegram javob bermayapti. Birozdan keyin urinib ko\'ring.', 'bot_unreachable');
    const code = nanoid(24);
    const expiresAt = Date.now() + LINK_TTL_MS;
    await botStore().saveLinkCode(code, req.user!.uid, expiresAt);
    await writeAudit({ at: Date.now(), action: 'bot.link', actor: actorOf(req), note: 'Bog\'lash havolasi berildi' });
    res.json({ ok: true, url: links.link(code), expiresAt });
  }),
);

adminBotRouter.delete(
  '/bot/admins/:id',
  requirePermission('admins.manage'),
  asyncRoute(async (req, res) => {
    requireBot();
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id)) throw ApiError.badRequest('Noto\'g\'ri ID.');
    const admin = (await botStore().listAdmins()).find((a) => a.id === id);
    if (!admin) throw ApiError.notFound('Bunday boshqaruvchi yo\'q.');
    await botStore().removeAdmin(id);
    // Uning menyusidagi boshqaruv buyruqlari ham olib tashlanadi.
    await telegramApi()
      .call('deleteMyCommands', { scope: { type: 'chat', chat_id: id } })
      .catch(() => undefined);
    await writeAudit({ at: Date.now(), action: 'bot.unlink', actor: actorOf(req), note: admin.name });
    res.json({ ok: true });
  }),
);

const audienceInput = z.union([z.literal('all'), z.array(z.string()).min(1).max(10)]);

const videoPatch = z.object({
  title: z.string().trim().min(1).max(120).optional(),
  audience: audienceInput.optional(),
  published: z.boolean().optional(),
  /** E'lon qilinganda yangi video haqida xabar ham yuborilsinmi. */
  announce: z
    .object({
      title: z.string().trim().min(1).max(120),
      body: z.string().trim().min(1).max(2000),
      style: z.enum(['normal', 'promo']).default('normal'),
    })
    .optional(),
});

adminBotRouter.patch(
  '/bot/videos/:id',
  requirePermission('broadcasts.manage'),
  asyncRoute(async (req, res) => {
    requireBot();
    const parsed = videoPatch.safeParse(req.body);
    if (!parsed.success) throw ApiError.badRequest('Ma\'lumot noto\'g\'ri.', parsed.error.flatten().fieldErrors);
    const store = botStore();
    const video = await store.getVideo(req.params.id!);
    if (!video) throw ApiError.notFound('Video topilmadi.');

    const audience = parsed.data.audience === undefined ? video.audience : parseAudience(parsed.data.audience);
    if (audience === null) throw ApiError.badRequest('Kimlar uchunligini belgilang.');

    const now = Date.now();
    const published = parsed.data.published ?? video.published;
    const next: BotVideo = {
      ...video,
      title: parsed.data.title ?? video.title,
      audience,
      published,
      publishedAt: published ? (video.published ? video.publishedAt : now) : video.publishedAt,
    };
    await store.saveVideo(next);
    await writeAudit({
      at: now,
      action: 'bot.video',
      actor: actorOf(req),
      note: `${next.title} — ${next.published ? audienceLabel(next.audience) : 'e\'lon qilinmagan'}`,
    });

    let announced: { id: string; push: { sent: number } } | null = null;
    const announce = parsed.data.announce;
    if (announce && next.published) {
      const result = await createBroadcast({
        title: announce.title,
        body: announce.body,
        kind: 'yangilik',
        audience: next.audience,
        style: announce.style,
        action: { type: 'video', videoId: next.id },
        byUid: req.user!.uid,
        now,
      });
      const push = await sendToAudience(next.audience, {
        title: result.broadcast.title,
        body: result.broadcast.body,
        data: { type: 'broadcast', id: result.id },
      });
      await writeAudit({ at: now, action: 'broadcast.create', actor: actorOf(req), note: result.broadcast.title });
      announced = { id: result.id, push: { sent: push.sent } };
    }

    res.json({ ok: true, video: publicVideo(next, await botLinks()), announced });
  }),
);

adminBotRouter.delete(
  '/bot/videos/:id',
  requirePermission('broadcasts.manage'),
  asyncRoute(async (req, res) => {
    requireBot();
    const video = await botStore().getVideo(req.params.id!);
    if (!video) throw ApiError.notFound('Video topilmadi.');
    await botStore().deleteVideo(video.id);
    await writeAudit({ at: Date.now(), action: 'bot.video_delete', actor: actorOf(req), note: video.title });
    res.json({ ok: true });
  }),
);

adminBotRouter.post(
  '/bot/releases/:id/publish',
  requirePermission('broadcasts.manage'),
  asyncRoute(async (req, res) => {
    requireBot();
    const outcome = await publishRelease(botStore(), req.params.id!, Date.now());
    if (!outcome.ok) {
      if (outcome.reason === 'not_found') throw ApiError.notFound('Versiya topilmadi.');
      throw new ApiError(
        409,
        outcome.reason === 'already'
          ? 'Bu versiya allaqachon e\'lon qilingan.'
          : `E'lon qilib bo'lmaydi: ${outcome.latest?.version} (${outcome.latest?.build}) bundan yangi.`,
        outcome.reason,
      );
    }
    const sent = await announceRelease(outcome.release);
    await writeAudit({
      at: Date.now(),
      action: 'bot.release',
      actor: actorOf(req),
      note: `${outcome.release.version} (${outcome.release.build})`,
    });
    res.json({ ok: true, release: publicRelease(outcome.release), sent });
  }),
);

adminBotRouter.delete(
  '/bot/releases/:id',
  requirePermission('broadcasts.manage'),
  asyncRoute(async (req, res) => {
    requireBot();
    const release = await botStore().getRelease(req.params.id!);
    if (!release) throw ApiError.notFound('Versiya topilmadi.');
    if (release.publishedAt !== null) {
      throw new ApiError(
        409,
        'E\'lon qilingan versiyani o\'chirib bo\'lmaydi — uning o\'rniga yangisini e\'lon qiling.',
        'published',
      );
    }
    await botStore().deleteRelease(release.id);
    await writeAudit({
      at: Date.now(),
      action: 'bot.release_delete',
      actor: actorOf(req),
      note: `${release.version} (${release.build})`,
    });
    res.json({ ok: true });
  }),
);
