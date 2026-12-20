import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { URLS } from '../lib/config.mjs';
import { PATHS } from '../lib/env.mjs';
import { loginEmployee, loginOwner, openSubTab, openTab } from '../lib/flows.mjs';
import { openStage } from '../lib/stage.mjs';
import { restoreSnapshot } from '../lib/studio.mjs';

/**
 * Reklama uchun ilova ekranlari (emulyatordagi «Namuna Gilam» ma'lumoti).
 *
 * Har bir qadam alohida: biri o'xshamasa qolganlari baribir suratga olinadi.
 *   node ad/capture.mjs [qadam ...]   — faqat shu qadamlar (bo'sh bo'lsa hammasi)
 */

export const SHOTS_DIR = join(PATHS.cache, 'ad', 'shots');
mkdirSync(SHOTS_DIR, { recursive: true });

const only = new Set(process.argv.slice(2).filter((a) => !a.startsWith('--')));
const want = (name) => only.size === 0 || only.has(name);
const log = (...a) => console.log('  [surat]', ...a);

async function shot(s, name, { settle = 900 } = {}) {
  await s.wait(settle);
  await s.page.screenshot({ path: join(SHOTS_DIR, `${name}.png`) });
  log(name);
}

async function step(name, fn) {
  try {
    await fn();
  } catch (e) {
    log(`${name}: XATO — ${String(e.message).split('\n')[0].slice(0, 160)}`);
  }
}

async function session(fn) {
  const s = await openStage({ device: 'phone' });
  try {
    await s.page.goto(URLS.web);
    await s.flutterReady();
    await fn(s);
  } finally {
    await s.close();
  }
}

if (!process.argv.includes('--no-restore')) await restoreSnapshot('demo');

// --- Biznes egasi ---
await session(async (s) => {
  await loginOwner(s);
  if (want('home')) await step('home', () => shot(s, 'home'));
  if (want('home2')) {
    await step('home2', async () => {
      await s.scroll(420);
      await shot(s, 'home2');
      await s.scroll(-420);
    });
  }
  for (const [name, tab] of [
    ['yangi', 'Yangi'],
    ['yuvish', 'Yuvish'],
    ['qadoqlash', 'Qadoqlash'],
    ['yetgazma', 'Yetgazma'],
  ]) {
    if (want(name)) await step(name, async () => {
      await openTab(s, tab);
      await shot(s, name);
    });
  }
  if (want('olib-kelish')) await step('olib-kelish', async () => {
    await openTab(s, 'Yetgazma');
    await openSubTab(s, 'Olib kelish');
    await shot(s, 'olib-kelish');
  });
  if (want('tayyor')) await step('tayyor', async () => {
    await openTab(s, 'Yetgazma');
    await openSubTab(s, 'Tayyor');
    await shot(s, 'tayyor', { settle: 1200 });
  });
  if (want('panel') || want('xodimlar') || want('maosh') || want('maosh2')) {
    await step('panel', async () => {
      await openTab(s, 'Asosiy');
      await s.click('Boshqaruv paneli');
      await s.wait(1600);
      if (want('panel')) await shot(s, 'panel');
    });
    if (want('xodimlar')) await step('xodimlar', async () => {
      await s.click({ text: 'Xodimlar' }, { exact: 'prefix', scroll: true });
      await s.box({ text: 'Xodim qo‘shish', role: 'button' }, { timeout: 10_000 });
      await shot(s, 'xodimlar', { settle: 1200 });
      await s.click('Orqaga Orqaga').catch(() => {});
      await s.wait(900);
    });
    if (want('maosh') || want('maosh2')) await step('maosh', async () => {
      await s.click({ text: 'Maosh' }, { exact: 'prefix', scroll: true, index: 0 });
      await s.wait(2500);
      await shot(s, 'maosh', { settle: 600 });
      await s.scroll(560);
      await shot(s, 'maosh2', { settle: 900 });
    });
  }
});

// --- Mijoz qo'ng'irog'i: buyurtmani qidirish va ochish ---
if (want('qidiruv') || want('buyurtma') || want('buyurtma2')) {
  await session(async (s) => {
    await loginOwner(s);
    await step('qidiruv', async () => {
      await openTab(s, 'Yangi');
      await s.click({ text: 'Mijoz telefoni' }, { exact: 'prefix' });
      await s.wait(600);
      await s.page.keyboard.type('0104', { delay: 140 });
      await shot(s, 'qidiruv', { settle: 1500 });
    });
    await step('buyurtma', async () => {
      await s.click({ text: '52 Bahodir' }, { exact: 'prefix' });
      await s.box({ text: 'Orqaga Orqaga' }, { timeout: 10_000 });
      await shot(s, 'buyurtma', { settle: 1400 });
      await s.scroll(520);
      await shot(s, 'buyurtma2', { settle: 900 });
    });
  });
}

// --- Xodimlar: «Faoliyatim» (ishbay hisob) ---
for (const key of ['jasur', 'sardor']) {
  const name = `faoliyatim-${key}`;
  if (!want(name) && !want(`${name}2`)) continue;
  await session(async (s) => {
    await loginEmployee(s, key);
    await step(name, async () => {
      await openTab(s, 'Faoliyatim').catch(() => {});
      await shot(s, name, { settle: 1500 });
    });
    await step(`${name}2`, async () => {
      await s.scroll(460);
      await shot(s, `${name}2`);
    });
  });
}
