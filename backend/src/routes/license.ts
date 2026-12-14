import { Router } from 'express';
import { z } from 'zod';

import { env } from '../config/env.js';
import { parseCards } from '../lib/card.js';
import { requireAuth, requireTenant } from '../middleware/auth.js';
import { ApiError, asyncRoute } from '../middleware/error.js';
import { listBroadcasts } from '../services/broadcast.js';
import { buildMessages, parseAppPlatform } from '../services/messages.js';
import { evaluate, loadLicense, signed } from '../services/license.js';
import { plansWithPrices } from '../services/plan-prices.js';
import {
  latestPaymentRequest,
  submitPaymentRequest,
  toOwnerPaymentRequest,
} from '../services/payment-request.js';
import { registerToken, registerWebSub, removeToken, removeWebSub, vapidKeys } from '../services/push.js';
import { botLinks, botStore, telegramEnabled } from '../services/telegram.js';
import { loadViewerGroups, parseAppBuild } from '../services/viewer.js';

export const licenseRouter: Router = Router();

/**
 * Ochiq: mavjud rejalar ro'yxati. Ilovadagi to'lov ekrani va websaytdagi
 * narxlar bo'limi shu bitta manbadan oziqlanadi - narx ikki joyda
 * boshqacha ko'rinishi mumkin emas.
 */
licenseRouter.get(
  '/plans',
  asyncRoute(async (_req, res) => {
    // Narx bazadan olinadi - panelda o'zgartirilsa, ilova ham,
    // websayt ham darhol yangisini ko'radi.
    res.json({ ok: true, plans: await plansWithPrices(), payment: paymentInfo() });
  }),
);

/**
 * To'lov ma'lumotlari — ilovadagi to'lov ekrani shulardan foydalanadi.
 *
 * Tanlangan usul: qo'lda karta o'tkazma. Qiymatlar sozlamadan olinadi,
 * shuning uchun karta almashsa ilovani qayta yig'ish shart emas.
 */
function paymentInfo() {
  const cards = parseCards(env.PAYMENT_CARDS);
  return {
    method: 'card_transfer',
    cards,
    cardHolder: env.PAYMENT_CARD_HOLDER,
    phone: env.PAYMENT_PHONE,
    email: env.PAYMENT_EMAIL,
    telegram: env.PAYMENT_TELEGRAM,
    note: env.PAYMENT_NOTE,
    /** Sozlanmagan bo'lsa ilova "yordam xizmatiga murojaat qiling" deydi. */
    configured: cards.length > 0,
  };
}

/**
 * Litsenziya holati - ilova ishga tushganda va davriy ravishda chaqiradi.
 *
 * `tenantId` SO'ROVDAN OLINMAYDI, faqat tokendagi da'vodan. Aks holda
 * istalgan foydalanuvchi boshqa biznesning obuna holatini ko'ra olardi.
 *
 * Javob IMZOLANGAN: ilova imzoni tekshirgach natijaga ishonadi. Shu sabab
 * qurilma soatini o'zgartirish yoki javobni yo'lda almashtirish bloklashni
 * chetlab o'tishga imkon bermaydi.
 */
licenseRouter.get(
  '/status',
  requireAuth,
  asyncRoute(async (req, res) => {
    const { tenantId } = requireTenant(req);

    const license = await loadLicense(tenantId);
    if (!license) throw ApiError.notFound('Biznes topilmadi.');

    res.json({ ok: true, ...signed(evaluate(license, Date.now())) });
  }),
);

const paymentRequestBody = z.object({
  planId: z.string().min(1).max(40),
  /** Mijoz to'lagan summa. Berilmasa reja narxi olinadi. */
  amount: z.number().min(0).optional(),
  /** O'tkazma/chek raqami - bank ko'chirmasi bilan solishtirish uchun. */
  reference: z.string().max(120).optional(),
  note: z.string().max(500).optional(),
});

/**
 * "Men to'ladim, tekshiring" - mijozning to'lov haqidagi xabari.
 *
 * Faqat EGA yubora oladi: pulni u to'laydi va reja tanlash uning qarori.
 * Xodim so'rov holatini ko'ra oladi (quyidagi GET), lekin yubora olmaydi.
 *
 * Bu so'rov obunani UZAYTIRMAYDI - u faqat super-admin navbatiga tushadi.
 * Uzaytirishni odam tasdiqlaydi, aks holda istalgan kishi "to'ladim" deb
 * ilovani cheksiz ochib olardi.
 */
licenseRouter.post(
  '/payment-request',
  requireAuth,
  asyncRoute(async (req, res) => {
    const { tenantId, uid } = requireTenant(req, 'owner');

    const parsed = paymentRequestBody.safeParse(req.body);
    if (!parsed.success) {
      throw ApiError.badRequest(
        'So\'rov to\'liq emas. Rejani tanlang.',
        parsed.error.flatten().fieldErrors,
      );
    }

    const result = await submitPaymentRequest({
      tenantId,
      planId: parsed.data.planId,
      ...(parsed.data.amount !== undefined
        ? { amount: parsed.data.amount }
        : {}),
      ...(parsed.data.reference ? { reference: parsed.data.reference } : {}),
      ...(parsed.data.note ? { note: parsed.data.note } : {}),
      uid,
      now: Date.now(),
    });

    res.status(201).json({
      ok: true,
      requestId: result.requestId,
      request: toOwnerPaymentRequest({ id: result.requestId, ...result.request }),
    });
  }),
);

/**
 * Oxirgi to'lov so'rovining holati.
 *
 * XODIMGA HAM ochiq: bloklangan ekranda "rahbar to'lov haqida xabar
 * bergan, tasdiq kutilmoqda" deb ko'rsatish uchun. Aks holda xodim
 * nima bo'layotganini bilmaydi va qayta-qayta "Tekshirish" bosadi.
 */
licenseRouter.get(
  '/payment-request',
  requireAuth,
  asyncRoute(async (req, res) => {
    const { tenantId } = requireTenant(req);
    const request = await latestPaymentRequest(tenantId);
    res.json({ ok: true, request: request ? toOwnerPaymentRequest(request) : null });
  }),
);

/**
 * CSCRM'dan kelgan xabarlar, qo'llanma videolari va yangi versiya.
 *
 * Ilovadagi qo'ng'iroq ostidagi "Xabarlar" bo'limi shu yerdan
 * oziqlanadi. Har kim faqat O'ZIGA mo'ljallanganini oladi: auditoriya
 * (boshqaruvchilar, bo'limlar) serverda, bazadagi vakolat bo'yicha
 * tekshiriladi.
 *
 * Muddati o'tgan xabarlar bu yerda KO'RSATILMAYDI - eskirgan e'lon
 * ro'yxatni to'ldirib turmasin.
 */
licenseRouter.get(
  '/messages',
  requireAuth,
  asyncRoute(async (req, res) => {
    // Tenant tekshiruvi: xabar faqat tizimga bog'langan hisoblarga.
    const { tenantId, claims } = requireTenant(req);
    const bot = telegramEnabled();
    const [broadcasts, groups, links, videos, releases] = await Promise.all([
      listBroadcasts({ now: Date.now(), activeOnly: true }),
      loadViewerGroups(tenantId, claims),
      bot ? botLinks() : Promise.resolve(null),
      bot ? botStore().listVideos().catch(() => []) : Promise.resolve([]),
      bot ? botStore().listReleases().catch(() => []) : Promise.resolve([]),
    ]);
    res.json({
      ok: true,
      ...buildMessages({
        broadcasts,
        videos,
        releases,
        groups,
        links,
        appBuild: parseAppBuild(req.header('x-app-build')),
        platform: parseAppPlatform(req.header('x-app-platform')),
      }),
    });
  }),
);

const pushTokenBody = z.object({
  token: z.string().min(20).max(4096),
  platform: z.string().max(20).default('android'),
});

/**
 * Qurilma push tokenini ro'yxatga oladi.
 *
 * Ilova har ochilganda chaqiradi: FCM tokeni vaqti-vaqti bilan
 * yangilanadi va eskisi ishlamay qoladi.
 */
licenseRouter.post(
  '/push-token',
  requireAuth,
  asyncRoute(async (req, res) => {
    const { tenantId, uid, claims } = requireTenant(req);
    const parsed = pushTokenBody.safeParse(req.body);
    if (!parsed.success) throw ApiError.badRequest('Token noto\'g\'ri.');

    await registerToken({
      token: parsed.data.token,
      platform: parsed.data.platform,
      tenantId,
      uid,
      now: Date.now(),
      // Kimga qaysi bildirishnoma borishini server o'zi aniqlaydi.
      groups: await loadViewerGroups(tenantId, claims),
      build: parseAppBuild(req.header('x-app-build')),
    });

    res.json({ ok: true });
  }),
);

/** Chiqishda: bu qurilmaga endi xabar yuborilmaydi. */
licenseRouter.delete(
  '/push-token/:token',
  requireAuth,
  asyncRoute(async (req, res) => {
    requireTenant(req);
    await removeToken(req.params.token!);
    res.json({ ok: true });
  }),
);

/* ------------------------------------------------------------------ */
/* Veb-push (iPhone'dagi veb-ilova, 2026-12-14)                          */
/* ------------------------------------------------------------------ */

/** Brauzer obunasi uchun server ochiq kaliti (VAPID). Sozlanmagan bo'lsa — `null`. */
licenseRouter.get(
  '/web-push/key',
  requireAuth,
  asyncRoute(async (req, res) => {
    requireTenant(req);
    res.json({ ok: true, publicKey: vapidKeys()?.publicKey ?? null });
  }),
);

const webPushBody = z.object({
  endpoint: z.string().url().max(1024),
  keys: z.object({
    p256dh: z.string().min(80).max(100),
    auth: z.string().min(16).max(32),
  }),
});

/**
 * Brauzer obunasini saqlaydi. Veb-ilova har ochilishda qayta yuboradi:
 * vakolat (auditoriya guruhlari) o'zgarsa yangilanadi.
 */
licenseRouter.post(
  '/web-push',
  requireAuth,
  asyncRoute(async (req, res) => {
    const { tenantId, uid, claims } = requireTenant(req);
    const parsed = webPushBody.safeParse(req.body);
    if (!parsed.success) throw ApiError.badRequest('Obuna ma\'lumoti noto\'g\'ri.');
    const saved = await registerWebSub({
      ...parsed.data,
      tenantId,
      uid,
      now: Date.now(),
      groups: await loadViewerGroups(tenantId, claims),
      build: parseAppBuild(req.header('x-app-build')),
    });
    if (!saved) throw ApiError.badRequest('Bu brauzerning bildirishnoma xizmati qo\'llab-quvvatlanmaydi.');
    res.json({ ok: true });
  }),
);

/** Foydalanuvchi bildirishnomalarni o'chirdi yoki tizimdan chiqdi. */
licenseRouter.post(
  '/web-push/remove',
  requireAuth,
  asyncRoute(async (req, res) => {
    requireTenant(req);
    const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : '';
    await removeWebSub(endpoint);
    res.json({ ok: true });
  }),
);
