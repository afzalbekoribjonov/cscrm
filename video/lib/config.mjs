import { createPublicKey, generateKeyPairSync, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { PATHS } from './env.mjs';

/**
 * Studiya muhiti — FAQAT shu kompyuterda ishlaydigan demo nusxa.
 *
 * Hammasi Firebase EMULYATORIGA ulanadi (`demo-cscrm` — `demo-` bilan
 * boshlangan loyiha nomini Firebase haqiqiy loyiha deb qabul qilmaydi):
 * jonli bazaga, jonli Auth'ga va mijozlar ma'lumotiga hech qanday yo'l yo'q.
 * Kalitlar ham shu yerda yaratiladigan TEST kalitlari.
 */

export const PROJECT_ID = 'demo-cscrm';
export const DATABASE_URL = `https://${PROJECT_ID}-default-rtdb.firebaseio.com`;
export const HOST = '127.0.0.1';
export const STUDIO_SUPER_UID = 'studio-super';

export const PORTS = {
  auth: 9099,
  database: 9000,
  api: 8787,
  admin: 5180,
  web: 8790,
};

export const URLS = {
  api: `http://${HOST}:${PORTS.api}`,
  admin: `http://${HOST}:${PORTS.admin}`,
  web: `http://${HOST}:${PORTS.web}`,
};

/** Test kalitlari — bir marta yaratiladi va `.cache` da saqlanadi (gitga tushmaydi). */
export function testKeys() {
  const file = join(PATHS.cache, 'keys.json');
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  mkdirSync(PATHS.cache, { recursive: true });
  const ed = generateKeyPairSync('ed25519');
  const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const keys = {
    licensePrivate: ed.privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64'),
    licensePublic: createPublicKey(ed.privateKey).export({ format: 'jwk' }).x,
    hmac: randomBytes(32).toString('base64'),
    serviceAccount: {
      type: 'service_account',
      project_id: PROJECT_ID,
      private_key_id: 'studio-test-key',
      private_key: rsa.privateKey.export({ format: 'pem', type: 'pkcs8' }),
      client_email: `studio@${PROJECT_ID}.iam.gserviceaccount.com`,
      client_id: '0',
    },
  };
  writeFileSync(file, JSON.stringify(keys, null, 1));
  return keys;
}

/** Emulyator manzillari — firebase-admin ularni o'zi o'qiydi. */
export const EMULATOR_ENV = {
  FIREBASE_DATABASE_EMULATOR_HOST: `${HOST}:${PORTS.database}`,
  FIREBASE_AUTH_EMULATOR_HOST: `${HOST}:${PORTS.auth}`,
  GCLOUD_PROJECT: PROJECT_ID,
};

/** Mahalliy backend muhiti. Jonli `backend/.env` ISHLATILMAYDI (cwd boshqa papka). */
export function backendEnv() {
  const k = testKeys();
  return {
    NODE_ENV: 'development',
    PORT: String(PORTS.api),
    CORS_ORIGINS: [URLS.admin, URLS.web, `http://localhost:${PORTS.admin}`, `http://localhost:${PORTS.web}`].join(','),
    FIREBASE_SERVICE_ACCOUNT: JSON.stringify(k.serviceAccount),
    FIREBASE_DATABASE_URL: DATABASE_URL,
    LICENSE_SIGNING_SECRET: k.hmac,
    LICENSE_ED25519_PRIVATE_KEY: k.licensePrivate,
    // Studiyadagi super-admin (faqat emulyatorda bor): demo biznes obunasini sozlash uchun.
    SUPER_ADMIN_UIDS: STUDIO_SUPER_UID,
    TELEGRAM_BOT_TOKEN: '',
    // Obuna to'lovi ekrani uchun namunaviy (haqiqiy emas) rekvizitlar.
    PAYMENT_CARDS: '9860 0000 0000 0000, 8600 0000 0000 0000',
    PAYMENT_CARD_HOLDER: 'NAMUNA KARTA EGASI',
    PAYMENT_PHONE: '+998 90 000 00 00',
    PAYMENT_TELEGRAM: '@cscrm_uz',
    ...EMULATOR_ENV,
  };
}

/** Kabinet (Vite) uchun — `admin/.env.video.local` ga yoziladi (gitignore). */
export function adminEnvFile() {
  return [
    '# Studiya (video darslar) — FAQAT emulyator. Avtomatik yaratiladi.',
    `VITE_API_BASE_URL=${URLS.api}`,
    'VITE_FIREBASE_API_KEY=demo-studio-key',
    `VITE_FIREBASE_AUTH_DOMAIN=${PROJECT_ID}.firebaseapp.com`,
    `VITE_FIREBASE_PROJECT_ID=${PROJECT_ID}`,
    `VITE_FIREBASE_DATABASE_URL=${DATABASE_URL}`,
    'VITE_FIREBASE_APP_ID=1:000000000000:web:0000000000000000',
    'VITE_FIREBASE_MESSAGING_SENDER_ID=000000000000',
    `VITE_FIREBASE_EMULATOR_HOST=${HOST}`,
    `VITE_FIREBASE_AUTH_EMULATOR_PORT=${PORTS.auth}`,
    `VITE_FIREBASE_DATABASE_EMULATOR_PORT=${PORTS.database}`,
    '',
  ].join('\n');
}

/** Veb-ilova (Flutter) yig'ish sozlamalari. */
export function webDefines() {
  return {
    FIREBASE_PROJECT_ID: PROJECT_ID,
    FIREBASE_DATABASE_URL: DATABASE_URL,
    FIREBASE_STORAGE_BUCKET: `${PROJECT_ID}.appspot.com`,
    FIREBASE_MESSAGING_SENDER_ID: '000000000000',
    FIREBASE_WEB_API_KEY: 'demo-studio-key',
    FIREBASE_WEB_APP_ID: '1:000000000000:web:0000000000000000',
    FIREBASE_WEB_AUTH_DOMAIN: `${PROJECT_ID}.firebaseapp.com`,
    API_BASE_URL: URLS.api,
    LICENSE_PUBLIC_KEY: testKeys().licensePublic,
    FIREBASE_EMULATOR_HOST: HOST,
    FIREBASE_AUTH_EMULATOR_PORT: String(PORTS.auth),
    FIREBASE_DATABASE_EMULATOR_PORT: String(PORTS.database),
    // Avtomatik boshqaruv uchun: elementlar nomi bilan topiladi.
    ENABLE_SEMANTICS: 'true',
  };
}

/** Yozib olishda brauzer faqat shu manzillarga chiqa oladi (qolgani bloklanadi). */
export function isAllowedUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'data:' || u.protocol === 'blob:') return true;
    if (u.hostname === HOST || u.hostname === 'localhost') return true;
    // Flutter veb-dvigateli (CanvasKit) va zaxira shriftlar — statik fayllar.
    return u.hostname === 'www.gstatic.com' || u.hostname === 'fonts.gstatic.com';
  } catch {
    return false;
  }
}
