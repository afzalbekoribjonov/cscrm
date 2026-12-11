import { db } from '../lib/firebase.js';

/**
 * Xodimlarning PIN hashlari qayerda saqlanadi.
 *
 * NEGA ALOHIDA TUGUN. Avval hash xodim yozuvining ICHIDA turardi
 * (`tenants/{t}/employees/{e}/pinHash`) va qoidada unga `.read: false`
 * qo'yilgan edi. Lekin RTDB'da o'qish ruxsati ota tugundan bolalarga
 * MEROS o'tadi va bola darajasida BEKOR QILIB BO'LMAYDI: `employees`
 * biznesning har bir a'zosiga ochiq bo'lgani uchun `.read: false`
 * ishlamasdi — har bir xodim hamkasblarining hashini o'qiy olardi.
 * 4 xonali PIN'ni bcrypt hashidan tanlab topish oddiy kompyuterda
 * bir necha daqiqa oladi.
 *
 * Endi hash `employee_secrets/{t}/{e}` da — bu tugun mijozga BUTUNLAY
 * yopiq, uni faqat backend (Admin SDK) o'qiydi.
 *
 * ESKI HASHLAR. Mavjud yozuvlar bir martalik skript bilan ko'chirilmaydi
 * (jonli bazaga qo'lda tegilmaydi). Buning o'rniga:
 *   * yangi xodim, PIN almashtirish — hash darhol yangi joyga yoziladi;
 *   * eski hashli xodim muvaffaqiyatli kirganda — hash yangi joyga
 *     KO'CHIRILADI va eski joydan o'chiriladi.
 */
export function secretPath(tenantId: string, employeeId: string): string {
  return `employee_secrets/${tenantId}/${employeeId}`;
}

export function employeePath(tenantId: string, employeeId: string): string {
  return `tenants/${tenantId}/employees/${employeeId}`;
}

/**
 * Qaysi hash amal qiladi: yangi joydagisi, bo'lmasa eskisi.
 *
 * Sof funksiya — sinovda tekshiriladi.
 */
export interface StoredPin {
  hash: string | undefined;
  /** Hash hali xodim yozuvining ichida (eski joy). */
  legacy: boolean;
  /**
   * PIN yangi talabga (8+ raqam) javob berishi MA'LUM. Hash'dan uzunlikni
   * bilib bo'lmaydi — belgi PIN qo'yilganda yoki 8+ xonali PIN bilan
   * kirilganda yoziladi. Belgisiz = "Eski PIN".
   */
  strong: boolean;
}

export function pickPinHash(secret: unknown, legacy: unknown): StoredPin {
  if (secret && typeof secret === 'object') {
    const value = (secret as { pinHash?: unknown }).pinHash;
    if (typeof value === 'string' && value.length > 0) {
      return {
        hash: value,
        legacy: false,
        strong: (secret as { strong?: unknown }).strong === true,
      };
    }
  }
  if (typeof legacy === 'string' && legacy.length > 0) {
    return { hash: legacy, legacy: true, strong: false };
  }
  return { hash: undefined, legacy: false, strong: false };
}

/** Xodimning amaldagi hashini o'qiydi. */
export async function readPinHash(
  tenantId: string,
  employeeId: string,
  record: { pinHash?: unknown },
): Promise<StoredPin> {
  const snap = await db().ref(secretPath(tenantId, employeeId)).get();
  return pickPinHash(snap.val(), record.pinHash);
}

/**
 * "Eski PIN"li xodimlar: faol, lekin PIN'i 8+ xonali ekani ma'lum emas.
 *
 * Sof funksiya. Belgi faqat yopiq tugunda (`employee_secrets`) — hamkasblar
 * kimning PIN'i zaifligini ko'rmasin; egasi buni API orqali oladi.
 */
export function weakPinEmployees(
  employees: unknown,
  secrets: unknown,
): string[] {
  if (!employees || typeof employees !== 'object') return [];
  const vault = secrets && typeof secrets === 'object'
    ? (secrets as Record<string, unknown>)
    : {};
  return Object.entries(employees as Record<string, unknown>)
    .filter(([, e]) => {
      if (!e || typeof e !== 'object') return false;
      return (e as { active?: unknown }).active !== false;
    })
    .filter(([id]) => {
      const secret = vault[id];
      return !(secret && typeof secret === 'object' && (secret as { strong?: unknown }).strong === true);
    })
    .map(([id]) => id)
    .sort();
}

/**
 * Hashni yangi joyga yozadi va eski joydan O'CHIRADI.
 *
 * Bitta ko'p-yo'lli yozuvning bir qismi sifatida ishlatiladi — shunda
 * hash bir lahza ham ikki joyda yoki hech qayerda bo'lmay qolmaydi.
 */
export function pinHashUpdates(
  tenantId: string,
  employeeId: string,
  hash: string,
  strong: boolean,
): Record<string, unknown> {
  return {
    [`${secretPath(tenantId, employeeId)}/pinHash`]: hash,
    [`${secretPath(tenantId, employeeId)}/strong`]: strong ? true : null,
    [`${employeePath(tenantId, employeeId)}/pinHash`]: null,
  };
}
