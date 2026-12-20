import { Bus, N, SR, TAU, ad, dB, midi, mixBufs, noise, osc, peakNorm, reverb, rng, saturate, shape, shelf, svf, writeWav2 } from './dsp.mjs';
import * as I from './instruments.mjs';

/**
 * Ovoz effektlari — hammasi kod bilan sintez qilinadi (yuklab olingan namuna yo'q).
 * Vaqtlar kompozitsiyadagi tovush belgilaridan (cues.json) olinadi, shuning uchun
 * har bir effekt animatsiya bilan aynan bir kadrda yangraydi.
 */

/** Stereo juftlikni cho'qqisi bo'yicha me'yorlash (katta massivlarni yoyib yubormasdan). */
const norm2 = (L, R, target) => {
  let p = 0;
  for (let i = 0; i < L.length; i += 1) p = Math.max(p, Math.abs(L[i]), Math.abs(R[i]));
  const k = p ? target / p : 1;
  for (let i = 0; i < L.length; i += 1) {
    L[i] *= k;
    R[i] *= k;
  }
  return { L, R };
};

const place = (out, buf, t, g = 1) => {
  const o = Math.round(t * SR);
  for (let i = 0; i < buf.length && i + o < out.length; i += 1) out[i + o] += buf[i] * g;
};

const S = {
  /** Telefon jiringlashi: ikki ohangli elektron "trrrin". */
  ring({ dur = 0.4 }) {
    const total = dur + 0.06;
    const a = osc('sine', 1318.5, total);
    const b = osc('sine', 1661.2, total);
    const h = osc('sine', 2637, total);
    const out = new Float32Array(a.length);
    for (let i = 0; i < out.length; i += 1) {
      const t = i / SR;
      const trem = Math.pow(0.5 + 0.5 * Math.sin(TAU * 21 * t), 1.5);
      const env = Math.min(1, t / 0.006) * (t < dur ? 1 : Math.exp(-(t - dur) / 0.018));
      out[i] = (a[i] * 0.5 + b[i] * 0.42 + h[i] * 0.1) * (0.3 + 0.7 * trem) * env;
    }
    svf(out, 4200, 0.7, 'lp');
    return peakNorm(out, 0.9);
  },

  /** Telefon tebranishi (vibro). */
  buzz({ dur = 1.2 }) {
    const m = osc('saw', 152, dur);
    svf(m, 380, 0.9, 'lp');
    const rat = svf(noise(dur, 3), 2400, 2.2, 'bp');
    const out = new Float32Array(m.length);
    for (let i = 0; i < out.length; i += 1) {
      const t = i / SR;
      const ph = t % 0.62;
      const gate = ph < 0.42 ? Math.min(1, ph / 0.02) * Math.min(1, (0.42 - ph) / 0.03) : 0;
      out[i] = (m[i] * 0.85 + rat[i] * 0.2) * gate * Math.min(1, (dur - t) / 0.05);
    }
    return peakNorm(out, 0.8);
  },

  tick({ pitch = 1 }) {
    const s = shape(osc('sine', 2100 * pitch, 0.05), ad(0.0005, 0.012));
    const c = shape(svf(noise(0.01, 7), 4000, 0.7, 'hp'), ad(0.0003, 0.003));
    return peakNorm(mixBufs([s, 0.7], [c, 0.35]), 0.8);
  },

  /** Pufak "pop". */
  pop({ pitch = 1 }) {
    const f0 = 360 * pitch;
    const f1 = 1050 * pitch;
    const s = osc('sine', (t) => f0 + (f1 - f0) * Math.min(1, t / 0.028), 0.1);
    shape(s, (t) => Math.min(1, t / 0.002) * Math.exp(-t / 0.034));
    const c = shape(svf(noise(0.02, 5), 1700 * pitch, 2, 'bp'), ad(0.0005, 0.006));
    return peakNorm(mixBufs([s, 1], [c, 0.3]), 0.85);
  },

  /** Bildirishnoma: ikki notali qo'ng'iroqcha. */
  ding({ pitch = 1 }) {
    const a = I.bell(1318.5 * pitch, { dec: 0.42, dur: 1.0, index: 1.3 });
    const b = I.bell(1975.5 * pitch, { dec: 0.5, dur: 1.1, index: 1.1 });
    return peakNorm(mixBufs([a, 0.8], [b, 0.65, 0.075]), 0.8);
  },

  whoosh({ dur = 0.5, up = false, seed = 31 }) {
    const nz = noise(dur, seed);
    const f0 = up ? 450 : 2600;
    const f1 = up ? 3400 : 420;
    svf(nz, (t) => f0 * Math.pow(f1 / f0, t / dur), 1.25, 'bp');
    shape(nz, (t) => Math.pow(Math.sin(Math.PI * Math.min(1, t / dur)), 1.6));
    return peakNorm(nz, 0.8);
  },

  swish({ dur = 0.3, seed = 33 }) {
    const nz = noise(dur, seed);
    svf(nz, (t) => 1400 * Math.pow(4.2, t / dur), 1.6, 'bp');
    shape(nz, (t) => Math.pow(Math.sin(Math.PI * Math.min(1, t / dur)), 2));
    return peakNorm(nz, 0.7);
  },

  /** Katta o'tish: doira ochilishi. */
  wipe({ dur = 0.6, seed = 35 }) {
    const a = S.whoosh({ dur, up: true, seed });
    const air = svf(noise(dur, seed + 1), 600, 0.7, 'lp');
    shape(air, (t) => Math.sin(Math.PI * Math.min(1, t / dur)));
    const sh = S.shimmer({ dur: 0.5, seed: 36, mono: true });
    return peakNorm(mixBufs([a, 1], [air, 0.45], [sh, 0.25, dur * 0.4]), 0.85);
  },

  /** Teskari "so'rilish" — zarbadan oldin. */
  suck({ dur = 0.4, seed = 37 }) {
    const nz = noise(dur, seed);
    svf(nz, (t) => 380 * Math.pow(10, t / dur), 1.4, 'bp');
    shape(nz, (t) => Math.pow(Math.min(1, t / dur), 2.6) * (t > dur - 0.01 ? (dur - t) / 0.01 : 1));
    return peakNorm(nz, 0.8);
  },

  paper({ dur = 0.5, seed = 41 }) {
    const r = rng(seed);
    const nz = noise(dur, seed);
    const out = new Float32Array(nz.length);
    let g = 0;
    let target = 0;
    for (let i = 0; i < nz.length; i += 1) {
      if (i % 420 === 0) target = r() < 0.65 ? 0.3 + r() * 0.7 : 0.04;
      g += (target - g) * 0.025;
      out[i] = nz[i] * g;
    }
    svf(out, 3000, 0.75, 'bp');
    shape(out, (t) => Math.sin(Math.PI * Math.min(1, t / dur)));
    return peakNorm(out, 0.7);
  },

  slap({ pitch = 1 }) {
    const nz = shape(svf(noise(0.08, 51), 2400 * pitch, 0.8, 'lp'), ad(0.0005, 0.012));
    const th = shape(osc('sine', (t) => 170 * pitch * (1 + Math.exp(-t / 0.01)), 0.08), ad(0.001, 0.024));
    return peakNorm(mixBufs([nz, 1], [th, 0.6]), 0.8);
  },

  /** Kichik "zarb" (yozuv/belgi chiqishida). */
  hit() {
    const k = I.kick({ f0: 210, f1: 55, decay: 0.16, drive: 2.2, dur: 0.5 });
    const nz = shape(svf(noise(0.4, 61), 3200, 0.7, 'lp'), ad(0.001, 0.05));
    const cr = I.crash({ decay: 0.35, dur: 1.0, seed: 62 });
    return peakNorm(mixBufs([k, 0.9], [nz, 0.45], [cr, 0.16]), 0.9);
  },

  /** Uchqunlar — G-pentatonika baland notalari (stereo). */
  shimmer({ dur = 1.0, seed = 71, mono = false }) {
    const r = rng(seed);
    const notes = [79, 81, 83, 86, 88, 91, 93, 95];
    const len = N(dur + 0.7);
    const L = new Float32Array(len);
    const R = new Float32Array(len);
    const count = Math.round(14 * dur + 6);
    for (let k = 0; k < count; k += 1) {
      const t0 = Math.pow(r(), 1.5) * dur;
      const m = notes[Math.floor(r() * notes.length)];
      const b = I.fm(midi(m), { ratio: 2, index: 0.45, idec: 0.04, dec: 0.16 + r() * 0.2, dur: 0.6 });
      svf(b, 5200, 0.7, 'lp');
      const g = 0.22 + 0.2 * r();
      const p = mono ? 0.5 : r();
      place(L, b, t0, g * Math.cos((p * Math.PI) / 2));
      place(R, b, t0, g * Math.sin((p * Math.PI) / 2));
    }
    shape(L, (t) => Math.max(0, 1 - t / (dur + 0.7)));
    shape(R, (t) => Math.max(0, 1 - t / (dur + 0.7)));
    if (mono) return peakNorm(mixBufs([L, 1], [R, 1]), 0.7);
    return norm2(L, R, 0.7);
  },

  check({ step = 0 }) {
    const m = [79, 81, 83, 86, 88][step] ?? 86;
    const a = I.marimba(midi(m));
    const b = I.bell(midi(m + 12), { dec: 0.38, dur: 0.9, index: 0.6 });
    svf(b, 5500, 0.7, 'lp');
    return peakNorm(mixBufs([a, 0.85], [b, 0.22]), 0.7);
  },

  /** Buyurtma: chek chiqishi (printer). */
  receipt({ seed = 141 }) {
    const dur = 0.38;
    const nz = noise(dur, seed);
    shape(nz, (t) => (0.55 + 0.45 * Math.sign(Math.sin(TAU * 58 * t))) * Math.min(1, t / 0.01) * Math.min(1, (dur - t) / 0.04));
    svf(nz, 2600, 1.4, 'bp');
    const mot = shape(osc('saw', 116, dur), (t) => Math.min(1, t / 0.01) * Math.min(1, (dur - t) / 0.04));
    svf(mot, 900, 0.8, 'lp');
    return peakNorm(mixBufs([S.tick({ pitch: 1.1 }), 0.6], [nz, 0.55, 0.03], [mot, 0.25, 0.03]), 0.75);
  },

  /** Olib kelish: mashina + "bip-bip". */
  van() {
    const dur = 0.85;
    const e = osc('saw', (t) => 58 + 34 * Math.min(1, t / 0.5), dur);
    const e2 = osc('saw', (t) => 117 + 68 * Math.min(1, t / 0.5), dur, { cents: 7 });
    const eng = mixBufs([e, 0.7], [e2, 0.35]);
    svf(eng, 520, 0.7, 'lp');
    shape(eng, (t) => Math.pow(Math.sin(Math.PI * Math.min(1, t / dur)), 1.2) * (0.8 + 0.2 * Math.sin(TAU * 17 * t)));
    const h = mixBufs([osc('sq', 415.3, 0.12), 0.5], [osc('sq', 523.3, 0.12), 0.5]);
    shape(h, (t) => Math.min(1, t / 0.005) * (t < 0.1 ? 1 : Math.exp(-(t - 0.1) / 0.01)));
    svf(h, 2000, 0.7, 'lp');
    svf(h, 1400, 0.7, 'lp');
    return peakNorm(mixBufs([eng, 0.85], [h, 0.18, 0.06], [h, 0.18, 0.24]), 0.8);
  },

  /** Yuvish: suv pufakchalari. */
  water({ seed = 81 }) {
    const r = rng(seed);
    const out = new Float32Array(N(0.9));
    for (let k = 0; k < 24; k += 1) {
      const t0 = r() * 0.62;
      const f0 = 340 + r() * 900;
      const b = osc('sine', (t) => f0 * (1 + 1.8 * Math.min(1, t / 0.04)), 0.07);
      shape(b, (t) => Math.min(1, t / 0.002) * Math.exp(-t / 0.024));
      place(out, b, t0, 0.3 + 0.4 * r());
    }
    const wash = svf(noise(0.9, seed + 1), 1100, 0.6, 'lp');
    shape(wash, (t) => Math.sin(Math.PI * Math.min(1, t / 0.9)) * 0.3);
    return peakNorm(mixBufs([out, 1], [wash, 1]), 0.75);
  },

  /** Qadoqlash: quti "gup" + skotch. */
  box() {
    const th = shape(osc('sine', (t) => 72 + 60 * Math.exp(-t / 0.03), 0.3), ad(0.002, 0.09));
    const nz = shape(svf(noise(0.2, 91), 700, 0.7, 'lp'), ad(0.001, 0.04));
    const tape = noise(0.36, 92);
    const r = rng(93);
    let g = 0;
    for (let i = 0; i < tape.length; i += 1) {
      if (i % 220 === 0) g = 0.3 + r() * 0.7;
      tape[i] *= g;
    }
    svf(tape, 2300, 1.2, 'bp');
    shape(tape, (t) => Math.pow(Math.sin(Math.PI * Math.min(1, t / 0.36)), 0.8));
    return peakNorm(mixBufs([th, 0.9], [nz, 0.5], [tape, 0.32, 0.17]), 0.8);
  },

  /** Yetkazish: eshik qo'ng'irog'i "ding-dong". */
  doorbell() {
    const a = I.fm(659.3, { ratio: 2.0, index: 1.5, idec: 0.3, dec: 0.85, dur: 1.4 });
    const b = I.fm(523.3, { ratio: 2.0, index: 1.5, idec: 0.3, dec: 1.0, dur: 1.6 });
    return peakNorm(mixBufs([a, 0.8], [b, 0.8, 0.32]), 0.75);
  },

  swipe({ up = false, seed = 151 }) {
    const dur = 0.15;
    const nz = noise(dur, seed);
    svf(nz, (t) => (up ? 1300 : 1800) * Math.pow(3, t / dur), 1.5, 'bp');
    shape(nz, (t) => Math.pow(Math.sin(Math.PI * Math.min(1, t / dur)), 1.5));
    return peakNorm(nz, 0.6);
  },

  collect() {
    const out = new Float32Array(N(0.8));
    [91, 95, 98].forEach((m, i) => place(out, I.marimba(midi(m)), i * 0.05, 0.7));
    return peakNorm(out, 0.7);
  },

  /** Muvaffaqiyat: yorqin arpedjio. */
  success() {
    const out = new Float32Array(N(1.6));
    [79, 83, 86, 91].forEach((m, i) => {
      place(out, I.bell(midi(m), { dec: 0.55, dur: 1.2, index: 1.2 }), i * 0.065, 0.55);
      place(out, I.marimba(midi(m)), i * 0.065, 0.35);
    });
    return peakNorm(out, 0.75);
  },

  /** Muhr: "ka-chunk". */
  stamp() {
    const k = I.kick({ f0: 150, f1: 48, decay: 0.12, drive: 3, click: 0.6, dur: 0.4 });
    const slap = shape(svf(noise(0.15, 101), 1800, 0.7, 'lp'), ad(0.0005, 0.02));
    const mech = shape(svf(noise(0.06, 102), 3500, 1.5, 'bp'), ad(0.0005, 0.008));
    return peakNorm(mixBufs([mech, 0.4], [k, 0.9, 0.035], [slap, 0.6, 0.035]), 0.9);
  },

  /** Sanoq: raqam o'sishi bilan sekinlashuvchi "tiq"lar. */
  count({ dur = 1.2, seed = 161 }) {
    const r = rng(seed);
    const out = new Float32Array(N(dur + 0.3));
    const n = 22;
    for (let k = 0; k < n; k += 1) {
      const t0 = dur * (1 - Math.pow(1 - k / n, 1 / 3));
      const c = I.fm(3000 + r() * 600, { ratio: 2.76, index: 1.2, idec: 0.008, dec: 0.025, dur: 0.1 });
      place(out, c, t0, 0.5 + 0.3 * r());
    }
    return peakNorm(out, 0.6);
  },

  coins({ n = 6, seed = 121, spread = 0.5 }) {
    const r = rng(seed);
    const out = new Float32Array(N(spread + 0.4));
    for (let k = 0; k < n; k += 1) {
      const c = I.fm(2600 + r() * 2600, { ratio: 2.76, index: 1.8, idec: 0.01, dec: 0.06 + r() * 0.06, dur: 0.25 });
      place(out, c, r() * spread, 0.4 + 0.5 * r());
    }
    return peakNorm(out, 0.7);
  },

  /** Kassa apparati: "chik" + qo'ng'iroqcha + tangalar. */
  kaching() {
    const chk = shape(svf(noise(0.12, 111), 2500, 1.0, 'bp'), (t) => Math.min(1, t / 0.002) * Math.exp(-t / 0.03));
    const a = I.fm(2093, { ratio: 2.4, index: 2.4, idec: 0.08, dec: 0.65, dur: 1.4 });
    const b = I.fm(2637, { ratio: 2.4, index: 2.0, idec: 0.08, dec: 0.55, dur: 1.2 });
    const coins = S.coins({ n: 7, seed: 113 });
    return peakNorm(mixBufs([chk, 0.5], [a, 0.65, 0.06], [b, 0.42, 0.07], [coins, 0.42, 0.13]), 0.85);
  },

  confetti() {
    const pop = shape(svf(noise(0.1, 131), 2600, 0.7, 'lp'), ad(0.0005, 0.018));
    const th = shape(osc('sine', (t) => 120 * (1 + Math.exp(-t / 0.01)), 0.15), ad(0.001, 0.04));
    const fl = S.paper({ dur: 1.3, seed: 132 });
    return peakNorm(mixBufs([pop, 0.9], [th, 0.6], [fl, 0.32, 0.05]), 0.85);
  },

  /** Ko'p pufak birdan (stereo). */
  popcluster({ n = 6, pitch = 1, spread, seed = 171 }) {
    const r = rng(seed + n);
    const sp = spread ?? Math.min(0.3, 0.06 + n * 0.012);
    const len = N(sp + 0.2);
    const L = new Float32Array(len);
    const R = new Float32Array(len);
    for (let k = 0; k < n; k += 1) {
      const b = S.pop({ pitch: pitch * (0.85 + r() * 0.35) });
      const p = r();
      const g = 0.35 + 0.3 * r();
      const t0 = r() * sp;
      place(L, b, t0, g * Math.cos((p * Math.PI) / 2));
      place(R, b, t0, g * Math.sin((p * Math.PI) / 2));
    }
    return norm2(L, R, 0.8);
  },

  /** Sehrli "chizish" (∞). */
  sweep({ dur = 0.6 }) {
    const w = noise(dur, 181);
    svf(w, (t) => 600 * Math.pow(7, t / dur), 0.6, 'bp');
    shape(w, (t) => Math.pow(Math.sin(Math.PI * Math.min(1, t / dur)), 1.6));
    const sh = S.shimmer({ dur: dur + 0.2, seed: 182, mono: true });
    return peakNorm(mixBufs([w, 0.8], [sh, 0.45, 0.1]), 0.8);
  },
};

const GAIN = {
  ring: 0.42, buzz: 0.3, tick: 0.3, pop: 0.42, ding: 0.34, whoosh: 0.4, paper: 0.45, slap: 0.48, wipe: 0.55,
  hit: 0.62, shimmer: 0.28, suck: 0.36, swish: 0.32, receipt: 0.4, van: 0.38, water: 0.46, box: 0.58,
  doorbell: 0.44, check: 0.3, swipe: 0.2, collect: 0.32, success: 0.38, stamp: 0.75, count: 0.3, kaching: 0.52,
  popcluster: 0.36, sweep: 0.32, confetti: 0.5,
};
const MOVING = new Set(['whoosh', 'swish', 'wipe', 'suck', 'sweep']);

export function makeSfx(cues, duration, outFile) {
  const bus = new Bus(duration + 0.05);
  const send = new Bus(duration + 0.05);
  cues.forEach((c, i) => {
    const fn = S[c.type];
    if (!fn) throw new Error(`Noma'lum effekt: ${c.type}`);
    const snd = fn({ seed: 1000 + i * 7, ...c });
    const g = (GAIN[c.type] ?? 0.4) * (c.gain ?? 1);
    if (snd.L) {
      bus.add2(snd.L, snd.R, c.t, g);
      send.add2(snd.L, snd.R, c.t, g * 0.25);
      return;
    }
    if (MOVING.has(c.type)) {
      // harakatlanuvchi pan: chapdan o'ngga (yoki teskari)
      const dir = c.up ? 1 : i % 2 ? 1 : -1;
      const i0 = Math.round(c.t * SR);
      for (let k = 0; k < snd.length && i0 + k < bus.n; k += 1) {
        const p = (-0.6 + 1.2 * (k / snd.length)) * dir;
        const a = ((p + 1) * Math.PI) / 4;
        bus.L[i0 + k] += snd[k] * g * Math.cos(a) * Math.SQRT2;
        bus.R[i0 + k] += snd[k] * g * Math.sin(a) * Math.SQRT2;
      }
      send.add(snd, c.t, g * 0.2, 0);
      return;
    }
    bus.add(snd, c.t, g, c.pan ?? 0);
    send.add(snd, c.t, g * 0.2, c.pan ?? 0);
  });
  const [rl, rr] = reverb(send.L, send.R, { room: 0.55, damp: 0.5, wet: 1 });
  for (let i = 0; i < bus.n; i += 1) {
    bus.L[i] += rl[i];
    bus.R[i] += rr[i];
  }
  svf(bus.L, 60, 0.7, 'hp');
  svf(bus.R, 60, 0.7, 'hp');
  // telefon karnayida o'tkir eshitilmasin: 7 kHz dan yuqori yumshoq pasaytirish
  shelf(bus.L, 7000, -3, 'hs');
  shelf(bus.R, 7000, -3, 'hs');
  bus.normalize(dB(-1));
  writeWav2(outFile, bus.L, bus.R);
  return { file: outFile, count: cues.length };
}
