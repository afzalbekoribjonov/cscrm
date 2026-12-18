// "Namuna Gilam" uchun 2 haftalik ish tarixi va bugungi jonli holat.
//
//   node tools/seed-history.mjs [kunlar=13] [--today-only [--from=history2]]
//
// Buyurtmalar ILOVANING O'ZI orqali o'tkaziladi — har bir bosqichni tegishli
// xodim bajaradi (Dilnoza qabul qiladi, Sardor olib keladi va topshiradi,
// Jasur o'lchaydi va yuvadi, Malika qadoqlaydi). Shunda kassa, maosh va
// hisobotlar ilovadagidek aniq hisoblanadi. O'tgan kunlar uchun tayyor
// bo'lgan partiya keyin o'sha kunga "suriladi" (vaqt belgilari va kun
// kalitlari almashtiriladi).
//
// Boshlanish holati: `node tools/seed.mjs` (snapshot "base").

import { EMPLOYEES, PRODUCTS } from '../lib/demo.mjs';
import * as flows from '../lib/flows.mjs';
import { URLS } from '../lib/config.mjs';
import { launchBrowser, openStage } from '../lib/stage.mjs';
import { idTokenWithPassword, readState, restoreSnapshot, rtdb, saveSnapshot } from '../lib/studio.mjs';
import { BUSINESS } from '../lib/demo.mjs';

const args = process.argv.slice(2);
const DAYS = Number(args.find((a) => /^\d+$/.test(a)) ?? 13);
const TODAY_ONLY = args.includes('--today-only');
const DAY = 24 * 60 * 60 * 1000;

const { tenantId } = readState();
const T = `tenants/${tenantId}`;
const log = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);

// --- Tasodif (takrorlanadigan) ---
let seed = 20261217;
function rnd() {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
const between = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const half = (a, b) => (between(a * 2, b * 2) / 2).toString();

// --- Mijozlar ---
const NAMES = [
  'Aziza opa', 'Rustam aka', 'Nodira', 'Bahodir', 'Gulnora', 'Shoxrux', 'Madina', 'Otabek',
  'Dildora', 'Sherzod aka', 'Kamola', 'Jamshid', 'Feruza opa', 'Ulug‘bek', 'Zarina', 'Akmal aka',
  'Mohira', 'Sanjar', 'Lola opa', 'Botir aka', 'Nigora', 'Farrux', 'Saida opa', 'Javlon',
];
const STREETS = [
  'Chilonzor 9-kvartal', 'Yunusobod 4-mavze', 'Sergeli, Yangi hayot', "Mirzo Ulug'bek, Buyuk Ipak Yo'li",
  'Olmazor, Qorasaroy', 'Yashnobod, Mahtumquli', 'Chilonzor 19-kvartal', 'Yakkasaroy, Shota Rustaveli',
  'Uchtepa, Lutfiy', 'Shayxontohur, Zarqaynar', 'Bektemir, Husayn Boyqaro', 'Mirobod, Nukus',
];
function customer(i) {
  const name = NAMES[i % NAMES.length];
  const phone = `+99893555${String(101 + (i % NAMES.length)).padStart(4, '0')}`;
  const address = `${pick(STREETS)}, ${between(1, 60)}-uy`;
  return { name, phone, address };
}

/** Buyurtmadagi xizmatlar va o'lchamlari. */
function randomItems() {
  const items = [];
  const carpets = between(1, 4);
  items.push({
    name: rnd() < 0.85 ? 'Gilam yuvish' : 'Ipak gilam yuvish',
    count: carpets,
    measures: Array.from({ length: carpets }, () => ({ w: half(1, 3), l: half(2, 4) })),
  });
  if (rnd() < 0.3) {
    const n = between(1, 2);
    items.push({ name: 'Adyol yuvish', count: n, measures: Array.from({ length: n }, () => ({ size: pick(['Kichik', 'Katta']) })) });
  }
  if (rnd() < 0.15) items.push({ name: 'Parda yuvish', count: 1, measures: [{ len: half(2, 6) }] });
  if (rnd() < 0.12) items.push({ name: 'Kiyim yuvish', count: 1, measures: [{ kg: String(between(2, 8)) }] });
  // Bir xil nomli xizmat ikki marta bo'lmasin (Gilam + Ipak gilam alohida).
  return items;
}

// --- Vaqtni surish ---
const dayKey = (ms) => {
  const d = new Date(ms + 5 * 60 * 60 * 1000); // Toshkent vaqti
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
};

function shifted(value, delta, fromKey, toKey) {
  if (typeof value === 'number') return value > 1.7e12 && value < 1.95e12 ? value - delta : value;
  if (typeof value === 'string') return value === fromKey ? toKey : value;
  if (Array.isArray(value)) return value.map((v) => shifted(v, delta, fromKey, toKey));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k === fromKey ? toKey : k] = shifted(v, delta, fromKey, toKey);
    return out;
  }
  return value;
}

/** Bugun yaratilgan partiyani `daysAgo` kun oldinga suradi. */
async function shiftBatch(orderIds, batchStart, daysAgo) {
  const delta = daysAgo * DAY;
  const fromKey = dayKey(Date.now());
  const toKey = dayKey(Date.now() - delta);
  const ids = new Set(orderIds);
  for (const id of orderIds) {
    const o = await rtdb(`${T}/orders/${id}`);
    await rtdb(`${T}/orders/${id}`, { method: 'PUT', body: shifted(o, delta, fromKey, toKey) });
  }
  for (const node of ['order_history', 'cash_moves', 'alerts', 'warnings', 'expenses']) {
    const all = (await rtdb(`${T}/${node}`)) ?? {};
    const patch = {};
    const walk = (obj, path) => {
      for (const [k, v] of Object.entries(obj)) {
        if (!v || typeof v !== 'object') continue;
        const mine = ids.has(v.orderId) || (typeof v.at === 'number' && v.at >= batchStart) || (typeof v.createdAt === 'number' && v.createdAt >= batchStart);
        if (mine && ('at' in v || 'createdAt' in v || 'orderId' in v)) patch[`${path}${k}`] = shifted(v, delta, fromKey, toKey);
        else if (!('at' in v) && !('orderId' in v)) walk(v, `${path}${k}/`);
      }
    };
    walk(all, '');
    if (Object.keys(patch).length) await rtdb(`${T}/${node}`, { method: 'PATCH', body: patch });
  }
  const today = await rtdb(`${T}/work_days/${fromKey}`);
  if (today) {
    await rtdb(`${T}/work_days/${toKey}`, { method: 'PUT', body: shifted(today, delta, fromKey, toKey) });
    await rtdb(`${T}/work_days/${fromKey}`, { method: 'DELETE' });
  }
}

// --- Maosh stavkalari (ishbayi) ---
async function writePayrollRates() {
  const owner = await idTokenWithPassword(`${BUSINESS.login}@cscrm.local`, BUSINESS.password);
  const products = (await rtdb(`${T}/products`)) ?? {};
  const byName = Object.fromEntries(Object.entries(products).map(([id, p]) => [p.name, id]));
  const rates = {
    'Gilam yuvish': { wash: 1500, pack: 500 },
    'Ipak gilam yuvish': { wash: 2500, pack: 800 },
    'Adyol yuvish': { washSmall: 5000, washLarge: 8000, packSmall: 1500, packLarge: 2000 },
    'Parda yuvish': { wash: 2000, pack: 500 },
    'Kiyim yuvish': { wash: 3000, pack: 1000 },
  };
  const body = { products: {}, courierPct: 5, pickupPct: 3, dispatcherMode: 'fixed', dispatcherValue: 2000, updatedAt: Date.now() };
  for (const [name, r] of Object.entries(rates)) if (byName[name]) body.products[byName[name]] = r;
  await rtdb(`${T}/payroll_rates`, { method: 'PUT', token: owner, body });
  log('maosh stavkalari yozildi');
}

// --- Asosiy oqim ---
async function nextOrderId() {
  return ((await rtdb(`${T}/counters/orderId`)) ?? 0) + 1;
}

/** Bosqich: amalni bajaradi va natijani bazadan tekshiradi; bo'lmasa ilovani qayta ochib, yana uradi. */
async function step(label, stage, action, check) {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const t0 = Date.now();
    try {
      await action();
    } catch (e) {
      log(`  ! ${label}: ${e.message.slice(0, 160)}`);
    }
    if (await check()) {
      if (Date.now() - t0 > 25_000) log(`  (${label}: ${Math.round((Date.now() - t0) / 1000)} s)`);
      return;
    }
    log(`  ↻ ${label} — qayta (${attempt})`);
    await flows.reopen(stage, URLS.web);
  }
  throw new Error(`Bosqich bajarilmadi: ${label}`);
}

const orderOf = (id) => rtdb(`${T}/orders/${id}`);
const itemsOf = (o) => (o?.items ?? []).filter(Boolean);

/**
 * Shu raqamdan keyin yaratilgan, telefoni mos buyurtma (eng kichik raqamli).
 * Ilova raqamni ba'zan o'tkazib yuboradi (№51 o'rniga №52) — shuning uchun
 * buyurtma oldindan hisoblangan raqam bilan emas, telefon bilan topiladi.
 */
async function createdAfter(lastId, phone) {
  const digits = (v) => String(v ?? '').replace(/\D/g, '');
  const want = digits(phone);
  const all = (await rtdb(`${T}/orders`)) ?? {};
  const ids = Object.keys(all).map(Number).filter((id) => id > lastId && all[id]).sort((a, b) => a - b);
  return ids.find((id) => {
    const got = digits(all[id].customerPhone ?? all[id].phone);
    return got && (got.endsWith(want) || want.endsWith(got));
  }) ?? null;
}

async function runBatch(roles, specs) {
  const orders = [];
  for (const spec of specs) {
    const lastId = (await rtdb(`${T}/counters/orderId`)) ?? 0;
    let id = null;
    await step(`${spec.name} yaratish`, roles.dilnoza, () => flows.createOrder(roles.dilnoza, spec), async () => {
      // Saqlash bazaga bir zumda yetmasligi mumkin — biroz kutamiz (aks holda ikki marta yaratiladi).
      for (let i = 0; i < 10 && id == null; i += 1) {
        id = await createdAfter(lastId, spec.phone);
        if (id == null) await new Promise((r) => setTimeout(r, 500));
      }
      return id != null;
    });
    orders.push({ ...spec, id });
    log(`  №${id} ${spec.name} — yaratildi`);
  }
  const want = (o) => o.final ?? 'delivered';
  const stageOrder = ['created', 'received', 'measured', 'washing', 'packing', 'ready', 'delivered'];
  const reach = (o, s) => stageOrder.indexOf(want(o)) >= stageOrder.indexOf(s);

  for (const o of orders) {
    if (!o.pickup || !reach(o, 'received')) continue;
    await step(`№${o.id} qabul`, roles.sardor, () => flows.receivePickup(roles.sardor, o), async () => (await orderOf(o.id))?.status !== 'olib_kelish');
  }
  for (const o of orders) {
    if (!reach(o, 'measured')) continue;
    const w = want(o);
    const stopAt = w === 'measured' ? 'measured' : w === 'washing' ? 'washing' : undefined;
    const target = stopAt === 'washing' ? ['yuvilmoqda'] : stopAt === 'measured' ? ['navbatda'] : ['qadoqlashda', 'tayyor'];
    await step(`№${o.id} yuvish`, roles.jasur, () => flows.washOrder(roles.jasur, o, { stopAt }), async () => {
      const items = itemsOf(await orderOf(o.id));
      return items.length > 0 && items.every((i) => target.includes(i.status) && (i.quantity ?? 0) > 0);
    });
  }
  for (const o of orders) {
    if (!reach(o, 'ready')) continue;
    await step(`№${o.id} qadoqlash`, roles.malika, () => flows.packOrder(roles.malika, o), async () => itemsOf(await orderOf(o.id)).every((i) => i.status === 'tayyor'));
  }
  for (const o of orders) {
    if (!reach(o, 'delivered')) continue;
    const total = (await orderOf(o.id))?.totalPrice ?? 0;
    const method = rnd() < 0.3 ? 'Karta' : 'Naqd pul';
    await step(`№${o.id} topshirish`, roles.sardor, () => flows.deliverOrder(roles.sardor, o, { method, amount: total }), async () => (await orderOf(o.id))?.status === 'yetgazildi');
  }
  return orders.map((o) => o.id);
}

// Toza boshlanish: faqat biznes, xizmatlar va xodimlar (yoki tayyor tarix).
// --today-only: bugungi holat shu snapshot ustiga quriladi (seed-extras → "history2").
const FROM = args.find((a) => a.startsWith('--from='))?.slice(7) ?? 'history';
if (!TODAY_ONLY) await restoreSnapshot('base');
else await restoreSnapshot(FROM, { rebase: false });

const browser = await launchBrowser('phone');
const roles = {};
for (const key of ['dilnoza', 'sardor', 'jasur', 'malika']) {
  const st = await openStage({ device: 'phone', browser });
  st.fast = true;
  await st.page.goto(URLS.web);
  await st.flutterReady();
  await flows.loginEmployee(st, key);
  roles[key] = st;
  log(`kirdi: ${key}`);
}

// Bugungi qism alohida yurganda mijozlar ro'yxati tarixdan keyingi joydan davom etadi.
let customerIndex = TODAY_ONLY ? ((await rtdb(`${T}/counters/orderId`)) ?? 0) : 0;
if (!TODAY_ONLY) {
  await writePayrollRates();
  for (let daysAgo = DAYS; daysAgo >= 1; daysAgo -= 1) {
    const n = between(2, 5);
    const specs = Array.from({ length: n }, () => ({ ...customer(customerIndex++), pickup: rnd() < 0.6, items: randomItems() }));
    const batchStart = Date.now();
    log(`${daysAgo} kun oldin: ${n} ta buyurtma`);
    const ids = await runBatch(roles, specs);
    await shiftBatch(ids, batchStart, daysAgo);
    log(`  surildi → ${dayKey(Date.now() - daysAgo * DAY)}`);
  }
  await saveSnapshot('history');
  log('snapshot: history');
}

// Bugun: har bosqichda bir nechta buyurtma.
const plan = [
  'created', 'created',
  'received', 'received',
  'washing', 'washing',
  'packing', 'packing',
  'ready', 'ready',
  'delivered', 'delivered', 'delivered',
];
const specs = plan.map((s) => ({ ...customer(customerIndex++), pickup: s === 'created' ? true : rnd() < 0.6, items: randomItems(), final: s }));
log(`bugun: ${plan.length} ta buyurtma`);
await runBatch(roles, specs);
await saveSnapshot('demo');
log('snapshot: demo — tayyor');

for (const st of Object.values(roles)) await st.close();
await browser.close();
