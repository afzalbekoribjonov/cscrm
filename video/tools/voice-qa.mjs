// Namunalarni matnga qaytarib (gemini-transcribe-1), so'z xatosi va talaffuz bahosini chiqaradi.
import { appendFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { PATHS } from '../lib/env.mjs';
import { judgePronunciation, transcribe, wordErrorRate } from '../lib/qa.mjs';
import { spokenText } from '../lib/tts.mjs';

const TEXT =
  "Assalomu alaykum! Bu darsda CSCRM ilovasida yangi buyurtma qanday qabul qilinishini ko'rib chiqamiz. " +
  "Avval pastdagi «Yangi buyurtma» tugmasini bosing. Mijozning ismi va telefon raqamini kiriting. " +
  "Keyin xizmatni tanlang, masalan, gilam yuvish. Hammasi to'g'ri bo'lsa, «Saqlash» tugmasini bosing. " +
  "Buyurtma darhol ro'yxatda paydo bo'ladi va bo'lim xodimlari uni ko'radi.";
const ref = spokenText(TEXT);
const dir = join(PATHS.out, 'samples');
const report = join(dir, 'qa.txt');
const only = process.argv[2]?.split(',');
writeFileSync(report, '');
for (const f of readdirSync(dir).filter((f) => f.endsWith('.wav'))) {
  if (only && !only.some((o) => f.includes(o))) continue;
  let line;
  try {
    const hyp = await transcribe(join(dir, f));
    const wer = wordErrorRate(ref, hyp);
    const j = await judgePronunciation(join(dir, f), ref);
    line =
      `${f}: WER ${(wer * 100).toFixed(1)}%  tabiiylik ${j.naturalness ?? '?'}  temp ${j.pace ?? '?'}\n` +
      `  matn: ${hyp.replace(/\s+/g, ' ')}\n  urg'u: ${j.accent ?? ''}\n` +
      (j.mispronounced?.length ? `  xato: ${j.mispronounced.join(', ')}\n` : '');
  } catch (e) {
    line = `${f}: XATO ${e.message}\n`;
  }
  console.log(line);
  appendFileSync(report, `${line}\n`);
}
