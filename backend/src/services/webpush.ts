import {
  createCipheriv,
  createECDH,
  createHash,
  createHmac,
  createPrivateKey,
  hkdfSync,
  type KeyObject,
  randomBytes,
  sign as cryptoSign,
} from 'node:crypto';

/**
 * Standart Web Push — iPhone'dagi veb-ilova (work.cscrm.uz, iOS 16.4+,
 * "Bosh ekranga qo'shilgan") va brauzerlar uchun. FCM'siz: brauzerning
 * o'z push xizmatiga (Apple, Google, Mozilla, Microsoft) to'g'ridan-
 * to'g'ri yuboriladi.
 *
 *  * RFC 8291 — xabar shifrlanadi (aes128gcm): push xizmati mazmunni
 *    ko'rmaydi, faqat qurilma o'qiydi;
 *  * RFC 8292 (VAPID) — yuboruvchi kim ekanini push xizmatiga imzo bilan
 *    isbotlaydi.
 *
 * Tashqi kutubxonasiz — faqat Node `crypto`; to'g'riligi RFC 8291
 * A-ilovasidagi rasmiy namuna bilan sinovda tekshiriladi.
 */

const b64u = (b: Buffer): string => b.toString('base64url');
const hmac = (key: Buffer, data: Buffer): Buffer => createHmac('sha256', key).update(data).digest();

/** P-256 guruhi tartibi (n): maxfiy kalit 1..n−1 oralig'ida bo'lishi shart. */
const P256_ORDER = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');

export interface VapidKeys {
  /** Ochiq kalit (65 bayt, siqilmagan nuqta) — base64url; brauzer `applicationServerKey` sifatida oladi. */
  publicKey: string;
  privateKey: KeyObject;
}

/**
 * VAPID kalitlarini MAXFIY materialdan hosil qiladi (HKDF-SHA256, alohida
 * yorliq bilan — boshqa maqsaddagi kalit bilan aralashmaydi).
 *
 * Nega hosil qilinadi, alohida saqlanmaydi: Render'da yangi sozlama
 * kerak emas va kalit har ishga tushishda bir xil — aks holda har
 * deploy'da barcha obunalar bekor bo'lardi.
 */
export function deriveVapidKeys(secret: Buffer): VapidKeys {
  for (let counter = 0; counter < 16; counter++) {
    const d = Buffer.from(hkdfSync('sha256', secret, Buffer.from('cscrm-web-push'), Buffer.from(`vapid-p256-v1:${counter}`), 32));
    const k = BigInt(`0x${d.toString('hex')}`);
    if (k === 0n || k >= P256_ORDER) continue; // amalda hech qachon (2^-128)
    const ecdh = createECDH('prime256v1');
    ecdh.setPrivateKey(d);
    const pub = ecdh.getPublicKey();
    const privateKey = createPrivateKey({
      key: { kty: 'EC', crv: 'P-256', d: b64u(d), x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)) },
      format: 'jwk',
    });
    return { publicKey: b64u(pub), privateKey };
  }
  throw new Error('VAPID kalitini hosil qilib bo\'lmadi');
}

/**
 * `Authorization` sarlavhasi (RFC 8292): push xizmati manzili uchun
 * 12 soatlik imzoli JWT. `sub` — aloqa manzili (shaxsiy pochta emas).
 */
export function vapidAuthorization(endpoint: string, keys: VapidKeys, now: number, subject = 'https://cscrm.uz'): string {
  const aud = new URL(endpoint).origin;
  const header = b64u(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payload = b64u(Buffer.from(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })));
  const data = `${header}.${payload}`;
  const signature = cryptoSign('sha256', Buffer.from(data), { key: keys.privateKey, dsaEncoding: 'ieee-p1363' });
  return `vapid t=${data}.${b64u(signature)}, k=${keys.publicKey}`;
}

/** Bitta yozuv chegarasi (RFC 8188 `rs`). */
const RECORD_SIZE = 4096;
/** Shifrlangan xabar sarlavhasi: salt(16) + rs(4) + idlen(1) + kalit(65). */
const HEADER_SIZE = 16 + 4 + 1 + 65;
/** Ochiq matn chegarasi: yozuv − GCM tegi (16) − ajratkich (1). */
export const MAX_PLAINTEXT = RECORD_SIZE - 16 - 1;

/**
 * Xabarni qurilma kalitlari bilan shifrlaydi (RFC 8291, aes128gcm).
 *
 * `salt` va `asPrivate` faqat sinov uchun (RFC namunasini aynan takrorlash);
 * odatda har xabar uchun yangi tasodifiy qiymatlar olinadi.
 */
export function encryptPayload(
  plaintext: Buffer,
  uaPublic: Buffer,
  authSecret: Buffer,
  opts: { salt?: Buffer; asPrivate?: Buffer } = {},
): Buffer {
  if (plaintext.length > MAX_PLAINTEXT) throw new Error('Xabar juda uzun');
  const ecdh = createECDH('prime256v1');
  if (opts.asPrivate) ecdh.setPrivateKey(opts.asPrivate);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const ecdhSecret = ecdh.computeSecret(uaPublic);

  // RFC 8291 §3.3–3.4
  const prkKey = hmac(authSecret, ecdhSecret);
  const keyInfo = Buffer.concat([Buffer.from('WebPush: info\0', 'latin1'), uaPublic, asPublic]);
  const ikm = hmac(prkKey, Buffer.concat([keyInfo, Buffer.from([1])]));
  const salt = opts.salt ?? randomBytes(16);
  const prk = hmac(salt, ikm);
  const cek = hmac(prk, Buffer.from('Content-Encoding: aes128gcm\0\x01', 'latin1')).subarray(0, 16);
  const nonce = hmac(prk, Buffer.from('Content-Encoding: nonce\0\x01', 'latin1')).subarray(0, 12);

  // Bitta (oxirgi) yozuv: matn + 0x02 ajratkich.
  const cipher = createCipheriv('aes-128-gcm', cek, nonce);
  const body = Buffer.concat([cipher.update(Buffer.concat([plaintext, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);

  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header.writeUInt8(asPublic.length, 20);
  return Buffer.concat([header, asPublic, body]);
}

/* ------------------------------------------------------------------ */
/* Obuna                                                               */
/* ------------------------------------------------------------------ */

export interface WebPushKeys {
  /** Qurilma ochiq kaliti (65 bayt) — base64url. */
  p256dh: string;
  /** Autentifikatsiya siri (16 bayt) — base64url. */
  auth: string;
}

/**
 * Faqat ma'lum push xizmatlari. Server shu manzilga so'rov yuboradi —
 * ixtiyoriy manzil qabul qilinsa, server ichki tarmoqqa so'rov yuborish
 * vositasiga aylanardi (SSRF).
 */
const PUSH_HOSTS = [
  /^web\.push\.apple\.com$/,
  /^fcm\.googleapis\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^push\.services\.mozilla\.com$/,
  /^[a-z0-9-]+\.notify\.windows\.com$/,
];

export function isAllowedEndpoint(endpoint: string): boolean {
  if (endpoint.length > 1024) return false;
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && u.port === '' && !u.username && !u.password && PUSH_HOSTS.some((r) => r.test(u.hostname));
  } catch {
    return false;
  }
}

export function isValidKeys(keys: WebPushKeys): boolean {
  try {
    const pub = Buffer.from(keys.p256dh, 'base64url');
    const auth = Buffer.from(keys.auth, 'base64url');
    return pub.length === 65 && pub[0] === 0x04 && auth.length === 16;
  } catch {
    return false;
  }
}

/** Baza kaliti: manzilning xeshi (manzilda kalitga yaramaydigan belgilar bor). */
export function subscriptionId(endpoint: string): string {
  return createHash('sha256').update(endpoint).digest('hex').slice(0, 40);
}

/* ------------------------------------------------------------------ */
/* Yuborish                                                            */
/* ------------------------------------------------------------------ */

export interface WebPushMessage {
  title: string;
  body: string;
  /** Bosilganda ochiladigan sahifa (ilova ichida). */
  url?: string;
  /** Bir xil `tag` — eski bildirishnoma yangisi bilan almashadi. */
  tag?: string;
  data?: Record<string, string>;
}

export type SendResult = 'ok' | 'gone' | 'failed';

/** Xabarni push xizmati qabul qiladigan hajmga keltiradi (matn qisqartiriladi). */
export function messageBytes(msg: WebPushMessage): Buffer {
  const cut = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  let body = msg.body;
  for (;;) {
    const json = Buffer.from(JSON.stringify({ ...msg, title: cut(msg.title, 120), body }), 'utf8');
    if (json.length <= MAX_PLAINTEXT || body.length === 0) return json;
    body = cut(body, Math.max(0, Math.floor(body.length * 0.8)));
  }
}

/**
 * Bitta qurilmaga yuboradi.
 *  * `gone` — obuna bekor (404/410): bazadan o'chiriladi;
 *  * `failed` — vaqtinchalik xato (keyingi xabarda yana uriniladi).
 */
export async function sendWebPush(
  sub: { endpoint: string; keys: WebPushKeys },
  msg: WebPushMessage,
  vapid: VapidKeys,
  opts: { now?: number; ttlSeconds?: number; fetchImpl?: typeof fetch; timeoutMs?: number } = {},
): Promise<SendResult> {
  if (!isAllowedEndpoint(sub.endpoint) || !isValidKeys(sub.keys)) return 'gone';
  const now = opts.now ?? Date.now();
  const body = encryptPayload(messageBytes(msg), Buffer.from(sub.keys.p256dh, 'base64url'), Buffer.from(sub.keys.auth, 'base64url'));
  try {
    const res = await (opts.fetchImpl ?? fetch)(sub.endpoint, {
      method: 'POST',
      headers: {
        Authorization: vapidAuthorization(sub.endpoint, vapid, now),
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(opts.ttlSeconds ?? 24 * 3600),
        Urgency: 'normal',
      },
      body,
      signal: AbortSignal.timeout(opts.timeoutMs ?? 10_000),
    });
    if (res.status === 404 || res.status === 410) return 'gone';
    return res.ok ? 'ok' : 'failed';
  } catch {
    return 'failed';
  }
}

export { HEADER_SIZE };
