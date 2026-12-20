import { Bus, N, SR, compress, dB, midi, noise, pingpong, reverb, reverse, saturate, shape, shelf, svf, tapeStop, writeWav2 } from './dsp.mjs';
import * as I from './instruments.mjs';

/**
 * Fon musiqasi — to'liq original, kod bilan sintez qilinadi (Instagram mualliflik
 * huquqi muammosi yo'q).
 *
 * Tuzilishi vaqt jadvaliga bog'langan: logotip chiqishi (drop) va «450 000» zarbasi
 * (slam) orasida aniq 16 takt — temp shundan hisoblanadi (~120 BPM), shuning uchun
 * ikkala zarba ham taktning birinchi urg'usiga tushadi.
 *
 *   kirish (Em–C–Am, pitsikato, soat tiqillashi) → «Tanish holatmi?» da lenta to'xtashi →
 *   ko'tarilish (D) → DROP (G) → ritm A (G–D–Em–C) → ritm B (+marimba) → «cheksiz» →
 *   tanaffus (D, narx oldidan) → SLAM (G) → yakun (C → G, akkord so'nadi)
 */

const CH = {
  G: { root: 43, keys: [55, 59, 62, 67], pad: [55, 59, 62, 69] },
  D: { root: 38, keys: [54, 57, 62, 66], pad: [54, 57, 62, 64] },
  Em: { root: 40, keys: [55, 59, 64, 67], pad: [55, 59, 64, 66] },
  C: { root: 36, keys: [55, 60, 64, 67], pad: [55, 60, 64, 71] },
};
const PROG = ['G', 'D', 'Em', 'C', 'G', 'D', 'Em', 'C', 'G', 'D', 'Em', 'C', 'G', 'D', 'C', 'D', 'G', 'D', 'C', 'G'];
const PLUCK_16 = [0, 3, 6, 10, 12];

export function makeMusic(tl, outFile, opts = {}) {
  const drop = tl.drop;
  const bar = (tl.slam - tl.drop) / 16;
  const beat = bar / 4;
  const T = (b, bt = 0) => drop + b * bar + bt * beat;
  const dur = tl.duration + 0.05;
  const tStop = tl.lines.turn.start - 0.05;
  const tWipe = tl.lines.turn.chunks[1].t - 0.14;
  const FINAL = 19;
  const BREAK = 15;

  const drums = new Bus(dur);
  const bassB = new Bus(dur);
  const padB = new Bus(dur);
  const keys = new Bus(dur);
  const lead = new Bus(dur);
  const fx = new Bus(dur);
  const hook = new Bus(dur);
  const rev = new Bus(dur);
  const dly = new Bus(dur);
  const put = (bus, buf, t, g, pan = 0, rs = 0, ds = 0) => {
    bus.add(buf, t, g, pan);
    if (rs) rev.add(buf, t, g * rs, pan);
    if (ds) dly.add(buf, t, g * ds, pan);
  };

  // --- namunalar (bir marta)
  const K = I.kick();
  const KS = I.kick({ f0: 120, f1: 50, decay: 0.2, click: 0.08, drive: 1.2 });
  const CL = I.clap();
  const SN = I.snare();
  const CHH = [I.hat({ seed: 5 }), I.hat({ seed: 6 }), I.hat({ seed: 8 })];
  const OH = I.hat({ open: true, seed: 12 });
  const SH = I.shaker();
  const CR = I.crash();
  const WB1 = I.woodblock({ f: 1850 });
  const WB2 = I.woodblock({ f: 1480 });
  const IMP = I.impact();
  // drop va slam uchun chuqur "sub-bum" (telefon karnayida garmonikasi eshitiladi)
  const SUB = shape(I.bass(55, 1.4, { cutoff: 300, drive: 1.8 }), (t) => Math.exp(-t / 0.55));
  const kicks = [];

  // ================================================================ kirish
  {
    const pat = {
      Em: [52, 59, 55, 59, 52, 59, 55, 59],
      C: [48, 55, 52, 55, 48, 55, 52, 55],
      Am: [45, 52, 48, 52, 45, 52, 48, 52],
    };
    const bars = [['Em', -4], ['C', -3], ['Am', -2]];
    let seed = 100;
    for (const [c, b] of bars) {
      pat[c].forEach((m, i) => {
        const t = T(b, i * 0.5);
        if (t > tStop + 0.3) return;
        const acc = i % 4 === 0 ? 1 : 0.72;
        put(hook, I.ks(midi(m), { t60: 0.34, bright: 0.5, seed: seed++, dur: 0.6 }), t, 0.34 * acc, i % 2 ? 0.45 : -0.45, t < tStop ? 0.32 : 0);
        put(hook, i % 2 ? WB2 : WB1, t, 0.085, i % 2 ? 0.35 : -0.35);
      });
      for (const bt of [0, 2]) put(hook, KS, T(b, bt), 0.5);
      // past bas — sinus, tashvishli puls
      const root = { Em: 40, C: 36, Am: 45 }[c];
      for (let i = 0; i < 4; i += 1) {
        const t = T(b, i);
        if (t > tStop + 0.3) break;
        put(hook, I.bass(midi(root), beat * 0.8, { cutoff: 500, drive: 1.4 }), t, 0.32);
      }
    }
    // hook boshida qisqa "fade-in"
    hook.gainCurve((t) => Math.min(1, t / 0.06));
    // «Tanish holatmi?» — lenta to'xtashi
    tapeStop(hook, tStop, 0.55, tWipe);
  }

  // ================================================================ ko'tarilish (drop oldidan)
  {
    const t0 = tWipe;
    const t1 = drop - 0.06; // "havo" — drop oldidan qisqa jimlik
    const rs = I.riser(t1 - t0, { f0: 260, f1: 7000 });
    put(fx, rs, t0, 0.36, 0, 0.25);
    // tarang D akkordi — sekin kuchayadi
    const p = I.pad(CH.D.pad.map(midi), t1 - T(-1), { attack: (t1 - T(-1)) * 0.9, release: 0.05, cutoff: 2200, seed: 7 });
    shape(p, (t) => (t < t1 - T(-1) ? 1 : 0));
    put(padB, p, T(-1), 0.34, 0, 0.2);
    // baraban "rolli": 8 → 16 → 32 lik
    const hits = [];
    for (let i = 0; i < 4; i += 1) hits.push(T(-1, i * 0.5));
    for (let i = 0; i < 4; i += 1) hits.push(T(-1, 2 + i * 0.25));
    for (let i = 0; i < 8; i += 1) hits.push(T(-1, 3 + i * 0.125));
    hits.forEach((t, i) => {
      if (t >= t1) return;
      put(drums, SN, t, 0.12 + 0.5 * (i / hits.length) ** 1.6, 0, 0.25);
    });
    const rc = reverse(I.crash({ decay: 0.7, dur: 1.6 }));
    put(fx, rc, drop - rc.length / SR - 0.06, 0.22, 0, 0.2);
  }

  // ================================================================ ritm qismi
  const energy = (b) => (b < 2 ? 1 : b < 8 ? 2 : 3);
  for (let b = 0; b < FINAL; b += 1) {
    const c = CH[PROG[b]];
    const e = energy(b);
    const brk = b === BREAK;

    if (!brk) {
      // --- barabanlar
      for (let k = 0; k < 4; k += 1) {
        const t = T(b, k);
        if (k === 0 && (b === 0 || b === 16)) {
          put(drums, IMP, t, 0.95, 0, 0.2);
          put(drums, SUB, t, 0.55);
          kicks.push(t);
        } else if (!(b === 18 && k >= 2)) {
          put(drums, K, t, 0.82);
          kicks.push(t);
        }
        if (k % 2 === 1 && !(b === 18 && k === 3)) put(drums, CL, t, 0.42, 0, 0.28);
      }
      for (let s = 0; s < 16; s += 1) {
        const t = T(b, s * 0.25);
        const off8 = s % 4 === 2;
        if (b === 18 && s >= 8) break;
        if (e >= 2 && off8) put(drums, OH, t, 0.15, 0.2);
        else if (s % 2 === 0 || e >= 2) put(drums, CHH[s % 3], t, off8 ? 0.13 : s % 2 ? 0.055 : 0.085, -0.25);
        if (e >= 3) put(drums, SH, t, s % 2 ? 0.05 : 0.075, 0.45);
      }
      // kichik "fill"lar
      if (b === 7 || b === 11) [3.5, 3.75].forEach((bt, i) => put(drums, SN, T(b, bt), 0.22 + i * 0.1, 0, 0.2));
      if (b === 13) [3, 3.25, 3.5, 3.75].forEach((bt, i) => put(drums, SN, T(b, bt), 0.2 + i * 0.1, 0, 0.2));

      // --- bas: oraliq (offbeat) sakkizliklar, B qismida sakrash
      for (let k = 0; k < 4; k += 1) {
        if (b === 18 && k >= 2) break;
        put(bassB, I.bass(midi(c.root), beat * 0.42), T(b, k + 0.5), 0.5);
      }
      if (e >= 2) put(bassB, I.bass(midi(c.root), beat * 0.38), T(b, 0), 0.4);
      if (e >= 3 && b !== 18) put(bassB, I.bass(midi(c.root + 12), beat * 0.2), T(b, 3.75), 0.3);

      // --- akkord "pluck"lari
      for (const s of PLUCK_16) {
        if (b === 18 && s >= 8) break;
        put(keys, I.pluck(c.keys.map(midi), { decay: 0.16, seed: b * 16 + s }), T(b, s * 0.25), s === 0 ? 0.26 : 0.2, 0, 0.22, 0.14);
      }
      // --- marimba arpedjiosi (B qismi)
      if (e >= 3 && b !== 18) {
        const tones = [c.keys[0] + 12, c.keys[1] + 12, c.keys[2] + 12, c.keys[3] + 12];
        const order = [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 2, 3, 1, 2];
        order.forEach((ix, s) => put(lead, I.marimba(midi(tones[ix])), T(b, s * 0.25), s % 4 === 0 ? 0.13 : 0.09, s % 2 ? 0.4 : -0.4, 0.3));
      }
    }

    // --- pad (har taktda), tanaffusda filtr ochiladi
    {
      const p = brk
        ? I.pad(c.pad.map(midi), bar - 0.06, { attack: 0.5, release: 0.04, cutoff: 900, seed: b })
        : I.pad(c.pad.map(midi), bar, { attack: 0.08, release: 0.25, cutoff: 1500, seed: b });
      if (brk) svf(p, (t) => 700 * Math.pow(7, t / bar), 0.9, 'lp');
      put(padB, p, T(b), brk ? 0.36 : 0.2, 0, 0.22);
    }

    // --- tanaffus: shovqin ko'tarilishi, baraban rolli, teskari "crash"
    if (brk) {
      const t1 = T(b + 1) - 0.06;
      put(fx, I.riser(t1 - T(b), { f0: 300, f1: 7000, seed: 41 }), T(b), 0.32, 0, 0.25);
      const hits = [];
      for (let i = 0; i < 4; i += 1) hits.push(T(b, i * 0.5));
      for (let i = 0; i < 4; i += 1) hits.push(T(b, 2 + i * 0.25));
      for (let i = 0; i < 8; i += 1) hits.push(T(b, 3 + i * 0.125));
      hits.forEach((t, i) => t < t1 && put(drums, SN, t, 0.1 + 0.48 * (i / hits.length) ** 1.6, 0, 0.25));
      const rc = reverse(I.crash({ decay: 0.7, dur: 1.6 }));
      put(fx, rc, T(b + 1) - rc.length / SR - 0.06, 0.22, 0, 0.2);
      // bas: uzun D nota, sekin
      put(bassB, I.bass(midi(c.root), bar * 0.5, { cutoff: 420, drive: 1.3 }), T(b), 0.28);
    }

    // --- "crash" va qo'ng'iroqcha "ta-da"
    if ([0, 8, 14, 16].includes(b)) put(drums, CR, T(b), 0.3, 0.2, 0.15);
    if (b === 0 || b === 16) {
      [67, 71, 74, 79, 83].forEach((m, i) => put(lead, I.bell(midi(m)), T(b, i * 0.25), 0.2 - i * 0.015, (i - 2) * 0.25, 0.4, 0.2));
    }
  }

  // ================================================================ yakuniy akkord
  {
    const t = T(FINAL);
    const len = dur - t;
    put(drums, I.impact({ seed: 77 }), t, 0.75, 0, 0.3);
    put(drums, CR, t, 0.32, 0, 0.25);
    put(padB, I.pad(CH.G.pad.map(midi), len - 0.6, { attack: 0.02, release: 0.9, cutoff: 1800, seed: 99 }), t, 0.3, 0, 0.3);
    put(keys, I.pluck(CH.G.keys.map(midi), { decay: 0.6, c0: 4500, fd: 0.2, seed: 5, dur: len }), t, 0.3, 0, 0.35, 0.2);
    put(bassB, I.bass(midi(43), len * 0.7, { cutoff: 600, drive: 1.5 }), t, 0.45);
    [67, 71, 74, 79, 83, 86].forEach((m, i) => put(lead, I.bell(midi(m), { dec: 1.4 }), t + i * 0.07, 0.17, (i - 2.5) * 0.25, 0.45, 0.25));
  }

  // ================================================================ sidechain "nafas"
  kicks.sort((a, b) => a - b);
  const pump = (depth, rel) => {
    let k = 0;
    return (t) => {
      while (k + 1 < kicks.length && kicks[k + 1] <= t) k += 1;
      const tk = kicks[k];
      if (tk === undefined || t < tk) return 1;
      const d = t - tk;
      const a = d < 0.004 ? d / 0.004 : 1;
      return 1 - depth * a * Math.exp(-d / rel);
    };
  };
  bassB.gainCurve(pump(0.45, 0.09));
  padB.gainCurve(pump(0.55, 0.13));
  keys.gainCurve(pump(0.3, 0.1));

  // ================================================================ mastering
  if (opts.stems) {
    const stems = { drums, bassB, padB, keys, lead, fx, hook, rev, dly };
    for (const [name, b] of Object.entries(stems)) writeWav2(`${opts.stems}/${name}.wav`, b.L, b.R);
  }
  const master = new Bus(dur);
  for (const [b, g] of [[drums, 1], [bassB, 1], [padB, 1], [keys, 1], [lead, 1], [fx, 1], [hook, 1]]) b.mixInto(master, g);
  const [rl, rr] = reverb(rev.L, rev.R, { room: 0.84, damp: 0.45, width: 1, wet: 1.1 });
  const dl = pingpong(dly.L, dly.R, { time: beat * 0.75, fb: 0.32, lp: 3200 });
  for (let i = 0; i < master.n; i += 1) {
    master.L[i] += rl[i] + dl[0][i] * 0.5;
    master.R[i] += rr[i] + dl[1][i] * 0.5;
  }
  // past chastota tozaligi
  svf(master.L, 30, 0.7, 'hp');
  svf(master.R, 30, 0.7, 'hp');
  shelf(master.L, 8000, -1.5, 'hs');
  shelf(master.R, 8000, -1.5, 'hs');
  compress(master.L, master.R, { thr: -15, ratio: 2.5, att: 0.01, rel: 0.16, knee: 6 });
  saturate(master.L, 1.1);
  saturate(master.R, 1.1);
  // oxirida silliq so'nish
  const fadeLen = 1.5;
  const fadeFrom = dur - fadeLen;
  master.gainCurve((t) => (t < fadeFrom ? 1 : Math.cos(((t - fadeFrom) / fadeLen) * (Math.PI / 2)) ** 2));
  master.normalize(dB(-1));
  writeWav2(outFile, master.L, master.R);
  return { file: outFile, bpm: 60 / beat, bar };
}
