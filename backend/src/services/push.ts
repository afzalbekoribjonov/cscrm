import { getMessaging } from 'firebase-admin/messaging';

import { env } from '../config/env.js';
import { db } from '../lib/firebase.js';
import {
  audienceMatches,
  type Audience,
  type AudienceGroup,
} from './audience.js';
import {
  deriveVapidKeys,
  isAllowedEndpoint,
  isValidKeys,
  sendWebPush,
  subscriptionId,
  type VapidKeys,
  type WebPushKeys,
} from './webpush.js';

/**
 * Push bildirishnomalar (FCM).
 *
 * Qurilma tokenlari ILDIZDA saqlanadi: xabar barcha bizneslarga
 * yuboriladi, ya'ni bitta so'rovda hamma token kerak. Tenant ichida
 * bo'lsa, har bir biznesdan alohida o'qish kerak bo'lardi.
 *
 * Token kalit sifatida ishlatiladi — bitta qurilma ikki marta
 * yozilmaydi. FCM tokenida `/` `.` `#` `$` `[` `]` bo'lmaydi, shuning
 * uchun u RTDB kaliti bo'la oladi (baribir tekshiramiz).
 */

export interface PushToken {
  tenantId: string;
  uid: string;
  platform: string;
  updatedAt: number;
  /**
   * Foydalanuvchi qaysi guruhlarga kiradi (boshqaruvchi, bo'limlar) —
   * ro'yxatga olishda SERVER aniqlaydi. Ilova har ochilganda tokenni
   * qayta yuboradi, shuning uchun vakolat o'zgarsa bu ham yangilanadi.
   * Eski yozuvlarda yo'q.
   */
  groups?: Record<string, true>;
  /** Ilova build raqami. Eski ilovalar yubormaydi. */
  build?: number;
}

/** FCM bitta so'rovda shuncha qurilmani qabul qiladi. */
const BATCH_SIZE = 500;

/** RTDB kalitida bo'lishi mumkin bo'lmagan belgilar. */
const INVALID_KEY = /[.#$/[\]]/;

export function isValidToken(token: string): boolean {
  return (
    token.length >= 20 && token.length <= 4096 && !INVALID_KEY.test(token)
  );
}

/**
 * Qurilma tokenini saqlaydi.
 *
 * Har safar ilova ochilganda chaqiriladi — token vaqti-vaqti bilan
 * yangilanadi va eskisi ishlamay qoladi.
 */
export async function registerToken(params: {
  token: string;
  tenantId: string;
  uid: string;
  platform: string;
  now: number;
  groups?: AudienceGroup[];
  build?: number | null;
}): Promise<void> {
  if (!isValidToken(params.token)) return;

  const record: PushToken = {
    tenantId: params.tenantId,
    uid: params.uid,
    platform: params.platform,
    updatedAt: params.now,
  };
  if (params.groups && params.groups.length > 0) {
    record.groups = Object.fromEntries(params.groups.map((g) => [g, true]));
  }
  if (typeof params.build === 'number') record.build = params.build;
  await db().ref(`push_tokens/${params.token}`).set(record);
}

/**
 * Token shu auditoriyaga kiradimi.
 *
 * Guruhlari noma'lum (eski) token faqat "hammaga"ga kiradi: tanlangan
 * guruhga yuborilgan bildirishnoma begonaga borib, ilovada esa xabar
 * ko'rinmasa — chalkash. Bunday token ilova keyingi ochilishida
 * guruhlari bilan qayta yoziladi.
 */
export function tokenInAudience(token: PushToken, audience: Audience): boolean {
  if (audience === 'all') return true;
  if (!token.groups) return false;
  return audienceMatches(audience, Object.keys(token.groups));
}

/** Chiqishda chaqiriladi — qurilmaga endi xabar bormasin. */
export async function removeToken(token: string): Promise<void> {
  if (!isValidToken(token)) return;
  await db().ref(`push_tokens/${token}`).remove();
}

/**
 * Barcha qurilmalarga xabar yuboradi.
 *
 * Yetkazilmagan tokenlar O'CHIRILADI: ilova o'chirilgan yoki token
 * eskirgan qurilmalar ro'yxatda abadiy qolib, u cheksiz o'sib
 * ketmasligi kerak. FCM aynan qaysi token yaroqsizligini aytadi.
 *
 * Xatolik TASHLANMAYDI: push — qo'shimcha yetkazish yo'li. U ishlamasa
 * ham xabarning o'zi bazada saqlangan va ilova ochilganda ko'rinadi.
 */
export async function sendToAll(params: {
  title: string;
  body: string;
  data?: Record<string, string>;
}): Promise<{ sent: number; failed: number; removed: number }> {
  return sendPush(params);
}

/** Faqat auditoriyadagi qurilmalarga. */
export async function sendToAudience(
  audience: Audience,
  params: { title: string; body: string; data?: Record<string, string> },
): Promise<{ sent: number; failed: number; removed: number }> {
  return sendPush({ ...params, filter: (t) => tokenInAudience(t, audience) });
}

type PushParams = {
  title: string;
  body: string;
  data?: Record<string, string>;
  filter?: (token: PushToken) => boolean;
};
type PushResult = { sent: number; failed: number; removed: number };

/**
 * Qurilmalarga xabar yuboradi; [filter] berilsa — faqat mos kelganlariga.
 * Android ilova — FCM orqali; veb-ilova (iPhone, brauzer) — Web Push orqali.
 */
export async function sendPush(params: PushParams): Promise<PushResult> {
  const [fcm, web] = await Promise.all([sendFcm(params), sendWeb(params)]);
  return { sent: fcm.sent + web.sent, failed: fcm.failed + web.failed, removed: fcm.removed + web.removed };
}

async function sendFcm(params: PushParams): Promise<PushResult> {
  const result = { sent: 0, failed: 0, removed: 0 };

  let tokens: string[];
  try {
    const snap = await db().ref('push_tokens').get();
    if (!snap.exists()) return result;
    const all = snap.val() as Record<string, PushToken>;
    tokens = Object.keys(all).filter(
      (key) => !params.filter || params.filter(all[key]!),
    );
    if (tokens.length === 0) return result;
  } catch {
    return result;
  }

  const stale: string[] = [];

  for (let i = 0; i < tokens.length; i += BATCH_SIZE) {
    const batch = tokens.slice(i, i + BATCH_SIZE);
    try {
      const response = await getMessaging().sendEachForMulticast({
        tokens: batch,
        notification: { title: params.title, body: params.body },
        data: params.data ?? {},
        android: {
          priority: 'high',
          notification: {
            // Kanal ilovada shu nom bilan yaratiladi. Mos kelmasa
            // Android bildirishnomani jimgina tashlab yuboradi.
            channelId: 'cscrm_messages',
          },
        },
      });

      result.sent += response.successCount;
      result.failed += response.failureCount;

      response.responses.forEach((r, index) => {
        if (r.success) return;
        const code = r.error?.code ?? '';
        if (
          code === 'messaging/registration-token-not-registered' ||
          code === 'messaging/invalid-registration-token' ||
          code === 'messaging/invalid-argument'
        ) {
          const token = batch[index];
          if (token) stale.push(token);
        }
      });
    } catch {
      result.failed += batch.length;
    }
  }

  if (stale.length > 0) {
    const updates: Record<string, null> = {};
    for (const token of stale) updates[`push_tokens/${token}`] = null;
    try {
      await db().ref().update(updates);
      result.removed = stale.length;
    } catch {
      /* tozalash keyingi safar */
    }
  }

  return result;
}

/* ------------------------------------------------------------------ */
/* Veb-push (iPhone'dagi veb-ilova va brauzerlar)                       */
/* ------------------------------------------------------------------ */

/**
 * Veb-push obunasi. `push_tokens` bilan bir xil maydonlar (auditoriya
 * filtri ikkalasiga bir xil qo'llanadi) + brauzer bergan manzil va kalitlar.
 */
export interface WebPushSub extends PushToken {
  endpoint: string;
  keys: WebPushKeys;
}

/** `undefined` — hali hosil qilinmagan, `null` — kalit yo'q (mahalliy kompyuter). */
let vapid: VapidKeys | null | undefined;

/**
 * VAPID kalitlari litsenziya imzo kalitidan (Ed25519, PKCS#8) alohida
 * yorliq bilan hosil qilinadi — Render'da yangi sozlama kerak emas.
 * Litsenziya kaliti almashtirilsa, veb-push obunalari ham yangilanadi
 * (ilova keyingi ochilishida o'zi qayta obuna bo'ladi).
 */
export function vapidKeys(): VapidKeys | null {
  if (vapid === undefined) {
    const raw = env.LICENSE_ED25519_PRIVATE_KEY.trim();
    vapid = raw ? deriveVapidKeys(Buffer.from(raw, 'base64')) : null;
  }
  return vapid;
}

/** Obunani saqlaydi. Manzil yoki kalitlar yaroqsiz bo'lsa — `false`. */
export async function registerWebSub(params: {
  endpoint: string;
  keys: WebPushKeys;
  tenantId: string;
  uid: string;
  now: number;
  groups?: AudienceGroup[];
  build?: number | null;
}): Promise<boolean> {
  if (!isAllowedEndpoint(params.endpoint) || !isValidKeys(params.keys)) return false;
  const record: WebPushSub = {
    endpoint: params.endpoint,
    keys: { p256dh: params.keys.p256dh, auth: params.keys.auth },
    tenantId: params.tenantId,
    uid: params.uid,
    platform: 'web',
    updatedAt: params.now,
  };
  if (params.groups && params.groups.length > 0) {
    record.groups = Object.fromEntries(params.groups.map((g) => [g, true]));
  }
  if (typeof params.build === 'number') record.build = params.build;
  await db().ref(`web_push_subs/${subscriptionId(params.endpoint)}`).set(record);
  return true;
}

/** Chiqishda yoki foydalanuvchi o'chirganda. */
export async function removeWebSub(endpoint: string): Promise<void> {
  if (!endpoint || endpoint.length > 1024) return;
  await db().ref(`web_push_subs/${subscriptionId(endpoint)}`).remove();
}

/** Bir vaqtda shuncha so'rov — push xizmatlarini (va o'zimizni) bosmaslik uchun. */
const WEB_CONCURRENCY = 8;

async function sendWeb(params: PushParams): Promise<PushResult> {
  const result = { sent: 0, failed: 0, removed: 0 };
  const keys = vapidKeys();
  if (!keys) return result;

  let subs: [string, WebPushSub][];
  try {
    const snap = await db().ref('web_push_subs').get();
    if (!snap.exists()) return result;
    subs = Object.entries(snap.val() as Record<string, WebPushSub>).filter(
      ([, sub]) => !params.filter || params.filter(sub),
    );
  } catch {
    return result;
  }

  const message = {
    title: params.title,
    body: params.body,
    url: '/',
    // Bir xil xabar ikki marta kelsa — bildirishnoma takrorlanmaydi.
    ...(params.data?.id ? { tag: `${params.data.type ?? 'cscrm'}-${params.data.id}` } : {}),
    ...(params.data ? { data: params.data } : {}),
  };
  const gone: string[] = [];
  let next = 0;
  const worker = async () => {
    while (next < subs.length) {
      const [id, sub] = subs[next++]!;
      const r = await sendWebPush(sub, message, keys);
      if (r === 'ok') result.sent++;
      else {
        result.failed++;
        if (r === 'gone') gone.push(id);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(WEB_CONCURRENCY, subs.length) }, worker));

  if (gone.length > 0) {
    const updates: Record<string, null> = {};
    for (const id of gone) updates[`web_push_subs/${id}`] = null;
    try {
      await db().ref().update(updates);
      result.removed += gone.length;
    } catch {
      /* tozalash keyingi safar */
    }
  }
  return result;
}
