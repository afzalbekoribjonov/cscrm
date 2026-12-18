import { branding } from '@/lib/branding';
import { ARTICLES, articleHref, CATEGORIES, categoryHref } from '@/pages/marketing/help/content';
import { SOLUTIONS } from '@/pages/marketing/SolutionPage';
import { LESSONS, lessonHref } from '@/pages/marketing/videos/catalog';

/**
 * Saytning ochiq sahifalari — YAGONA ro'yxat.
 *
 * Undan ikki narsa yasaladi (yig'ish paytida, `scripts/prerender.mjs`):
 *  * har bir sahifa uchun tayyor HTML (qidiruv tizimi va sekin internet
 *    uchun — mazmun JavaScript'siz ko'rinadi);
 *  * `sitemap.xml`.
 *
 * Panel, kirish va kabinet bu yerda YO'Q: ular ochiq sahifa emas.
 * Yangi marketing sahifasi qo'shilsa shu yerga ham yoziladi —
 * `pages.test.ts` App.tsx dagi yo'llar bilan solishtiradi.
 */
export type ChangeFreq = 'weekly' | 'monthly' | 'yearly';

export interface SitePage {
  path: string;
  changefreq: ChangeFreq;
  /** 0.0–1.0: sayt ichidagi nisbiy ahamiyat (Yandex hisobga oladi). */
  priority: number;
}

const page = (path: string, changefreq: ChangeFreq, priority: number): SitePage => ({
  path,
  changefreq,
  priority,
});

export const SITE_PAGES: readonly SitePage[] = [
  page('/', 'weekly', 1),
  page('/imkoniyatlar', 'monthly', 0.8),
  page('/narxlar', 'monthly', 0.9),
  page('/yuklab-olish', 'weekly', 0.8),
  ...SOLUTIONS.map((s) => page(`/${s.slug}`, 'monthly', 0.8)),
  page('/video-darslar', 'weekly', 0.7),
  ...LESSONS.map((l) => page(lessonHref(l), 'monthly', 0.6)),
  page('/yordam', 'weekly', 0.7),
  ...CATEGORIES.map((c) => page(categoryHref(c.id), 'monthly', 0.5)),
  ...ARTICLES.map((a) => page(articleHref(a), 'monthly', 0.6)),
  page('/aloqa', 'yearly', 0.5),
  page('/maxfiylik', 'yearly', 0.3),
  page('/oferta', 'yearly', 0.3),
];

/** Sahifalar shu manzil bilan e'lon qilinadi (kanonik, sitemap). */
export const SITE_ORIGIN = branding.websiteUrl;

/**
 * Tayyor HTML faylining nomi: `/` → `index.html`,
 * `/yordam/moliya/kassa` → `yordam/moliya/kassa.html`.
 */
export function prerenderFile(path: string): string {
  return path === '/' ? 'index.html' : `${path.slice(1)}.html`;
}

export function sitemapXml(pages: readonly SitePage[], origin: string): string {
  const urls = pages.map(
    (p) =>
      `  <url><loc>${escapeXml(origin + p.path)}</loc>` +
      `<changefreq>${p.changefreq}</changefreq>` +
      `<priority>${p.priority.toFixed(1)}</priority></url>`,
  );
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
