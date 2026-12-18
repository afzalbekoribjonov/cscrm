/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_FIREBASE_API_KEY?: string;
  readonly VITE_FIREBASE_AUTH_DOMAIN?: string;
  readonly VITE_FIREBASE_PROJECT_ID?: string;
  readonly VITE_FIREBASE_DATABASE_URL?: string;
  readonly VITE_FIREBASE_APP_ID?: string;
  readonly VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  /**
   * Faqat mahalliy sinov va video darslar uchun: Firebase EMULYATORI
   * manzili (masalan `127.0.0.1`). Ishlab chiqarishda BERILMAYDI.
   */
  readonly VITE_FIREBASE_EMULATOR_HOST?: string;
  /** Emulyator portlari (standart: Auth 9099, Database 9000). */
  readonly VITE_FIREBASE_AUTH_EMULATOR_PORT?: string;
  readonly VITE_FIREBASE_DATABASE_EMULATOR_PORT?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
