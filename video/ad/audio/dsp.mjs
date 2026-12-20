import { writeFileSync } from 'node:fs';

/**
 * Kichik DSP to'plami — musiqa va effektlarni Node'da noldan sintez qilish uchun.
 * Hamma narsa 48 kHz, Float32. Tasodifiy sonlar urug'li (har safar bir xil natija).
 */

export const SR = 48000;
export const TAU = Math.PI * 2;

export function rng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const N = (sec) => Math.max(1, Math.ceil(sec * SR));
export const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
export const dB = (d) => Math.pow(10, d / 20);

/** Stereo shina: tovushlarni vaqt bo'yicha joylash. */
export class Bus {
  constructor(sec) {
    this.n = N(sec);
    this.L = new Float32Array(this.n);
    this.R = new Float32Array(this.n);
  }

  /** Mono tovushni `t` soniyaga qo'yadi; pan: -1 (chap) … 1 (o'ng), teng quvvatli. */
  add(buf, t, gain = 1, pan = 0) {
    const i0 = Math.round(t * SR);
    const a = ((Math.max(-1, Math.min(1, pan)) + 1) * Math.PI) / 4;
    const gl = Math.cos(a) * Math.SQRT2 * gain;
    const gr = Math.sin(a) * Math.SQRT2 * gain;
    const from = Math.max(0, -i0);
    const to = Math.min(buf.length, this.n - i0);
    for (let i = from; i < to; i += 1) {
      this.L[i0 + i] += buf[i] * gl;
      this.R[i0 + i] += buf[i] * gr;
    }
  }

  add2(L, R, t, gain = 1) {
    const i0 = Math.round(t * SR);
    const from = Math.max(0, -i0);
    const to = Math.min(L.length, this.n - i0);
    for (let i = from; i < to; i += 1) {
      this.L[i0 + i] += L[i] * gain;
      this.R[i0 + i] += R[i] * gain;
    }
  }

  mixInto(bus, gain = 1) {
    const n = Math.min(this.n, bus.n);
    for (let i = 0; i < n; i += 1) {
      bus.L[i] += this.L[i] * gain;
      bus.R[i] += this.R[i] * gain;
    }
  }

  /** Vaqtga bog'liq kuchaytirish (masalan, sidechain "nafas olishi"). */
  gainCurve(fn) {
    for (let i = 0; i < this.n; i += 1) {
      const g = fn(i / SR);
      this.L[i] *= g;
      this.R[i] *= g;
    }
  }

  peak() {
    let p = 0;
    for (let i = 0; i < this.n; i += 1) p = Math.max(p, Math.abs(this.L[i]), Math.abs(this.R[i]));
    return p;
  }

  normalize(target = dB(-1)) {
    const p = this.peak();
    if (p > 0) this.gainCurve(() => target / p);
    return this;
  }
}

// ------------------------------------------------------------------ osilyatorlar
function blep(t, dt) {
  if (t < dt) {
    const x = t / dt;
    return x + x - x * x - 1;
  }
  if (t > 1 - dt) {
    const x = (t - 1) / dt;
    return x * x + x + x + 1;
  }
  return 0;
}

/** type: sine | tri | saw | sq. freq — son yoki vaqt funksiyasi (Hz). */
export function osc(type, freq, sec, { phase = 0, cents = 0 } = {}) {
  const n = N(sec);
  const out = new Float32Array(n);
  const fn = typeof freq === 'function' ? freq : null;
  const mul = Math.pow(2, cents / 1200);
  let ph = phase;
  for (let i = 0; i < n; i += 1) {
    const f = (fn ? fn(i / SR) : freq) * mul;
    const dt = f / SR;
    let v;
    if (type === 'sine') v = Math.sin(TAU * ph);
    else if (type === 'tri') v = 1 - 4 * Math.abs(ph - 0.5);
    else if (type === 'saw') v = 2 * ph - 1 - blep(ph, dt);
    else v = (ph < 0.5 ? 1 : -1) + blep(ph, dt) - blep((ph + 0.5) % 1, dt);
    out[i] = v;
    ph += dt;
    ph -= Math.floor(ph);
  }
  return out;
}

export function noise(sec, seed = 1) {
  const r = rng(seed);
  const out = new Float32Array(N(sec));
  for (let i = 0; i < out.length; i += 1) out[i] = r() * 2 - 1;
  return out;
}

// ------------------------------------------------------------------ filtrlar
/**
 * Holat-o'zgaruvchan filtr (TPT SVF). f — son yoki vaqt funksiyasi; mode: lp | hp | bp | notch.
 * bp — markazda 0 dB.
 */
export function svf(buf, f, q = 0.707, mode = 'lp') {
  const fn = typeof f === 'function' ? f : null;
  const lim = (x) => Math.min(Math.max(x, 12), SR * 0.45);
  let g = fn ? 0 : Math.tan((Math.PI * lim(f)) / SR);
  const k = 1 / q;
  let ic1 = 0;
  let ic2 = 0;
  for (let i = 0; i < buf.length; i += 1) {
    if (fn && (i & 15) === 0) g = Math.tan((Math.PI * lim(fn(i / SR))) / SR);
    const a1 = 1 / (1 + g * (g + k));
    const a2 = g * a1;
    const a3 = g * a2;
    const v0 = buf[i];
    const v3 = v0 - ic2;
    const v1 = a1 * ic1 + a2 * v3;
    const v2 = ic2 + a2 * ic1 + a3 * v3;
    ic1 = 2 * v1 - ic1;
    ic2 = 2 * v2 - ic2;
    buf[i] = mode === 'lp' ? v2 : mode === 'hp' ? v0 - k * v1 - v2 : mode === 'bp' ? v1 * k : v0 - k * v1;
  }
  return buf;
}

/** Yuqori/past "polka": x + (g-1)·filtr(x). */
export function shelf(buf, f, gainDb, mode = 'hs') {
  const part = svf(Float32Array.from(buf), f, 0.707, mode === 'hs' ? 'hp' : 'lp');
  const g = dB(gainDb) - 1;
  for (let i = 0; i < buf.length; i += 1) buf[i] += part[i] * g;
  return buf;
}

// ------------------------------------------------------------------ konvertlar va yordamchilar
/** Har bir namunaga vaqt funksiyasini ko'paytiradi. */
export function shape(buf, fn) {
  for (let i = 0; i < buf.length; i += 1) buf[i] *= fn(i / SR);
  return buf;
}

/** Hujum + eksponensial so'nish. */
export const ad = (a, d) => (t) => (t < a ? t / a : Math.exp(-(t - a) / d));

/** Hujum, ushlab turish (sustain), qo'yib yuborish. */
export const asr = (a, hold, r) => (t) => (t < a ? t / a : t < hold ? 1 : Math.exp(-(t - hold) / r));

export function mixBufs(...parts) {
  const n = Math.max(...parts.map(([b]) => b.length));
  const out = new Float32Array(n);
  for (const [b, g = 1, off = 0] of parts) {
    const o = Math.round(off * SR);
    for (let i = 0; i < b.length && i + o < n; i += 1) out[i + o] += b[i] * g;
  }
  return out;
}

export function peakNorm(buf, target = 1) {
  let p = 0;
  for (let i = 0; i < buf.length; i += 1) p = Math.max(p, Math.abs(buf[i]));
  if (p > 0) for (let i = 0; i < buf.length; i += 1) buf[i] *= target / p;
  return buf;
}

export function saturate(buf, drive = 1.5) {
  const k = Math.tanh(drive);
  for (let i = 0; i < buf.length; i += 1) buf[i] = Math.tanh(buf[i] * drive) / k;
  return buf;
}

export function reverse(buf) {
  return Float32Array.from(buf).reverse();
}

// ------------------------------------------------------------------ effektlar
/** Freeverb (Jezar) — stereo. Faqat "ho'l" signal qaytaradi. */
export function reverb(L, R, { room = 0.8, damp = 0.4, width = 1, wet = 1, tail = 0 } = {}) {
  const sc = SR / 44100;
  const combT = [1116, 1188, 1277, 1356, 1422, 1491, 1557, 1617].map((x) => Math.round(x * sc));
  const apT = [556, 441, 341, 225].map((x) => Math.round(x * sc));
  const spread = Math.round(23 * sc);
  const fb = room * 0.28 + 0.7;
  const d1 = damp * 0.4;
  const d2 = 1 - d1;
  const mk = (len) => ({ b: new Float32Array(len), i: 0, s: 0 });
  const cL = combT.map(mk);
  const cR = combT.map((x) => mk(x + spread));
  const aL = apT.map(mk);
  const aR = apT.map((x) => mk(x + spread));
  const n = L.length + N(tail);
  const oL = new Float32Array(n);
  const oR = new Float32Array(n);
  const w1 = wet * (width / 2 + 0.5);
  const w2 = wet * ((1 - width) / 2);
  for (let i = 0; i < n; i += 1) {
    const inp = i < L.length ? (L[i] + R[i]) * 0.015 : 0;
    let l = 0;
    let r = 0;
    for (const c of cL) {
      const y = c.b[c.i];
      c.s = y * d2 + c.s * d1;
      c.b[c.i] = inp + c.s * fb;
      if (++c.i >= c.b.length) c.i = 0;
      l += y;
    }
    for (const c of cR) {
      const y = c.b[c.i];
      c.s = y * d2 + c.s * d1;
      c.b[c.i] = inp + c.s * fb;
      if (++c.i >= c.b.length) c.i = 0;
      r += y;
    }
    for (const a of aL) {
      const b = a.b[a.i];
      a.b[a.i] = l + b * 0.5;
      if (++a.i >= a.b.length) a.i = 0;
      l = b - l;
    }
    for (const a of aR) {
      const b = a.b[a.i];
      a.b[a.i] = r + b * 0.5;
      if (++a.i >= a.b.length) a.i = 0;
      r = b - r;
    }
    oL[i] = l * w1 + r * w2;
    oR[i] = r * w1 + l * w2;
  }
  return [oL, oR];
}

/** Ping-pong kechikish (faqat ho'l signal). */
export function pingpong(L, R, { time = 0.375, fb = 0.35, lp = 3500 } = {}) {
  const d = Math.round(time * SR);
  const bl = new Float32Array(d);
  const br = new Float32Array(d);
  const oL = new Float32Array(L.length);
  const oR = new Float32Array(L.length);
  const a = 1 - Math.exp((-TAU * lp) / SR);
  let zl = 0;
  let zr = 0;
  let k = 0;
  for (let i = 0; i < L.length; i += 1) {
    const yl = bl[k];
    const yr = br[k];
    zl += (yl - zl) * a;
    zr += (yr - zr) * a;
    bl[k] = (L[i] + R[i]) * 0.5 + zr * fb;
    br[k] = zl * fb;
    oL[i] = yl;
    oR[i] = yr;
    if (++k >= d) k = 0;
  }
  return [oL, oR];
}

/** Kompressor (stereo bog'langan, yumshoq tizza). */
export function compress(L, R, { thr = -18, ratio = 3, att = 0.006, rel = 0.15, knee = 6, makeup = 0 } = {}) {
  const aA = Math.exp(-1 / (att * SR));
  const aR = Math.exp(-1 / (rel * SR));
  let env = 0;
  for (let i = 0; i < L.length; i += 1) {
    const x = Math.max(Math.abs(L[i]), Math.abs(R[i]));
    const xd = 20 * Math.log10(x + 1e-9);
    const over = xd - thr;
    let gr = 0;
    if (2 * over <= -knee) gr = 0;
    else if (2 * Math.abs(over) < knee) gr = ((1 / ratio - 1) * (over + knee / 2) ** 2) / (2 * knee);
    else gr = (1 / ratio - 1) * over;
    env = gr < env ? aA * env + (1 - aA) * gr : aR * env + (1 - aR) * gr;
    const g = Math.pow(10, (env + makeup) / 20);
    L[i] *= g;
    R[i] *= g;
  }
}

/** Lenta to'xtashi: t0 dan boshlab tezlik 1 → 0 ga tushadi, keyin jimlik. */
export function tapeStop(bus, t0, dur, until) {
  const i0 = Math.round(t0 * SR);
  const n = Math.round(dur * SR);
  const srcL = bus.L.slice(i0, i0 + n + 2);
  const srcR = bus.R.slice(i0, i0 + n + 2);
  let pos = 0;
  for (let i = 0; i < n && i0 + i < bus.n; i += 1) {
    const rate = Math.pow(1 - i / n, 1.6);
    const p = Math.floor(pos);
    const f = pos - p;
    const fade = 1 - Math.pow(i / n, 4);
    bus.L[i0 + i] = (srcL[p] * (1 - f) + srcL[p + 1] * f) * fade;
    bus.R[i0 + i] = (srcR[p] * (1 - f) + srcR[p + 1] * f) * fade;
    pos += rate;
  }
  const end = Math.min(bus.n, Math.round(until * SR));
  for (let i = i0 + n; i < end; i += 1) {
    bus.L[i] = 0;
    bus.R[i] = 0;
  }
}

// ------------------------------------------------------------------ fayl
/** 32-bit float stereo WAV. */
export function writeWav2(file, L, R) {
  const n = L.length;
  const buf = Buffer.alloc(44 + n * 8);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 8, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(3, 20);
  buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 8, 28);
  buf.writeUInt16LE(8, 32);
  buf.writeUInt16LE(32, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 8, 40);
  for (let i = 0; i < n; i += 1) {
    buf.writeFloatLE(L[i], 44 + i * 8);
    buf.writeFloatLE(R[i], 48 + i * 8);
  }
  writeFileSync(file, buf);
}
