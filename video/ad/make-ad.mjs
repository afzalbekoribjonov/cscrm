import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

import { PATHS } from '../lib/env.mjs';
import { makeMusic } from './audio/music.mjs';
import { makeSfx } from './audio/sfx.mjs';
import { mixAll } from './mix.mjs';
import { render } from './render.mjs';
import { VOICE_DIR } from './voice.mjs';

/**
 * CSCRM Instagram reklamasi — to'liq yig'ish:
 *   ovoz (keshdan) → vaqt jadvali → video kadrlari → musiqa → effektlar → miks → mp4
 *
 *   node ad/make-ad.mjs              — to'liq sifat (1080×1920, 30 kadr/s)
 *   node ad/make-ad.mjs --draft      — tez qoralama (yarim o'lcham)
 *   node ad/make-ad.mjs --keep-video — video qayta chizilmaydi (faqat ovoz qismi)
 *   node ad/make-ad.mjs --desktop    — tayyor faylni Ish stoliga ham nusxalaydi
 *
 * Ovoz (Gemini TTS) bu yerda yaratilmaydi — bepul kvota kichik; avval: node ad/voice.mjs
 */

const flag = (n) => process.argv.includes(`--${n}`);
const AUD = join(PATHS.cache, 'ad', 'audio');
const OUT = join(PATHS.out, 'ad');

async function main() {
  if (!existsSync(join(VOICE_DIR, 'voice.json'))) throw new Error('Ovoz yo\'q — avval: node ad/voice.mjs');
  mkdirSync(AUD, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  const draft = flag('draft');
  const videoFile = join(OUT, draft ? 'video-draft.mp4' : 'video.mp4');
  const t0 = Date.now();

  let tl;
  if (flag('keep-video') && existsSync(videoFile)) {
    const r = await render({ cuesOnly: true });
    tl = r.tl;
    console.log('  [ad] video qayta chizilmadi (--keep-video)');
  } else {
    tl = (await render({ draft })).tl;
  }
  const cues = JSON.parse(readFileSync(join(PATHS.cache, 'ad', 'cues.json'), 'utf8'));

  const music = makeMusic(tl, join(AUD, 'music.wav'));
  console.log(`  [ad] musiqa: ${music.bpm.toFixed(2)} BPM`);
  makeSfx(cues, tl.duration, join(AUD, 'sfx.wav'));
  console.log(`  [ad] effektlar: ${cues.length} ta`);

  const out = join(OUT, draft ? 'CSCRM-reklama-draft.mp4' : 'CSCRM-reklama.mp4');
  const r = mixAll({ tl, video: videoFile, out, music: music.file, sfx: join(AUD, 'sfx.wav') });
  const mb = (statSync(out).size / 1e6).toFixed(1);
  console.log(`  [ad] tayyor: ${out} (${mb} MB, ${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  if (flag('desktop')) {
    const dst = join(homedir(), 'Desktop', 'CSCRM reklama (Instagram).mp4');
    copyFileSync(out, dst);
    console.log(`  [ad] Ish stoliga nusxalandi: ${dst}`);
  }
  return r;
}

main().catch((e) => {
  console.error(e.stack || e.message);
  process.exit(1);
});
