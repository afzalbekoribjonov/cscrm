import bcrypt from 'bcryptjs';

/**
 * PIN-kod hash'lash va tekshirish.
 *
 * NEGA bcrypt (eski SHA-256 emas): PIN 4 xonali bo'lsa atigi 10 000 ta
 * variant bor. Tuzsiz SHA-256 bilan bularning hammasi bir soniyada
 * hisoblab chiqiladi — ya'ni hash sizib chiqsa, PIN darhol ochiladi.
 * bcrypt har bir tekshiruvni ataylab sekinlashtiradi va har bir hash'ga
 * tasodifiy tuz (salt) qo'shadi.
 *
 * Lekin asosiy himoya baribir shu: **hash hech qachon qurilmaga
 * yuborilmaydi**. Tekshiruv faqat shu yerda, serverda bajariladi.
 */

/**
 * bcrypt "cost" — 10 taxminan 60-100 ms beradi. Buni oshirish xavfsizlikni
 * kuchaytiradi, lekin kirishni sekinlashtiradi; 10 shu vazifa uchun
 * muvozanatli tanlov.
 */
const COST = 10;

/**
 * YANGI PIN uzunligi (2026-12-11 dan): 8–12 raqam — yaratishda, ega
 * almashtirganda va xodim o'zi almashtirganda.
 */
export const PIN_MIN_LENGTH = 8;
export const PIN_MAX_LENGTH = 12;

/**
 * Kirishda qabul qilinadigan eng qisqa PIN. Talab kuchaytirilishidan
 * oldin qo'yilgan 4–7 xonali PIN'lar ishlayveradi (foydalanuvchi qarori:
 * hech kim ishdan to'xtamasin) — egasi ularni ro'yxatda "Eski PIN"
 * belgisi bilan ko'radi va almashtiradi.
 */
export const LEGACY_PIN_MIN_LENGTH = 4;

export const PIN_RULE_MESSAGE = 'PIN 8–12 xonali raqam bo\'lishi kerak.';
export const PIN_TRIVIAL_MESSAGE =
  'Bunday PIN juda oson topiladi (bir xil yoki ketma-ket raqamlar). Boshqasini tanlang.';

/** Ketma-ket necha marta xato qilinsa hisob bloklanadi. */
export const MAX_FAILED_ATTEMPTS = 5;

/** Blok muddati (ms). */
export const LOCKOUT_MS = 15 * 60 * 1000;

/** YANGI PIN uchun: 8–12 raqam (oddiyligi [isTrivialPin] da alohida). */
export function isValidPin(pin: string): boolean {
  return (
    pin.length >= PIN_MIN_LENGTH &&
    pin.length <= PIN_MAX_LENGTH &&
    /^\d+$/.test(pin)
  );
}

/** Kirish va "joriy PIN" uchun: eski qisqa PIN'lar ham (4–12 raqam). */
export function isPinInput(pin: string): boolean {
  return (
    pin.length >= LEGACY_PIN_MIN_LENGTH &&
    pin.length <= PIN_MAX_LENGTH &&
    /^\d+$/.test(pin)
  );
}

/** PIN yangi talabga javob beradimi (uzunligi bo'yicha). */
export function isStrongPinLength(pin: string): boolean {
  return pin.length >= PIN_MIN_LENGTH;
}

/**
 * Tanlab topishda birinchi sinaladigan PIN'lar: hammasi bir xil raqam
 * (11111111), ketma-ket o'suvchi yoki kamayuvchi (12345678, 98765432,
 * 90123456 — aylanib) va takrorlanuvchi qism (12121212, 12341234).
 *
 * Ilova tomonida ham xuddi shu qoida (`utils/pin_rules.dart`).
 */
export function isTrivialPin(pin: string): boolean {
  if (pin.length < 2 || !/^\d+$/.test(pin)) return false;
  const d = [...pin].map(Number);
  const steps = new Set(d.slice(1).map((x, i) => (x - d[i]! + 10) % 10));
  // Bir xil (qadam 0), o'suvchi (1) yoki kamayuvchi (9) — yagona qadam.
  if (steps.size === 1 && [0, 1, 9].includes([...steps][0]!)) return true;
  // Takrorlanuvchi qism: uzunligi PIN uzunligini bo'ladigan bo'lak.
  for (let size = 1; size <= pin.length / 2; size++) {
    if (pin.length % size !== 0) continue;
    if (pin.slice(0, size).repeat(pin.length / size) === pin) return true;
  }
  return false;
}

/** Yangi PIN tekshiruvi: `null` — to'g'ri, aks holda xato matni. */
export function newPinProblem(pin: string): string | null {
  if (!isValidPin(pin)) return PIN_RULE_MESSAGE;
  if (isTrivialPin(pin)) return PIN_TRIVIAL_MESSAGE;
  return null;
}

export function hashPin(pin: string): Promise<string> {
  return bcrypt.hash(pin, COST);
}

/**
 * PIN'ni tekshiradi.
 *
 * `hash` bo'sh yoki buzilgan bo'lsa ham bcrypt'ni CHAQIRAMIZ (soxta hash
 * bilan) — shunda "xodim yo'q" va "PIN xato" holatlari bir xil vaqt
 * oladi. Aks holda javob tezligiga qarab qaysi telefon ro'yxatda borligini
 * aniqlab olish mumkin bo'lardi (timing attack).
 */
const DUMMY_HASH = '$2a$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy';

export async function verifyPin(pin: string, hash: string | undefined): Promise<boolean> {
  if (!hash) {
    await bcrypt.compare(pin, DUMMY_HASH);
    return false;
  }
  return bcrypt.compare(pin, hash);
}
