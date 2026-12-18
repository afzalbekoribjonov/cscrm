import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { PATHS } from './env.mjs';

/**
 * OvozAI «Ovoz TTS v1» — ochiq (Apache-2.0) o'zbekcha nutq sintezi modeli.
 * Manba: https://huggingface.co/ali10x/ovoz-tts-v1 (fayllar `.tools/ovoz-tts-v1/`).
 *
 * Model SHU kompyuterda ishlaydi (onnxruntime-node): kalit, kvota va tarmoq
 * kerak emas, matn hech qayerga yuborilmaydi. Bitta ayol ovozi, 24 kHz.
 * Model bir vaqtda bitta jumlani o'qiydi — matn `splitSentences` bilan
 * bo'linadi, jumlalar orasiga qisqa pauza qo'yiladi.
 */

const DIR = join(PATHS.tools, 'ovoz-tts-v1');
export const OVOZ_RATE = 24_000;

let loading = null;

function load() {
  loading ??= (async () => {
    const ort = await import('onnxruntime-node');
    // Model bilan birga keladigan matn → fonema qismi (faqat matn bilan ishlaydi).
    const frontend = await import(pathToFileURL(join(DIR, 'uz-frontend.mjs')).href);
    const session = await ort.InferenceSession.create(join(DIR, 'ovoz-tts-v1.onnx'), {
      // Kompyuter kuchsiz: ikki oqim yetarli, qolgani yozib olish/montajga qolsin.
      intraOpNumThreads: 2,
      interOpNumThreads: 1,
    });
    return { ort, frontend, session };
  })();
  return loading;
}

/**
 * Ovoz bilan o'qilganda modelga tushunarsiz bo'ladigan so'zlar (lotin
 * harflari bo'yicha o'qiladi: ruscha/inglizcha so'zlar va qisqartmalar).
 * `spokenText` (umumiy lug'at) dan KEYIN qo'llanadi.
 */
export const OVOZ_LEXICON = [
  [/\bwork\.cscrm\.uz\b/gi, 'vork nuqta si-es-si-er-em nuqta uz'],
  [/\bcscrm\.uz\b/gi, 'si-es-si-er-em nuqta uz'],
  [/@cscrm_?uz\b/gi, 'si-es-si-er-em uz'],
  [/\bcscrmuz_bot\b/gi, 'si-es-si-er-em uz bot'],
  [/\bSi-es-si-er-em\b/g, 'si-es-si-er-em'],
  [/\biPhone\b/gi, 'ayfon'],
  [/\bAndroid\b/g, 'android'],
  [/\bSafari\b/g, 'safari'],
  [/\bExcel\b/gi, 'eksel'],
  [/\bPDF\b/g, 'pe-de-ef'],
  [/\bPIN\b/g, 'pin'],
  [/\bSMS\b/g, 'es-em-es'],
  [/\bGPS\b/g, 'ji-pi-es'],
  [/\bTelegram\b/g, 'telegram'],
  [/\bInstagram\b/g, 'instagram'],
  [/\bGoogle\b/g, 'gugl'],
  [/\bChrome\b/g, 'xrom'],
  [/\bWi-?Fi\b/gi, 'vay-fay'],
  [/\bonline\b/gi, 'onlayn'],
  [/\bm²/g, ' kvadrat metr'],
  [/\bkg\b/g, 'kilogramm'],
  [/\s×\s/g, ' karra '],
  [/\s=\s/g, ' — '],
];

export function ovozText(text) {
  let out = text;
  for (const [re, to] of OVOZ_LEXICON) out = out.replace(re, to);
  return out.replace(/[^\S\n]+/g, ' ').trim();
}

/**
 * Matn → 24 kHz mono Int16Array. Jumlalar orasida `gap` soniya, xatboshi
 * (bo'sh qator) orasida `paragraphGap` soniya pauza.
 */
export async function ovozSynthesize(text, { speed = 1, pitchShift = 0, pitchRange = 1, gap = 0.32, paragraphGap = 0.7 } = {}) {
  const { ort, frontend, session } = await load();
  const int64 = (values) => new ort.Tensor('int64', BigInt64Array.from(values, BigInt), [1, values.length]);
  const float = (v) => new ort.Tensor('float32', Float32Array.of(v), [1]);
  const voice = new ort.Tensor('int64', BigInt64Array.of(0n), [1]);

  const chunks = [];
  const unknown = new Set();
  const paragraphs = ovozText(text).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
  for (let p = 0; p < paragraphs.length; p += 1) {
    const sentences = frontend.splitSentences(paragraphs[p]);
    for (let s = 0; s < sentences.length; s += 1) {
      const ph = frontend.phonemize(sentences[s]);
      for (const c of ph.unknown) unknown.add(c);
      if (ph.ids.length > frontend.MAX_TOKENS) throw new Error(`Ovoz TTS: jumla juda uzun (${ph.ids.length} token): ${sentences[s].slice(0, 80)}`);
      const { audio } = await session.run({
        tokens: int64(ph.ids),
        stress: int64(ph.stress),
        voice,
        speed: float(speed),
        pitch_shift: float(pitchShift),
        pitch_range: float(pitchRange),
      });
      chunks.push(trimEdges(audio.data));
      const last = s === sentences.length - 1;
      if (!(last && p === paragraphs.length - 1)) chunks.push(new Float32Array(Math.round((last ? paragraphGap : gap) * OVOZ_RATE)));
    }
  }
  if (unknown.size) process.stderr.write(`  [ovoz] o'qilmagan belgilar: ${[...unknown].join(' ')}\n`);

  const total = chunks.reduce((n, c) => n + c.length, 0);
  const out = new Int16Array(total);
  let at = 0;
  for (const c of chunks) {
    for (let i = 0; i < c.length; i += 1) out[at + i] = Math.max(-32768, Math.min(32767, Math.round(c[i] * 32767)));
    at += c.length;
  }
  return out;
}

/** Jumla boshidagi va oxiridagi sukunatni qisqartiradi (40 ms qoldiradi). */
function trimEdges(samples, threshold = 0.012, keep = 0.04) {
  let a = 0;
  let b = samples.length - 1;
  while (a < b && Math.abs(samples[a]) < threshold) a += 1;
  while (b > a && Math.abs(samples[b]) < threshold) b -= 1;
  const pad = Math.round(keep * OVOZ_RATE);
  return samples.subarray(Math.max(0, a - pad), Math.min(samples.length, b + pad + 1));
}
