import {
  createHmac,
  createPrivateKey,
  sign as cryptoSign,
  timingSafeEqual,
  type KeyObject,
} from 'node:crypto';

import plansData from '../data/plans.json' with { type: 'json' };
import { env } from '../config/env.js';
import { db } from '../lib/firebase.js';
import type {
  License,
  LicenseState,
  LicenseStatusPayload,
  Plan,
  SignedLicenseStatus,
} from '../types/license.js';

export const PLANS: Plan[] = plansData.plans as Plan[];
/**
 * Obuna tugagach beriladigan qo'shimcha kunlar.
 *
 * HOZIR 0 — ya'ni qo'shimcha vaqt BERILMAYDI: muddat tugagan lahzadan
 * ilova bloklanadi. Qiymat sozlamada qolgani bejiz emas: pastdagi kod
 * noldan katta qiymat uchun ham to'g'ri ishlaydi, shuning uchun fikr
 * o'zgarsa bitta raqamni almashtirish yetadi.
 */
export const GRACE_DAYS: number = plansData.grace.days;

/**
 * Bir umrlik rejadagi yillik baza to'lovi uchun alohida muddat.
 *
 * HOZIR 0 — to'lov sanasi o'tgan zahoti bloklanadi, ogohlantirish
 * oynasisiz. Obunaniki bilan bir xil qiymat, lekin ATAYLAB alohida
 * sozlama: ikkovi bir xil qoidaga bo'ysunishi shart emas va
 * kelajakda birini o'zgartirish ikkinchisiga jimgina tegib
 * ketmasligi kerak.
 */
export const LIFETIME_FEE_GRACE_DAYS: number =
  plansData.grace.lifetimeAnnualFeeDays;
export const WARN_BEFORE_DAYS: number[] = plansData.warnBeforeDays;

const DAY_MS = 24 * 60 * 60 * 1000;

/** Ilova javobni qancha vaqt oflayn ishlata oladi. */
const TTL_SECONDS = 6 * 60 * 60; // 6 soat

export function findPlan(planId: string): Plan | undefined {
  return PLANS.find((p) => p.id === planId);
}

/** Reja boshlanish vaqtidan tugash vaqtini hisoblaydi. */
export function computeExpiry(plan: Plan, startedAt: number): number | null {
  if (plan.kind === 'lifetime') return null;
  if (plan.days) return startedAt + plan.days * DAY_MS;
  if (plan.months) {
    const d = new Date(startedAt);
    d.setMonth(d.getMonth() + plan.months);
    return d.getTime();
  }
  return startedAt;
}

/**
 * Litsenziya holatini SERVER VAQTI bo'yicha aniqlaydi.
 *
 * Ajratilgan sof funksiya - test yozish oson va vaqt hech qayerdan
 * "yashirincha" olinmaydi (`now` doim tashqaridan beriladi).
 */
export function evaluate(license: License, now: number): LicenseStatusPayload {
  const base = {
    tenantId: license.tenantId,
    planId: license.planId,
    kind: license.kind,
    expiresAt: license.expiresAt,
    checkedAt: now,
    ttlSeconds: TTL_SECONDS,
  };

  if (license.suspended) {
    return {
      ...base,
      state: 'suspended',
      daysLeft: null,
      blocked: true,
      message:
        license.suspendedReason?.trim() ||
        'Hisobingiz vaqtincha to\'xtatilgan. Yordam xizmatiga murojaat qiling.',
    };
  }

  // --- Bir umrlik ---
  if (license.kind === 'lifetime') {
    const feeAt = license.nextAnnualFeeAt ?? null;
    if (feeAt !== null && now > feeAt + LIFETIME_FEE_GRACE_DAYS * DAY_MS) {
      return {
        ...base,
        state: 'lifetime_fee_due',
        daysLeft: Math.ceil((feeAt - now) / DAY_MS),
        blocked: true,
        message:
          'Ma\'lumotlar bazasi uchun yillik to\'lov muddati o\'tdi. '
          + 'Ilovadan foydalanishni davom ettirish uchun to\'lovni amalga oshiring.',
      };
    }
    // `LIFETIME_FEE_GRACE_DAYS` = 0 bo'lganda bu shoxga UMUMAN
    // tushilmaydi: yuqoridagi shart allaqachon bloklagan bo'ladi.
    // Hozirgi sozlamada aynan shunday — ogohlantirish oynasi yo'q.
    // Shox saqlanib turibdi, chunki muddat qaytarilsa mantiq shu yerda
    // va matndagi kun soni ham o'zi to'g'ri chiqadi.
    if (feeAt !== null && now > feeAt) {
      return {
        ...base,
        state: 'lifetime_fee_due',
        daysLeft: Math.ceil((feeAt - now) / DAY_MS),
        blocked: false,
        message:
          'Yillik baza to\'lovi muddati keldi. '
          + `${LIFETIME_FEE_GRACE_DAYS} kun ichida to'lanmasa, ilova bloklanadi.`,
      };
    }
    const daysToFee =
      feeAt === null ? null : Math.ceil((feeAt - now) / DAY_MS);

    // To'lov sanasi yaqinlashganda OLDINDAN ogohlantiriladi.
    //
    // Busiz bir umrlik mijoz hech qanday xabar olmasdi: holat sana
    // kelguncha `active` bo'lib turar, sana o'tgan zahoti esa ilova
    // qulflanardi. Ya'ni odam uchun hammasi joyida edi — keyin bir
    // kuni ertalab ish to'xtaydi. Ilgari buni to'lovdan keyingi
    // qo'shimcha kunlar qoplab turardi; ular olib tashlangach,
    // ogohlantirish SANADAN OLDINGA ko'chirilishi kerak bo'ldi.
    //
    // Jadval obunanikiga aynan bir xil (`warnBeforeDays`): ikki
    // xil qoida bo'lsa, qaysi biri qachon ishlashini eslab qolish
    // qiyin bo'lardi.
    if (daysToFee !== null && daysToFee <= Math.max(...WARN_BEFORE_DAYS)) {
      return {
        ...base,
        state: 'expiring',
        daysLeft: daysToFee,
        blocked: false,
        message:
          daysToFee <= 0
            ? 'Yillik baza to\'lovi bugun. To\'lanmasa ilova bloklanadi.'
            : `Yillik baza to'lovigacha ${daysToFee} kun qoldi. `
              + 'Sana o\'tishi bilan ilova bloklanadi.',
      };
    }

    return {
      ...base,
      state: 'active',
      daysLeft: daysToFee,
      blocked: false,
      message: 'Bir umrlik litsenziya faol.',
    };
  }

  // --- Muddatli obuna / sinov ---
  const expiresAt = license.expiresAt;
  if (expiresAt === null) {
    // Ma'lumot buzilgan - xavfsiz tomonga og'amiz (bloklaymiz), lekin
    // sababi tushunarli bo'lsin.
    return {
      ...base,
      state: 'expired',
      daysLeft: null,
      blocked: true,
      message: 'Obuna muddati aniqlanmadi. Yordam xizmatiga murojaat qiling.',
    };
  }

  const daysLeft = Math.ceil((expiresAt - now) / DAY_MS);

  // HOZIRGI QOIDA: qo'shimcha vaqt yo'q (`GRACE_DAYS` = 0) — muddat
  // tugagan lahzadan ilova bloklanadi.
  //
  // Sinovga esa u qanday bo'lganda ham berilmaydi: qo'shimcha kunlar
  // "pulini to'lab yurgan mijoz muddatni o'tkazib yuborsa ishi
  // to'xtamasin" degan qoida edi, sinovda esa hech kim hech narsa
  // to'lamagan. Bu shart `GRACE_DAYS` qaytadan yoqilsa kerak bo'ladi,
  // shuning uchun joyida qoldirilgan.
  const graceDays = license.kind === 'trial' ? 0 : GRACE_DAYS;
  const graceEnd = expiresAt + graceDays * DAY_MS;

  if (now > graceEnd) {
    return {
      ...base,
      state: 'expired',
      daysLeft,
      blocked: true,
      message:
        'Obuna muddati tugagan. Davom ettirish uchun to\'lovni amalga oshiring.',
    };
  }

  if (now > expiresAt) {
    // `graceDays` = 0 bo'lganda bu shoxga UMUMAN tushilmaydi:
    // yuqoridagi `now > graceEnd` allaqachon bloklagan bo'ladi.
    // Hozirgi sozlamada aynan shunday. Shox saqlanib turibdi, chunki
    // qo'shimcha kunlar qaytarilsa mantiq shu yerda.
    const graceLeft = Math.ceil((graceEnd - now) / DAY_MS);
    return {
      ...base,
      state: 'grace',
      daysLeft,
      blocked: false,
      message:
        `Obuna muddati tugadi. Ilova yana ${graceLeft} kun ishlaydi — `
        + 'shu vaqt ichida to\'lovni amalga oshiring.',
    };
  }

  const state: LicenseState =
    daysLeft <= Math.max(...WARN_BEFORE_DAYS) ? 'expiring' : 'active';

  return {
    ...base,
    state,
    daysLeft,
    blocked: false,
    message:
      state === 'expiring'
        ? `Obuna muddati tugashiga ${daysLeft} kun qoldi.`
        : 'Obuna faol.',
  };
}

// --- Imzo ---

/**
 * Payload'ni imzolaydi. Kalitlar tartibi doim bir xil bo'lishi uchun
 * `JSON.stringify` emas, aniq tartibda yig'ilgan matn imzolanadi -
 * aks holda ilova va server turli natija olishi mumkin.
 */
function canonical(payload: LicenseStatusPayload): string {
  return [
    payload.tenantId,
    payload.state,
    payload.planId,
    payload.kind,
    payload.expiresAt ?? '',
    payload.daysLeft ?? '',
    payload.checkedAt,
    payload.ttlSeconds,
    payload.blocked ? '1' : '0',
  ].join('|');
}

export function sign(payload: LicenseStatusPayload): string {
  return createHmac('sha256', env.LICENSE_SIGNING_SECRET)
    .update(canonical(payload))
    .digest('base64url');
}

export function verify(payload: LicenseStatusPayload, signature: string): boolean {
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** `undefined` — hali o'qilmagan, `null` — kalit berilmagan (mahalliy). */
let ed25519Key: KeyObject | null | undefined;

function ed25519PrivateKey(): KeyObject | null {
  if (ed25519Key === undefined) {
    const raw = env.LICENSE_ED25519_PRIVATE_KEY.trim();
    // Format `config/env.ts` da ishga tushishda tekshirilgan.
    ed25519Key = raw
      ? createPrivateKey({ key: Buffer.from(raw, 'base64'), format: 'der', type: 'pkcs8' })
      : null;
  }
  return ed25519Key;
}

/**
 * Ed25519 imzosi (base64url, 64 bayt). Ilova uni ichidagi OCHIQ kalit
 * bilan tekshiradi — HMAC'dan farqli, ochiq kalitni bilgan odam imzo
 * yasay olmaydi. Kalit sozlanmagan bo'lsa (mahalliy kompyuter) — `null`.
 */
export function signEd25519(payload: LicenseStatusPayload): string | null {
  const key = ed25519PrivateKey();
  return key ? signEd25519With(key, payload) : null;
}

export function signEd25519With(key: KeyObject, payload: LicenseStatusPayload): string {
  return cryptoSign(null, Buffer.from(canonical(payload), 'utf8'), key).toString('base64url');
}

/**
 * Javob: `signature` (HMAC) — 2026-12 gacha chiqqan ilovalar uchun;
 * `ed25519Signature` — yangi ilova va veb-versiya uchun.
 */
export function signed(payload: LicenseStatusPayload): SignedLicenseStatus {
  const ed25519Signature = signEd25519(payload);
  return {
    payload,
    signature: sign(payload),
    ...(ed25519Signature ? { ed25519Signature } : {}),
  };
}

/**
 * Biznes ma'lumot YOZA oladimi (masalan, xodim qo'shish). Bloklangan
 * bo'lsa — foydalanuvchiga ko'rsatiladigan sabab, aks holda `null`.
 *
 * Litsenziya yozuvi yo'q bo'lsa — to'smaymiz: baza qoidalari bilan bir
 * xil (aniq "to'xtatilgan" yoki "muddati o'tgan" deyilmaguncha yozish
 * ochiq), aks holda eski yozuvli biznes sababsiz to'xtab qolardi.
 */
export function writeBlockReason(license: License | null, now: number): string | null {
  if (!license) return null;
  const status = evaluate(license, now);
  return status.blocked ? status.message : null;
}

// --- Ma'lumotlar bazasi ---

/** Tenant litsenziyasini o'qiydi. Topilmasa `null`. */
export async function loadLicense(tenantId: string): Promise<License | null> {
  const snap = await db().ref(`tenants/${tenantId}/license`).get();
  if (!snap.exists()) return null;
  return { tenantId, ...(snap.val() as Omit<License, 'tenantId'>) };
}
