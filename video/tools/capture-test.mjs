// Ekran yozish sinovi: CDP screencast qancha kadr/soniya va qanday o'lchamda beradi.
//   node tools/capture-test.mjs phone|desktop
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { chromium } from 'playwright-core';

import { URLS } from '../lib/config.mjs';
import { PATHS } from '../lib/env.mjs';

const kind = process.argv[2] ?? 'phone';
const dpr = Number(process.argv[3] ?? (kind === 'phone' ? 2.5 : 1.5));
const dir = join(PATHS.cache, 'capture-test');
rmSync(dir, { recursive: true, force: true });
mkdirSync(dir, { recursive: true });

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext(
  kind === 'phone'
    ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: dpr, isMobile: true, hasTouch: true }
    : { viewport: { width: 1440, height: 810 }, deviceScaleFactor: dpr },
);
const page = await context.newPage();
await page.goto(kind === 'phone' ? URLS.web : `${URLS.admin}/kabinet`);
await page.waitForTimeout(kind === 'phone' ? 6000 : 3000);

const cdp = await context.newCDPSession(page);
const frames = [];
let bytes = 0;
cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
  const buf = Buffer.from(data, 'base64');
  bytes += buf.length;
  const file = join(dir, `${String(frames.length).padStart(5, '0')}.jpg`);
  writeFileSync(file, buf);
  frames.push({ t: metadata.timestamp, w: metadata.deviceWidth, h: metadata.deviceHeight });
  await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
});
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 90, everyNthFrame: 1, maxWidth: 4000, maxHeight: 4000 });
const t0 = Date.now();
// Harakat: Flutter'da tugma bosish va yozish; kabinetda sichqoncha va skroll.
if (kind === 'phone') {
  await page.mouse.click(270, 304); // "Boshqaruvchi"
  await page.waitForTimeout(800);
  await page.mouse.click(195, 378);
  await page.keyboard.type('namuna', { delay: 90 });
  await page.waitForTimeout(600);
  await page.mouse.click(105, 304); // "Xodim"
  await page.waitForTimeout(1200);
} else {
  for (let i = 0; i < 20; i += 1) {
    await page.mouse.move(200 + i * 40, 200 + i * 15);
    await page.waitForTimeout(40);
  }
  await page.mouse.wheel(0, 400);
  await page.waitForTimeout(1500);
}
await page.waitForTimeout(500);
await cdp.send('Page.stopScreencast');
const secs = (Date.now() - t0) / 1000;
await browser.close();

const sizes = new Set(frames.map((f) => `${f.w}x${f.h}`));
const gaps = frames.slice(1).map((f, i) => f.t - frames[i].t);
const img = await import('node:fs').then((fs) => fs.readFileSync(join(dir, '00003.jpg')));
// JPEG o'lchami (SOF0) — haqiqiy piksellar.
let w = 0;
let h = 0;
for (let i = 0; i < img.length - 9; i += 1) {
  if (img[i] === 0xff && (img[i + 1] === 0xc0 || img[i + 1] === 0xc2)) {
    h = img.readUInt16BE(i + 5);
    w = img.readUInt16BE(i + 7);
    break;
  }
}
console.log(`${kind} dpr=${dpr}: ${frames.length} kadr ${secs.toFixed(1)} s ichida (o'rtacha ${(frames.length / secs).toFixed(1)} fps), JPEG ${w}x${h}, jami ${(bytes / 1e6).toFixed(1)} MB`);
console.log(`metadata o'lchami: ${[...sizes].join(', ')}; eng katta oraliq ${Math.max(...gaps).toFixed(2)} s; median ${gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)]?.toFixed(3)} s`);
