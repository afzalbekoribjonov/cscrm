import { initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';

import { firebaseConfig, isFirebaseConfigured } from './env';

/**
 * Mahalliy Firebase EMULYATORI — faqat dasturchi kompyuterida (sinov va
 * video darslar: jonli bazaga tegmasdan). `VITE_FIREBASE_EMULATOR_HOST`
 * berilganda Auth 9099-portdagi, Realtime Database 9000-portdagi
 * emulyatorga ulanadi. Ishlab chiqarish yig'ishida bu qiymat yo'q.
 */
export const emulatorHost: string = import.meta.env.VITE_FIREBASE_EMULATOR_HOST ?? '';
/** Windows ba'zan 9000-portni band qiladi (Hyper-V) — portlarni almashtirish mumkin. */
export const emulatorPorts = {
  auth: Number(import.meta.env.VITE_FIREBASE_AUTH_EMULATOR_PORT) || 9099,
  database: Number(import.meta.env.VITE_FIREBASE_DATABASE_EMULATOR_PORT) || 9000,
} as const;

/**
 * Firebase DANGASA ishga tushadi.
 *
 * Sozlama bo'lmasa marketing sahifalari baribir ochilishi kerak —
 * shuning uchun modul yuklanishida emas, faqat kerak bo'lganda.
 */
let app: FirebaseApp | undefined;

export function firebaseApp(): FirebaseApp {
  if (!isFirebaseConfigured()) {
    throw new Error(
      'Firebase sozlanmagan. `admin/.env.local` faylini to\'ldiring.',
    );
  }
  if (!app) {
    app = initializeApp(firebaseConfig());
    if (emulatorHost) {
      connectAuthEmulator(getAuth(app), `http://${emulatorHost}:${emulatorPorts.auth}`, {
        disableWarnings: true,
      });
    }
  }
  return app;
}

export function firebaseAuth(): Auth {
  return getAuth(firebaseApp());
}
