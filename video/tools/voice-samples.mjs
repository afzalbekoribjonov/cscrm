// Ovoz namunalari: bir xil matn — bir nechta ovozda (tanlash uchun).
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { PATHS } from '../lib/env.mjs';
import { synthesize } from '../lib/tts.mjs';

const TEXT =
  "Assalomu alaykum! Bu darsda CSCRM ilovasida yangi buyurtma qanday qabul qilinishini ko'rib chiqamiz. " +
  "Avval pastdagi «Yangi buyurtma» tugmasini bosing. Mijozning ismi va telefon raqamini kiriting. " +
  "Keyin xizmatni tanlang, masalan, gilam yuvish. Hammasi to'g'ri bo'lsa, «Saqlash» tugmasini bosing. " +
  "Buyurtma darhol ro'yxatda paydo bo'ladi va bo'lim xodimlari uni ko'radi.";

const STYLE = 'Warm, clear and friendly female tutorial narrator. Calm, moderate pace. Native Uzbek pronunciation.';
const out = join(PATHS.out, 'samples');
mkdirSync(out, { recursive: true });

const voices = (process.argv[2] ?? 'Kore,Sulafat,Despina,Achernar,Vindemiatrix,Erinome,Aoede,Leda').split(',');
let style = STYLE;
for (const voice of voices) {
  try {
    const r = await synthesize({ text: TEXT, provider: 'gemini', voice, style });
    copyFileSync(r.file, join(out, `gemini-${voice}.wav`));
    console.log(`${voice}: ${r.duration.toFixed(1)} s${r.cached ? ' (kesh)' : ''}`);
  } catch (e) {
    if (style && /speech_?metadata|Unknown name|Invalid JSON/i.test(String(e.message))) {
      console.log(`  uslub maydoni qabul qilinmadi — uslubsiz davom: ${String(e.message).slice(0, 160)}`);
      style = undefined;
      const r = await synthesize({ text: TEXT, provider: 'gemini', voice });
      copyFileSync(r.file, join(out, `gemini-${voice}.wav`));
      console.log(`${voice}: ${r.duration.toFixed(1)} s (uslubsiz)`);
    } else {
      console.log(`${voice}: XATO ${String(e.message).slice(0, 200)}`);
    }
  }
}
const m = await synthesize({ text: TEXT, provider: 'edge', voice: 'uz-UZ-MadinaNeural' });
copyFileSync(m.file, join(out, 'edge-Madina.wav'));
console.log(`Madina: ${m.duration.toFixed(1)} s`);
