import { readFileSync } from 'node:fs';

import { studioEnv } from './env.mjs';

/**
 * Ovoz sifati nazorati: yozilgan ovozni qayta MATNGA aylantirib, asl matn
 * bilan solishtiradi. Generativ TTS ba'zan so'zni tushirib qoldiradi,
 * takrorlaydi yoki boshqacha o'qiydi — bunday jumla videoga tushmasdan
 * oldin ushlanadi va qayta yoziladi.
 */

// Matnga aylantirish — alohida (kuniga 300 so'rovli) model; baholash — boshqa kvotadagi model.
const TRANSCRIBE_MODEL = 'gemini-transcribe-1';
const JUDGE_MODEL = 'gemini-3.5-flash';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastCall = 0;

async function ask(parts, { json = false, model = JUDGE_MODEL } = {}) {
  const key = studioEnv().GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY yo\'q');
  for (let attempt = 1; ; attempt += 1) {
    const wait = lastCall + 1500 - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [{ role: 'user', parts }],
          generationConfig: { temperature: 0, ...(json ? { responseMimeType: 'application/json' } : {}) },
        }),
      },
    ).catch(() => null);
    const body = r ? await r.json().catch(() => null) : null;
    const text = body?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim();
    if (r?.status === 200 && text) return text;
    const status = r?.status ?? 0;
    if (attempt >= 6 || (status && status < 500 && status !== 429)) {
      throw new Error(`QA: ${body?.error?.message?.slice(0, 200) ?? `HTTP ${status}`}`);
    }
    // Kvota haqidagi xabar (kalitsiz) — bepul tarif chegarasini bilish uchun.
    if (status === 429 && attempt === 1) console.error(`[qa] 429: ${body?.error?.message?.replace(/\s+/g, " ").slice(0, 700) ?? ''}`);
    await sleep(status === 429 ? 20_000 * attempt : 2_000 * 2 ** attempt);
  }
}

function audioPart(file) {
  return { inlineData: { mimeType: 'audio/wav', data: readFileSync(file).toString('base64') } };
}

/** O'zbekcha (lotin) ovozni so'zma-so'z matnga aylantiradi. */
export async function transcribe(file) {
  return ask(
    [
    audioPart(file),
    {
      text:
        'Transcribe this Uzbek speech (Latin script) exactly, word for word, as spoken. ' +
        'Do not correct, summarise or translate. Write numbers as words if they are spoken as words. ' +
        'Output only the transcript.',
    },
    ],
    { model: TRANSCRIBE_MODEL },
  );
}

/** Talaffuz bahosi — qo'shimcha ma'lumot (asosiy mezon — so'z xatosi). */
export async function judgePronunciation(file, script) {
  const raw = await ask(
    [
      audioPart(file),
      {
        text:
          'You are a strict native Uzbek speech coach. The audio is a narration of this Uzbek text:\n' +
          `"""${script}"""\n` +
          'Return JSON: {"naturalness": 1-10 (10 = indistinguishable from a native Tashkent speaker), ' +
          '"accent": short note on any foreign accent, "mispronounced": [words read wrongly], ' +
          '"pace": "slow|good|fast"}.',
      },
    ],
    { json: true },
  );
  try {
    return JSON.parse(raw);
  } catch {
    return { raw };
  }
}

/** Solishtirish uchun: kichik harf, tinish belgilarisiz, apostroflar bir xil. */
const BRAND = /\b(cscrm|si-?es-?si-?er-?em|seea crm|si es si er em|crm)\b/gi;

export function normalizeWords(text) {
  return text
    .replace(BRAND, ' ')
    .toLowerCase()
    .replace(/[ʻʼ‘’`´]/g, "'")
    .replace(/-/g, ' ')
    .replace(/[^\p{L}\p{N}' ]+/gu, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^'+|'+$/g, ''))
    .filter(Boolean);
}

/** So'z xatosi darajasi (WER) — Levenshtein so'zlar bo'yicha. */
export function wordErrorRate(reference, hypothesis) {
  const a = normalizeWords(reference);
  const b = normalizeWords(hypothesis);
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j += 1) d[0][j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    for (let j = 1; j <= b.length; j += 1) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return a.length ? d[a.length][b.length] / a.length : 0;
}

/** Bitta so'rovda: matnga aylantirish + talaffuz bahosi (kvotani tejash uchun). */
export async function review(file, script) {
  const raw = await ask(
    [
      audioPart(file),
      {
        text:
          'You are a strict native Uzbek speech coach and transcriber. ' +
          'First transcribe the audio exactly, word for word, in Uzbek Latin script, without correcting anything. ' +
          'Then compare it with the intended text:\n' +
          `"""${script}"""\n` +
          'Return JSON: {"transcript": string, "naturalness": 1-10 (10 = indistinguishable from a native Tashkent speaker), ' +
          '"accent": short note on any foreign accent or robotic quality, "mispronounced": [words read wrongly or unclearly], ' +
          '"pace": "slow|good|fast"}.',
      },
    ],
    { json: true },
  );
  try {
    return JSON.parse(raw);
  } catch {
    return { raw };
  }
}
