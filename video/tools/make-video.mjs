// Bitta video darsni boshidan oxirigacha tayyorlaydi:
//   1) ovoz (har bir sahna uchun), 2) ekranni yozib olish (ovozga moslab),
//   3) vaqt chizig'i, 4) montaj (compose.py) → out/videos/<id>.mp4 (+ .vtt, .jpg)
//
//   node tools/make-video.mjs scripts/umumiy.mjs [--reuse] [--preview=12,40] [--no-qa]
//
//   --reuse     — ovoz o'zgarmagan sahnalarning avvalgi yozuvi qayta ishlatiladi
//   --preview   — faqat shu oraliq (soniya) montaj qilinadi, ovozsiz (tez ko'rish uchun)
//   --voice=auto|despina|ovoz — ovoz (standart: auto — Despina, kunlik kvotasi
//                 tugasa butun video OvozAI bilan; bitta videoda ovozlar aralashmaydi)
//   --burn-subs — subtitrni videoning o'ziga chizish (Telegram uchun nusxa: -subtitrli.mp4).
//                 Standart: subtitr alohida (.vtt + mp4 ichidagi o'chirib-yoqiladigan yo'lak)
//   --draft     — tez montaj (sifat pastroq), nomi -qoralama.mp4; ovoz o'sha-o'sha

import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

import { URLS } from '../lib/config.mjs';
import * as demo from '../lib/demo.mjs';
import { PATHS } from '../lib/env.mjs';
import * as flows from '../lib/flows.mjs';
import { hashOf, narrateScript } from '../lib/narration.mjs';
import { openStage } from '../lib/stage.mjs';
import { readState, restoreSnapshot } from '../lib/studio.mjs';
import { timedChunks, typo } from '../lib/text.mjs';
import { readWav, writeWav } from '../lib/wav.mjs';

const run = promisify(execFile);
const args = process.argv.slice(2);
const flag = (name) => args.find((a) => a === name || a.startsWith(`${name}=`));
const scriptFile = resolve(args.find((a) => !a.startsWith('--')));
const REUSE = Boolean(flag('--reuse'));
const PREVIEW = flag('--preview')?.split('=')[1];
const DRAFT = Boolean(flag('--draft'));
// Repetitsiya: ovozsiz, yozmasdan, tez — ssenariydagi har bir harakat tekshiriladi.
const REHEARSE = Boolean(flag('--rehearse'));
const NO_RESTORE = Boolean(flag('--no-restore'));
const QA = !flag('--no-qa') && !DRAFT;
const BURN_SUBS = Boolean(flag('--burn-subs'));
const VOICE_MODE = flag('--voice')?.split('=')[1] ?? 'auto';
if (!['auto', 'despina', 'ovoz'].includes(VOICE_MODE)) throw new Error(`--voice=${VOICE_MODE}: auto, despina yoki ovoz bo'lishi kerak`);

const script = (await import(pathToFileURL(scriptFile).href)).default;
const log = (...a) => console.log(new Date().toTimeString().slice(0, 8), ...a);

const LANDSCAPE = (script.layout ?? 'landscape') === 'landscape';
const W = LANDSCAPE ? 1920 : 1080;
const H = LANDSCAPE ? 1080 : 1920;
const FPS = 30;
const RATE = 24000;
// Ovoz (foydalanuvchi qarori, 2026-12-17): Gemini «Despina»; uning kunlik
// kvotasi tugasa — OvozAI «Ovoz TTS v1» (shu kompyuterda, kvotasiz).
// Microsoft Madina ishlatilmaydi.
const DESPINA = {
  provider: 'gemini',
  model: 'gemini-3.8-flash-tts',
  voice: 'Despina',
  style:
    'Warm, clear and friendly female tutorial narrator. Calm, unhurried pace with natural pauses between sentences. Native Uzbek (Tashkent) pronunciation.',
  ...(script.voice ?? {}),
};
const OVOZ = { provider: 'ovoz', speed: 1 };

const CAP_DIR = join(PATHS.cache, 'captures', script.id);
const OUT_DIR = join(PATHS.out, 'videos');
mkdirSync(CAP_DIR, { recursive: true });
mkdirSync(OUT_DIR, { recursive: true });

// --- 1) Ovoz ---
log(`«${script.title}»: ovoz`);
script.scenes.forEach((scene, i) => {
  scene.index = i;
});
let voiceUsed = null;
async function narrate() {
  if (VOICE_MODE !== 'ovoz') {
    try {
      const out = await narrateScript(script.scenes, DESPINA, { qa: QA });
      voiceUsed = 'despina';
      return out;
    } catch (e) {
      if (VOICE_MODE !== 'auto' || e.code !== 'DAILY_QUOTA') throw e;
      log('  Despina kunlik kvotasi tugagan — butun video OvozAI ovozi bilan yoziladi');
    }
  }
  const out = await narrateScript(script.scenes, OVOZ, { qa: false });
  voiceUsed = 'ovoz';
  return out;
}
const narration = REHEARSE
  ? script.scenes.map((sc) => sc.beats.map(() => ({ file: null, duration: 0.3 })))
  : await narrate();
if (voiceUsed) log(`  ovoz: ${voiceUsed === 'despina' ? 'Gemini Despina' : 'OvozAI (Ovoz TTS v1)'}`);
for (const [i, scene] of script.scenes.entries()) {
  scene.audio = narration[i];
  const secs = scene.audio.reduce((a, b) => a + b.duration, 0);
  log(`  sahna ${i + 1}/${script.scenes.length}: ${scene.beats.length} jumla, ${secs.toFixed(1)} s`);
}

if (flag('--voice-only')) {
  log('faqat ovoz: tayyor');
  process.exit(0);
}

// --- 2) Yozib olish ---
const ctx = { flows, demo, URLS, state: readState() };
const stages = new Map();
const failures = [];
let restored = false;

async function stageFor(scene) {
  const key = scene.stage ?? `sahna-${scene.index}`;
  if (stages.has(key) && !scene.fresh) return { stage: stages.get(key), reused: true };
  if (stages.has(key)) await stages.get(key).close();
  if (!restored && script.snapshot && !NO_RESTORE) {
    await restoreSnapshot(script.snapshot);
    restored = true;
  }
  const stage = await openStage({ device: scene.device, skin: scene.skin });
  stages.set(key, stage);
  return { stage, reused: false };
}

for (const scene of script.scenes) {
  if (scene.type !== 'capture') continue;
  const dir = join(CAP_DIR, String(scene.index));
  const sig = hashOf({ d: scene.audio.map((a) => a.duration.toFixed(3)), v: scene.version ?? 1, b: scene.beats.map((b) => String(b.do ?? '')) });
  const metaFile = join(dir, 'capture.json');
  if (REUSE && existsSync(metaFile)) {
    const meta = JSON.parse(readFileSync(metaFile, 'utf8'));
    if (meta.sig === sig) {
      scene.capture = meta;
      log(`  sahna ${scene.index + 1}: avvalgi yozuv ishlatiladi`);
      continue;
    }
  }
  const { stage, reused } = await stageFor(scene);
  if (!reused) {
    const url = scene.device === 'desktop' ? `${URLS.admin}${scene.path ?? '/kabinet'}` : `${URLS.web}${scene.path ?? '/'}`;
    await stage.page.goto(url);
    if (scene.device === 'phone') await stage.flutterReady();
    else await stage.page.waitForLoadState('networkidle').catch(() => {});
  }
  if (scene.setup) {
    stage.fast = true;
    await scene.setup(stage, ctx);
    stage.fast = false;
    await stage.wait(800);
  }
  if (REHEARSE) {
    stage.fast = true;
    for (const [i, beat] of scene.beats.entries()) {
      stage.beginBeat(i, 300);
      const t0 = Date.now();
      try {
        if (beat.do) await beat.do(stage, ctx);
        log(`  sahna ${scene.index + 1}.${i + 1}: ok (${Date.now() - t0} ms)`);
      } catch (e) {
        failures.push(`sahna ${scene.index + 1}.${i + 1}: ${e.message.slice(0, 200)}`);
        log(`  sahna ${scene.index + 1}.${i + 1}: XATO — ${e.message.slice(0, 200)}`);
      }
      stage.beat = null;
    }
    continue;
  }
  log(`  sahna ${scene.index + 1}: yozilmoqda`);
  await stage.startCapture(dir);
  await stage.wait(scene.preroll ?? 700);
  for (const [i, beat] of scene.beats.entries()) {
    stage.beginBeat(i, scene.audio[i].duration * 1000);
    if (beat.do) await beat.do(stage, ctx);
    await stage.finishBeat((beat.pause ?? 0.45) * 1000);
  }
  await stage.wait(scene.postroll ?? 700);
  const meta = await stage.stopCapture();
  meta.sig = sig;
  writeFileSync(metaFile, JSON.stringify(meta));
  scene.capture = meta;
  log(`    ${(meta.duration / 1000).toFixed(1)} s, ${meta.frames.length} kadr`);
}
for (const st of stages.values()) await st.close();
if (REHEARSE) {
  log(failures.length ? `repetitsiya: ${failures.length} ta xato\n  ${failures.join('\n  ')}` : 'repetitsiya: hammasi joyida');
  process.exit(failures.length ? 1 : 0);
}

// --- 3) Vaqt chizig'i ---
const timeline = { width: W, height: H, fps: FPS, ffmpeg: PATHS.ffmpeg, scenes: [], captions: [], burnCaptions: BURN_SUBS, preset: DRAFT ? 'veryfast' : 'medium', crf: DRAFT ? 24 : 19 };
const placements = []; // [{ file, start }]
const clicks = [];
let t = 0;
for (const scene of script.scenes) {
  const beatStarts = [];
  let duration;
  if (scene.type === 'card') {
    let bt = scene.padStart ?? 0.7;
    for (const [i, a] of scene.audio.entries()) {
      beatStarts.push(bt);
      bt += a.duration + (scene.beats[i].pause ?? 0.5);
    }
    duration = bt + (scene.padEnd ?? 0.6);
  } else {
    const meta = scene.capture;
    const beatEvents = meta.events.filter((e) => e.type === 'beat');
    for (let i = 0; i < scene.beats.length; i += 1) beatStarts.push((beatEvents[i]?.t ?? 0) / 1000);
    duration = meta.duration / 1000;
    for (const e of meta.events) if (e.type === 'click') clicks.push(t + e.t / 1000);
  }
  const entry = {
    type: scene.type,
    start: t,
    end: t + duration,
    chip: scene.chip,
    title: scene.title,
    kicker: scene.kicker,
  };
  if (scene.type === 'card') {
    Object.assign(entry, { card: scene.card, subtitle: scene.subtitle, items: (scene.items ?? []).map(typo), links: scene.links, fadeOut: scene.fadeOut });
    entry.title = typo(scene.title ?? '');
    entry.subtitle = typo(scene.subtitle ?? '');
    // `item` — son yoki ro'yxat: bir jumlada bir nechta band bo'lsa, jumla davomida navbat bilan chiqadi.
    entry.itemTimes = (scene.items ?? []).map((_, idx) => {
      for (const [bi, b] of scene.beats.entries()) {
        const list = Array.isArray(b.item) ? b.item : b.item === undefined ? [] : [b.item];
        const k = list.indexOf(idx);
        if (k >= 0) return beatStarts[bi] + (scene.audio[bi].duration * k) / list.length;
      }
      return 0.4 + idx * 0.5;
    });
  } else {
    Object.assign(entry, {
      device: scene.device,
      skin: scene.skin ?? (scene.device === 'phone' ? 'android' : 'browser'),
      url: scene.url,
      zoom: scene.zoom,
      captureDir: join(CAP_DIR, String(scene.index)),
      frames: scene.capture.frames,
      events: scene.capture.events,
      viewport: scene.capture.viewport,
      title: typo(scene.title ?? ''),
      steps: scene.steps ? scene.steps.map(typo) : undefined,
      stepTimes: scene.beats.flatMap((b, i) => (b.step === undefined ? [] : [[beatStarts[i], b.step]])),
    });
  }
  timeline.scenes.push(entry);
  for (const [i, beat] of scene.beats.entries()) {
    const start = t + beatStarts[i];
    placements.push({ file: scene.audio[i].file, start });
    if (beat.caption !== false) {
      timeline.captions.push(...timedChunks(beat.text, start, scene.audio[i].duration, LANDSCAPE ? 86 : 64));
    }
  }
  t += duration;
}
timeline.duration = t;

// --- Ovoz yo'lagi: jumlalar o'z joyida + bosish tovushi ---
const track = new Float32Array(Math.ceil((t + 1) * RATE));
for (const p of placements) {
  const { samples } = readWav(p.file);
  const at = Math.round(p.start * RATE);
  for (let i = 0; i < samples.length && at + i < track.length; i += 1) track[at + i] += samples[i];
}
const tick = (() => {
  const n = Math.round(0.03 * RATE);
  const out = new Float32Array(n);
  let seed = 7;
  for (let i = 0; i < n; i += 1) {
    seed = (seed * 16807) % 2147483647;
    const noise = (seed / 2147483647) * 2 - 1;
    out[i] = noise * 1400 * Math.exp(-i / (0.0035 * RATE)) + Math.sin((2 * Math.PI * 2600 * i) / RATE) * 900 * Math.exp(-i / (0.006 * RATE));
  }
  return out;
})();
for (const c of clicks) {
  const at = Math.round(c * RATE);
  for (let i = 0; i < tick.length && at + i < track.length; i += 1) track[at + i] += tick[i];
}
const audioFile = join(CAP_DIR, 'audio.wav');
writeWav(audioFile, Int16Array.from(track, (v) => Math.max(-32768, Math.min(32767, Math.round(v)))), RATE);
timeline.audioFile = audioFile;

const timelineFile = join(CAP_DIR, 'timeline.json');
writeFileSync(timelineFile, JSON.stringify(timeline));
log(`vaqt chizig'i: ${t.toFixed(1)} s, ${timeline.captions.length} subtitr`);

// --- 4) Montaj ---
const outFile = join(OUT_DIR, PREVIEW ? `${script.id}-preview.mp4` : `${script.id}${BURN_SUBS ? '-subtitrli' : ''}${DRAFT ? '-qoralama' : ''}.mp4`);
const env = { ...process.env, PYTHONIOENCODING: 'utf-8' };
if (PREVIEW) env.COMPOSE_ONLY = PREVIEW;
log('montaj boshlandi');
const child = execFile(PATHS.python, [join(PATHS.root, 'render', 'compose.py'), timelineFile, outFile], { env, maxBuffer: 64 * 1024 * 1024 });
child.stdout.on('data', (d) => process.stdout.write(`  ${d}`));
child.stderr.on('data', (d) => process.stderr.write(`  ${d}`));
await new Promise((res, rej) => child.on('exit', (code) => (code === 0 ? res() : rej(new Error(`compose.py: ${code}`)))));

if (!PREVIEW) {
  // Subtitr fayli (sayt pleyeri uchun) va muqova rasmi.
  const fmt = (s) => {
    const ms = Math.round(s * 1000);
    const hh = String(Math.floor(ms / 3600000)).padStart(2, '0');
    const mm = String(Math.floor((ms % 3600000) / 60000)).padStart(2, '0');
    const ss = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
    return `${hh}:${mm}:${ss}.${String(ms % 1000).padStart(3, '0')}`;
  };
  const vtt = ['WEBVTT', '', ...timeline.captions.flatMap((c, i) => [String(i + 1), `${fmt(c.start)} --> ${fmt(c.end)}`, c.text, ''])];
  const vttFile = join(OUT_DIR, `${script.id}.vtt`);
  writeFileSync(vttFile, vtt.join('\n'));
  if (!BURN_SUBS) await embedSubtitles(outFile, vttFile);
  writeFileSync(join(OUT_DIR, `${script.id}.json`), JSON.stringify({ id: script.id, voice: voiceUsed, burnedSubtitles: BURN_SUBS, draft: DRAFT, at: new Date().toISOString() }, null, 1));
  await run(PATHS.ffmpeg, ['-y', '-loglevel', 'error', '-ss', String(script.posterAt ?? 2.2), '-i', outFile, '-frames:v', '1', '-q:v', '3', join(OUT_DIR, `${script.id}.jpg`)]);
}
log(`tayyor: ${outFile}`);
rmSync(join(CAP_DIR, 'tmp'), { recursive: true, force: true });

/**
 * Subtitrni mp4 ichiga alohida yo'lak qilib qo'shadi (mov_text, o'zbekcha):
 * VLC, MX Player, Windows «Kino va TV» kabi pleyerlarda o'chirib-yoqiladi.
 * Video qayta kodlanmaydi (-c copy) — bir necha soniya.
 */
async function embedSubtitles(mp4, vtt) {
  const tmp = mp4.replace(/\.mp4$/, '.sub.mp4');
  await run(PATHS.ffmpeg, [
    '-y', '-loglevel', 'error', '-i', mp4, '-i', vtt,
    '-map', '0:v', '-map', '0:a?', '-map', '1:s',
    '-c:v', 'copy', '-c:a', 'copy', '-c:s', 'mov_text',
    '-metadata:s:s:0', 'language=uzb', '-metadata:s:s:0', "title=O'zbekcha",
    '-disposition:s:0', 'default',
    '-movflags', '+faststart', tmp,
  ]);
  rmSync(mp4, { force: true });
  renameSync(tmp, mp4);
}
