import { N, SR, TAU, ad, mixBufs, noise, osc, peakNorm, rng, saturate, shape, svf } from './dsp.mjs';

/**
 * Sintez qilingan cholg'ular. Har biri mono Float32Array qaytaradi (cho'qqisi ≈ 1).
 */

// ------------------------------------------------------------------ zarbli
export function kick({ f0 = 165, f1 = 47, pd = 0.038, decay = 0.3, click = 0.22, drive = 1.8, dur = 0.55 } = {}) {
  const n = N(dur);
  const out = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / SR;
    const f = f1 + (f0 - f1) * Math.exp(-t / pd);
    ph += f / SR;
    const a = Math.min(1, t / 0.0012) * Math.exp(-t / decay);
    out[i] = Math.sin(TAU * ph) * a;
  }
  saturate(out, drive);
  const c = svf(noise(0.007, 11), 3200, 0.7, 'hp');
  for (let i = 0; i < c.length; i += 1) out[i] += c[i] * click * (1 - i / c.length);
  return peakNorm(out);
}

export function clap({ seed = 3, tail = 0.1 } = {}) {
  const dur = 0.5;
  const n = N(dur);
  const nz = noise(dur, seed);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const t = i / SR;
    let e = 0;
    for (const o of [0, 0.0105, 0.021]) if (t >= o) e = Math.max(e, Math.exp(-(t - o) / 0.006));
    const tl = t >= 0.028 ? Math.exp(-(t - 0.028) / tail) * 0.55 : 0;
    out[i] = nz[i] * Math.max(e, tl);
  }
  svf(out, 1250, 0.85, 'bp');
  svf(out, 450, 0.7, 'hp');
  return peakNorm(out);
}

export function snare({ seed = 7, tone = 195, decay = 0.13, bright = 1 } = {}) {
  const dur = 0.45;
  const body = shape(osc('sine', (t) => tone * (1 + 0.4 * Math.exp(-t / 0.02)), dur), ad(0.001, 0.055));
  const nz = svf(noise(dur, seed), 1400, 0.7, 'hp');
  svf(nz, 7000 * bright, 0.7, 'lp');
  shape(nz, ad(0.001, decay));
  return peakNorm(mixBufs([body, 0.7], [nz, 1]));
}

const HAT_F = [205.3, 304.4, 369.6, 522.7, 540, 800];
export function hat({ open = false, seed = 5, decay } = {}) {
  const dur = open ? 0.5 : 0.12;
  const n = N(dur);
  const r = rng(seed);
  const out = new Float32Array(n);
  const ph = HAT_F.map(() => r());
  for (let i = 0; i < n; i += 1) {
    let v = 0;
    for (let k = 0; k < 6; k += 1) {
      ph[k] += HAT_F[k] / SR;
      ph[k] -= Math.floor(ph[k]);
      v += ph[k] < 0.5 ? 1 : -1;
    }
    out[i] = v / 6 + (r() * 2 - 1) * 0.6;
  }
  svf(out, 9800, 1.1, 'bp');
  svf(out, 6800, 0.7, 'hp');
  shape(out, ad(0.0007, decay ?? (open ? 0.15 : 0.026)));
  return peakNorm(out);
}

export function shaker({ seed = 9 } = {}) {
  const out = svf(noise(0.12, seed), 6200, 1.4, 'bp');
  shape(out, (t) => (t < 0.012 ? t / 0.012 : Math.exp(-(t - 0.012) / 0.03)));
  return peakNorm(out);
}

export function crash({ seed = 17, decay = 1.1, dur = 3.0 } = {}) {
  const n = N(dur);
  const r = rng(seed);
  const fr = Array.from({ length: 14 }, () => 300 + r() * 7000);
  const ph = fr.map(() => r());
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    let v = 0;
    for (let k = 0; k < fr.length; k += 1) {
      ph[k] += fr[k] / SR;
      ph[k] -= Math.floor(ph[k]);
      v += ph[k] < 0.5 ? 1 : -1;
    }
    out[i] = (v / fr.length) * 0.6 + (r() * 2 - 1) * 0.7;
  }
  svf(out, 3800, 0.7, 'hp');
  svf(out, 12000, 0.7, 'lp');
  shape(out, (t) => Math.min(1, t / 0.002) * (0.65 * Math.exp(-t / decay) + 0.35 * Math.exp(-t / 0.12)));
  return peakNorm(out);
}

/** Yog'och "chiq" (soat tiqillashi) — rezonansli filtrni impuls bilan urish. */
export function woodblock({ f = 1850, decay = 0.035 } = {}) {
  const n = N(0.12);
  const out = new Float32Array(n);
  out[0] = 1;
  out[1] = -0.6;
  svf(out, f, 18, 'bp');
  shape(out, ad(0.0005, decay));
  return peakNorm(out);
}

// ------------------------------------------------------------------ ohangli
/** Bas: sinus asos + filtrlangan arra (telefon karnayida ham eshitilishi uchun garmonikalar). */
export function bass(freq, dur, { cutoff = 560, drive = 1.35 } = {}) {
  const total = dur + 0.06;
  const s = osc('sine', freq, total);
  const w = osc('saw', freq, total, { cents: 4 });
  svf(w, (t) => cutoff * (0.55 + 1.6 * Math.exp(-t / 0.07)), 0.9, 'lp');
  const out = mixBufs([s, 0.9], [w, 0.3]);
  const rel = 0.025;
  shape(out, (t) => Math.min(1, t / 0.004) * (t < dur ? 1 - 0.25 * (t / dur) : 0.75 * Math.exp(-(t - dur) / rel)));
  return peakNorm(saturate(out, drive));
}

/** Yumshoq "pad": har nota uchun 3 ta biroz farqli sozlangan arra, past chastota filtri. */
export function pad(notes, dur, { attack = 0.35, release = 0.7, cutoff = 1500, detune = 10, seed = 1 } = {}) {
  const total = dur + release * 3;
  const r = rng(seed);
  const out = new Float32Array(N(total));
  for (const m of notes) {
    for (const c of [-detune, 0, detune]) {
      const v = osc('saw', m, total, { phase: r(), cents: c + (r() - 0.5) * 3 });
      for (let i = 0; i < v.length; i += 1) out[i] += v[i];
    }
  }
  svf(out, (t) => cutoff * (1 + 0.15 * Math.sin(TAU * 0.3 * t)), 0.6, 'lp');
  svf(out, 140, 0.7, 'hp');
  shape(out, (t) => (t < attack ? Math.sin((Math.PI / 2) * (t / attack)) : t < dur ? 1 : Math.exp(-(t - dur) / release)));
  return peakNorm(out);
}

/** Qisqa akkord "pluck": arralar + filtr konverti. */
export function pluck(notes, { decay = 0.2, c0 = 5200, c1 = 520, fd = 0.085, seed = 2, dur } = {}) {
  const total = dur ?? decay * 5;
  const r = rng(seed);
  const out = new Float32Array(N(total));
  for (const m of notes) {
    for (const c of [-7, 7]) {
      const v = osc('saw', m, total, { phase: r(), cents: c });
      for (let i = 0; i < v.length; i += 1) out[i] += v[i];
    }
    const sq = osc('sq', m / 2, total, { phase: r() });
    for (let i = 0; i < sq.length; i += 1) out[i] += sq[i] * 0.25;
  }
  svf(out, (t) => c1 + (c0 - c1) * Math.exp(-t / fd), 1.1, 'lp');
  shape(out, ad(0.002, decay));
  return peakNorm(out);
}

/** FM qo'ng'iroqcha / marimba. */
export function fm(freq, { ratio = 3.5, index = 2.4, idec = 0.25, dec = 1.0, dur = 2.2, attack = 0.002 } = {}) {
  const n = N(dur);
  const out = new Float32Array(n);
  let pc = 0;
  let pm = 0;
  for (let i = 0; i < n; i += 1) {
    const t = i / SR;
    pm += (freq * ratio) / SR;
    pc += freq / SR;
    const I = index * Math.exp(-t / idec);
    out[i] = Math.sin(TAU * pc + I * Math.sin(TAU * pm)) * Math.min(1, t / attack) * Math.exp(-t / dec);
  }
  return peakNorm(out);
}

export const bell = (f, o = {}) => fm(f, { ratio: 3.5, index: 2.2, idec: 0.3, dec: 1.1, dur: 2.4, ...o });
export const marimba = (f, o = {}) => fm(f, { ratio: 4, index: 1.5, idec: 0.035, dec: 0.32, dur: 0.9, ...o });

/** Karplus–Strong: tortilgan tor (pitsikato). */
export function ks(freq, { t60 = 0.5, bright = 0.55, seed = 1, dur = 1.0 } = {}) {
  const n = N(dur);
  const out = new Float32Array(n);
  const r = rng(seed);
  const P = SR / freq - 0.5;
  const L = Math.max(2, Math.round(P));
  const buf = new Float32Array(L);
  let lp = 0;
  let mean = 0;
  for (let i = 0; i < L; i += 1) {
    lp += (r() * 2 - 1 - lp) * bright;
    buf[i] = lp;
    mean += lp;
  }
  mean /= L;
  for (let i = 0; i < L; i += 1) buf[i] -= mean;
  const rho = Math.pow(0.001, 1 / (freq * t60));
  let k = 0;
  for (let i = 0; i < n; i += 1) {
    const a = buf[k];
    const b = buf[(k + 1) % L];
    out[i] = a;
    buf[k] = rho * 0.5 * (a + b);
    k = (k + 1) % L;
  }
  shape(out, (t) => Math.min(1, t / 0.001));
  return peakNorm(out);
}

// ------------------------------------------------------------------ o'tish tovushlari
/** Ko'tariluvchi shovqin + arra (riser). */
export function riser(dur, { f0 = 280, f1 = 9000, seed = 21, pitch = true } = {}) {
  const nz = noise(dur, seed);
  svf(nz, (t) => f0 * Math.pow(f1 / f0, t / dur), 2.2, 'bp');
  shape(nz, (t) => Math.pow(t / dur, 2.2));
  if (!pitch) return peakNorm(nz);
  const sw = osc('saw', (t) => 180 * Math.pow(2, (1.5 * t) / dur), dur);
  svf(sw, (t) => 400 * Math.pow(12, t / dur), 0.9, 'lp');
  shape(sw, (t) => Math.pow(t / dur, 2.6));
  return peakNorm(mixBufs([nz, 1], [sw, 0.35]));
}

/** Katta zarba: past "bum" + shovqin portlashi. */
export function impact({ dur = 2.4, seed = 13 } = {}) {
  const sub = shape(osc('sine', (t) => 28 + 70 * Math.exp(-t / 0.09), dur), (t) => Math.min(1, t / 0.002) * Math.exp(-t / 0.75));
  const nz = svf(noise(dur, seed), 1600, 0.7, 'lp');
  shape(nz, ad(0.001, 0.22));
  const k = kick({ f0: 190, f1: 42, decay: 0.4, drive: 2.4, dur: 0.8 });
  return peakNorm(mixBufs([sub, 0.9], [nz, 0.55], [k, 0.8]));
}
