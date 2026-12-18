import { readFileSync, writeFileSync } from 'node:fs';

/** 16-bit PCM WAV o'qish/yozish (mono). */

export function readWav(file) {
  const buf = readFileSync(file);
  let pos = 12;
  let sampleRate = 24000;
  let channels = 1;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4);
    const size = buf.readUInt32LE(pos + 4);
    if (id === 'fmt ') {
      channels = buf.readUInt16LE(pos + 10);
      sampleRate = buf.readUInt32LE(pos + 12);
    }
    if (id === 'data') {
      const len = Math.min(size, buf.length - pos - 8);
      const samples = new Int16Array(len / 2);
      for (let i = 0; i < samples.length; i += 1) samples[i] = buf.readInt16LE(pos + 8 + i * 2);
      if (channels !== 1) throw new Error(`${file}: faqat mono`);
      return { sampleRate, samples };
    }
    pos += 8 + size + (size % 2);
  }
  throw new Error(`${file}: data topilmadi`);
}

export function writeWav(file, samples, sampleRate = 24000) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i += 1) data.writeInt16LE(Math.max(-32768, Math.min(32767, samples[i] | 0)), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + data.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(sampleRate, 24);
  h.writeUInt32LE(sampleRate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(data.length, 40);
  writeFileSync(file, Buffer.concat([h, data]));
}

/** Boshidagi va oxiridagi sukunatni qisqartiradi (`keep` soniya qoldiradi). */
export function trimSilence(samples, sampleRate, { threshold = 700, keep = 0.08 } = {}) {
  let a = 0;
  let b = samples.length - 1;
  while (a < b && Math.abs(samples[a]) < threshold) a += 1;
  while (b > a && Math.abs(samples[b]) < threshold) b -= 1;
  const pad = Math.round(keep * sampleRate);
  return samples.subarray(Math.max(0, a - pad), Math.min(samples.length, b + pad + 1));
}

/**
 * Sukunat oraliqlari: [{start, end}] (soniya). Qisqa oynalarda RMS hisoblanadi.
 * `minDur` dan qisqa pauzalar hisobga olinmaydi.
 */
export function silences(samples, sampleRate, { win = 0.02, db = -38, minDur = 0.22 } = {}) {
  const n = Math.round(win * sampleRate);
  const limit = 32768 * 10 ** (db / 20);
  const out = [];
  let start = null;
  for (let i = 0; i + n <= samples.length; i += n) {
    let sum = 0;
    for (let j = i; j < i + n; j += 1) sum += samples[j] * samples[j];
    const quiet = Math.sqrt(sum / n) < limit;
    const t = i / sampleRate;
    if (quiet && start === null) start = t;
    if (!quiet && start !== null) {
      if (t - start >= minDur) out.push({ start, end: t });
      start = null;
    }
  }
  if (start !== null) out.push({ start, end: samples.length / sampleRate });
  return out;
}
