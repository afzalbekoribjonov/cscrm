import { customAlphabet } from 'nanoid';

import { auth, db } from '../lib/firebase.js';
import { normalizePhone } from '../lib/phone.js';
import { staffUid } from '../lib/staff.js';
import { ApiError } from '../middleware/error.js';
import type {
  AppClaims,
  EmployeeRecord,
  PhoneIndexEntry,
  TenantProfile,
} from '../types/tenant.js';
import type { License } from '../types/license.js';
import { directoryEntry } from './admin.js';
import { computeExpiry } from './license.js';
import { findPlanWithPrice } from './plan-prices.js';
import { hashPin, isPinInput, newPinProblem, verifyPin } from './pin.js';
import {
  employeePath,
  pinHashUpdates,
  readPinHash,
  secretPath,
  weakPinEmployees,
} from './pin-store.js';
import { type StaffPayInput, staffPayProblem, staffPayRecord } from './staff-pay.js';

/**
 * Tenant ID - o'qishga qulay, adashtirmaydigan alifbo (0/O, 1/I/l yo'q).
 * Bu ID yordam xizmatida og'zaki aytiladi, shuning uchun chalkash
 * belgilar ishlatilmaydi.
 */
const newTenantId = customAlphabet('23456789abcdefghjkmnpqrstuvwxyz', 12);
const newEmployeeId = customAlphabet('23456789abcdefghjkmnpqrstuvwxyz', 16);

/**
 * Login uchun ruxsat etilgan belgilar.
 *
 * NUQTA ATAYLAB YO'Q. Login `admin_logins/{login}` yo'lida kalit bo'lib
 * yoziladi, RTDB kalitida esa `.` `#` `$` `/` `[` `]` bo'lishi mumkin
 * emas - aks holda "ali.vali" yozgan odam ro'yxatdan o'ta olmasdi.
 *
 * Nuqta rad etilmaydi, OLIB TASHLANADI: "ali.vali" -> "alivali". Ham
 * ro'yxatdan o'tishda, ham kirishda bir xil tozalash qo'llangani uchun
 * foydalanuvchi o'zi yozgan matn bilan baribir kira oladi.
 *
 * DIQQAT: `app/lib/services/auth_service.dart` dagi nusxasi bilan AYNAN
 * bir xil bo'lishi shart.
 */
export function sanitizeLogin(input: string): string {
  return input.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
}

export const AUTH_EMAIL_DOMAIN = '@cscrm.local';

interface RegisterInput {
  businessName: string;
  login: string;
  password: string;
  phone?: string;
}

interface RegisterResult {
  tenantId: string;
  uid: string;
  customToken: string;
}

/**
 * "Login band" xatosi — ALOHIDA kod bilan.
 *
 * Kod kerak, chunki ilovada ro'yxatdan o'tish bir necha qadamdan
 * iborat: bu xatolik kelganda foydalanuvchini aynan LOGIN qadamiga
 * qaytarish kerak, boshqa xatolikda esa yo'q. Matnni o'qib ajratish
 * ham mumkin edi, lekin u holda xabarni tahrirlash ilovadagi mantiqni
 * jimgina buzib qo'yardi.
 */
function loginTaken(): ApiError {
  return new ApiError(400, 'Bu login band. Boshqasini tanlang.', 'login_taken');
}

/**
 * Yangi biznes va uning egasini yaratadi.
 *
 * Hammasi SHU YERDA bajariladi (ilovada emas), chunki:
 *  * custom claim'larni faqat Admin SDK qo'ya oladi
 *  * tenant tuguni va litsenziya birgalikda yaratilishi kerak
 *  * login band emasligini ishonchli tekshirish kerak
 */
export async function registerTenant(
  input: RegisterInput,
): Promise<RegisterResult> {
  const login = sanitizeLogin(input.login);
  if (login.length < 3) {
    throw ApiError.badRequest('Login kamida 3 ta belgidan iborat bo\'lsin.');
  }
  if (input.password.length < 6) {
    throw ApiError.badRequest('Parol kamida 6 ta belgidan iborat bo\'lsin.');
  }
  const businessName = input.businessName.trim();
  if (businessName.length < 2) {
    throw ApiError.badRequest('Biznes nomini kiriting.');
  }

  const loginRef = db().ref(`admin_logins/${login}`);
  if ((await loginRef.get()).exists()) {
    throw loginTaken();
  }

  const email = `${login}${AUTH_EMAIL_DOMAIN}`;
  const tenantId = newTenantId();

  let uid: string;
  try {
    const user = await auth().createUser({ email, password: input.password });
    uid = user.uid;
  } catch (err) {
    const code = (err as { code?: string }).code;
    if (code === 'auth/email-already-exists') {
      throw loginTaken();
    }
    throw err;
  }

  // Sinov muddati - ro'yxatdan o'tgan zahoti boshlanadi. Necha kun —
  // panelda o'zgartiriladi (`plan_prices/trial`), shu sabab bazadan.
  const trial = await findPlanWithPrice('trial');
  if (!trial) {
    throw new Error('`trial` rejasi shared/plans.json da topilmadi');
  }

  const now = Date.now();
  const license: Omit<License, 'tenantId'> = {
    planId: trial.id,
    kind: trial.kind,
    startedAt: now,
    expiresAt: computeExpiry(trial, now),
  };

  const profile: TenantProfile = {
    name: businessName,
    ownerUid: uid,
    createdAt: now,
    ...(input.phone ? { phone: normalizePhone(input.phone) } : {}),
  };

  // Bitta yozuvda - yarim yaratilgan tenant qolib ketmasligi uchun.
  await db().ref().update({
    [`tenants/${tenantId}/profile`]: profile,
    [`tenants/${tenantId}/license`]: license,
    [`tenants/${tenantId}/members/${uid}`]: true,
    [`admin_logins/${login}`]: { uid, tenantId },
    [`user_tenants/${uid}`]: tenantId,
    // Super-admin paneli bizneslarni SHU tugundan sanaydi. `tenants` ni
    // o'qish butun bazani (barcha buyurtmalar bilan) yuklab olardi.
    ...directoryEntry(tenantId, now),
  });

  const claims: AppClaims = { tenantId, role: 'owner' };
  await auth().setCustomUserClaims(uid, { ...claims });

  return {
    tenantId,
    uid,
    customToken: await auth().createCustomToken(uid, { ...claims }),
  };
}

/**
 * Foydalanuvchi tokenida `tenantId` da'vosi borligini ta'minlaydi.
 *
 * Ega email/parol bilan to'g'ridan-to'g'ri Firebase Auth orqali kiradi -
 * bunda backend ishtirok etmaydi. Agar da'volar biror sababdan yo'q bo'lsa,
 * ilova shu yo'lni chaqirib ularni tiklaydi.
 */
export async function syncOwnerClaims(uid: string): Promise<AppClaims> {
  const snap = await db().ref(`user_tenants/${uid}`).get();
  if (!snap.exists()) {
    throw ApiError.forbidden('Bu hisob hech qanday biznesga bog\'lanmagan.');
  }
  const tenantId = snap.val() as string;
  const claims: AppClaims = { tenantId, role: 'owner' };
  await auth().setCustomUserClaims(uid, { ...claims });
  return claims;
}

interface CreateEmployeeInput {
  tenantId: string;
  firstName: string;
  /** Faqat ESKI ilovalardan keladi — yangisi familiya so'ramaydi. */
  lastName?: string;
  phone: string;
  pin: string;
  sections: string[];
  permissions: string[];
  /** Ixtiyoriy maosh turi — xodim bilan bitta yozuvda saqlanadi. */
  pay?: StaffPayInput;
  createdBy: string;
}

/**
 * Yangi xodim yozuvi (sof funksiya — sinovda tekshiriladi).
 *
 * Familiya 2026-12-11 dan saqlanmaydi: bo'sh bo'lsa kalit umuman
 * yozilmaydi. Eski ilova yuborsa — yoziladi (ko'rsatishda ism bilan
 * qo'shiladi).
 */
export function newEmployeeRecord(input: {
  firstName: string;
  lastName?: string;
  phone: string;
  sections: string[];
  permissions: string[];
  createdBy: string;
  now: number;
}): EmployeeRecord {
  const lastName = (input.lastName ?? '').trim();
  return {
    firstName: input.firstName.trim(),
    ...(lastName ? { lastName } : {}),
    phone: input.phone,
    active: true,
    createdAt: input.now,
    createdBy: input.createdBy,
    sections: Object.fromEntries(input.sections.map((s) => [s, true])),
    permissions: Object.fromEntries(input.permissions.map((p) => [p, true])),
  };
}

/**
 * Xodim yaratadi.
 *
 * Ilovada emas, SHU YERDA - chunki PIN bcrypt bilan hash'lanishi va
 * telefon indeksi (mijozga berk tugun) yangilanishi kerak.
 *
 * Vakolatlar va (berilgan bo'lsa) maosh turi ham SHU yozuvda — egasi
 * hammasini tanlab, bitta tugmani bosadi; bazaga bitta atomik yozuv
 * ketadi.
 */
export async function createEmployee(
  input: CreateEmployeeInput,
): Promise<{ employeeId: string; pay: boolean }> {
  if (!input.firstName.trim()) {
    throw new ApiError(400, 'Xodimning ismini kiriting.', 'invalid_name');
  }
  const pinProblem = newPinProblem(input.pin);
  if (pinProblem) throw new ApiError(400, pinProblem, 'weak_pin');
  if (input.pay) {
    const payProblem = staffPayProblem(input.pay);
    if (payProblem) throw new ApiError(400, payProblem, 'invalid_pay');
  }
  const phone = normalizePhone(input.phone);
  if (phone.length !== 12) {
    throw new ApiError(400, 'Telefon raqamini to\'liq kiriting.', 'invalid_phone');
  }

  const profileSnap = await db().ref(`tenants/${input.tenantId}/profile`).get();
  if (!profileSnap.exists()) throw ApiError.notFound('Biznes topilmadi.');
  const tenantName = (profileSnap.val() as TenantProfile).name;

  // Shu biznesda bu raqam allaqachon bormi.
  const existing = await db()
    .ref(`tenants/${input.tenantId}/employees`)
    .orderByChild('phone')
    .equalTo(phone)
    .get();
  if (existing.exists()) {
    throw new ApiError(
      400,
      'Bu telefon raqamli xodim allaqachon mavjud.',
      'phone_taken',
    );
  }

  const employeeId = newEmployeeId();
  const now = Date.now();
  const record = newEmployeeRecord({
    firstName: input.firstName,
    lastName: input.lastName,
    phone,
    sections: input.sections,
    permissions: input.permissions,
    createdBy: input.createdBy,
    now,
  });

  const indexEntry: PhoneIndexEntry = {
    tenantId: input.tenantId,
    employeeId,
    tenantName,
  };

  // Hash xodim yozuviga EMAS, yopiq tugunga (qarang: pin-store.ts).
  await db().ref().update({
    [employeePath(input.tenantId, employeeId)]: record,
    [`${secretPath(input.tenantId, employeeId)}/pinHash`]: await hashPin(input.pin),
    // Yangi talabdagi PIN (8+ raqam) — "Eski PIN" belgisi chiqmaydi.
    [`${secretPath(input.tenantId, employeeId)}/strong`]: true,
    [`employee_phone_index/${phone}/${input.tenantId}`]: indexEntry,
    ...(input.pay
      ? {
          [`tenants/${input.tenantId}/payroll_staff/${employeeId}`]:
            staffPayRecord(input.pay, now),
        }
      : {}),
  });

  // `pay` — ilova shu belgiga qarab maoshni o'zi yozish-yozmasligini
  // biladi (eski server bu maydonni bilmaydi va jim tashlab yuborardi).
  return { employeeId, pay: Boolean(input.pay) };
}

/** Xodim PIN'ini almashtiradi (faqat ega chaqira oladi). */
export async function resetEmployeePin(
  tenantId: string,
  employeeId: string,
  newPin: string,
): Promise<void> {
  const pinProblem = newPinProblem(newPin);
  if (pinProblem) throw new ApiError(400, pinProblem, 'weak_pin');
  const base = employeePath(tenantId, employeeId);
  if (!(await db().ref(base).get()).exists()) {
    throw ApiError.notFound('Xodim topilmadi.');
  }

  await db().ref().update({
    ...pinHashUpdates(tenantId, employeeId, await hashPin(newPin), true),
    [`${base}/failedAttempts`]: 0,
    [`${base}/lockedUntil`]: null,
  });
}

/**
 * Xodim O'Z PIN-kodini almashtiradi.
 *
 * [resetEmployeePin] dan farqi — JORIY PIN so'raladi. Busiz qo'lga
 * tushgan ochiq telefon yetarli bo'lardi: begona odam PIN'ni
 * almashtirib, haqiqiy xodimni o'z hisobidan chiqarib yuborardi.
 *
 * Telefon raqami bu yerda O'ZGARTIRILMAYDI: u xodimning kim ekanini
 * aniqlaydigan kalit va tenant bo'ylab indekslanadi. Uni almashtirish
 * biznes egasining ishi.
 */
export async function changeOwnPin(params: {
  tenantId: string;
  employeeId: string;
  currentPin: string;
  newPin: string;
}): Promise<void> {
  // Joriy PIN eski (4–7 xonali) bo'lishi mumkin; yangisi — faqat 8–12.
  if (!isPinInput(params.currentPin)) {
    throw new ApiError(400, 'Joriy PIN noto\'g\'ri.', 'wrong_pin');
  }
  const pinProblem = newPinProblem(params.newPin);
  if (pinProblem) throw new ApiError(400, pinProblem, 'weak_pin');
  if (params.newPin === params.currentPin) {
    throw ApiError.badRequest('Yangi PIN joriysidan farq qilishi kerak.');
  }

  const base = employeePath(params.tenantId, params.employeeId);
  const snap = await db().ref(base).get();
  if (!snap.exists()) throw ApiError.notFound('Xodim topilmadi.');

  const stored = await readPinHash(
    params.tenantId,
    params.employeeId,
    snap.val() as { pinHash?: unknown },
  );
  if (!(await verifyPin(params.currentPin, stored.hash))) {
    throw new ApiError(400, 'Joriy PIN noto\'g\'ri.', 'wrong_pin');
  }

  await db().ref().update({
    ...pinHashUpdates(
      params.tenantId,
      params.employeeId,
      await hashPin(params.newPin),
      true,
    ),
    [`${base}/failedAttempts`]: 0,
    [`${base}/lockedUntil`]: null,
  });
}

/**
 * PIN'i yangi talabga (8+ raqam) javob berishi ma'lum bo'lmagan faol
 * xodimlar — egasining ro'yxatida "Eski PIN" belgisi uchun. Javobda faqat
 * ID'lar; hash va belgilar serverdan chiqmaydi.
 */
export async function listWeakPinEmployees(tenantId: string): Promise<string[]> {
  const [employees, secrets] = await Promise.all([
    db().ref(`tenants/${tenantId}/employees`).get(),
    db().ref(`employee_secrets/${tenantId}`).get(),
  ]);
  return weakPinEmployees(employees.val(), secrets.val());
}

/** Xodimni o'chiradi - telefon indeksidan ham olib tashlaydi. */
export async function deleteEmployee(
  tenantId: string,
  employeeId: string,
): Promise<void> {
  const ref = db().ref(`tenants/${tenantId}/employees/${employeeId}`);
  const snap = await ref.get();
  if (!snap.exists()) return;
  const phone = (snap.val() as EmployeeRecord).phone;

  await db().ref().update({
    [`tenants/${tenantId}/employees/${employeeId}`]: null,
    [secretPath(tenantId, employeeId)]: null,
    [`employee_phone_index/${phone}/${tenantId}`]: null,
  });

  // Sessiyani bekor qilamiz. Busiz o'chirilgan xodimning telefonidagi
  // kirish tokeni yangilanishda davom etar va u buyurtmalar, mijoz
  // raqamlari va manzillarini o'qiyverardi — ilova uni o'zi chiqarib
  // yuborishi faqat to'g'ri ishlayotgan ilovaga tegishli.
  //
  // Xodim hech qachon kirmagan bo'lsa Auth'da hisobi yo'q — bu xato emas.
  await auth()
    .revokeRefreshTokens(staffUid(tenantId, employeeId))
    .catch((err: { code?: string }) => {
      if (err.code !== 'auth/user-not-found') throw err;
    });
}
