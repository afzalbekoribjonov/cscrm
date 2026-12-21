import { db } from '../lib/firebase.js';
import { memoAsync } from '../lib/memo.js';
import { ApiError } from '../middleware/error.js';
import type { Plan } from '../types/license.js';
import { PLANS } from './license.js';

/**
 * Reja NARXLARI bazada saqlanadi, fayl esa boshlang'ich qiymat beradi.
 *
 * Ilgari narx faqat `shared/plans.json` da edi — uni o'zgartirish uchun
 * kodni tahrirlab, qayta joylash kerak bo'lardi. Narx esa bozorga qarab
 * o'zgaradigan narsa, uni panelning o'zidan boshqarish kerak.
 *
 * Bazadan faqat NARX olinadi. Istisno — SINOV MUDDATI (kun, 2026-12-20):
 * u ham panelda o'zgartiriladi. Reja tuzilishi (nomi, necha oy, turi)
 * faylda qoladi: u dasturning mantiqiga bog'liq — masalan "3 oylik"
 * rejaning oyi 3 emas 5 bo'lib qolsa, muddat hisobi buziladi. Sinov
 * kunlari esa faqat YANGI biznesning `expiresAt` ini belgilaydi — mavjud
 * obunalar va baza qoidalari (ular saqlangan `expiresAt` ga qaraydi)
 * bunga bog'liq emas.
 */

export interface PlanOverride {
  /** Sinov rejasida bo'lmaydi — u doim bepul. */
  price?: number;
  lifetimeAnnualFeeUsd?: number;
  /** Faqat sinov rejasi: necha kun. */
  days?: number;
  updatedAt: number;
  updatedBy: string;
}

/**
 * Sinov muddati chegaralari (kun).
 *
 * Kamida 1: 0 kun `computeExpiry` da "muddatsiz" (null) bo'lib qolardi —
 * ya'ni sinov hech qachon tugamasdi. Ko'pi bilan 90: undan uzog'i
 * sinov emas, bepul obuna.
 */
export const TRIAL_DAYS_MIN = 1;
export const TRIAL_DAYS_MAX = 90;

export function isTrialDays(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= TRIAL_DAYS_MIN &&
    value <= TRIAL_DAYS_MAX
  );
}

/** Reja tavsifidagi "N kun" ni yangi qiymatga almashtiradi. */
export function trialDescription(text: string, days: number): string {
  return text.replace(/\d+\s+kun/, `${days} kun`);
}

const OVERRIDES_PATH = 'plan_prices';

/** Bazadagi narxlarni fayl qiymatlari ustiga qo'yadi. */
export function mergePrices(
  base: Plan[],
  overrides: Record<string, PlanOverride | undefined>,
): Plan[] {
  return base.map((plan) => {
    const o = overrides[plan.id];
    if (!o) return plan;

    // Sinov: faqat muddat. Narx bazada bo'lsa ham e'tiborga olinmaydi —
    // "N kun bepul" va'dasi buzilmasin.
    if (plan.kind === 'trial') {
      if (!isTrialDays(o.days)) return plan;
      return { ...plan, days: o.days, description: trialDescription(plan.description, o.days) };
    }

    return {
      ...plan,
      price: typeof o.price === 'number' && o.price >= 0 ? o.price : plan.price,
      ...(typeof o.lifetimeAnnualFeeUsd === 'number' &&
      o.lifetimeAnnualFeeUsd >= 0
        ? { lifetimeAnnualFeeUsd: o.lifetimeAnnualFeeUsd }
        : {}),
    };
  });
}

/**
 * Bazadagi narx o'zgartirishlari — 1 daqiqa xotirada.
 *
 * Narxlar saytning har bir sahifasida va ilovaning to'lov ekranida
 * so'raladi, o'zgarishi esa kamdan-kam. Panel narxni yozganda kesh
 * DARHOL tozalanadi (`invalidate`) — yangi narx keyingi so'rovdayoq
 * ko'rinadi.
 */
const overrides = memoAsync(60_000, async () => {
  const snap = await db().ref(OVERRIDES_PATH).get();
  return snap.exists() ? (snap.val() as Record<string, PlanOverride | undefined>) : null;
});

/**
 * Joriy narxlar bilan rejalar ro'yxati.
 *
 * Baza o'qilmasa fayl qiymatlari bilan davom etadi — narx ro'yxati
 * ko'rsatilmay qolgandan ko'ra eski narx ko'rsatilgani yaxshiroq.
 */
export async function plansWithPrices(): Promise<Plan[]> {
  try {
    const raw = await overrides.get();
    return raw ? mergePrices(PLANS, raw) : PLANS;
  } catch {
    return PLANS;
  }
}

/** Bitta rejani joriy narxi bilan qaytaradi. */
export async function findPlanWithPrice(
  planId: string,
): Promise<Plan | undefined> {
  const plans = await plansWithPrices();
  return plans.find((p) => p.id === planId);
}

/**
 * Narxni o'zgartiradi.
 *
 * Sinov rejasi ATAYLAB chetlanadi: u bepul bo'lishi kerak, narx
 * qo'yilsa "14 kun bepul" degan va'da yolg'onga aylanardi.
 */
export async function setPlanPrice(params: {
  planId: string;
  price: number;
  lifetimeAnnualFeeUsd?: number;
  byUid: string;
  now: number;
}): Promise<Plan> {
  const plan = PLANS.find((p) => p.id === params.planId);
  if (!plan) throw ApiError.badRequest('Bunday reja topilmadi.');
  if (plan.kind === 'trial') {
    throw ApiError.badRequest('Sinov muddati bepul — unga narx qo\'yilmaydi.');
  }
  if (!Number.isFinite(params.price) || params.price < 0) {
    throw ApiError.badRequest('Narx manfiy bo\'lishi mumkin emas.');
  }

  const override: PlanOverride = {
    price: Math.round(params.price),
    updatedAt: params.now,
    updatedBy: params.byUid,
    ...(params.lifetimeAnnualFeeUsd !== undefined
      ? { lifetimeAnnualFeeUsd: Math.round(params.lifetimeAnnualFeeUsd) }
      : {}),
  };

  await db().ref(`${OVERRIDES_PATH}/${params.planId}`).set(override);
  overrides.invalidate();

  return mergePrices([plan], { [plan.id]: override })[0]!;
}

/**
 * Sinov muddatini o'zgartiradi (kun).
 *
 * Faqat YANGI ro'yxatdan o'tadigan bizneslarga amal qiladi: hozir sinovda
 * turganlarning `expiresAt` i allaqachon yozilgan. Alohida biznesning
 * muddatini uzaytirish — obunani qo'lda o'zgartirish orqali.
 */
export async function setTrialDays(params: {
  days: number;
  byUid: string;
  now: number;
}): Promise<Plan> {
  const plan = PLANS.find((p) => p.kind === 'trial');
  if (!plan) throw new Error('`trial` rejasi plans.json da topilmadi');
  if (!isTrialDays(params.days)) {
    throw ApiError.badRequest(`Sinov muddati ${TRIAL_DAYS_MIN}–${TRIAL_DAYS_MAX} kun bo'lishi kerak.`);
  }

  const override: PlanOverride = {
    days: params.days,
    updatedAt: params.now,
    updatedBy: params.byUid,
  };
  await db().ref(`${OVERRIDES_PATH}/${plan.id}`).set(override);
  overrides.invalidate();

  return mergePrices([plan], { [plan.id]: override })[0]!;
}

/** Narxni (sinov rejasida — muddatni) fayl qiymatiga qaytaradi. */
export async function resetPlanPrice(planId: string): Promise<void> {
  await db().ref(`${OVERRIDES_PATH}/${planId}`).remove();
  overrides.invalidate();
}
