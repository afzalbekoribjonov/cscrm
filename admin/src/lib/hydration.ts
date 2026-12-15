import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react';

/**
 * Sahifa brauzerda "jonlandimi" (hydration tugadimi).
 *
 * Marketing sahifalari yig'ish paytida tayyor HTML qilib qo'yiladi
 * (prerender). Brauzer shu HTML'ni React bilan jonlantirganda birinchi
 * chizish serverdagi bilan AYNAN bir xil bo'lishi shart — aks holda React
 * sahifani noldan qayta chizadi (miltillash, yo'qolgan skroll).
 *
 * Faqat brauzerda ma'lum bo'ladigan narsa (masalan, `?q=` so'rovi yoki
 * buferga nusxalash imkoniyati) shu ilgak `true` bo'lgandan keyin
 * ko'rsatiladi:
 *  * serverda va jonlantirishning birinchi chizishida — `false`;
 *  * jonlantirishdan so'ng darhol — `true` (React o'zi qayta chizadi);
 *  * sayt ichida o'tilgan sahifalarda — birdaniga `true`.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(subscribeNever, clientSnapshot, serverSnapshot);
}

const subscribeNever = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

/**
 * `useLayoutEffect` — brauzerda; serverda (prerender) `useEffect`.
 *
 * Serverda ikkalasi ham ishlamaydi, lekin `useLayoutEffect` har chizishda
 * ogohlantirish chiqaradi. Bu ilgak faqat chizilgandan keyingi o'lchash
 * va skroll uchun — ular tayyor HTML mazmuniga ta'sir qilmaydi.
 */
export const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
