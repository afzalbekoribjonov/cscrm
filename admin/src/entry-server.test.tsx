import { describe, expect, it } from 'vitest';

import { findArticle } from '@/pages/marketing/help/content';

import { render, SITE_PAGES } from './entry-server';

/**
 * Har bir ochiq sahifa serverda (brauzersiz) xatosiz chiziladi —
 * `window`/`document` ga chizish paytida murojaat qilinmaydi va bo'laklar
 * oldindan yuklanadi. Yig'ishdagi prerender aynan shu funksiyani chaqiradi.
 */
describe('serverda chizish (prerender)', () => {
  it.each(SITE_PAGES.map((p) => p.path))('%s', async (path) => {
    const { html, head } = await render(path);
    expect(head.title).toBeTruthy();
    expect(head.noindex).toBeFalsy();
    expect(html).toContain('<h1');
    expect(html).not.toContain('route-loading');
    // Sahifa karkasi (sarlavha va pastki qism) ham bor.
    expect(html).toContain('site-header');
    expect(html).toContain('site-footer');
  });

  it("maqola: sarlavha va tavsif maqolaniki, bo'lak manbasi ma'lum", async () => {
    const article = findArticle('xodim-qoshish')!;
    const { html, head, sources } = await render('/yordam/xodimlar/xodim-qoshish');
    expect(head).toEqual({ title: article.title, description: article.summary });
    expect(sources).toEqual(['src/pages/marketing/help/HelpArea.ts']);
    expect(html).toContain(article.title);
    // Yordamchi tugmasi va mundarija ham tayyor HTML'da.
    expect(html).toContain('hc-launcher');
  });

  it("bosh va soha sahifalari asosiy bo'lakda — qo'shimcha fayl kerak emas", async () => {
    expect((await render('/')).sources).toEqual([]);
    expect((await render('/gilam-yuvish')).sources).toEqual([]);
  });

  it("menyu tor ekranda yopiq holda chiziladi (CSS ochadi)", async () => {
    const { html } = await render('/narxlar');
    expect(html).toMatch(/<nav id="site-nav"[^>]*>/);
    expect(html).not.toMatch(/<nav id="site-nav"[^>]*data-open/);
  });
});
