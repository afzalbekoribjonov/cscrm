import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { PATHS } from '../lib/env.mjs';
import { splitTake } from '../lib/narration.mjs';
import { judgePronunciation, transcribe, wordErrorRate } from '../lib/qa.mjs';
import { spokenText, synthesize } from '../lib/tts.mjs';
import { CALLERS, LINES, NARRATOR } from './script.mjs';

/**
 * Reklama ovozi.
 *
 * Diktor matni BITTA so'rovda yoziladi (ohang boshidan oxirigacha bir xil,
 * bepul tarifning kunlik kvotasi tejaladi), keyin pauzalar bo'yicha
 * jumlalarga bo'linadi. Mijozlar qo'ng'irog'i — alohida ovozlar.
 *
 * Natija: `.cache/ad/voice/voice.json` — har bir jumla fayli va davomiyligi.
 */

export const VOICE_DIR = join(PATHS.cache, 'ad', 'voice');
const log = (...a) => console.log('  [ovoz]', ...a);

export async function makeVoice({ take = 0, qa = true } = {}) {
  mkdirSync(VOICE_DIR, { recursive: true });
  const texts = LINES.map((l) => spokenText(l.say ?? l.text));
  const joined = texts.join('\n\n');
  const whole = await synthesize({ ...NARRATOR, text: joined, say: joined, take: take || undefined });
  log(`diktor: ${whole.duration.toFixed(1)} s${whole.cached ? ' (keshdan)' : ''}`);
  const parts = splitTake(whole.file, texts, whole.id);
  if (!parts) throw new Error("Diktor ovozini jumlalarga bo'lib bo'lmadi — boshqa urinish kerak (--take=1)");

  let wer = null;
  let heard = '';
  let judge = '';
  if (qa) {
    try {
      heard = await transcribe(whole.file);
      wer = wordErrorRate(texts.join(' '), heard);
      log(`so'z xatosi: ${(wer * 100).toFixed(1)}%`);
      log(`eshitildi: ${heard.replace(/\s+/g, ' ')}`);
      judge = await judgePronunciation(whole.file, texts.join(' '));
      log(`talaffuz bahosi: ${String(judge).replace(/\s+/g, ' ').slice(0, 600)}`);
    } catch (e) {
      log(`sifat tekshiruvi o'tkazib yuborildi: ${e.message.slice(0, 160)}`);
    }
  }

  const callers = [];
  for (const c of CALLERS) {
    const r = await synthesize({ ...c, text: c.text });
    log(`${c.id} (${c.voice}): ${r.duration.toFixed(1)} s${r.cached ? ' (keshdan)' : ''}`);
    callers.push({ id: c.id, file: r.file, duration: r.duration });
  }

  const out = {
    narrator: LINES.map((l, i) => ({ id: l.id, file: parts[i].file, duration: parts[i].duration })),
    callers,
    whole: whole.file,
    wer,
    heard,
    judge,
  };
  writeFileSync(join(VOICE_DIR, 'voice.json'), JSON.stringify(out, null, 1));
  for (const n of out.narrator) log(`${n.id.padEnd(10)} ${n.duration.toFixed(2)} s`);
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const take = Number(/--take=(\d+)/.exec(process.argv.join(' '))?.[1] ?? 0);
  makeVoice({ take }).catch((e) => {
    console.error(e.message);
    process.exit(1);
  });
}
