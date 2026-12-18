// Tez tekshiruv: veb-ilovani ochadi, semantikani yoqadi, rasm va elementlar ro'yxatini chiqaradi.
//   node tools/smoke.mjs [url] [phone|desktop]
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { chromium } from 'playwright-core';

import { isAllowedUrl, URLS } from '../lib/config.mjs';
import { PATHS } from '../lib/env.mjs';

const url = process.argv[2] ?? URLS.web;
const kind = process.argv[3] ?? 'phone';
const out = join(PATHS.out, 'smoke');
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext(
  kind === 'phone'
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'uz-UZ', timezoneId: 'Asia/Tashkent' }
    : { viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1, locale: 'uz-UZ', timezoneId: 'Asia/Tashkent' },
);
const blocked = new Set();
await context.route('**/*', (route) => {
  const u = route.request().url();
  if (isAllowedUrl(u)) return route.continue();
  blocked.add(new URL(u).host);
  return route.abort();
});
const page = await context.newPage();
page.on('console', (m) => {
  if (m.type() === 'error') console.log('[console]', m.text().slice(0, 200));
});
const t0 = Date.now();
await page.goto(url, { waitUntil: 'load' });
await page.waitForSelector('flutter-view, flt-glass-pane', { timeout: 60_000 }).catch(() => null);
await page.waitForTimeout(4000);
console.log(`yuklandi: ${Date.now() - t0} ms`);
await page.evaluate(() => document.querySelector('flt-semantics-placeholder')?.click());
await page.waitForTimeout(1500);
await page.screenshot({ path: join(out, `${kind}-1.png`) });
const nodes = await page.evaluate(() =>
  [...document.querySelectorAll('flt-semantics, [role], input, textarea')]
    .map((el) => {
      const r = el.getBoundingClientRect();
      const label = el.getAttribute('aria-label') ?? el.textContent?.trim() ?? '';
      return { tag: el.tagName.toLowerCase(), role: el.getAttribute('role') ?? '', label: label.slice(0, 60), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    })
    .filter((n) => n.w > 0 && n.h > 0 && (n.label || n.role || n.tag === 'input')),
);
for (const n of nodes.slice(0, 60)) console.log(`${n.tag} ${n.role} "${n.label}" @${n.x},${n.y} ${n.w}x${n.h}`);
if (blocked.size) console.log('bloklangan:', [...blocked].join(', '));
await browser.close();
