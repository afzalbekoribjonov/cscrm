import { createHash } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { PATHS } from './env.mjs';
import { transcribe, wordErrorRate } from './qa.mjs';
import { spokenText, synthesize, wavDuration } from './tts.mjs';
import { readWav, silences, trimSilence, writeWav } from './wav.mjs';

/**
 * Video ovozi.
 *
 * Gemini bepul tarifida TTS so'rovlari kuniga juda kam (gemini-3.8-flash-tts
 * — 10 ta). Shuning uchun BUTUN video matni bitta so'rovda yoziladi (ohang
 * ham boshidan oxirigacha bir xil chiqadi), keyin pauzalar bo'yicha
 * jumlalarga bo'linadi. Edge (Microsoft) ovozida cheklov yo'q — har bir
 * jumla alohida yoziladi.
 *
 * Natija: sahnalar bo'yicha [[{ file, duration }]] — har bir jumla uchun.
 */

const SPLIT_DIR = join(PATHS.cache, 'tts', 'split');
const log = (...a) => console.log('  [ovoz]', ...a);

/** Ovoz sifati nazorati (gemini-transcribe-1): so'z xatosi chegarasi. */
const MAX_WER = 0.12;

export async function narrateScript(scenes, voice, { qa = true } = {}) {
  const beats = scenes.flatMap((sc) => sc.beats);
  const flat = voice.provider === 'gemini' ? await wholeTake(beats, voice, qa) : await perBeat(beats, voice);
  // Sahnalarga qaytarish.
  const out = [];
  let i = 0;
  for (const sc of scenes) {
    out.push(flat.slice(i, i + sc.beats.length));
    i += sc.beats.length;
  }
  return out;
}

async function perBeat(beats, voice) {
  const out = [];
  for (const b of beats) {
    const r = await synthesize({ ...voice, text: b.text, say: b.say });
    out.push({ file: r.file, duration: r.duration });
  }
  return out;
}

async function wholeTake(beats, voice, qa) {
  const texts = beats.map((b) => spokenText(b.say ?? b.text));
  const joined = texts.join('\n\n');
  let lastError = null;
  for (let take = 0; take < 2; take += 1) {
    const whole = await synthesize({ ...voice, text: joined, say: joined, take: take || undefined });
    log(`butun matn: ${whole.duration.toFixed(1)} s${whole.cached ? ' (keshdan)' : ''}`);
    const parts = splitTake(whole.file, texts, whole.id);
    if (!parts) {
      lastError = new Error("Ovozni jumlalarga bo'lib bo'lmadi");
      log(`jumlalarga bo'lib bo'lmadi (urinish ${take + 1})`);
      continue;
    }
    if (qa && !whole.cached) {
      const ok = await checkQuality(whole.file, texts.join(' '));
      if (!ok) {
        lastError = new Error('Ovoz sifati past');
        continue;
      }
    }
    return parts;
  }
  throw lastError;
}

async function checkQuality(file, text) {
  try {
    const hyp = await transcribe(file);
    const wer = wordErrorRate(text, hyp);
    log(`sifat: so'z xatosi ${(wer * 100).toFixed(1)}%`);
    if (wer > MAX_WER) {
      log(`  past — qayta yoziladi. Eshitildi: ${hyp.slice(0, 200)}`);
      return false;
    }
    return true;
  } catch (e) {
    // Tekshiruv ishlamasa (kvota) — ovozni qabul qilamiz, ishni to'xtatmaymiz.
    log(`sifat tekshiruvi o'tkazib yuborildi: ${e.message.slice(0, 120)}`);
    return true;
  }
}

/** Jumlaning "og'irligi" — talaffuz vaqtiga mutanosib (unlilar + tinish belgilari). */
function weightOf(text) {
  const vowels = (text.match(/[aeiouаеёиоуэюяўAEIOU]/giu) ?? []).length;
  const commas = (text.match(/[,;:—–-]/g) ?? []).length;
  return vowels + 1.6 * commas + 2.5;
}

/**
 * Butun yozuvni jumlalarga bo'lish (dinamik dasturlash): N-1 ta kesish
 * nuqtasi pauzalar orasidan tanlanadi — bo'laklar kutilgan uzunlikka yaqin
 * va kesishlar uzun pauzalarga to'g'ri kelsin. Ishonchsiz bo'lsa — null.
 */
export function splitTake(file, texts, id) {
  const { sampleRate, samples } = readWav(file);
  const total = samples.length / sampleRate;
  const quiet = silences(samples, sampleRate, { minDur: 0.14 });
  const speechStart = quiet.length && quiet[0].start < 0.05 ? quiet[0].end : 0;
  const speechEnd = quiet.length && quiet[quiet.length - 1].end >= total - 0.05 ? quiet[quiet.length - 1].start : total;
  const cands = quiet
    .filter((q) => q.start > speechStart + 0.2 && q.end < speechEnd - 0.2)
    .map((q) => ({ at: (q.start + q.end) / 2, len: q.end - q.start }));
  const N = texts.length;
  if (N === 1) return writeParts(samples, sampleRate, [speechStart, speechEnd], id);
  if (cands.length < N - 1) return null;

  const weights = texts.map(weightOf);
  const wsum = weights.reduce((a, b) => a + b, 0);
  // Jumlalar orasidagi pauzalar ham vaqt oladi — taxminan 0.6 s dan.
  const speech = speechEnd - speechStart - 0.6 * (N - 1);
  const expected = weights.map((w) => (Math.max(speech, 1) * w) / wsum);
  const LAMBDA = 2.2;
  const segCost = (i, a, b) => {
    const d = b - a;
    const e = expected[i];
    const r = (d - e) / e;
    return r * r;
  };
  const C = cands.length;
  // best[i][j]: i-chi kesish (0 dan) j-nomzodda bo'lgandagi eng kichik narx.
  const best = Array.from({ length: N - 1 }, () => new Float64Array(C).fill(Infinity));
  const from = Array.from({ length: N - 1 }, () => new Int32Array(C).fill(-1));
  for (let j = 0; j < C; j += 1) {
    best[0][j] = segCost(0, speechStart, cands[j].at) - LAMBDA * Math.min(cands[j].len, 1.2);
  }
  for (let i = 1; i < N - 1; i += 1) {
    for (let j = i; j < C; j += 1) {
      let b = Infinity;
      let arg = -1;
      for (let k = i - 1; k < j; k += 1) {
        if (best[i - 1][k] === Infinity) continue;
        const v = best[i - 1][k] + segCost(i, cands[k].at, cands[j].at);
        if (v < b) {
          b = v;
          arg = k;
        }
      }
      if (arg >= 0) {
        best[i][j] = b - LAMBDA * Math.min(cands[j].len, 1.2);
        from[i][j] = arg;
      }
    }
  }
  let end = -1;
  let endCost = Infinity;
  for (let j = N - 2; j < C; j += 1) {
    const v = best[N - 2][j] + segCost(N - 1, cands[j].at, speechEnd);
    if (v < endCost) {
      endCost = v;
      end = j;
    }
  }
  if (end < 0) return null;
  const cutIdx = [end];
  for (let i = N - 2; i > 0; i -= 1) cutIdx.unshift(from[i][cutIdx[0]]);
  const bounds = [speechStart, ...cutIdx.map((j) => cands[j].at), speechEnd];
  // Tekshiruv: har bir bo'lak kutilganidan keskin farq qilmasin va kesish
  // nuqtasi ma'qul pauzada bo'lsin.
  for (let i = 0; i < N; i += 1) {
    const d = bounds[i + 1] - bounds[i];
    if (d < expected[i] * 0.45 || d > expected[i] * 2.2) {
      log(`bo'lak ${i + 1}: ${d.toFixed(1)} s, kutilgan ${expected[i].toFixed(1)} s — ishonchsiz`);
      return null;
    }
  }
  const shortCuts = cutIdx.filter((j) => cands[j].len < 0.25).length;
  if (shortCuts > Math.max(1, (N - 1) * 0.15)) {
    log(`${shortCuts} ta kesish qisqa pauzada — ishonchsiz`);
    return null;
  }
  return writeParts(samples, sampleRate, bounds, id);
}

function writeParts(samples, sampleRate, bounds, id) {
  mkdirSync(SPLIT_DIR, { recursive: true });
  const out = [];
  for (let i = 0; i < bounds.length - 1; i += 1) {
    const part = join(SPLIT_DIR, `${id}-${bounds.length - 1}-${i}.wav`);
    if (!existsSync(part)) {
      const a = Math.round(bounds[i] * sampleRate);
      const b = Math.round(bounds[i + 1] * sampleRate);
      writeWav(part, trimSilence(samples.subarray(a, b), sampleRate), sampleRate);
    }
    out.push({ file: part, duration: wavDuration(part) });
  }
  return out;
}

export function hashOf(value) {
  return createHash('sha1').update(JSON.stringify(value)).digest('hex').slice(0, 12);
}
