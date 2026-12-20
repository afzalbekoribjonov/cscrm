import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { PATHS } from '../lib/env.mjs';

/**
 * Yakuniy ovoz miksi (ffmpeg):
 *  1) ovoz yo'lagi — diktor jumlalari o'z vaqtiga, qo'ng'iroq qiluvchilar "telefon" EQ bilan;
 *  2) balandliklar o'lchanadi (EBU R128) va nisbiy darajalar o'rnatiladi:
 *     musiqa ovozdan ~13 LU past + ovoz paytida qo'shimcha pasayadi (sidechain),
 *     effektlar ovozdan ~10 LU past;
 *  3) musiqada ovoz chastotalari uchun "joy" ochiladi (EQ), limiter;
 *  4) ikki o'tishli loudnorm: -14 LUFS, -1.5 dBTP (Instagram/Reels me'yori);
 *  5) video bilan birlashtiriladi (video qayta kodlanmaydi).
 */

const AUD = join(PATHS.cache, 'ad', 'audio');
const ff = (args) => execFileSync(PATHS.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });

/** EBU R128 o'lchovi (loudnorm JSON). */
export function measure(file, extra = '') {
  const r = spawnSync(PATHS.ffmpeg, ['-hide_banner', '-nostats', '-i', file, '-af', `${extra}loudnorm=I=-14:TP=-1.5:LRA=11:print_format=json`, '-f', 'null', '-'], {
    encoding: 'utf8',
  });
  const m = /\{[\s\S]*?\}/.exec(r.stderr.slice(r.stderr.lastIndexOf('[Parsed_loudnorm')));
  if (!m) throw new Error(`loudnorm o'lchovi o'qilmadi: ${file}`);
  return JSON.parse(m[0]);
}

const lin = (db) => Math.pow(10, db / 20).toFixed(5);

export function buildVoice(tl, out) {
  const n = Object.values(tl.lines);
  const c = [tl.callers.c1, tl.callers.c2];
  const inputs = [...n.map((l) => l.file), ...c.map((x) => x.file)];
  const parts = [];
  n.forEach((l, i) => {
    parts.push(`[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,adelay=${Math.round(l.start * 1000)}:all=1[n${i}]`);
  });
  parts.push(`${n.map((_, i) => `[n${i}]`).join('')}amix=inputs=${n.length}:normalize=0:duration=longest[narr]`);
  // diktor: yengil EQ (iliqlik / ravshanlik / "havo") va kompressiya
  parts.push(
    '[narr]highpass=f=70,equalizer=f=230:t=q:w=1.0:g=-1.5,equalizer=f=3300:t=q:w=1.3:g=2.2,' +
      `equalizer=f=10500:t=q:w=0.9:g=0.5,deesser=i=0.45:m=0.5:f=0.45:s=o,` +
      `acompressor=threshold=${lin(-22)}:ratio=2.5:attack=6:release=90:knee=4:makeup=${lin(2)}[narrp]`,
  );
  c.forEach((x, k) => {
    const i = n.length + k;
    parts.push(
      `[${i}:a]aresample=48000,aformat=sample_fmts=fltp:channel_layouts=mono,` +
        'highpass=f=320,highpass=f=320,lowpass=f=3300,lowpass=f=3300,equalizer=f=1700:t=q:w=1.2:g=5,equalizer=f=500:t=q:w=1.2:g=-2,' +
        `acompressor=threshold=${lin(-24)}:ratio=4:attack=3:release=60:makeup=${lin(3)},` +
        `adelay=${Math.round(x.start * 1000)}:all=1[c${k}]`,
    );
  });
  parts.push(`[narrp][c0][c1]amix=inputs=3:normalize=0:duration=longest,apad=whole_dur=${tl.duration.toFixed(3)},atrim=0:${tl.duration.toFixed(3)},aformat=channel_layouts=stereo[vox]`);
  ff([...inputs.flatMap((f) => ['-i', f]), '-filter_complex', parts.join(';'), '-map', '[vox]', '-c:a', 'pcm_f32le', '-ar', '48000', out]);
  return out;
}

export function mixAll({ tl, video, out, music, sfx, levels = {} }) {
  mkdirSync(AUD, { recursive: true });
  const voice = buildVoice(tl, join(AUD, 'voice.wav'));
  const lv = measure(voice);
  const lm = measure(music);
  const ls = measure(sfx);
  const VOICE = -16;
  const rel = { music: -13, sfx: -10, ...levels };
  const gv = VOICE - Number(lv.input_i);
  const gm = VOICE + rel.music - Number(lm.input_i);
  const gs = VOICE + rel.sfx - Number(ls.input_i);
  console.log(
    `  [mix] balandlik: ovoz ${lv.input_i} LUFS, musiqa ${lm.input_i}, effektlar ${ls.input_i} → ` +
      `kuchaytirish ${gv.toFixed(1)} / ${gm.toFixed(1)} / ${gs.toFixed(1)} dB`,
  );
  const pre = join(AUD, 'premix.wav');
  const graph = [
    `[0:a]volume=${gv.toFixed(2)}dB,asplit=2[v1][v2]`,
    // musiqada ovoz uchun joy: 350 Hz va 2.5 kHz atrofida biroz pasaytirish
    `[1:a]volume=${gm.toFixed(2)}dB,equalizer=f=350:t=q:w=1.0:g=-2,equalizer=f=2500:t=q:w=1.1:g=-3[m]`,
    // ovoz paytida musiqa yana ~5–6 dB pasayadi, pauzada silliq qaytadi
    `[m][v2]sidechaincompress=threshold=0.04:ratio=4:attack=25:release=450:knee=3:makeup=1[md]`,
    `[2:a]volume=${gs.toFixed(2)}dB[s]`,
    `[v1][md][s]amix=inputs=3:normalize=0:duration=first,alimiter=limit=0.89:attack=4:release=60:level=0[mix]`,
  ].join(';');
  ff(['-i', voice, '-i', music, '-i', sfx, '-filter_complex', graph, '-map', '[mix]', '-c:a', 'pcm_f32le', '-ar', '48000', pre]);
  // loudnorm, 2-o'tish
  const m1 = measure(pre);
  const final = join(AUD, 'final.wav');
  ff([
    '-i', pre,
    '-af',
    `loudnorm=I=-14:TP=-1.5:LRA=11:measured_I=${m1.input_i}:measured_TP=${m1.input_tp}:measured_LRA=${m1.input_lra}:` +
      `measured_thresh=${m1.input_thresh}:offset=${m1.target_offset}:linear=true,aresample=48000`,
    '-c:a', 'pcm_f32le', final,
  ]);
  const m2 = measure(final);
  console.log(`  [mix] yakuniy: ${m2.input_i} LUFS, cho'qqi ${m2.input_tp} dBTP, LRA ${m2.input_lra}`);
  ff(['-i', video, '-i', final, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', '-shortest', '-movflags', '+faststart', out]);
  return { out, voice, final, loudness: m2, gains: { gv, gm, gs } };
}
