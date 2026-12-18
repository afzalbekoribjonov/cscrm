import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { HOST, PORTS, PROJECT_ID, STUDIO_SUPER_UID, URLS } from './config.mjs';
import { PATHS } from './env.mjs';

/**
 * Studiya muhitiga murojaat: emulyator (REST) va mahalliy backend.
 *
 * Bu fayldagi barcha manzillar 127.0.0.1 — jonli Firebase'ga yo'l yo'q.
 */

const NS = `${PROJECT_ID}-default-rtdb`;
const DB = `http://${HOST}:${PORTS.database}`;
const AUTH = `http://${HOST}:${PORTS.auth}`;

function assertLocal(url) {
  const u = new URL(url);
  if (u.hostname !== HOST && u.hostname !== 'localhost') throw new Error(`Faqat mahalliy manzil: ${url}`);
}

async function call(url, { method = 'GET', body, headers = {} } = {}) {
  assertLocal(url);
  const r = await fetch(url, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  if (!r.ok) throw new Error(`${method} ${url} → ${r.status}: ${typeof json === 'string' ? json : JSON.stringify(json)}`.slice(0, 600));
  return json;
}

// --- Realtime Database (emulyator) ---

/**
 * `token` berilmasa — emulyatorning admin huquqi ("owner"), qoidalar tekshirilmaydi.
 * `token` (ID token) berilsa — oddiy foydalanuvchi sifatida, qoidalar tekshiriladi.
 */
export function rtdb(path, { method = 'GET', body, token } = {}) {
  const clean = path.replace(/^\/+|\/+$/g, '');
  const auth = token ? `&auth=${encodeURIComponent(token)}` : '';
  return call(`${DB}/${clean}.json?ns=${NS}${auth}`, {
    method,
    body,
    headers: token ? {} : { authorization: 'Bearer owner' },
  });
}

export const SERVER_TIME = { '.sv': 'timestamp' };

// --- Auth (emulyator) ---

export async function resetAll() {
  await rtdb('', { method: 'PUT', body: {} });
  await call(`${AUTH}/emulator/v1/projects/${PROJECT_ID}/accounts`, { method: 'DELETE' });
}

function unsignedCustomToken(uid, claims = {}) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const aud = 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit';
  return `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ aud, iat: now, exp: now + 3600, iss: 'firebase-auth-emulator@example.com', sub: 'firebase-auth-emulator@example.com', uid, claims })}.`;
}

export async function idTokenFromCustom(customToken) {
  const r = await call(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=demo`, {
    method: 'POST',
    body: { token: customToken, returnSecureToken: true },
  });
  return r.idToken;
}

export async function idTokenWithPassword(email, password) {
  const r = await call(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=demo`, {
    method: 'POST',
    body: { email, password, returnSecureToken: true },
  });
  return r.idToken;
}

export function superAdminToken() {
  return idTokenFromCustom(unsignedCustomToken(STUDIO_SUPER_UID));
}

// --- Backend (mahalliy) ---

export function api(path, { method = 'GET', body, token } = {}) {
  return call(`${URLS.api}/api/v1${path}`, {
    method,
    body,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

// --- Holatni saqlash/tiklash (har bir video bir xil boshlanishi uchun) ---

const SNAP_DIR = join(PATHS.cache, 'snapshots');

export async function saveSnapshot(name) {
  mkdirSync(SNAP_DIR, { recursive: true });
  const data = await rtdb('');
  writeFileSync(join(SNAP_DIR, `${name}.json`), JSON.stringify(data));
  // Qaysi kunda olingani: tiklashda sanalar shu kundan joriy kunga suriladi.
  writeFileSync(join(SNAP_DIR, `${name}.meta.json`), JSON.stringify({ day: dayKey(Date.now()), savedAt: Date.now() }));
  await exportEmulators().catch((e) => console.log(`  (eksport bo'lmadi: ${e.message})`));
  return data;
}

/** Emulyatorlarning to'liq holati (akkauntlar ham) — qayta ishga tushganda shundan yuklanadi. */
export async function exportEmulators() {
  const path = join(PATHS.cache, 'firebase-export');
  const r = await fetch('http://127.0.0.1:4400/_admin/export', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path, initiatedBy: 'studio' }),
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

/**
 * Holatni tiklaydi. Snapshot boshqa kunda olingan bo'lsa, BARCHA sanalar
 * (vaqt belgilari, kun va oy kalitlari) shuncha kunga suriladi: "bugungi"
 * buyurtmalar ertaga yozilganda ham bugungi bo'lib ko'rinadi.
 *
 * Snapshot kunning oxirida (masalan, 22:49 da) olingan, hozir esa erta
 * tong bo'lsa, surilgan "bugungi" voqealar kelajakka tushib qoladi
 * ("Qabul qilindi: bugun, 22:34" — soat 08:40 da). Shuning uchun bugungi
 * vaqtlar kun boshidan HOZIRGACHA bo'lgan oraliqqa mutanosib siqiladi
 * (tartibi saqlanadi, kun kalitlari o'zgarmaydi).
 */
export async function restoreSnapshot(name, { rebase = true } = {}) {
  let data = JSON.parse(readFileSync(join(SNAP_DIR, `${name}.json`), 'utf8'));
  const metaFile = join(SNAP_DIR, `${name}.meta.json`);
  if (rebase && existsSync(metaFile)) {
    const { day, savedAt } = JSON.parse(readFileSync(metaFile, 'utf8'));
    const now = Date.now();
    const days = daysBetween(day, dayKey(now));
    if (days !== 0) {
      const savedTod = savedAt ? timeOfDay(savedAt) : 0;
      // Bir daqiqa zaxira: siqilgan voqealar tiklashdan oldin tugasin.
      const nowTod = Math.max(0, timeOfDay(now) - 60_000);
      const squeeze = savedTod > nowTod ? { dayStart: localDayStart(now), savedTod, nowTod } : null;
      data = rebaseData(data, days, squeeze);
    }
  }
  await rtdb('', { method: 'PUT', body: data });
}

// --- Sanalarni surish ---

const DAY_MS = 24 * 60 * 60 * 1000;

/** Toshkent vaqti bo'yicha kun kaliti: "20261217". */
export function dayKey(ms) {
  const d = new Date(ms + 5 * 60 * 60 * 1000);
  return `${d.getUTCFullYear()}${String(d.getUTCMonth() + 1).padStart(2, '0')}${String(d.getUTCDate()).padStart(2, '0')}`;
}

const TZ_MS = 5 * 60 * 60 * 1000;
/** Toshkent vaqti bo'yicha kun boshidan o'tgan millisoniyalar. */
const timeOfDay = (ms) => (((ms + TZ_MS) % DAY_MS) + DAY_MS) % DAY_MS;
/** Toshkent vaqti bo'yicha shu kunning boshi (epoch ms). */
const localDayStart = (ms) => ms - timeOfDay(ms);

const keyDate = (k) => Date.UTC(Number(k.slice(0, 4)), Number(k.slice(4, 6)) - 1, Number(k.slice(6, 8)));

export function daysBetween(fromKey, toKey) {
  return Math.round((keyDate(toKey) - keyDate(fromKey)) / DAY_MS);
}

/** "20261217" kabi haqiqiy sana bo'lsa — surilgan kalit, aks holda null (PIN va h.k. tegilmaydi). */
function shiftDayKey(k, days) {
  if (!/^20(2[5-9]|30)\d{4}$/.test(k)) return null;
  const y = Number(k.slice(0, 4));
  const m = Number(k.slice(4, 6));
  const d = Number(k.slice(6, 8));
  const t = Date.UTC(y, m - 1, d);
  const back = new Date(t);
  if (back.getUTCMonth() !== m - 1 || back.getUTCDate() !== d) return null;
  const n = new Date(t + days * DAY_MS);
  return `${n.getUTCFullYear()}${String(n.getUTCMonth() + 1).padStart(2, '0')}${String(n.getUTCDate()).padStart(2, '0')}`;
}

/**
 * Oy kaliti — ilovada ikki ko'rinishda: "202612" (work_months) va "2026-12"
 * (maosh to'lovlari). Oyning o'rtasi surilgan oyga o'tadi.
 */
function shiftMonthKey(k, days) {
  const m = /^(20(?:2[5-9]|30))(-?)(0[1-9]|1[0-2])$/.exec(k);
  if (!m) return null;
  const n = new Date(Date.UTC(Number(m[1]), Number(m[3]) - 1, 15) + days * DAY_MS);
  return `${n.getUTCFullYear()}${m[2]}${String(n.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function rebaseData(value, days, squeeze = null) {
  const delta = days * DAY_MS;
  const key = (k) => shiftDayKey(k, days) ?? shiftMonthKey(k, days) ?? k;
  const time = (t) => {
    const shifted = t + delta;
    if (!squeeze || shifted < squeeze.dayStart || shifted >= squeeze.dayStart + DAY_MS) return shifted;
    const { dayStart, savedTod, nowTod } = squeeze;
    const tod = shifted - dayStart;
    const mapped =
      tod <= savedTod
        ? (tod * nowTod) / savedTod
        : nowTod + ((tod - savedTod) * (DAY_MS - nowTod)) / (DAY_MS - savedTod);
    return dayStart + Math.round(mapped);
  };
  const walk = (v) => {
    if (typeof v === 'number') return v > 1.7e12 && v < 1.95e12 ? time(v) : v;
    if (typeof v === 'string') return key(v);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const out = {};
      for (const [k, x] of Object.entries(v)) out[key(k)] = walk(x);
      return out;
    }
    return v;
  };
  return walk(value);
}

export function readState() {
  try {
    return JSON.parse(readFileSync(join(PATHS.cache, 'studio-state.json'), 'utf8'));
  } catch {
    return {};
  }
}

export function writeState(patch) {
  const next = { ...readState(), ...patch };
  writeFileSync(join(PATHS.cache, 'studio-state.json'), JSON.stringify(next, null, 2));
  return next;
}
