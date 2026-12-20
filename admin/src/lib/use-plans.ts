import { useEffect, useState } from 'react';

import { env } from './env';
import { fetchPlans, plans as filePlans, trialDaysOf, type Plan } from './plans';

/**
 * Serverdan kelgan rejalar — sahifa ochiq turgan vaqt uchun BITTA so'rov.
 *
 * Bir sahifada bir nechta komponent (masalan, yordam matnidagi har bir
 * "N kun bepul") rejalarni so'rasa ham server bir marta chaqiriladi.
 * Xato bo'lsa keyingi chaqiruvda qayta uriniladi.
 */
let fresh: Plan[] | null = null;
let pending: Promise<Plan[] | null> | null = null;

function loadPlans(): Promise<Plan[] | null> {
  if (fresh) return Promise.resolve(fresh);
  if (!pending) {
    pending = fetchPlans(env.apiBaseUrl).then((list) => {
      if (list) fresh = list;
      else pending = null;
      return list;
    });
  }
  return pending;
}

/**
 * Rejalar: avval fayldan (darhol), keyin serverdan (joriy narx va sinov
 * muddati bilan).
 *
 * Narx va sinov muddati panelda o'zgartirilishi mumkin, fayldagi nusxa
 * esa build paytida qotib qoladi — shuning uchun serverdan so'raladi.
 *
 * Birinchi chizish HAR DOIM fayl qiymati bilan: tayyor HTML (prerender)
 * bilan bir xil bo'lishi shart, aks holda gidratsiyada nomuvofiqlik
 * bo'ladi. Joriy qiymat effektdan keyin qo'yiladi.
 */
export function usePlans(): { plans: Plan[]; loading: boolean } {
  const [plans, setPlans] = useState<Plan[]>(filePlans);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    loadPlans().then((list) => {
      if (!alive) return;
      if (list) setPlans(list);
      setLoading(false);
    });
    return () => {
      alive = false;
    };
  }, []);

  return { plans, loading };
}

/** Sinov muddati (kun) — panelda o'zgartirilgan JORIY qiymat. */
export function useTrialDays(): number {
  return trialDaysOf(usePlans().plans);
}
