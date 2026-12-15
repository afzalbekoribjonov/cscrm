import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { pagesFor } from '@/App';
import { branding } from '@/lib/branding';
import { ARTICLES, CATEGORIES } from '@/pages/marketing/help/content';
import { SOLUTIONS } from '@/pages/marketing/SolutionPage';

import { prerenderFile, SITE_ORIGIN, SITE_PAGES, sitemapXml } from './pages';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

/**
 * Ochiq sahifalar ro'yxati qo'lda yuritiladi — yangi sahifa qo'shilib,
 * bu yerga yozilmay qolsa, u tayyor HTML'siz qoladi va Google uni kech
 * topadi. Bu sinovlar App.tsx dagi yo'llar bilan solishtiradi.
 */
describe("ochiq sahifalar ro'yxati (prerender va sitemap)", () => {
  const app = read('../App.tsx');
  const paths = SITE_PAGES.map((p) => p.path);

  it("App.tsx dagi har bir marketing yo'li va soha sahifasi ro'yxatda", () => {
    const top = [...app.matchAll(/<Route path="([a-z-]+)"/g)].map((m) => `/${m[1]}`);
    expect(top.length).toBeGreaterThan(5);
    for (const p of top) expect(paths).toContain(p);
    for (const s of SOLUTIONS) expect(paths).toContain(`/${s.slug}`);
    expect(paths[0]).toBe('/');
  });

  it("yordam markazining har bir bo'limi va maqolasi bor", () => {
    const help = paths.filter((p) => p.startsWith('/yordam/'));
    expect(help).toHaveLength(CATEGORIES.length + ARTICLES.length);
  });

  it("takrorlanmaydi; panel, kirish va kabinet yo'q", () => {
    expect(new Set(paths).size).toBe(paths.length);
    expect(paths.filter((p) => /^\/(admin|kirish|kabinet)\b/.test(p))).toEqual([]);
    expect(paths.every((p) => /^\/([a-z0-9-]+(\/[a-z0-9-]+)*)?$/.test(p))).toBe(true);
  });

  it("alohida bo'lakdagi har bir sahifa oldindan yuklanadi (SECTION_PAGES)", () => {
    const lazy = [...app.matchAll(/<Route path="([a-z-]+)" element=\{<Page>/g)].map((m) => m[1]!);
    expect(lazy.length).toBeGreaterThan(5);
    for (const section of lazy) expect(pagesFor(`/${section}`), section).not.toHaveLength(0);
    expect(pagesFor('/')).toEqual([]);
    expect(pagesFor('/constructor')).toEqual([]);
  });

  it('tayyor HTML fayl nomlari', () => {
    expect(prerenderFile('/')).toBe('index.html');
    expect(prerenderFile('/narxlar')).toBe('narxlar.html');
    expect(prerenderFile('/yordam/moliya/kassa')).toBe('yordam/moliya/kassa.html');
  });

  it('sitemap.xml: har bir sahifa, to\'liq manzil bilan', () => {
    const xml = sitemapXml(SITE_PAGES, SITE_ORIGIN);
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<urlset ')).toBe(true);
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]!);
    expect(locs).toHaveLength(SITE_PAGES.length);
    expect(locs[0]).toBe(`${branding.websiteUrl}/`);
    expect(locs.every((l) => l.startsWith(`${branding.websiteUrl}/`))).toBe(true);
    const priorities = [...xml.matchAll(/<priority>([\d.]+)<\/priority>/g)].map((m) => Number(m[1]));
    expect(priorities.every((p) => p > 0 && p <= 1)).toBe(true);
  });

  it("robots.txt: panel va kabinet indekslanmaydi, xarita ko'rsatilgan", () => {
    const robots = read('../../public/robots.txt');
    expect(robots).toMatch(/^Disallow: \/admin$/m);
    expect(robots).toMatch(/^Disallow: \/kirish$/m);
    expect(robots).toMatch(/^Disallow: \/kabinet$/m);
    expect(robots).toContain(`Sitemap: ${branding.websiteUrl}/sitemap.xml`);
  });
});
