import 'dotenv/config';
import { createPrivateKey } from 'node:crypto';
import { z } from 'zod';

import { DEFAULT_KEEP_AWAKE, parseAwakeWindow } from '../lib/keep-awake.js';

/**
 * Server sozlamalari. Ishga tushishda BIR MARTA tekshiriladi - noto'g'ri
 * sozlama bilan server umuman ko'tarilmaydi (kech qolib, ish vaqtida
 * `undefined` bo'lib chiqishidan ko'ra shu yaxshi).
 */
const schema = z.object({
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .default('development'),

  // Render `PORT` ni o'zi beradi - qattiq yozmaymiz.
  PORT: z.coerce.number().int().positive().default(8080),

  /** Vergul bilan ajratilgan ruxsat etilgan origin'lar (admin websayt). */
  CORS_ORIGINS: z.string().default('http://localhost:5173'),

  // --- Firebase Admin SDK ---
  /** Service account JSON, bitta qatorga siqilgan holda. */
  FIREBASE_SERVICE_ACCOUNT: z.string().min(2),
  FIREBASE_DATABASE_URL: z.string().url(),

  /**
   * Litsenziya imzosi uchun maxfiy kalit (HMAC-SHA256, base64 yoki hex).
   * Kamida 32 bayt bo'lishi shart - qisqa kalit imzoni zaif qiladi.
   */
  LICENSE_SIGNING_SECRET: z.string().min(32),

  /**
   * Litsenziya javobining Ed25519 imzosi uchun MAXFIY kalit (PKCS#8 DER,
   * base64). Ilova va veb-versiyada faqat OCHIQ kalit turadi
   * (`LICENSE_PUBLIC_KEY`) — undan imzo yasab bo'lmaydi. HMAC kaliti
   * (`LICENSE_SIGNING_SECRET`) esa ilova ichida turishi shart edi, ya'ni
   * uni APK'dan chiqarib olish mumkin edi; u faqat eski ilovalar uchun
   * qoladi. Yaratish: `npm run license-keys`. Ishlab chiqarishda SHART.
   */
  LICENSE_ED25519_PRIVATE_KEY: z.string().default(''),

  /** Super-admin panelga kirish uchun ruxsat etilgan Firebase UID'lar. */
  SUPER_ADMIN_UIDS: z.string().default(''),

  // --- To'lov ma'lumotlari (ilovadagi to'lov ekranida ko'rsatiladi) ---
  // To'lov usuli: qo'lda karta o'tkazma. Bu qiymatlar kodda emas,
  // sozlamada turadi - karta almashsa, ilovani qayta yig'ish shart emas.
  /**
   * Kartalar - vergul bilan. Turi (Humo/Uzcard) RAQAMDAN aniqlanadi,
   * shuning uchun bu yerda yorliq yozilmaydi.
   *   PAYMENT_CARDS=9860 1234 5678 9012, 5614 1234 5678 9012
   */
  PAYMENT_CARDS: z.string().default(''),
  PAYMENT_CARD_HOLDER: z.string().default(''),
  PAYMENT_PHONE: z.string().default(''),
  PAYMENT_EMAIL: z.string().default(''),
  PAYMENT_TELEGRAM: z.string().default(''),
  // --- Telegram bot (qo'llanma videolari va APK versiyalari) ---
  /**
   * BotFather bergan token. Bo'sh bo'lsa bot o'chiq: xabarlarda video va
   * "yuklab olish" tugmalari chiqmaydi, qolgan hammasi ishlayveradi.
   * Token FAQAT shu yerda (Render sozlamasi / .env) — kodda, gitda va
   * ilovada hech qachon bo'lmaydi.
   */
  TELEGRAM_BOT_TOKEN: z.string().default(''),
  /**
   * Webhook manzilining asosi (`https://...`). Berilmasa Render o'zi
   * beradigan `RENDER_EXTERNAL_URL` olinadi. Ikkalasi ham bo'lmasa
   * (mahalliy kompyuter) webhook O'RNATILMAYDI — mahalliy server jonli
   * botning xabarlarini o'ziga tortib olmasligi kerak.
   */
  TELEGRAM_WEBHOOK_BASE: z.string().url().optional(),
  RENDER_EXTERNAL_URL: z.string().url().optional(),

  /**
   * Bepul tarifda servisni uyg'oq tutish soatlari (Toshkent vaqti):
   * `6-24` (sukut), `always` yoki `off`. Batafsil: `lib/keep-awake.ts`.
   * Faqat Render'da ishlaydi (`RENDER_EXTERNAL_URL` bo'lsa).
   */
  KEEP_AWAKE: z
    .string()
    .default(DEFAULT_KEEP_AWAKE)
    .transform((v) => v.trim() || DEFAULT_KEEP_AWAKE)
    .refine((v) => parseAwakeWindow(v) !== 'invalid', {
      message: "noto'g'ri qiymat: masalan 6-24, always yoki off",
    }),

  /** To'lov qanday tasdiqlanishi haqida qisqa izoh. */
  PAYMENT_NOTE: z
    .string()
    .default(
      'To\'lovni amalga oshirgach chekni yuboring — hisobingiz 1 soat ichida faollashtiriladi.',
    ),
}).superRefine((v, ctx) => {
  const key = v.LICENSE_ED25519_PRIVATE_KEY.trim();
  if (!key) {
    // Yangi ilova va veb-versiya imzosiz javobni qabul qilmaydi — kalitsiz
    // server ishga tushsa, ular obuna holatini tekshira olmay qolardi.
    // Render bunday deploy'ni sog'liq tekshiruvidan o'tkazmaydi va eski
    // versiya ishlayveradi.
    if (v.NODE_ENV === 'production') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['LICENSE_ED25519_PRIVATE_KEY'],
        message: 'ishlab chiqarishda shart (yaratish: npm run license-keys)',
      });
    }
    return;
  }
  try {
    const parsedKey = createPrivateKey({
      key: Buffer.from(key, 'base64'),
      format: 'der',
      type: 'pkcs8',
    });
    if (parsedKey.asymmetricKeyType !== 'ed25519') throw new Error('ed25519 emas');
  } catch {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['LICENSE_ED25519_PRIVATE_KEY'],
      message: 'Ed25519 PKCS#8 (base64) kaliti emas',
    });
  }
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`)
    .join('\n');
  // eslint-disable-next-line no-console
  console.error(
    `\n[cscrm] Sozlamalar noto'g'ri. .env faylini tekshiring ` +
      `(namuna: .env.example):\n${issues}\n`,
  );
  process.exit(1);
}

const raw = parsed.data;

export const env = {
  ...raw,
  isProd: raw.NODE_ENV === 'production',
  corsOrigins: raw.CORS_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  superAdminUids: new Set(
    raw.SUPER_ADMIN_UIDS.split(',')
      .map((u) => u.trim())
      .filter(Boolean),
  ),
} as const;

export type Env = typeof env;
