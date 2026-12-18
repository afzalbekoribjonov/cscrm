import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** Studiya ildizi — `video/`. */
export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export const PATHS = {
  root: ROOT,
  repo: join(ROOT, '..'),
  tools: join(ROOT, '.tools'),
  cache: join(ROOT, '.cache'),
  out: join(ROOT, 'out'),
  ffmpeg: join(ROOT, '.tools', 'ffmpeg', 'bin', 'ffmpeg.exe'),
  ffprobe: join(ROOT, '.tools', 'ffmpeg', 'bin', 'ffprobe.exe'),
  python: join(ROOT, '.tools', 'venv', 'Scripts', 'python.exe'),
  edgeTts: join(ROOT, '.tools', 'venv', 'Scripts', 'edge-tts.exe'),
};

/**
 * `video/.env` — faqat shu kompyuterda (gitignore). Qiymatlar HECH QACHON
 * konsolga chiqarilmaydi.
 */
let cached = null;
export function studioEnv() {
  if (cached) return cached;
  const file = join(ROOT, '.env');
  const env = {};
  if (existsSync(file)) {
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
      if (m) env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
  }
  cached = env;
  return env;
}
