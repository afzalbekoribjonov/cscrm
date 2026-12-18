// "Namuna Gilam" tarixiga kassa va chiqimlarni qo'shadi (ilova orqali,
// biznes egasi nomidan): Sardor qo'lidagi pul kecha kassaga qabul
// qilingan, o'tgan kunlarda turli turkumdagi chiqimlar.
//
//   node tools/seed-extras.mjs        ("history" → "history2")
//   node tools/seed-history.mjs --today-only --from=history2   (bugungi holat → "demo")
//
// Har bir amal BUGUN bajariladi, keyin uning yozuvlari (chiqim va kassa
// harakati) kerakli kunga suriladi — xuddi seed-history'dagidek.

import { URLS } from '../lib/config.mjs';
import * as flows from '../lib/flows.mjs';
import { openStage } from '../lib/stage.mjs';
import { readState, rebaseData, restoreSnapshot, rtdb, saveSnapshot } from '../lib/studio.mjs';

const { tenantId } = readState();
const T = `tenants/${tenantId}`;
const log = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);

// Kun oldin, turkum (yorliq boshi), summa, nima uchun.
const EXPENSES = [
  [12, 'Kimyoviy vositalar', '450000', 'Gilam shampuni, 20 litr'],
  [11, 'Ijara', '1500000', 'Sex ijarasi, dekabr'],
  [10, 'Yoqilg', '180000', 'Damas uchun benzin'],
  [8, 'Kommunal', '320000', 'Elektr energiya'],
  [7, 'Oziq-ovqat', '95000', 'Jamoa uchun tushlik'],
  [6, 'Yoqilg', '150000', 'Damas uchun benzin'],
  [4, 'Ta’mirlash', '250000', 'Nasos ta\'miri'],
  [3, 'Kimyoviy vositalar', '380000', 'Dog\' ketkazuvchi vosita'],
  [2, 'Yoqilg', '160000', 'Damas uchun benzin'],
  [1, 'Reklama', '200000', 'Instagram reklamasi'],
];

async function keysOf(node) {
  return new Set(Object.keys((await rtdb(`${T}/${node}`)) ?? {}));
}

/** Yangi paydo bo'lgan yozuvlarni `daysAgo` kun oldinga suradi. */
async function shiftNew(node, before, daysAgo) {
  const all = (await rtdb(`${T}/${node}`)) ?? {};
  const fresh = Object.keys(all).filter((k) => !before.has(k));
  for (const k of fresh) {
    await rtdb(`${T}/${node}/${k}`, { method: 'PUT', body: rebaseData(all[k], -daysAgo) });
  }
  return fresh.length;
}

async function untilNew(node, before, timeout = 15_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const now = await keysOf(node);
    if ([...now].some((k) => !before.has(k))) return;
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`${node}: yangi yozuv paydo bo'lmadi`);
}

await restoreSnapshot('history', { rebase: false });
const stage = await openStage({ device: 'phone' });
stage.fast = true;
await stage.page.goto(URLS.web);
await stage.flutterReady();
await flows.loginOwner(stage);
log('kirdi: egasi');

// --- Kassa: Sardor qo'lidagi pul kecha kassaga qabul qilingan ---
await stage.click('Boshqaruv paneli');
await stage.click({ text: 'Kassa' }, { exact: 'prefix', scroll: true });
await stage.box({ text: 'Kassadagi pul' }, { exact: 'prefix', timeout: 10_000 });
{
  const before = await keysOf('cash_moves');
  await stage.click({ text: 'Kassaga qabul qilish', role: 'button' }, { scroll: true });
  await stage.click({ text: 'Qabul qilish', role: 'button' });
  await untilNew('cash_moves', before);
  await stage.wait(800);
  log(`kassaga qabul: ${await shiftNew('cash_moves', before, 1)} ta harakat → kecha`);
}
await flows.back(stage);

// --- Chiqimlar ---
await stage.click({ text: 'Chiqimlar' }, { exact: 'prefix', scroll: true });
await stage.box({ text: 'Chiqim qo‘shish', role: 'button' }, { timeout: 10_000 });
for (const [daysAgo, category, amount, title] of EXPENSES) {
  const beforeExp = await keysOf('expenses');
  const beforeCash = await keysOf('cash_moves');
  await stage.click({ text: 'Chiqim qo‘shish', role: 'button' });
  await stage.box({ text: 'Yangi chiqim' }, { exact: 'prefix', timeout: 10_000 });
  await stage.click({ text: category, role: 'button' }, { exact: 'prefix' });
  await stage.type({ label: 'Summa' }, amount);
  await stage.type({ label: 'Nima uchun (ixtiyoriy)' }, title);
  await stage.click({ text: 'Saqlash', role: 'button' }, { scroll: true });
  await untilNew('expenses', beforeExp);
  await stage.wait(800);
  const e = await shiftNew('expenses', beforeExp, daysAgo);
  const c = await shiftNew('cash_moves', beforeCash, daysAgo);
  log(`chiqim: ${title} — ${daysAgo} kun oldin (${e} chiqim, ${c} harakat)`);
}
await flows.back(stage);

// --- Maosh: avanslar (kassadan, naqd) ---
const ADVANCES = [
  [7, 'S Sardor', '500000'],
  [5, 'J Jasur', '300000'],
  [5, 'M Malika', '200000'],
];
await stage.click({ text: 'Maosh' }, { exact: 'prefix', scroll: true, index: 0 });
await stage.box({ text: 'Bo‘limlar va xodimlar' }, { exact: 'prefix', scroll: true, timeout: 10_000 });
for (const [daysAgo, who, amount] of ADVANCES) {
  const beforePay = await keysOf('payroll_payments');
  const beforeCash = await keysOf('cash_moves');
  // "Bugun ishladi" ro'yxatida ham shu ism bor — bo'limlar ro'yxatidagi qator ("Ishbayi"/"Qat'iy" bilan).
  await stage.click({ text: `${who} ` }, { exact: 'prefix', scroll: true, index: -1 });
  await stage.box({ text: 'Oyni yopish', role: 'button' }, { scroll: true, timeout: 10_000 });
  await stage.click({ text: 'Avans' }, { scroll: true });
  await stage.box({ text: 'Avans berish' }, { exact: 'prefix', timeout: 10_000 });
  await stage.type({ label: 'Summa' }, amount, { exact: 'prefix' });
  await stage.click({ text: 'Saqlash', role: 'button' });
  await untilNew('payroll_payments', beforePay);
  await stage.wait(800);
  const p = await shiftNew('payroll_payments', beforePay, daysAgo);
  const c = await shiftNew('cash_moves', beforeCash, daysAgo);
  log(`avans: ${who} ${amount} — ${daysAgo} kun oldin (${p} to'lov, ${c} harakat)`);
  await flows.back(stage);
}

await stage.close();
await saveSnapshot('history2');
log('snapshot: history2 — tayyor');
process.exit(0);
