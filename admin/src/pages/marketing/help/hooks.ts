import { useCallback, useSyncExternalStore } from 'react';

import { foldText } from '@/lib/text';

/**
 * Media so'rovni kuzatadi (ekran kengligi o'zgarsa — qayta chizadi).
 *
 * Serverda (prerender) va jonlantirishning birinchi chizishida `false`,
 * keyin React o'zi haqiqiy qiymat bilan qayta chizadi — tayyor HTML bilan
 * nomuvofiqlik bo'lmaydi.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (notify: () => void) => {
      const mq = window.matchMedia(query);
      mq.addEventListener('change', notify);
      return () => mq.removeEventListener('change', notify);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Element sahifa tepasiga suriladi (sarlavha ostida qolmasligi uchun
 * CSS'da `scroll-margin-top` bor).
 *
 * Kechiktirilgan: sahifa almashganda sayt karkasi (SiteLayout) o'z
 * effektida tepaga suradi — bizning surish undan KEYIN bajarilishi kerak.
 *
 * `smooth` faqat sahifa ichidagi o'tishda. Havola bilan endi ochilgan
 * sahifada — darhol: yuklanish paytida brauzer silliq surishni bajarmay
 * qo'yishi mumkin va odam sahifa boshida qolib ketardi. `instant` aniq
 * yoziladi — `auto` sayt CSS'idagi `scroll-behavior: smooth` ni oladi.
 */
export function scrollToElement(el: HTMLElement, smooth = true): void {
  window.setTimeout(() => {
    el.scrollIntoView({ block: 'start', behavior: smooth && !prefersReducedMotion() ? 'smooth' : 'instant' });
  }, 0);
}

/** Sarlavhalar uchun barqaror `id`: "Xodim qo'lidagi pul" → "xodim-qolidagi-pul". */
export function anchorId(text: string, taken: Set<string>): string {
  const base =
    foldText(text)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'bolim';
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  taken.add(id);
  return id;
}
