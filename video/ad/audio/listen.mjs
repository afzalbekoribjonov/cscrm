import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

import { PATHS, studioEnv } from '../../lib/env.mjs';

/**
 * "Quloq" — men eshita olmayman, shuning uchun audio Gemini'ga beriladi va
 * professional prodyuser sifatida baholash so'raladi (JSON). Natija — maslahat,
 * yakuniy qaror o'lchovlar (spektr, loudness) bilan birga qilinadi.
 *
 *   node ad/audio/listen.mjs <fayl.wav> [music|mix|sfx]
 */

// Navbat bilan: biri band (503) yoki osilib qolsa — keyingisi.
const MODELS = ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-flash-lite-latest'];

const PROMPTS = {
  music:
    'You are a senior music producer and mix engineer. Listen carefully to this instrumental track. It is meant as ' +
    'background music for an upbeat, positive, professional 47-second Instagram advertisement (it will be ducked ' +
    'under a female voice-over). Structure: 0–4.8 s tense pizzicato intro with clock ticks, tape-stop at ~4.8 s, ' +
    'riser and snare roll 5.8–7.9 s, drop at 7.93 s, upbeat groove, a break with riser 37.9–39.8 s, big hit at ' +
    '39.84 s, final chord at 45.8 s with ring-out. Be strict and specific. Evaluate musicality and mood, groove and ' +
    'timing, out-of-tune notes or dissonance, harsh or unpleasant sounds (clicks, pops, distortion, piercing ' +
    'frequencies, buzzing, hiss), mix balance (muddy low-mids, boomy bass, too bright, too dense, too repetitive), ' +
    'and the transitions. Reply as JSON: {"score": 1-10, "mood": string, "sounds_like": string, ' +
    '"issues": [{"time_s": number|null, "severity": "high"|"medium"|"low", "problem": string, "fix": string}], ' +
    '"strengths": [string]}',
  mix:
    'You are a senior audio post-production engineer reviewing the final mix of a 47-second Uzbek-language ' +
    'Instagram advertisement: female voice-over, two short phone-call voices at the start, background music and ' +
    'sound effects. Be strict and specific. Evaluate: voice clarity and intelligibility over the music and effects, ' +
    'music level (it should be clearly audible but noticeably lower than the voice), sound effects level and taste ' +
    '(too loud, annoying, distracting, or well integrated), harsh or unpleasant sounds (clicks, distortion, ' +
    'sibilance, piercing frequencies), loudness consistency, and overall professional quality. Reply as JSON: ' +
    '{"score": 1-10, "voice_clarity": 1-10, "music_level": "too loud"|"good"|"too quiet", ' +
    '"sfx_level": "too loud"|"good"|"too quiet", "issues": [{"time_s": number|null, "severity": "high"|"medium"|"low", ' +
    '"problem": string, "fix": string}], "strengths": [string]}',
  transcribe:
    'Transcribe all speech in this Uzbek-language advertisement audio (Latin script) exactly, word for word, as ' +
    'spoken, ignoring music and sound effects. Write numbers as words. Reply as JSON: {"text": string}',
  sfx:
    'You are a senior sound designer. This is the sound-effects-only track for a 47-second upbeat Instagram ' +
    'advertisement (phone ring and vibration, notification dings, pops, whooshes, paper, a van, water bubbles, a ' +
    'box, a doorbell, a stamp, coins, a cash register, confetti). Be strict. Which sounds are unpleasant, harsh, ' +
    'unrealistic, too loud relative to others, or annoying? Reply as JSON: {"score": 1-10, "issues": [{"time_s": ' +
    'number|null, "severity": "high"|"medium"|"low", "problem": string, "fix": string}], "strengths": [string]}',
};

export async function listen(file, kind = 'music') {
  const key = studioEnv().GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY yo'q");
  const mp3 = join(PATHS.cache, 'ad', `listen-${kind}.mp3`);
  execFileSync(PATHS.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-ac', '2', '-b:a', '160k', mp3]);
  const data = readFileSync(mp3).toString('base64');
  rmSync(mp3, { force: true });
  const tried = [];
  for (const MODEL of MODELS) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      signal: AbortSignal.timeout(150000),
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'audio/mpeg', data } }, { text: PROMPTS[kind] }] }],
        generationConfig: { temperature: 0, responseMimeType: 'application/json' },
      }),
    }).catch(() => null);
    const body = r ? await r.json().catch(() => null) : null;
    const text = body?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('');
    if (r?.status === 200 && text) return { model: MODEL, ...JSON.parse(text) };
    tried.push(`${MODEL}: ${r?.status ?? 'timeout'} ${body?.error?.message?.slice(0, 120) ?? ''}`);
  }
  throw new Error(`listen: javob olinmadi — ${tried.join(' | ')}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  listen(process.argv[2], process.argv[3] ?? 'music')
    .then((r) => console.log(JSON.stringify(r, null, 1)))
    .catch((e) => {
      console.error(e.message);
      process.exit(1);
    });
}
