import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { readWav, silences } from '../lib/wav.mjs';
import { CONTACT, LINES } from './script.mjs';
import { VOICE_DIR } from './voice.mjs';

/**
 * Reklama vaqt jadvali — ovoz fayllaridan.
 *
 * Jumlalar ketma-ket, orasida qisqa pauza bilan joylanadi. Yozuv
 * bo'laklarining vaqti: bo'g'inlar soniga mutanosib taxmin, keyin jumla
 * ichidagi eng yaqin pauzaga "yopishtiriladi" — yozuv so'z bilan birga chiqadi.
 */

const GAP = {
  turn: 0.05, // c2 dan keyin
  reveal: 0.32,
  journey: 0.28,
  status: 0.2,
  call: 0.3,
  pay: 0.32,
  unlimited: 0.3,
  price: 0.55,
  outro: 0.6,
};
const TAIL = 2.3; // yakuniy kadr: raqamni o'qib olishga vaqt, akkord tabiiy so'nadi

const vowels = (s) => (s.match(/[aeiouAEIOU]/g) ?? []).length;
const weight = (s) => vowels(s) + 1.2 * (s.match(/[,;:—–]/g) ?? []).length + 0.6;
const plain = (s) => s.replace(/\*/g, '');

function analyse(file) {
  const { sampleRate, samples } = readWav(file);
  const total = samples.length / sampleRate;
  const q = silences(samples, sampleRate, { minDur: 0.06, db: -36 });
  const s0 = q.length && q[0].start < 0.03 ? q[0].end : 0;
  const last = q[q.length - 1];
  const s1 = last && last.end > total - 0.03 ? last.start : total;
  const inner = q.filter((x) => x.start > s0 + 0.08 && x.end < s1 - 0.08);
  // "Chuqur" qismi: 10 ms bo'laklardan nechtasi -50 dB dan past. Haqiqiy pauza
  // bir necha bo'lak davom etadi, undosh (masalan, «to'rt»dagi «t») oldidagi
  // qisqa uzilish esa bitta — so'z chegarasi uchun birinchisi afzal.
  const win = Math.round(sampleRate * 0.01);
  for (const p of inner) {
    let deep = 0;
    for (let a = Math.floor(p.start * sampleRate); a + win <= p.end * sampleRate; a += win) {
      let s = 0;
      for (let i = a; i < a + win; i += 1) s += samples[i] * samples[i];
      if (10 * Math.log10(s / win / (32768 * 32768) + 1e-12) < -50) deep += 0.01;
    }
    p.deep = deep;
  }
  return { total, s0, s1, inner };
}

/**
 * Nutq boshlanishlari: 20 ms qadamda jimlikdan (< -40 dB) ovozga (> -26 dB)
 * keskin o'tish joylari. Qisqa uzilishdan keyingi so'z boshini topish uchun.
 */
export function onsets(file) {
  const { sampleRate, samples } = readWav(file);
  const win = Math.round(sampleRate * 0.02);
  const db = [];
  for (let a = 0; a + win <= samples.length; a += win) {
    let s = 0;
    for (let i = a; i < a + win; i += 1) s += samples[i] * samples[i];
    db.push(10 * Math.log10(s / win / (32768 * 32768) + 1e-12));
  }
  const out = [];
  for (let i = 1; i < db.length - 1; i += 1) {
    if (db[i - 1] < -40 && (db[i] > -26 || db[i + 1] > -26)) out.push((i + (db[i] > -26 ? 0 : 1)) * 0.02);
  }
  return out;
}

const nearest = (list, x, maxD) => {
  let best = null;
  for (const v of list) if (Math.abs(v - x) <= maxD && (best === null || Math.abs(v - x) < Math.abs(best - x))) best = v;
  return best;
};

/** Bo'laklar boshlanish vaqti (jumla boshidan, soniya). */
export function chunkOffsets(file, spoken) {
  const { s0, s1, inner } = analyse(file);
  const w = spoken.map(weight);
  const W = w.reduce((a, b) => a + b, 0);
  const out = [s0];
  let acc = 0;
  for (let i = 1; i < spoken.length; i += 1) {
    acc += w[i - 1];
    const est = s0 + ((s1 - s0) * acc) / W;
    let best = null;
    for (const p of inner) {
      const mid = (p.start + p.end) / 2;
      const d = Math.abs(mid - est);
      if (d >= 0.45) continue;
      // Yaqinroq va chuqurroq (uzoq jim) pauza — yaxshiroq.
      const score = d - 4 * p.deep;
      if (score < 0.1 && (!best || score < best.score)) best = { score, at: p.end - 0.02 };
    }
    out.push(Math.max(out[out.length - 1] + 0.25, best ? best.at : est));
  }
  return { offsets: out, speechStart: s0, speechEnd: s1 };
}

export function buildTimeline({ debug = false } = {}) {
  const voice = JSON.parse(readFileSync(join(VOICE_DIR, 'voice.json'), 'utf8'));
  const byId = Object.fromEntries(voice.narrator.map((n) => [n.id, n]));
  const cal = Object.fromEntries(voice.callers.map((c) => [c.id, c]));

  const c1a = analyse(cal.c1.file);
  const c2a = analyse(cal.c2.file);
  const c1 = { start: 0.4, file: cal.c1.file, duration: cal.c1.duration };
  // "Alo!" dan keyingi pauza — savol shu yerda boshlanadi.
  const c1Pause = c1a.inner.find((p) => p.end - p.start > 0.2);
  c1.q = c1.start + (c1Pause ? c1Pause.end : c1a.s0 + 0.9);
  c1.end = c1.start + c1a.s1;
  const c2 = { start: c1.end - 0.09 - c2a.s0, file: cal.c2.file, duration: cal.c2.duration };
  c2.speech = c2.start + c2a.s0;
  c2.end = c2.start + c2a.s1;

  const lines = {};
  let cursor = c2.start + cal.c2.duration;
  for (const l of LINES) {
    const v = byId[l.id];
    const start = cursor + GAP[l.id];
    const spoken = l.caption.map(([show, say]) => plain(say ?? show));
    const { offsets } = chunkOffsets(v.file, spoken);
    lines[l.id] = {
      start,
      end: start + v.duration,
      file: v.file,
      duration: v.duration,
      chunks: l.caption.map(([show], i) => ({ t: start + offsets[i], text: show })),
    };
    cursor = start + v.duration;
  }
  // «oson!» — «Endi hammasi»dan keyingi so'z boshi (pauza juda qisqa, shuning uchun alohida).
  const tv = byId.turn.file;
  const tOn = onsets(tv);
  const lastOn = tOn.filter((x) => x < byId.turn.duration - 0.25).pop();
  const marks = { oson: lines.turn.start + (lastOn ?? byId.turn.duration * 0.84) };
  const duration = lines.outro.end + TAIL;
  const slam = lines.price.chunks[2].t;
  return {
    fps: 30,
    duration,
    debug,
    callers: { c1, c2 },
    lines,
    drop: lines.reveal.start,
    slam,
    marks,
    captionLines: ['turn', 'journey', 'status', 'call', 'pay', 'unlimited'],
    noCaption: ['turn:1', 'pay:1', 'unlimited:2'],
    contact: CONTACT,
  };
}
