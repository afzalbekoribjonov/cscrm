import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { PATHS, studioEnv } from './env.mjs';
import { OVOZ_RATE, ovozSynthesize } from './ovoz.mjs';
import { writeWav } from './wav.mjs';

const run = promisify(execFile);

/**
 * Ovoz (TTS).
 *
 * Har bir jumla ALOHIDA yoziladi va keshda saqlanadi: matn o'zgarsa faqat
 * o'sha jumla qayta yoziladi, qolganlari keshdan olinadi. Natija — bir xil
 * ko'rinishdagi WAV (24 kHz, mono, 16-bit): keyingi bosqichlar ovoz qaysi
 * xizmatdan kelganini bilishi shart emas.
 *
 * Xizmatlar:
 *  - `gemini` — Google Gemini TTS, «Despina» (kalit `video/.env` dagi GEMINI_API_KEY);
 *  - `ovoz`   — OvozAI «Ovoz TTS v1», shu kompyuterda (lib/ovoz.mjs), kvotasiz;
 *  - `edge`   — Microsoft Edge ovozlari. Foydalanuvchi qarori (2026-12-17):
 *               videolarda ISHLATILMAYDI, faqat eski kesh uchun qoldirilgan.
 */

/** Ekranda yoziladigan so'z → ovozda aytiladigan shakli. */
export const LEXICON = [
  // Foydalanuvchi talaffuzi (2026-12-17): "Si-es-si-er-em".
  [/\bCSCRM\b/g, 'Si-es-si-er-em'],
];

/** Subtitrdagi matndan ovozga beriladigan matn. */
export function spokenText(text) {
  let out = text;
  for (const [re, to] of LEXICON) out = out.replace(re, to);
  // Qo'shtirnoqlar ovozda kerak emas — ba'zi ovozlar ularni pauza deb o'qiydi.
  // Xatboshilar (bo'sh qator) saqlanadi — sahna ovozida jumlalar orasida aniq pauza bo'lsin.
  return out
    .replace(/[«»“”]/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const CACHE = join(PATHS.cache, 'tts');

function cacheKey(parts) {
  return createHash('sha1').update(JSON.stringify(parts)).digest('hex').slice(0, 20);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Bepul tarif daqiqadagi so'rovlarni cheklaydi — so'rovlar navbat bilan
// va orasida kichik tanaffus bilan yuboriladi.
let lastCall = 0;
const MIN_GAP_MS = 1500;

async function geminiTts({ text, voice, style, model }) {
  const key = studioEnv().GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY video/.env da yo\'q');
  const part = { text };
  if (style) part.speechMetadata = { style };
  const body = {
    contents: [{ role: 'user', parts: [part] }],
    generationConfig: {
      responseModalities: ['AUDIO'],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
    },
  };

  let attempt = 0;
  for (;;) {
    const wait = lastCall + MIN_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    lastCall = Date.now();
    attempt += 1;
    let status = 0;
    let json = null;
    try {
      const r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: 'POST',
          headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        },
      );
      status = r.status;
      json = await r.json().catch(() => null);
    } catch (e) {
      status = 0;
      json = { error: { message: String(e?.message ?? e) } };
    }
    const data = json?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData;
    if (status === 200 && data?.data) {
      return { buffer: Buffer.from(data.data, 'base64'), mime: data.mimeType };
    }
    const message = json?.error?.message ?? `HTTP ${status}`;
    // Kunlik kvota tugagan — kutishdan foyda yo'q (ertasi kuni Tinch okeani vaqti bilan yangilanadi).
    if (status === 429 && /per day|PerDay/i.test(message)) {
      const err = new Error(`Gemini TTS kunlik kvotasi tugadi (${model}): ${message.replace(/\s+/g, ' ').slice(0, 400)}`);
      err.code = 'DAILY_QUOTA';
      throw err;
    }
    const retriable = status === 0 || status === 429 || status >= 500 || (status === 200 && !data);
    if (!retriable || attempt >= 7) {
      throw new Error(`Gemini TTS: ${message.slice(0, 300)}`);
    }
    // 429 — daqiqa chegarasi: uzoqroq kutiladi.
    const backoff = status === 429 ? 20_000 * attempt : 2_000 * 2 ** attempt;
    process.stderr.write(`  [tts] ${status || 'tarmoq'}: ${message.slice(0, 120)} — ${Math.round(backoff / 1000)} s dan keyin qayta\n`);
    await sleep(backoff);
  }
}

async function toWav(input, output) {
  await run(PATHS.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-ac', '1', '-ar', '24000', '-c:a', 'pcm_s16le', output]);
}

/** WAV davomiyligi (s) — sarlavhadan, ffprobe'siz. */
export function wavDuration(file) {
  const buf = readFileSync(file);
  // RIFF: 'fmt ' va 'data' bo'laklarini qidiramiz.
  let pos = 12;
  let byteRate = 0;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    if (id === 'fmt ') byteRate = buf.readUInt32LE(pos + 16);
    if (id === 'data') return byteRate ? Math.min(size, buf.length - pos - 8) / byteRate : 0;
    pos += 8 + size + (size % 2);
  }
  return 0;
}

/**
 * Bitta jumlani ovozga aylantiradi. Natija: { file, duration, cached }.
 *
 * @param {object} o
 * @param {string} o.text — subtitrdagi matn (ovozga `spokenText` bilan aylantiriladi)
 * @param {string} [o.say] — ovozda aytiladigan aniq matn (berilsa `text` o'rniga)
 * @param {'gemini'|'ovoz'|'edge'} [o.provider]
 * @param {string} [o.voice]
 * @param {string} [o.style] — Gemini uchun ohang tavsifi (inglizcha)
 * @param {string} [o.rate] — Edge uchun tezlik, masalan '-5%'
 */
export async function synthesize(o) {
  const provider = o.provider ?? 'gemini';
  const say = spokenText(o.say ?? o.text);
  const model = o.model ?? 'gemini-3.8-flash-tts';
  // Foydalanuvchi tanlovi (2026-12-17): Despina.
  const voice = o.voice ?? (provider === 'gemini' ? 'Despina' : 'uz-UZ-MadinaNeural');
  const keyParts =
    provider === 'gemini'
      ? { provider, model, voice, style: o.style ?? '', say }
      : provider === 'ovoz'
        ? { provider, model: 'ovoz-tts-v1', speed: o.speed ?? 1, say }
        : { provider, voice, rate: o.rate ?? '+0%', say };
  // `take` — xuddi shu matnni boshqacha o'qitish (sifat nazoratidan o'tmasa).
  if (o.take) keyParts.take = o.take;
  const id = cacheKey(keyParts);
  mkdirSync(CACHE, { recursive: true });
  const file = join(CACHE, `${id}.wav`);
  if (existsSync(file)) return { file, duration: wavDuration(file), cached: true, id };

  const tmp = join(CACHE, `${id}.tmp`);
  if (provider === 'ovoz') {
    writeWav(`${tmp}.out.wav`, await ovozSynthesize(say, { speed: o.speed ?? 1 }), OVOZ_RATE);
  } else if (provider === 'gemini') {
    const { buffer, mime } = await geminiTts({ text: say, voice, style: o.style, model });
    if (/wav/i.test(mime ?? '')) {
      writeFileSync(`${tmp}.wav`, buffer);
      await toWav(`${tmp}.wav`, `${tmp}.out.wav`);
      rmSync(`${tmp}.wav`, { force: true });
    } else {
      // Sarlavhasiz PCM (audio/L16;rate=24000) — ffmpeg'ga formatini aytamiz.
      const rate = /rate=(\d+)/i.exec(mime ?? '')?.[1] ?? '24000';
      writeFileSync(`${tmp}.pcm`, buffer);
      await run(PATHS.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', rate, '-ac', '1', '-i', `${tmp}.pcm`, '-ar', '24000', '-c:a', 'pcm_s16le', `${tmp}.out.wav`]);
      rmSync(`${tmp}.pcm`, { force: true });
    }
  } else {
    const textFile = `${tmp}.txt`;
    writeFileSync(textFile, say, 'utf8');
    await run(PATHS.edgeTts, ['--voice', voice, `--rate=${o.rate ?? '+0%'}`, '--file', textFile, '--write-media', `${tmp}.mp3`]);
    rmSync(textFile, { force: true });
    await toWav(`${tmp}.mp3`, `${tmp}.out.wav`);
    rmSync(`${tmp}.mp3`, { force: true });
  }
  renameSync(`${tmp}.out.wav`, file);
  writeFileSync(join(CACHE, `${id}.json`), JSON.stringify({ ...keyParts, text: o.text }, null, 1));
  return { file, duration: wavDuration(file), cached: false, id };
}
