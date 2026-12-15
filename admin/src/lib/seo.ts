import { createContext, useContext, useEffect } from 'react';

import { branding } from './branding';

/**
 * Sahifa sarlavhasi, tavsifi va kanonik manzili.
 *
 * Ikki joyda ishlaydi:
 *  * BRAUZERDA — sahifa ochilganda `<head>` dagi teglarni almashtiradi
 *    (sayt bitta HTML fayldan iborat, aks holda hamma sahifa bir xil nom
 *    bilan chiqardi: brauzer yorlig'ida ham, Google natijasida ham);
 *  * YIG'ISHDA (prerender, `src/entry-server.tsx`) — qiymatlar
 *    `HeadContext` ga yoziladi va tayyor HTML faylning `<head>` iga
 *    tushadi. Qidiruv tizimi va Telegram havola kartochkasi JavaScript'ni
 *    kutmasdan to'g'ri sarlavhani ko'radi.
 */

/** Yig'ish paytida bitta sahifa uchun to'planadigan `<head>` qiymatlari. */
export interface HeadData {
  title?: string;
  description?: string;
  noindex?: boolean;
}

/**
 * Faqat serverda beriladi. Brauzerda qiymati `null` — ilgaklar faqat
 * `useEffect` orqali ishlaydi.
 */
export const HeadContext = createContext<HeadData | null>(null);

/** Brauzer yorlig'idagi to'liq nom: "Narxlar — CSCRM". */
export function fullTitle(title: string): string {
  return `${title} — ${branding.name}`;
}

/**
 * Kanonik manzil: doim asosiy domen, so'rov parametrlarisiz va oxirgi
 * "/" belgisisiz. Sayt boshqa manzilda (masalan, Render'ning texnik
 * domenida) ochilsa ham qidiruv tizimi asl sahifani bitta deb biladi.
 */
export function canonicalUrl(pathname: string): string {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  return `${branding.websiteUrl}${path || '/'}`;
}

export function useSeo(title: string, description?: string): void {
  const sink = useContext(HeadContext);
  if (sink) {
    // Ota va bola sahifa ikkalasi chaqirsa — keyin chizilgani (aniqrog'i) yutadi.
    sink.title = title;
    if (description) sink.description = description;
  }

  useEffect(() => {
    document.title = fullTitle(title);

    if (description) {
      setMeta('name', 'description', description);
      setMeta('property', 'og:description', description);
    }
    setMeta('property', 'og:title', title);
    const canonical = canonicalUrl(window.location.pathname);
    setMeta('property', 'og:url', canonical);
    setCanonical(canonical);
  }, [title, description]);
}

function setMeta(attr: 'name' | 'property', key: string, value: string): void {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.content = value;
}

function setCanonical(href: string): void {
  let el = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!el) {
    el = document.createElement('link');
    el.rel = 'canonical';
    document.head.appendChild(el);
  }
  el.href = href;
}

/**
 * Sahifa qidiruv natijasiga tushmasin (panel, kirish, 404).
 *
 * robots.txt faqat "kirma" deydi; tashqi havola orqali topilgan sahifa
 * baribir indekslanishi mumkin. `noindex` buni aniq taqiqlaydi. Sahifadan
 * chiqilganda teg olib tashlanadi — keyingi marketing sahifasi indekslansin.
 */
export function useNoIndex(): void {
  const sink = useContext(HeadContext);
  if (sink) sink.noindex = true;

  useEffect(() => {
    const el = document.createElement('meta');
    el.name = 'robots';
    el.content = 'noindex';
    document.head.appendChild(el);
    return () => el.remove();
  }, []);
}
