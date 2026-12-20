/* CSCRM Instagram reklamasi — kompozitsiya.
 *
 * Sahifa vaqtga bog'liq "toza funksiya": AD.seek(t) har bir elementning
 * holatini faqat t (soniya) bo'yicha o'rnatadi. Render skripti har kadr
 * uchun seek() chaqirib, ekranni suratga oladi — natija har safar bir xil.
 *
 * Vaqtlar (jumla boshlari, yozuv bo'laklari) Node'da ovoz fayllaridan
 * hisoblanadi va AD.init(TL) orqali beriladi.
 */
'use strict';
(function () {
  const W = 1080;
  const H = 1920;

  // ------------------------------------------------------------------ yordamchilar
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
  const prog = (t, a, d) => clamp((t - a) / d);
  const mix = (a, b, k) => a + (b - a) * k;
  const E = {
    lin: (x) => x,
    out2: (x) => 1 - (1 - x) * (1 - x),
    out3: (x) => 1 - Math.pow(1 - x, 3),
    out5: (x) => 1 - Math.pow(1 - x, 5),
    in2: (x) => x * x,
    in3: (x) => x * x * x,
    io3: (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2),
    ioS: (x) => -(Math.cos(Math.PI * x) - 1) / 2,
    back: (x, s = 1.70158) => 1 + (s + 1) * Math.pow(x - 1, 3) + s * Math.pow(x - 1, 2),
  };
  /** So'nuvchi prujina: 0 → 1, biroz oshib ketib qaytadi. */
  function spring(t, f = 2.2, z = 0.5) {
    if (t <= 0) return 0;
    const w = 2 * Math.PI * f;
    const wd = w * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t));
  }
  function rng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function el(tag, cls, parent, html) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    if (parent) parent.appendChild(e);
    return e;
  }
  function css(e, o) {
    for (const k in o) e.style[k] = o[k];
    return e;
  }
  /** transform + opacity; ko'rinmasa display:none (chizish arzonlashadi). */
  function tf(e, o) {
    const op = o.o === undefined ? 1 : o.o;
    if (op <= 0.001) {
      if (e._shown !== false) {
        e.style.display = 'none';
        e._shown = false;
      }
      return;
    }
    if (e._shown === false) {
      e.style.display = e._disp || '';
      e._shown = true;
    }
    const x = o.x || 0;
    const y = o.y || 0;
    const s = o.s === undefined ? 1 : o.s;
    const sx = o.sx === undefined ? s : o.sx;
    const sy = o.sy === undefined ? s : o.sy;
    const r = o.r || 0;
    let t = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`;
    if (o.ry || o.rx) t += ` perspective(1600px) rotateX(${(o.rx || 0).toFixed(2)}deg) rotateY(${(o.ry || 0).toFixed(2)}deg)`;
    if (r) t += ` rotate(${r.toFixed(2)}deg)`;
    if (sx !== 1 || sy !== 1) t += ` scale(${sx.toFixed(4)},${sy.toFixed(4)})`;
    e.style.transform = t;
    e.style.opacity = op >= 0.999 ? '1' : op.toFixed(3);
  }
  const show = (e, on) => tf(e, { o: on ? 1 : 0 });

  const ICON = {
    van: 0xf87f, home: 0xf7f5, house: 0xf801, laundry: 0xf871, box: 0xf822, talk: 0xf007e, check: 0xf635,
    search: 0xf013d, payments: 0xf0058, groups: 0xf7c8, inf: 0xf55c, globe: 0xf83f, call: 0xf608,
    callEnd: 0xf602, drop: 0xf03b4, person: 0xf0071, calc: 0xf5fd, bell: 0xf0026, phone: 0xf0078,
    laptop: 0xf841, android: 0xf563, verified: 0xf026e, bolt: 0xf5ca, receipt: 0xf00e1, clean: 0xf643,
    ring: 0xf010e, clock: 0xf012b, sparkle: 0xf596, star: 0xf01d4, wallet: 0xf520, signal: 0xf017c,
    wifi: 0xf02bf, battery: 0xf5af, doorbell: 0xf6da, trophy: 0xf707, money: 0xf864, question: 0xf036b,
  };
  const ic = (name, size, color, extra = '') =>
    `<span class="mi" style="font-size:${size}px;color:${color};${extra}">${String.fromCodePoint(ICON[name])}</span>`;
  /** O'zbek lotin tutuq belgilari: o‘ g‘ va ’. */
  const typo = (s) => s.replace(/([oOgG])'/g, '$1\u2018').replace(/'/g, '\u2019');
  const mark = (s) => typo(s).replace(/\*([^*]+)\*/g, '<span class="hl">$1</span>');
  const money = (n) => Math.round(n).toLocaleString('ru-RU').replace(/\u00a0|,/g, ' ');

  // ------------------------------------------------------------------ holat
  let TL = null;
  /** Tovush belgilari: animatsiyadagi voqealar → ovoz effektlari (Node'da sintez qilinadi). */
  const CUES = [];
  const cue = (t, type, o = {}) => CUES.push({ t: Math.max(0, t), type, ...o });
  const stage = document.getElementById('stage');
  const world = el('div', 'layer', stage);
  const scenes = [];
  const imgs = {};

  // ------------------------------------------------------------------ fonlar
  const ORNAMENT = (stroke, op) =>
    `url("data:image/svg+xml;utf8,${encodeURIComponent(
      `<svg xmlns='http://www.w3.org/2000/svg' width='132' height='132' viewBox='0 0 132 132'>` +
        `<g fill='none' stroke='${stroke}' stroke-opacity='${op}' stroke-width='2'>` +
        `<rect x='40' y='40' width='52' height='52'/><rect x='40' y='40' width='52' height='52' transform='rotate(45 66 66)'/>` +
        `<circle cx='66' cy='66' r='12'/><path d='M0 66h18M114 66h18M66 0v18M66 114v18'/>` +
        `<circle cx='0' cy='0' r='8'/><circle cx='132' cy='0' r='8'/><circle cx='0' cy='132' r='8'/><circle cx='132' cy='132' r='8'/></g></svg>`,
    )}")`;

  function makeBackgrounds() {
    const bg = {};
    bg.dark = css(el('div', 'layer', world), {
      background: 'radial-gradient(1200px 900px at 50% 38%, #1A3A8A 0%, #0C1C4A 52%, #070F2B 100%)',
    });
    bg.alarm = css(el('div', 'layer', bg.dark), {
      background: 'radial-gradient(620px 620px at 50% 50%, rgba(255,77,94,0.55) 0%, rgba(255,77,94,0) 70%)',
    });
    bg.light = css(el('div', 'layer', world), {
      background: 'linear-gradient(180deg, #F6F9FF 0%, #EAF1FF 55%, #DCE8FF 100%)',
      overflow: 'hidden',
    });
    css(el('div', 'layer', bg.light), { backgroundImage: ORNAMENT('#0B5FFF', 0.07), backgroundSize: '132px 132px' });
    bg.blobs = [];
    const blobDefs = [
      ['#00C2FF', 620, 80, 260],
      ['#0B5FFF', 700, 820, 1500],
      ['#FF7A45', 460, 950, 520],
      ['#7C9CFF', 520, -80, 1250],
    ];
    for (const [c, size, x, y] of blobDefs) {
      const b = css(el('div', 'abs', bg.light), {
        width: `${size}px`,
        height: `${size}px`,
        left: `${x - size / 2}px`,
        top: `${y - size / 2}px`,
        borderRadius: '50%',
        background: `radial-gradient(circle, ${c}40 0%, ${c}00 68%)`,
      });
      bg.blobs.push(b);
    }
    bg.brand = css(el('div', 'layer', world), {
      background: 'linear-gradient(165deg, #0A2470 0%, #0B4FE0 52%, #0AA6F5 100%)',
      overflow: 'hidden',
    });
    css(el('div', 'layer', bg.brand), { backgroundImage: ORNAMENT('#FFFFFF', 0.06), backgroundSize: '132px 132px' });
    bg.rays = css(el('div', 'abs', bg.brand), {
      width: '2600px',
      height: '2600px',
      left: `${540 - 1300}px`,
      top: `${800 - 1300}px`,
      borderRadius: '50%',
      background:
        'repeating-conic-gradient(from 0deg, rgba(255,255,255,0.085) 0deg 9deg, rgba(255,255,255,0) 9deg 24deg)',
      WebkitMaskImage: 'radial-gradient(circle, #000 0%, rgba(0,0,0,0.6) 30%, transparent 62%)',
    });
    bg.brandGlow = css(el('div', 'layer', bg.brand), {
      background: 'radial-gradient(760px 760px at 50% 42%, rgba(120,210,255,0.45) 0%, rgba(120,210,255,0) 70%)',
    });
    bg.sparkles = [];
    const r = rng(7);
    for (let i = 0; i < 26; i += 1) {
      const s = 18 + r() * 34;
      const sp = el(
        'div',
        'abs',
        bg.brand,
        `<svg width="${s}" height="${s}" viewBox="0 0 24 24"><path d="M12 0 L14.2 9.8 L24 12 L14.2 14.2 L12 24 L9.8 14.2 L0 12 L9.8 9.8 Z" fill="#fff"/></svg>`,
      );
      css(sp, { left: `${r() * 1040}px`, top: `${120 + r() * 1500}px` });
      sp._ph = r() * Math.PI * 2;
      sp._sp = 1.2 + r() * 2.2;
      bg.sparkles.push(sp);
    }
    bg.end = css(el('div', 'layer', world), {
      background: 'linear-gradient(170deg, #0B5FFF 0%, #1A7BFF 45%, #00C2FF 100%)',
      overflow: 'hidden',
    });
    css(el('div', 'layer', bg.end), { backgroundImage: ORNAMENT('#FFFFFF', 0.07), backgroundSize: '132px 132px' });
    bg.endGlow = css(el('div', 'layer', bg.end), {
      background: 'radial-gradient(700px 700px at 50% 30%, rgba(255,255,255,0.35) 0%, rgba(255,255,255,0) 70%)',
    });
    bg.ring = css(el('div', 'abs', world), {
      width: '200px',
      height: '200px',
      borderRadius: '50%',
      border: '22px solid rgba(255,255,255,0.85)',
      left: '0px',
      top: '0px',
    });
    return bg;
  }

  // ------------------------------------------------------------------ telefon
  const SHOT_W = 468;
  const SHOT_SCALE = SHOT_W / 975;
  const SHOT_H = 2110 * SHOT_SCALE;
  const PHONE_W = 500;
  const PHONE_H = 16 * 2 + 40 + SHOT_H;

  function makePhone(parent) {
    const root = css(el('div', 'phone', parent), {
      height: `${PHONE_H}px`,
      left: `${540 - PHONE_W / 2}px`,
      top: `${960 - PHONE_H / 2}px`,
    });
    el('div', 'phone-body', root);
    for (const [side, top, h] of [
      ['left', 230, 70],
      ['left', 320, 110],
      ['left', 450, 110],
      ['right', 330, 160],
    ]) {
      css(el('div', 'phone-btn', root), { [side]: '-5px', top: `${top}px`, height: `${h}px` });
    }
    const screen = el('div', 'phone-screen', root);
    el('div', 'phone-island', root);
    el('div', 'phone-glare', root);
    const bar = el(
      'div',
      'statusbar',
      screen,
      `<span>9:41</span><span>${ic('signal', 19, '#0E1726')}${ic('wifi', 19, '#0E1726')}${ic('battery', 21, '#0E1726', 'transform:rotate(90deg)')}</span>`,
    );
    const shots = el('div', 'shots', screen);
    const over = el('div', 'screen-over', screen);
    return { root, screen, bar, shots, over, imgs: {} };
  }

  function phoneShot(ph, name) {
    if (!ph.imgs[name]) {
      const im = el('img', '', ph.shots);
      im.src = `/shots/${name}.png`;
      im.decoding = 'sync';
      ph.imgs[name] = im;
      tf(im, { o: 0 });
    }
    return ph.imgs[name];
  }

  /**
   * Telefon ekranidagi suratlar ketma-ketligi: [[vaqt, nom, yo'nalish], ...].
   * Almashinuv 0.34 s: yangi surat yon tomondan (yoki pastdan) suriladi.
   */
  function renderShots(ph, t, seq) {
    let cur = -1;
    for (let i = 0; i < seq.length; i += 1) if (t >= seq[i][0]) cur = i;
    const state = {};
    if (cur >= 0) {
      const [t0, name, dir = 'left'] = seq[cur];
      const k = E.out3(prog(t, t0, 0.34));
      const prevName = cur > 0 ? seq[cur - 1][1] : null;
      if (prevName && prevName !== name && k < 1) {
        state[prevName] = dir === 'up' ? { y: -SHOT_H * 0.2 * k, o: 1 } : { x: -SHOT_W * 0.32 * k, o: 1 };
        state[name] = dir === 'up' ? { y: SHOT_H * (1 - k), o: 1 } : { x: SHOT_W * (1 - k), o: 1 };
      } else state[name] = { o: 1 };
    }
    for (const n in ph.imgs) tf(ph.imgs[n], state[n] || { o: 0 });
  }

  /** Surat koordinatasi (asl px, 975 kenglik) → telefon ekrani koordinatasi. */
  const sx = (v) => v * SHOT_SCALE;
  const sy = (v) => 40 + v * SHOT_SCALE;

  // ------------------------------------------------------------------ yozuvlar
  function makeCaptions(parent) {
    const items = [];
    const skip = new Set(TL.noCaption || []);
    for (const id of TL.captionLines) {
      const line = TL.lines[id];
      line.chunks.forEach((c, i) => {
        if (skip.has(`${id}:${i}`)) return;
        const next = line.chunks[i + 1];
        const end = next ? next.t : line.end + 0.3;
        const wrap = css(el('div', 'cap', parent), { top: 'auto', bottom: '360px' });
        el('div', 'cap-box', wrap, mark(c.text));
        items.push({ wrap, t0: c.t, t1: end, i });
      });
    }
    return {
      render(t) {
        for (const it of items) {
          if (t < it.t0 - 0.02 || t > it.t1 + 0.14) {
            tf(it.wrap, { o: 0 });
            continue;
          }
          const a = spring(t - it.t0, 3.0, 0.55);
          const out = prog(t, it.t1, 0.12);
          tf(it.wrap, {
            y: (1 - a) * 46 - out * 20,
            s: mix(0.72, 1, a) * (1 - out * 0.06),
            r: (1 - a) * (it.i % 2 ? 3 : -3),
            o: clamp(a * 3) * (1 - out),
          });
        }
      },
    };
  }

  // ------------------------------------------------------------------ 1) hook: qo'ng'iroqlar
  function sceneHook() {
    const g = el('div', 'layer', world);
    const C1 = TL.callers.c1;
    const C2 = TL.callers.c2;
    const turn = TL.lines.turn;

    const pill = el(
      'div',
      'pill',
      g,
      `${ic('bell', 44, '#fff')}<span>${typo('Gilam yuvish sexi egalari, diqqat!')}</span>`,
    );
    css(pill, {
      left: '90px', top: '214px', width: '900px', justifyContent: 'center', height: '92px', padding: '0 30px',
      background: 'linear-gradient(90deg,#FF4D5E,#FF7A45)', color: '#fff', fontSize: '44px',
      boxShadow: '0 18px 40px -12px rgba(255,77,94,0.6)', boxSizing: 'border-box',
    });

    // Kiruvchi qo'ng'iroq oynasi (telefon ichida, surat emas).
    const ph = makePhone(g);
    css(ph.bar, { background: 'transparent', color: '#fff' });
    ph.bar.querySelectorAll('.mi').forEach((m) => (m.style.color = '#fff'));
    const ui = css(el('div', 'layer', ph.screen), {
      width: '468px', height: `${PHONE_H - 32}px`, background: 'linear-gradient(180deg,#22314F 0%,#0F172A 70%)',
    });
    ph.screen.insertBefore(ui, ph.bar);
    ph.shots.style.display = 'none';
    const callers = [
      { name: 'Rustam aka', num: 'Mobil', ini: 'RA', grad: 'linear-gradient(135deg,#38BDF8,#0B5FFF)' },
      { name: 'Aziza opa', num: 'Mobil', ini: 'AO', grad: 'linear-gradient(135deg,#FB7185,#F59E0B)' },
    ];
    const cards = callers.map((c) => {
      const box = css(el('div', 'layer', ui), { width: '468px', height: '100%' });
      el('div', 'abs', box, `<div style="width:468px;text-align:center;color:#9FB3D1;font-weight:600;font-size:24px">${typo('Kiruvchi qo\'ng\'iroq')}</div>`).style.top = '120px';
      const rings = [];
      for (let i = 0; i < 3; i += 1) {
        rings.push(css(el('div', 'abs', box), {
          left: '134px', top: '214px', width: '200px', height: '200px', borderRadius: '50%',
          border: '4px solid rgba(255,255,255,0.35)',
        }));
      }
      css(el('div', 'abs avatar', box, c.ini), {
        left: '144px', top: '224px', width: '180px', height: '180px', background: c.grad, fontSize: '64px',
        boxShadow: '0 16px 40px -10px rgba(0,0,0,0.5)', display: 'flex',
      });
      el('div', 'abs', box, `<div style="width:468px;text-align:center;color:#fff;font-weight:800;font-size:48px">${typo(c.name)}</div>`).style.top = '450px';
      el('div', 'abs', box, `<div style="width:468px;text-align:center;color:#9FB3D1;font-weight:500;font-size:27px">${typo('qo\'ng\'iroq qilmoqda…')}</div>`).style.top = '520px';
      el('div', 'abs', box, `<div style="width:468px;text-align:center;color:#C8D4E6;font-weight:600;font-size:26px">${c.num}</div>`).style.top = '566px';
      const dec = css(el('div', 'abs avatar', box, ic('callEnd', 50, '#fff')), {
        left: '74px', top: '820px', width: '112px', height: '112px', background: '#EF4444', display: 'flex',
      });
      const acc = css(el('div', 'abs avatar', box, ic('call', 50, '#fff')), {
        left: '282px', top: '820px', width: '112px', height: '112px', background: '#22C55E', display: 'flex',
      });
      return { box, rings, dec, acc };
    });
    const badge = css(el('div', 'abs avatar', ph.root, '1'), {
      left: '418px', top: '-22px', width: '96px', height: '96px', background: '#FF2D46', fontSize: '44px',
      border: '6px solid #0C1C4A', zIndex: 10, display: 'flex',
    });

    const bubbles = [
      { el: el('div', 'bubble tl', g, typo('Alo!')), x: 600, y: 420, t0: C1.start, t1: C1.q - 0.05, small: true },
      { el: el('div', 'bubble tl big', g, typo('Gilamim qachon<br>tayyor bo\'ladi?')), x: 420, y: 316, t0: C1.q, t1: 99 },
      { el: el('div', 'bubble br big', g, typo('Gilamlarimni qachon<br>olib kelasizlar?')), x: 50, y: 1310, t0: C2.speech, t1: 99 },
      { el: el('div', 'bubble mini tr', g, typo('Narxi qancha?')), x: 36, y: 560, t0: C2.start + 0.95, t1: 99 },
      { el: el('div', 'bubble mini tl', g, typo('Qayerda qoldi?')), x: 640, y: 1090, t0: C2.start + 1.3, t1: 99 },
      { el: el('div', 'bubble mini tr', g, typo('Bugun olib kelasizmi?')), x: 26, y: 850, t0: C2.start + 1.62, t1: 99 },
    ];
    for (const b of bubbles) css(b.el, { left: `${b.x}px`, top: `${b.y}px` });
    const badgeSteps = [
      [0.1, 1], [C2.start - 0.15, 2], [C2.start + 0.95, 5], [C2.start + 1.3, 9], [C2.start + 1.62, 14], [C2.start + 1.9, 19],
    ];
    const ringWin = [
      [0.0, 1.55],
      [C2.start - 0.25, C2.start + 1.0],
    ];
    const exitT = turn.start - 0.05;
    const flip = C2.start - 0.15;
    const tWipe = turn.chunks[1].t - 0.14;
    ringWin.push([turn.start + 0.5, tWipe]);
    cue(0.0, 'ring', { dur: 0.36 });
    cue(0.0, 'buzz', { dur: 1.5 });
    cue(C2.start - 0.25, 'ring', { dur: 0.42 });
    cue(C2.start - 0.25, 'buzz', { dur: 1.2 });
    cue(turn.start + 0.5, 'buzz', { dur: tWipe - turn.start - 0.5, gain: 0.5 });
    badgeSteps.forEach(([bt], i) => cue(bt, 'tick', { pitch: 1 + i * 0.08 }));
    bubbles.forEach((b, i) => cue(b.t0, b.el.classList.contains('mini') ? 'ding' : 'pop', { pitch: 0.9 + i * 0.07, pan: b.x < 400 ? -0.4 : 0.4 }));
    cue(exitT, 'whoosh', { dur: 0.5, gain: 0.7 });

    scenes.push((t) => {
      if (t > turn.chunks[1].t + 0.6) {
        tf(g, { o: 0 });
        return;
      }
      tf(g, { o: 1 });
      // Hook tugagach: telefon o'ngga kichrayadi, pufaklar uchib ketadi.
      const ex = E.io3(prog(t, exitT, 0.5));
      // Jiringlash — tebranish.
      let shake = 0;
      for (const [a, b] of ringWin) {
        if (t >= a && t <= b) shake = Math.sin(t * 2 * Math.PI * 17) * (0.6 + 0.4 * Math.sin(t * 9)) * (1 - ex * 0.5);
      }
      const enter = spring(t - 0.0, 1.6, 0.62);
      const ex2 = E.in3(prog(t, tWipe, 0.4));
      tf(ph.root, {
        x: mix(0, 340, ex) + shake * 7 + ex2 * 300,
        y: mix(70 + (1 - enter) * 500, -400, ex) - ex2 * 900,
        s: mix(0.95, 0.42, ex),
        r: shake * 2.6 + ex * 9 + ex2 * 20,
        o: ex2 >= 1 ? 0 : 1,
      });
      tf(pill, { y: (1 - spring(t - 0.08, 2.2, 0.55)) * -260 - ex * 300, o: clamp((t - 0.05) * 6) * (1 - ex) });
      // Qo'ng'iroq qiluvchi almashinadi.
      const fk = E.io3(prog(t, flip, 0.32));
      tf(cards[0].box, { y: -fk * 160, o: 1 - fk });
      tf(cards[1].box, { y: (1 - fk) * 160, o: fk });
      for (const c of cards) {
        c.rings.forEach((r, i) => {
          const ph2 = ((t * 0.9 + i / 3) % 1 + 1) % 1;
          tf(r, { s: 1 + ph2 * 0.9, o: (1 - ph2) * 0.9 });
        });
        const pulse = 1 + 0.08 * Math.max(0, Math.sin(t * 10));
        tf(c.acc, { s: pulse, y: -Math.abs(Math.sin(t * 5)) * 10 });
      }
      let n = 0;
      for (const [bt, v] of badgeSteps) if (t >= bt) n = v;
      const last = badgeSteps.filter(([bt]) => t >= bt).pop();
      const bp = last ? spring(t - last[0], 3, 0.4) : 0;
      if (badge._n !== n) {
        badge.textContent = String(n);
        badge._n = n;
      }
      tf(badge, { s: n ? 0.6 + 0.4 * bp : 0, o: n ? 1 : 0 });
      bubbles.forEach((b, i) => {
        const vis = t >= b.t0 && t <= b.t1;
        if (!vis) {
          tf(b.el, { o: 0 });
          return;
        }
        const a = spring(t - b.t0, 2.8, 0.5);
        const away = E.in2(prog(t, exitT - 0.05 + i * 0.03, 0.4));
        const dir = b.x < 400 ? -1 : 1;
        tf(b.el, {
          s: mix(0.4, 1, a) * (1 - away * 0.4),
          r: (1 - a) * (i % 2 ? 10 : -10) + Math.sin(t * 2 + i) * 1.2,
          x: away * dir * 500,
          y: Math.sin(t * 1.7 + i) * 6 - away * 120,
          o: clamp(a * 4) * (1 - away),
        });
      });
    });

    // Fon: qorong'i + qizil "signal" nuri.
    return g;
  }

  // ------------------------------------------------------------------ 2) "Tanish holatmi?" — daftar
  function sceneTurn() {
    const g = el('div', 'layer', world);
    const turn = TL.lines.turn;
    const note = css(el('div', 'abs', g), { left: '150px', top: '520px', width: '640px', height: '760px' });
    const lines = Array.from({ length: 14 }, (_, i) => `<line x1="24" x2="616" y1="${110 + i * 46}" y2="${110 + i * 46}" stroke="#CFE0F5" stroke-width="2"/>`).join('');
    note.innerHTML = `
      <svg width="640" height="760" viewBox="0 0 640 760" style="position:absolute;left:0;top:0;filter:drop-shadow(0 30px 50px rgba(0,0,0,0.45))">
        <rect x="8" y="8" width="624" height="744" rx="22" fill="#FFFDF6"/>
        ${lines}
        <line x1="96" x2="96" y1="20" y2="740" stroke="#F3A0A0" stroke-width="3"/>
        ${Array.from({ length: 9 }, (_, i) => `<circle cx="40" cy="${70 + i * 80}" r="11" fill="#0C1C4A" opacity="0.85"/>`).join('')}
        <circle cx="520" cy="610" r="58" fill="none" stroke="#B07A4A" stroke-opacity="0.35" stroke-width="10"/>
      </svg>
      <div style="position:absolute;left:118px;top:70px;width:500px;font-family:'Ink Free','Segoe Print',cursive;color:#1D3A8A;font-size:38px;line-height:46px;">
        <div>${typo('Rustam aka — 2 gilam')}</div>
        <div style="position:relative">${typo('Aziza opa 18:00 ??')}<svg width="330" height="30" style="position:absolute;left:0;top:14px"><path d="M2 18 Q80 4 160 16 T326 10" stroke="#E11D48" stroke-width="5" fill="none"/></svg></div>
        <div>${typo('Qarz: 150 000 ?')}</div>
        <div>${typo('Bahodir — qaysi kun?!')}</div>
        <div style="color:#E11D48">${typo('Jasur maoshi = ???')}</div>
        <div>${typo('5 ta gilam qayerda?')}</div>
        <div style="opacity:.8">${typo('Sardor → Sergeli')}</div>
        <div style="opacity:.7">${typo('3,2 x 4 = ?')}</div>
      </div>
      <svg width="640" height="760" style="position:absolute;left:0;top:0"><path d="M140 560 C220 520, 260 600, 340 556 S470 520, 560 580" stroke="#1D3A8A" stroke-width="4" fill="none" opacity="0.7"/><path d="M150 610 C240 650, 300 590, 380 640" stroke="#1D3A8A" stroke-width="4" fill="none" opacity="0.6"/></svg>`;
    const sticky1 = css(el('div', 'abs center', g, `<div style="font-family:'Ink Free','Segoe Print',cursive;font-size:40px;line-height:46px;color:#7A4B00;text-align:center">${typo('Gilam<br>qayerda???')}</div>`), {
      left: '700px', top: '900px', width: '300px', height: '280px', background: '#FFE066', borderRadius: '10px',
      boxShadow: '0 24px 40px -14px rgba(0,0,0,0.5)',
    });
    const sticky2 = css(el('div', 'abs center', g, `<div style="font-family:'Ink Free','Segoe Print',cursive;font-size:38px;line-height:44px;color:#8A1538;text-align:center">${typo('Pulini<br>oldikmi?')}</div>`), {
      left: '70px', top: '1150px', width: '280px', height: '250px', background: '#FFB3C6', borderRadius: '10px',
      boxShadow: '0 24px 40px -14px rgba(0,0,0,0.5)',
    });
    // «Endi hammasi OSON!» — brend fon ochilganda markazda.
    const big = el('div', 'layer', g);
    const bigL1 = css(el('div', 'abs', big, typo('Endi hammasi')), {
      left: '0px', top: '700px', width: '1080px', textAlign: 'center', color: '#fff', fontWeight: 800,
      fontSize: '104px', letterSpacing: '-1.5px', textShadow: '0 18px 44px rgba(4,20,70,0.35)',
    });
    const bigL2 = css(el('div', 'abs center', big, 'OSON!'), {
      left: '220px', top: '850px', width: '640px', height: '230px', borderRadius: '48px',
      background: 'linear-gradient(90deg,#FF4D5E,#FF7A45)', color: '#fff', fontWeight: 800, fontSize: '170px',
      letterSpacing: '4px', boxShadow: '0 30px 70px -18px rgba(255,77,94,0.7)',
    });
    const t0 = turn.start;
    const tWipe = turn.chunks[1].t - 0.14;
    const tBig = Math.max(turn.chunks[1].t, tWipe + 0.26);
    const tPill = Math.max(TL.marks.oson - 0.04, tBig + 0.2);
    const tEnd = TL.lines.reveal.start;
    cue(t0, 'paper', { dur: 0.55 });
    cue(t0 + 0.3, 'slap', { pan: 0.4 });
    cue(t0 + 0.46, 'slap', { pan: -0.4, pitch: 0.9 });
    cue(tWipe, 'wipe', { dur: 0.6 });
    cue(tBig, 'pop', { pitch: 0.8, gain: 0.8 });
    cue(tPill, 'hit', { gain: 0.8 });
    cue(tPill, 'shimmer', { dur: 0.8, gain: 0.6 });
    cue(tEnd - 0.32, 'suck', { dur: 0.34 });
    scenes.push((t) => {
      if (t < t0 - 0.1 || t > tEnd + 0.3) {
        tf(g, { o: 0 });
        return;
      }
      tf(g, { o: 1 });
      // Doira ochilganda daftar va qog'ozlar pastga uchib ketadi.
      const ex = E.in3(prog(t, tWipe - 0.05, 0.3));
      const a = spring(t - t0, 1.7, 0.6);
      tf(note, { y: (1 - a) * 900 + ex * 1500, r: mix(-14, -5, a) + Math.sin(t * 2) * 0.6 - ex * 25, o: ex >= 1 ? 0 : 1 });
      const b = spring(t - t0 - 0.22, 2.2, 0.5);
      tf(sticky1, { x: ex * 700, y: (1 - b) * -700 + ex * 900, r: mix(30, 8, b) + ex * 60, s: mix(0.6, 1, b), o: ex >= 1 ? 0 : clamp(b * 3) });
      const c = spring(t - t0 - 0.38, 2.2, 0.5);
      tf(sticky2, { x: -ex * 700, y: (1 - c) * 700 + ex * 900, r: mix(-30, -9, c) - ex * 60, s: mix(0.6, 1, c), o: ex >= 1 ? 0 : clamp(c * 3) });
      // Katta yozuv: kiradi, logotip chiqishidan oldin kattalashib "ichidan o'tamiz".
      const k1 = spring(t - tBig, 2.4, 0.5);
      const k2 = spring(t - tPill, 2.6, 0.42);
      const zo = E.in3(prog(t, tEnd - 0.2, 0.26));
      tf(big, { s: 1 + zo * 1.6, o: t < tBig ? 0 : 1 - zo });
      tf(bigL1, { y: (1 - k1) * 90, o: clamp(k1 * 3) });
      tf(bigL2, { s: t < tPill ? 0 : mix(0.3, 1, k2) * (1 + 0.03 * Math.sin(t * 9)), r: -3 + (1 - k2) * 14, o: clamp(k2 * 3) });
    });
    return g;
  }

  // ------------------------------------------------------------------ 3) logotip
  function makeLogo(parent, size) {
    const tile = css(el('div', 'abs center', parent), {
      width: `${size}px`, height: `${size}px`, borderRadius: `${size * 0.22}px`,
      background: 'linear-gradient(160deg,#123A94 0%,#0B2E77 60%,#09245F 100%)',
      boxShadow: `0 ${size * 0.12}px ${size * 0.3}px -${size * 0.06}px rgba(4,14,40,0.6), inset 0 0 0 ${Math.max(2, size * 0.012)}px rgba(255,255,255,0.14)`,
      flexDirection: 'column', fontFamily: 'Logo', fontWeight: 900, lineHeight: 0.86,
    });
    el('div', '', tile, 'CS').style.cssText = `color:#FF4F55;font-size:${size * 0.44}px;letter-spacing:-${size * 0.01}px`;
    el('div', '', tile, 'CRM').style.cssText = `color:#fff;font-size:${size * 0.33}px;margin-top:${size * 0.03}px;letter-spacing:-${size * 0.006}px`;
    return tile;
  }

  function sceneReveal(bg) {
    const g = el('div', 'layer', world);
    const R = TL.lines.reveal;
    const t0 = R.start;
    const shock = css(el('div', 'abs', g), {
      left: '390px', top: '460px', width: '300px', height: '300px', borderRadius: '50%',
      border: '10px solid rgba(255,255,255,0.9)',
    });
    const halo = css(el('div', 'abs', g), {
      left: '190px', top: '260px', width: '700px', height: '700px', borderRadius: '50%',
      background: 'radial-gradient(circle, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0) 65%)',
    });
    const logo = makeLogo(g, 330);
    css(logo, { left: `${540 - 165}px`, top: `${610 - 165}px` });
    const words = typo('gilam yuvish | biznesingiz uchun').split(' ');
    const line1 = css(el('div', 'abs', g), {
      left: '0px', top: '850px', width: '1080px', textAlign: 'center', color: '#fff', fontWeight: 800,
      fontSize: '76px', letterSpacing: '-1px', lineHeight: '1.12',
    });
    const wEls = words.filter((w) => w !== '|').map((w, i) => {
      if (i === 2) el('br', '', line1);
      const s = el('span', '', line1, w);
      css(s, { display: 'inline-block', margin: '0 12px' });
      s._disp = 'inline-block';
      return s;
    });
    // Ikkinchi qator: "aqlli yordamchi" — marjon rang.
    const pill = css(el('div', 'abs center', g, typo('aqlli yordamchi')), {
      left: '190px', top: '1060px', width: '700px', height: '124px', borderRadius: '30px',
      background: 'linear-gradient(90deg,#FF4D5E,#FF7A45)', color: '#fff', fontWeight: 800, fontSize: '72px',
      boxShadow: '0 24px 50px -12px rgba(255,77,94,0.6)', letterSpacing: '-0.5px',
    });
    const stars = [];
    const r = rng(11);
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2 + r() * 0.3;
      const d = 230 + r() * 120;
      const s = 26 + r() * 26;
      const st = el('div', 'abs', g, `<svg width="${s}" height="${s}" viewBox="0 0 24 24"><path d="M12 0 L14.2 9.8 L24 12 L14.2 14.2 L12 24 L9.8 14.2 L0 12 L9.8 9.8 Z" fill="#fff"/></svg>`);
      css(st, { left: `${540 + Math.cos(a) * d - s / 2}px`, top: `${610 + Math.sin(a) * d - s / 2}px` });
      st._d = r() * 0.4;
      stars.push(st);
    }
    const tExit = TL.lines.journey.start - 0.6;
    const c1 = R.chunks[1].t;
    const c2 = R.chunks[2].t;
    cue(t0, 'shimmer', { dur: 1.4 });
    wEls.forEach((w, i) => cue(c1 + i * 0.12, 'tick', { pitch: 1.3 + i * 0.1, gain: 0.45 }));
    cue(c2, 'pop', { pitch: 1.1 });
    cue(tExit - 0.05, 'whoosh', { dur: 0.6, up: true });
    scenes.push((t) => {
      if (t < t0 - 0.05 || t > tExit + 0.7) {
        tf(g, { o: 0 });
        return;
      }
      // Yorug' fon pastdan chiqqanda butun brend paneli (logotip, shior) bilan birga yuqoriga suriladi.
      const push = E.io3(prog(t, TL.lines.journey.start - 0.62, 0.6));
      tf(g, { y: -push * H, o: 1 });
      const ex = 0;
      const a = spring(t - t0, 2.0, 0.42);
      const bump = R.chunks[0] ? spring(t - R.chunks[0].t, 3.2, 0.35) : 1;
      tf(logo, {
        s: a * (1 + 0.05 * Math.sin(Math.PI * clamp(bump))) * (1 - ex * 0.5),
        r: (1 - a) * -16,
        y: -ex * 700 + Math.sin(t * 2.2) * 6,
        o: 1 - ex,
      });
      const sk = prog(t, t0, 0.7);
      tf(shock, { s: mix(0.6, 3.4, E.out3(sk)), o: sk > 0 && sk < 1 ? (1 - sk) * 0.9 : 0 });
      tf(halo, { s: 0.6 + 0.4 * a, o: clamp(a) * (0.55 + 0.15 * Math.sin(t * 3)) * (1 - ex) });
      stars.forEach((st, i) => {
        const k = prog(t, t0 + 0.05 + st._d, 0.9);
        tf(st, { s: Math.sin(Math.PI * k) * 1.1, r: k * 160, o: k > 0 && k < 1 ? 1 : 0 });
      });
      wEls.forEach((w, i) => {
        const k = spring(t - (c1 + i * 0.12), 2.6, 0.55);
        tf(w, { y: (1 - k) * 60 - ex * 700, o: clamp(k * 3) * (1 - ex) });
      });
      const p = spring(t - c2, 2.4, 0.45);
      tf(pill, { s: mix(0.5, 1, p) * (1 - ex * 0.3), r: (1 - p) * 8 - 2, y: -ex * 700, o: clamp(p * 3) * (1 - ex) });
    });
    return g;
  }

  // ------------------------------------------------------------------ 4-7) telefon sahnalari
  function scenePhone() {
    const g = el('div', 'layer', world);
    const J = TL.lines.journey;
    const S = TL.lines.status;
    const Cl = TL.lines.call;
    const P = TL.lines.pay;
    const U = TL.lines.unlimited;

    // --- Bosqichlar chizig'i (yuqorida) ---
    const track = el('div', 'layer', g);
    const XS = [150, 345, 540, 735, 930];
    const TY = 300;
    const stations = [
      ['receipt', 'Buyurtma'],
      ['van', 'Olib kelish'],
      ['laundry', 'Yuvish'],
      ['box', 'Qadoqlash'],
      ['house', 'Yetkazish'],
    ];
    const tStart = J.start;
    const stT = [tStart + 0.15, tStart + 1.25, tStart + 2.45, tStart + 3.45, tStart + 4.4];
    const baseLine = css(el('div', 'abs', track), {
      left: `${XS[0]}px`, top: `${TY - 4}px`, width: `${XS[4] - XS[0]}px`, height: '8px', borderRadius: '4px',
      background: 'repeating-linear-gradient(90deg,#C3D3EE 0 18px,transparent 18px 30px)',
    });
    const fill = css(el('div', 'abs', track), {
      left: `${XS[0]}px`, top: `${TY - 5}px`, width: '10px', height: '10px', borderRadius: '5px',
      background: 'linear-gradient(90deg,#0B5FFF,#00C2FF)', transformOrigin: '0 50%',
    });
    const nodes = stations.map(([icon, label], i) => {
      const n = css(el('div', 'abs', track), { left: `${XS[i] - 60}px`, top: `${TY - 60}px`, width: '120px', height: '120px' });
      const disc = css(el('div', 'abs center', n, ic(icon, 60, '#0B5FFF')), {
        left: '0px', top: '0px', width: '120px', height: '120px', borderRadius: '50%', background: '#fff',
        boxShadow: '0 16px 34px -12px rgba(8,26,72,0.35)', display: 'flex',
      });
      const on = css(el('div', 'abs center', n, ic(icon, 60, '#fff')), {
        left: '0px', top: '0px', width: '120px', height: '120px', borderRadius: '50%',
        background: 'linear-gradient(150deg,#0B5FFF,#00A3FF)', boxShadow: '0 18px 36px -10px rgba(11,95,255,0.6)',
        display: 'flex',
      });
      const chk = css(el('div', 'abs center', n, ic('check', 40, '#fff')), {
        left: '82px', top: '-8px', width: '48px', height: '48px', borderRadius: '50%', background: '#22C55E',
        border: '4px solid #fff', display: 'flex',
      });
      const lab = css(el('div', 'abs', track, typo(label)), {
        left: `${XS[i] - 100}px`, top: `${TY + 74}px`, width: '200px', textAlign: 'center', fontWeight: 800,
        fontSize: '28px', color: '#0E1726', letterSpacing: '-0.3px',
      });
      return { n, disc, on, chk, lab };
    });
    const vanEl = css(el('div', 'abs', track, ic('van', 64, '#FF7A45')), { left: '0px', top: `${TY - 140}px` });

    // --- Telefon ---
    const ph = makePhone(g);
    const shotSeq = [
      [J.start - 0.6, 'yangi'],
      [stT[1] - 0.1, 'olib-kelish'],
      [stT[2] - 0.1, 'yuvish'],
      [stT[3] - 0.1, 'qadoqlash'],
      [stT[4] - 0.1, 'tayyor'],
      [S.start, 'home2', 'up'],
      [Cl.start + 0.55, 'qidiruv', 'up'],
      [P.start + 0.05, 'maosh'],
      [P.chunks[4].t - 0.05, 'maosh2', 'up'],
    ];
    for (const [, n] of shotSeq) phoneShot(ph, n);
    {
      const tIn0 = TL.lines.reveal.end - 0.1;
      cue(tIn0 + 0.05, 'swish', { dur: 0.5, gain: 0.7 });
      const st = ['receipt', 'van', 'water', 'box', 'doorbell'];
      stT.forEach((t, i) => {
        cue(t, st[i], { pan: (i - 2) * 0.3 });
        cue(t + 0.15, 'check', { step: i, pan: (i - 2) * 0.3 });
      });
      cue(stT[4] + 0.35, 'shimmer', { dur: 0.9, gain: 0.55 });
      shotSeq.slice(1).forEach(([t, , dir]) => cue(t, 'swipe', { up: dir === 'up' }));
      cue(S.start - 0.25, 'whoosh', { dur: 0.4, gain: 0.5, up: true });
      [0, 1, 2].forEach((i) => cue(S.chunks[i].t, 'pop', { pitch: 1 + i * 0.12, pan: i === 1 ? 0.5 : -0.5 }));
      cue(S.chunks[3].t, 'whoosh', { dur: 0.45, gain: 0.55 });
      cue(S.chunks[3].t + 0.42, 'collect');
      cue(Cl.start - 0.1, 'ring', { dur: 0.62 });
      cue(Cl.start - 0.1, 'buzz', { dur: 0.8 });
      cue(Cl.start + 0.6, 'swish', { dur: 0.5, gain: 0.6 });
      cue(Cl.chunks[1].t, 'ding', { pitch: 1.2, gain: 0.6 });
      cue(Cl.chunks[1].t + 0.45, 'success');
      cue(P.start - 0.25, 'whoosh', { dur: 0.5, gain: 0.6 });
      cue(P.chunks[1].t, 'stamp');
      [0, 1, 2].forEach((i) => {
        const ct = P.chunks[2].t + i * 0.2;
        cue(ct, 'swish', { dur: 0.3, gain: 0.45, pan: 0.5 });
        cue(ct + 0.2, 'count', { dur: 1.2, pan: 0.5, gain: 0.5 });
      });
      cue(P.chunks[2].t + 1.85, 'kaching', { pan: 0.3 });
      cue(P.chunks[4].t + 0.1, 'success', { gain: 0.8 });
      cue(U.start - 0.25, 'whoosh', { dur: 0.5, up: true });
    }

    // Kiruvchi qo'ng'iroq banneri (ekran ichida).
    const banner = css(el('div', 'abs', ph.over), {
      left: '14px', top: '48px', width: '440px', height: '120px', borderRadius: '30px',
      background: 'rgba(15,23,42,0.96)', boxShadow: '0 18px 40px -12px rgba(0,0,0,0.6)', display: 'flex',
      alignItems: 'center', padding: '0 20px', boxSizing: 'border-box', gap: '16px',
    });
    banner._disp = 'flex';
    banner.innerHTML = `<div class="avatar" style="width:76px;height:76px;background:linear-gradient(135deg,#38BDF8,#0B5FFF);font-size:34px">B</div>
      <div style="flex:1;color:#fff"><div style="font-weight:800;font-size:30px">Bahodir</div><div style="font-weight:500;font-size:21px;color:#9FB3D1">${typo('qo\'ng\'iroq qilmoqda…')}</div></div>
      <div class="avatar" style="width:64px;height:64px;background:#22C55E">${ic('call', 34, '#fff')}</div>`;
    // Topilgan buyurtma kartasi atrofida yorug' ramka.
    const CARD = { x: sx(36), y: sy(338), w: sx(904), h: sx(462) };
    const hlBox = css(el('div', 'abs', ph.over), {
      left: `${CARD.x - 6}px`, top: `${CARD.y - 6}px`, width: `${CARD.w + 12}px`, height: `${CARD.h + 12}px`,
      borderRadius: '22px', border: '6px solid #22C55E', boxShadow: '0 0 0 8px rgba(34,197,94,0.25)',
    });
    const found = css(el('div', 'pill', g, `${ic('check', 46, '#fff')}<span>Topildi!</span>`), {
      left: '0px', top: '0px', padding: '16px 34px 16px 22px', background: '#22C55E', color: '#fff', fontSize: '46px',
      boxShadow: '0 20px 40px -12px rgba(34,197,94,0.7)',
    });
    found._disp = 'inline-flex';

    // --- Holat chiplari ---
    const chipDefs = [
      ['drop', '#2563EB', '#DBEAFE', 'Yuvilmoqda', 40, 520],
      ['check', '#16A34A', '#DCFCE7', 'Tayyor', 640, 760],
      ['van', '#EA580C', '#FFEDD5', "Yo'lda", 60, 1010],
    ];
    const chips = chipDefs.map(([icon, c, bgc, label, x, y]) => {
      const e = el('div', 'chip', g, `<div class="dot" style="background:${bgc}">${ic(icon, 40, c)}</div><span>${typo(label)}</span>`);
      css(e, { left: `${x}px`, top: `${y}px` });
      e._disp = 'inline-flex';
      return e;
    });

    // --- Ishbay ---
    const stamp = css(el('div', 'abs center', g, 'ISHBAY'), {
      left: '560px', top: '330px', width: '470px', height: '170px', borderRadius: '28px',
      border: '10px solid #FF4D5E', color: '#FF4D5E', fontWeight: 800, fontSize: '112px', letterSpacing: '2px',
      background: 'rgba(255,255,255,0.92)', boxShadow: '0 24px 50px -16px rgba(255,77,94,0.55)',
    });
    const emp = [
      { name: 'Jasur', role: 'Yuvuvchi', work: '22 ta gilam yuvdi', sum: 208750, c: '#0B5FFF', icon: 'laundry' },
      { name: 'Malika', role: 'Qadoqlovchi', work: '90,3 m² qadoqladi', sum: 53125, c: '#A855F7', icon: 'box' },
      { name: 'Sardor', role: 'Dastavchik', work: '10 ta buyurtma tashidi', sum: 65235, c: '#F59E0B', icon: 'van' },
    ];
    const empCards = emp.map((e, i) => {
      const card = css(el('div', 'card', g), { left: '560px', top: `${560 + i * 205}px`, width: '480px', height: '180px' });
      card.innerHTML = `
        <div class="avatar" style="position:absolute;left:24px;top:30px;width:92px;height:92px;background:${e.c};font-size:42px">${e.name[0]}</div>
        <div style="position:absolute;left:136px;top:24px;font-weight:800;font-size:36px;color:#0E1726">${e.name}
          <span style="font-weight:600;font-size:24px;color:#5A6577;margin-left:8px">${typo(e.role)}</span></div>
        <div style="position:absolute;left:136px;top:74px;font-weight:600;font-size:25px;color:#5A6577">${ic(e.icon, 26, '#5A6577', 'vertical-align:-5px;margin-right:6px')}${typo(e.work)}</div>
        <div class="sum" style="position:absolute;left:136px;top:112px;font-weight:800;font-size:40px;color:#16A34A">+0 so‘m</div>`;
      return { card, sumEl: card.querySelector('.sum'), e };
    });
    const auto = css(el('div', 'pill', g, `${ic('calc', 48, '#fff')}<span>Avtomatik hisob</span>${ic('check', 46, '#fff')}`), {
      left: '585px', top: '1185px', padding: '18px 30px', background: 'linear-gradient(90deg,#16A34A,#22C55E)',
      color: '#fff', fontSize: '40px', boxShadow: '0 20px 40px -14px rgba(22,163,74,0.7)',
    });
    auto._disp = 'inline-flex';

    const tIn = TL.lines.reveal.end - 0.1;
    const tOut = U.start - 0.25;
    scenes.push((t) => {
      if (t < tIn - 0.05 || t > tOut + 0.6) {
        tf(g, { o: 0 });
        return;
      }
      tf(g, { o: 1 });
      const out = E.in3(prog(t, tOut, 0.45));

      // ---- telefon kamerasi: [vaqt, x, y, s, ry] kalit nuqtalari orasida silliq o'tish
      const keys = [
        [tIn, 0, 1300, 1.0, 0],
        [tIn + 0.7, 0, 30, 1.0, -8],
        [S.start - 0.2, 0, 30, 1.0, 6],
        [S.start + 0.3, 0, -10, 1.05, 0],
        [Cl.start + 0.6, 0, -10, 1.05, 0],
        [Cl.start + 1.15, 0, 230, 1.34, 0],
        [P.start - 0.25, 0, 230, 1.34, 0],
        [P.start + 0.25, -232, -10, 0.92, 7],
        [tOut, -232, -10, 0.92, 7],
      ];
      let x = 0;
      let y = 0;
      let s = 1;
      let ry = 0;
      for (let i = 0; i < keys.length; i += 1) {
        const k0 = keys[i];
        const k1 = keys[i + 1];
        if (!k1 || t < k1[0]) {
          if (!k1 || t <= k0[0]) {
            [, x, y, s, ry] = k0;
          } else {
            const k = E.io3(prog(t, k0[0], k1[0] - k0[0]));
            x = mix(k0[1], k1[1], k);
            y = mix(k0[2], k1[2], k);
            s = mix(k0[3], k1[3], k);
            ry = mix(k0[4], k1[4], k);
          }
          break;
        }
      }
      // Qo'ng'iroq paytida tebranish, holat qismida "puls".
      let shake = 0;
      if (t > Cl.start - 0.1 && t < Cl.start + 0.7) shake = Math.sin(t * 2 * Math.PI * 16) * (1 - prog(t, Cl.start, 0.8));
      const pulse = S.chunks[3] ? Math.sin(Math.PI * prog(t, S.chunks[3].t + 0.2, 0.5)) * 0.06 : 0;
      tf(ph.root, {
        x: x + shake * 8 + Math.sin(t * 1.1) * 4,
        y: y + Math.sin(t * 1.5) * 6 + out * 400,
        s: (s + pulse) * (1 - out * 0.3),
        ry: ry + Math.sin(t * 0.9) * 1.5,
        r: shake * 2,
        o: 1 - out,
      });
      renderShots(ph, t, shotSeq);

      // ---- bosqichlar chizig'i
      const trIn = spring(t - (J.start - 0.25), 2.0, 0.6);
      const trOut = E.in3(prog(t, S.start - 0.25, 0.45));
      tf(track, { y: (1 - trIn) * -420 - trOut * 520, o: clamp(trIn * 2) * (1 - trOut) });
      let active = -1;
      stT.forEach((st, i) => {
        if (t >= st) active = i;
      });
      const fx = active < 0 ? 0 : XS[active] - XS[0];
      const prevX = active <= 0 ? 0 : XS[active - 1] - XS[0];
      const fk = active < 0 ? 0 : E.out3(prog(t, stT[active] - 0.45, 0.45));
      const fw = Math.max(10, mix(prevX, fx, fk));
      css(fill, { width: `${fw}px` });
      nodes.forEach((n, i) => {
        const on = t >= stT[i];
        const k = on ? spring(t - stT[i], 2.8, 0.42) : 0;
        tf(n.on, { s: mix(0.4, 1, k), o: on ? clamp(k * 3) : 0 });
        tf(n.disc, { o: 1 });
        tf(n.n, { s: 1 + 0.12 * Math.sin(Math.PI * clamp((t - stT[i]) / 0.35)) * (on ? 1 : 0) });
        const ck = on ? spring(t - stT[i] - 0.15, 3.2, 0.4) : 0;
        tf(n.chk, { s: ck, o: ck > 0.01 ? 1 : 0 });
        const glow = t > stT[4] + 0.35 ? 0.5 + 0.5 * Math.sin((t - i * 0.12) * 6) : 0;
        n.on.style.boxShadow = `0 18px 36px -10px rgba(11,95,255,${(0.55 + glow * 0.3).toFixed(2)})`;
      });
      // Mashina bosqichdan bosqichga yuradi.
      let vx = XS[0];
      if (active >= 0) {
        const from = active === 0 ? XS[0] - 120 : XS[active - 1];
        vx = mix(from, XS[active], E.io3(prog(t, stT[active] - 0.5, 0.5)));
      } else vx = XS[0] - 120;
      const bounce = Math.abs(Math.sin(t * 12)) * 6;
      tf(vanEl, { x: vx - 32, y: -bounce, sx: 1, o: clamp((t - (stT[0] - 0.5)) / 0.3) });

      // ---- holat chiplari
      chips.forEach((c, i) => {
        const ct = S.chunks[i] ? S.chunks[i].t : 0;
        const a = spring(t - ct, 2.6, 0.5);
        const fly = S.chunks[3] ? E.in3(prog(t, S.chunks[3].t + i * 0.08, 0.42)) : 0;
        const cx = parseFloat(c.style.left);
        const cy = parseFloat(c.style.top);
        tf(c, {
          x: mix(0, 540 - cx - 180, fly),
          y: mix((1 - a) * 80 + Math.sin(t * 2 + i) * 8, 900 - cy, fly),
          s: mix(0.5, 1, a) * (1 - fly * 0.7),
          r: (1 - a) * (i % 2 ? 12 : -12) + Math.sin(t * 1.6 + i) * 2,
          o: t < ct ? 0 : clamp(a * 3) * (1 - fly),
        });
      });

      // ---- qo'ng'iroq
      const bIn = E.out3(prog(t, Cl.start - 0.1, 0.3));
      const bOut = E.in3(prog(t, Cl.start + 0.55, 0.25));
      tf(banner, { y: (bIn - 1) * 180 - bOut * 180, o: t > Cl.start - 0.1 && bOut < 1 ? 1 : 0 });
      const hk = prog(t, Cl.chunks[1].t, 0.35);
      tf(hlBox, { s: mix(1.08, 1, E.out3(hk)), o: t >= Cl.chunks[1].t && t < P.start ? clamp(hk * 3) * (0.75 + 0.25 * Math.sin(t * 8)) : 0 });
      const fdk = spring(t - (Cl.chunks[1].t + 0.45), 2.6, 0.45);
      tf(found, {
        x: 600,
        y: 668 + (1 - fdk) * 60,
        s: mix(0.4, 1, fdk),
        r: -4 + (1 - fdk) * 10,
        o: t > Cl.chunks[1].t + 0.45 && t < P.start - 0.1 ? clamp(fdk * 3) * (1 - prog(t, P.start - 0.35, 0.25)) : 0,
      });

      // ---- ishbay
      const st = spring(t - P.chunks[1].t, 2.4, 0.42);
      tf(stamp, {
        s: t < P.chunks[1].t ? 0 : mix(2.4, 1, clamp(E.out5(prog(t, P.chunks[1].t, 0.2)))) * (1 + 0.04 * Math.sin(t * 5)),
        r: -8 + (1 - st) * 6,
        o: t < P.chunks[1].t ? 0 : clamp(prog(t, P.chunks[1].t, 0.1)) * (1 - out),
      });
      empCards.forEach((c, i) => {
        const ct = P.chunks[2].t + i * 0.2;
        const a = spring(t - ct, 2.2, 0.55);
        tf(c.card, { x: (1 - a) * 560, r: (1 - a) * 6, o: t < ct ? 0 : clamp(a * 2) * (1 - out) });
        const k = E.out3(prog(t, ct + 0.2, 1.2));
        const txt = `+${money(c.e.sum * k)} so\u2018m`;
        if (c.sumEl._t !== txt) {
          c.sumEl.textContent = txt;
          c.sumEl._t = txt;
        }
        const pop = Math.sin(Math.PI * prog(t, ct + 1.4, 0.3)) * 0.08;
        tf(c.sumEl, { s: 1 + pop });
      });
      const ak = spring(t - (P.chunks[4].t + 0.1), 2.4, 0.5);
      tf(auto, { s: mix(0.5, 1, ak), y: (1 - ak) * 60, o: t < P.chunks[4].t + 0.1 ? 0 : clamp(ak * 3) * (1 - out) });
    });
    return g;
  }

  // ------------------------------------------------------------------ 8) cheksiz
  function sceneUnlimited() {
    const g = el('div', 'layer', world);
    const U = TL.lines.unlimited;
    const Pr = TL.lines.price;
    const CX = 540;
    const CY = 760;
    const r = rng(21);
    const palette = ['#FF4D5E', '#FFB020', '#22C55E', '#38BDF8', '#A78BFA', '#F472B6', '#FFFFFF', '#00C2FF'];
    // Buyurtmalar oqimi (fon) — avatarlar ORTIDA turadi, shuning uchun birinchi yaratiladi.
    const feed = el('div', 'layer', g);
    // Hex halqalar: 1 + 6 + 12 + 18.
    const avatars = [];
    const step = 118;
    for (let q = -4; q <= 4; q += 1) {
      for (let rr = -4; rr <= 4; rr += 1) {
        const s = -q - rr;
        const ring = Math.max(Math.abs(q), Math.abs(rr), Math.abs(s));
        if (ring > 3) continue;
        const x = CX + step * (q + rr / 2);
        const y = CY + step * (rr * 0.866);
        const c = palette[Math.floor(r() * palette.length)];
        const a = css(el('div', 'abs avatar', g, ic('person', 52, c === '#FFFFFF' ? '#0B5FFF' : '#fff')), {
          left: `${x - 46}px`, top: `${y - 46}px`, width: '92px', height: '92px', background: c,
          boxShadow: '0 10px 24px -8px rgba(0,0,0,0.45)', border: '4px solid rgba(255,255,255,0.9)', display: 'flex',
        });
        avatars.push({ a, ring, d: r() * 0.12, x, y });
      }
    }
    // Buyurtmalar oqimi — uch ustun, yuqoriga cheksiz oqadi.
    const cols = [];
    const statuses = [
      ['Navbatda', '#6366F1'], ['Yuvilmoqda', '#2563EB'], ['Tayyor', '#16A34A'], ["Yo'lda", '#EA580C'], ['Yetkazildi', '#0EA5E9'],
    ];
    for (let ci = 0; ci < 3; ci += 1) {
      const col = css(el('div', 'abs', feed), { left: `${60 + ci * 330}px`, top: '0px', width: '300px' });
      for (let k = 0; k < 9; k += 1) {
        const n = 1000 + Math.floor(r() * 8999);
        const [sl, sc] = statuses[Math.floor(r() * statuses.length)];
        el('div', '', col, `<div style="height:118px;margin-bottom:22px;border-radius:24px;background:rgba(255,255,255,0.94);padding:16px 20px;box-sizing:border-box;box-shadow:0 14px 30px -12px rgba(0,0,0,0.4)">
          <div style="font-weight:800;font-size:30px;color:#0E1726">№ ${n}</div>
          <div style="margin-top:8px;display:inline-block;padding:4px 14px;border-radius:999px;background:${sc}22;color:${sc};font-weight:800;font-size:22px">${typo(sl)}</div></div>`);
      }
      cols.push(col);
    }
    // Cheksizlik belgisi.
    const inf = css(el('div', 'abs', g), { left: `${CX - 330}px`, top: `${CY - 170}px`, width: '660px', height: '340px' });
    inf.innerHTML = `<svg width="660" height="340" viewBox="0 0 660 340">
      <defs><linearGradient id="ig" x1="0" x2="1"><stop offset="0" stop-color="#7CF3FF"/><stop offset="0.5" stop-color="#FFFFFF"/><stop offset="1" stop-color="#FF8A9A"/></linearGradient></defs>
      <path id="infp" d="M330 170 C 250 40, 70 40, 70 170 C 70 300, 250 300, 330 170 C 410 40, 590 40, 590 170 C 590 300, 410 300, 330 170 Z"
        fill="none" stroke="url(#ig)" stroke-width="48" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    const infPath = inf.querySelector('path');
    const infLen = 1720;
    infPath.style.strokeDasharray = `${infLen}`;
    const word = css(el('div', 'abs', g, 'CHEKSIZ!'), {
      left: '0px', top: `${CY + 250}px`, width: '1080px', textAlign: 'center', color: '#fff', fontWeight: 800,
      fontSize: '150px', letterSpacing: '4px', textShadow: '0 20px 50px rgba(0,0,0,0.35)',
    });
    const tIn = U.start - 0.2;
    const tOut = Pr.start - 0.15;
    [0, 1, 2, 3].forEach((ring) => cue(U.chunks[0].t + ring * 0.11, 'popcluster', { n: [1, 6, 12, 18][ring], pitch: 0.9 + ring * 0.12 }));
    cue(U.chunks[1].t - 0.1, 'whoosh', { dur: 1.0, gain: 0.5 });
    cue(U.chunks[2].t - 0.05, 'sweep', { dur: 0.6 });
    cue(U.chunks[2].t + 0.12, 'hit');
    cue(tOut, 'whoosh', { dur: 0.45, up: true });
    scenes.push((t) => {
      if (t < tIn - 0.05 || t > tOut + 0.5) {
        tf(g, { o: 0 });
        return;
      }
      tf(g, { o: 1 });
      const out = E.in3(prog(t, tOut, 0.4));
      const c0 = U.chunks[0].t;
      const c1 = U.chunks[1].t;
      const c2 = U.chunks[2].t;
      const fade2 = E.io3(prog(t, c2 - 0.1, 0.4));
      avatars.forEach((v) => {
        const k = spring(t - (c0 + v.ring * 0.11 + v.d), 2.8, 0.5);
        tf(v.a, {
          s: k * mix(1, 0.88, prog(t, c1, 0.5)) * mix(1, 1.25, fade2),
          x: (v.x - CX) * fade2 * 0.35,
          y: (v.y - CY) * fade2 * 0.35 + Math.sin(t * 2 + v.x) * 4,
          o: t < c0 ? 0 : clamp(k * 3) * mix(1, 0.28, fade2) * (1 - out),
        });
      });
      const fk = E.out3(prog(t, c1 - 0.1, 0.5));
      cols.forEach((col, i) => {
        const speed = 260 + i * 60;
        const yy = ((-(t - c1) * speed) % 1260) + (i % 2 ? -300 : 0);
        tf(col, { y: yy + 200, o: fk * 0.55 * (1 - fade2 * 0.6) * (1 - out) });
      });
      tf(feed, { o: t < c1 - 0.1 ? 0 : 1 });
      const dk = E.io3(prog(t, c2 - 0.05, 0.55));
      infPath.style.strokeDashoffset = `${(infLen * (1 - dk)).toFixed(1)}`;
      const ip = spring(t - c2, 2.0, 0.5);
      tf(inf, { s: mix(0.7, 1, ip) * (1 + out * 0.6), o: t < c2 - 0.05 ? 0 : (1 - out) });
      const wk = spring(t - (c2 + 0.12), 2.6, 0.42);
      tf(word, { s: mix(0.3, 1, wk), y: (1 - wk) * 60, o: t < c2 + 0.12 ? 0 : clamp(wk * 3) * (1 - out) });
    });
    return g;
  }

  // ------------------------------------------------------------------ 9) narx
  function scenePrice() {
    const g = el('div', 'layer', world);
    const Pr = TL.lines.price;
    const O = TL.lines.outro;
    const slam = TL.slam;
    const head = css(el('div', 'abs', g, typo('Bularning barchasi —')), {
      left: '0px', top: '430px', width: '1080px', textAlign: 'center', color: '#fff', fontWeight: 800, fontSize: '70px',
      letterSpacing: '-0.5px',
    });
    const orbit = ['van', 'laundry', 'box', 'payments', 'groups', 'inf', 'search', 'calc'].map((n) =>
      css(el('div', 'abs avatar', g, ic(n, 72, '#0B5FFF')), {
        left: '0px', top: '0px', width: '136px', height: '136px', background: '#fff', display: 'flex',
        boxShadow: '0 14px 30px -10px rgba(0,0,0,0.45)',
      }),
    );
    const flash = css(el('div', 'abs', g), {
      left: '240px', top: '640px', width: '600px', height: '600px', borderRadius: '50%',
      background: 'radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0) 60%)',
    });
    const pill = css(el('div', 'abs center', g, 'OYIGA ATIGI'), {
      left: '250px', top: '640px', width: '580px', height: '120px', borderRadius: '30px',
      background: 'linear-gradient(90deg,#FF4D5E,#FF7A45)', color: '#fff', fontWeight: 800, fontSize: '64px',
      letterSpacing: '2px', boxShadow: '0 24px 50px -12px rgba(255,77,94,0.65)',
    });
    const num = css(el('div', 'abs', g, '450 000'), {
      left: '0px', top: '790px', width: '1080px', textAlign: 'center', color: '#fff', fontWeight: 800, fontSize: '246px',
      letterSpacing: '-6px', lineHeight: '1', textShadow: '0 24px 60px rgba(0,0,0,0.35)',
    });
    const som = css(el('div', 'abs', g, 'so‘m'), {
      left: '0px', top: '1060px', width: '1080px', textAlign: 'center', color: '#FFE27A', fontWeight: 800, fontSize: '120px',
      letterSpacing: '-2px', textShadow: '0 18px 40px rgba(0,0,0,0.3)',
    });
    // Konfetti.
    const conf = [];
    const r = rng(33);
    const colors = ['#FF4D5E', '#FFB020', '#22C55E', '#38BDF8', '#FFFFFF', '#A78BFA', '#FFE27A'];
    for (let i = 0; i < 150; i += 1) {
      const w = 12 + r() * 14;
      const h = r() < 0.4 ? w : w * (1.6 + r());
      const c = css(el('div', 'abs', g), {
        left: '0px', top: '0px', width: `${w}px`, height: `${h}px`, background: colors[Math.floor(r() * colors.length)],
        borderRadius: r() < 0.35 ? '50%' : '3px',
      });
      const ang = (-90 + (r() - 0.5) * 150) * (Math.PI / 180);
      const sp = 900 + r() * 1500;
      conf.push({ c, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, rs: (r() - 0.5) * 900, ph: r() * 6, x0: 540 + (r() - 0.5) * 300, y0: 920 + (r() - 0.5) * 80 });
    }
    const tIn = Pr.start - 0.1;
    const tOut = O.start - 0.2;
    cue(Pr.chunks[0].t, 'popcluster', { n: 8, pitch: 1.2, spread: 0.45, gain: 0.6 });
    cue(Pr.chunks[1].t - 0.55, 'suck', { dur: 0.55 });
    cue(Pr.chunks[1].t, 'hit', { gain: 0.7 });
    cue(slam, 'kaching', { gain: 1.0 });
    cue(slam, 'confetti');
    cue(tOut, 'whoosh', { dur: 0.5, up: true });
    scenes.push((t) => {
      if (t < tIn - 0.05 || t > tOut + 0.6) {
        tf(g, { o: 0 });
        return;
      }
      tf(g, { o: 1 });
      const out = E.in3(prog(t, tOut, 0.45));
      const c0 = Pr.chunks[0].t;
      const c1 = Pr.chunks[1].t;
      const hk = spring(t - c0, 2.4, 0.6);
      tf(head, { y: (1 - hk) * 60 - out * 300, o: t < c0 ? 0 : clamp(hk * 3) * (1 - prog(t, slam - 0.1, 0.3) * 0.0) * (1 - out) });
      // Orbita: ikonkalar aylanadi va markazga tortiladi.
      orbit.forEach((o, i) => {
        const appear = spring(t - (c0 + i * 0.06), 2.6, 0.55);
        const suck = E.in3(prog(t, c1 - 0.55, 0.55));
        const ang = (i / orbit.length) * Math.PI * 2 + (t - c0) * 2.2 + suck * 3;
        const rad = mix(330, 0, suck);
        tf(o, {
          x: 540 + Math.cos(ang) * rad - 68,
          y: 930 + Math.sin(ang) * rad * 0.82 - 68,
          s: appear * (1 - suck * 0.9),
          o: t < c0 ? 0 : clamp(appear * 3) * (1 - suck),
        });
      });
      const fl = prog(t, c1 - 0.05, 0.4);
      tf(flash, { s: mix(0.3, 1.6, E.out3(fl)), o: fl > 0 && fl < 1 ? (1 - fl) : 0 });
      const pk = spring(t - c1, 2.6, 0.42);
      tf(pill, { s: mix(0.3, 1, pk) * (1 + 0.03 * Math.sin(t * 6)), r: -4 + (1 - pk) * 12, y: -out * 300, o: t < c1 ? 0 : clamp(pk * 3) * (1 - out) });
      // Narx "uriladi".
      const sk = prog(t, slam, 0.16);
      const settle = spring(t - slam - 0.16, 3.0, 0.45);
      tf(num, {
        s: t < slam ? 0 : (sk < 1 ? mix(3.2, 0.94, E.in2(sk)) : mix(0.94, 1, settle)) * (1 + 0.015 * Math.sin(t * 4)),
        o: t < slam ? 0 : clamp(sk * 2) * (1 - out),
        y: -out * 300,
      });
      const smk = spring(t - slam - 0.22, 2.6, 0.5);
      tf(som, { y: (1 - smk) * 80 - out * 300, s: mix(0.6, 1, smk), o: t < slam + 0.22 ? 0 : clamp(smk * 3) * (1 - out) });
      const ct = t - slam;
      conf.forEach((p) => {
        if (ct < 0 || ct > 2.6) {
          tf(p.c, { o: 0 });
          return;
        }
        const k = 1.5;
        const g2 = 1900;
        const e1 = (1 - Math.exp(-k * ct)) / k;
        const x = p.x0 + p.vx * e1 + Math.sin(ct * 6 + p.ph) * 20;
        const y = p.y0 + (p.vy + g2 / k) * e1 - (g2 / k) * ct;
        tf(p.c, { x, y, r: p.rs * ct, sx: Math.cos(ct * 8 + p.ph), o: clamp((2.6 - ct) * 1.5) * (1 - out) });
      });
    });
    return g;
  }

  // ------------------------------------------------------------------ 10) yakun
  function sceneOutro() {
    const g = el('div', 'layer', world);
    const O = TL.lines.outro;
    const logo = makeLogo(g, 250);
    css(logo, { left: `${540 - 125}px`, top: `${430 - 125}px` });
    const l1 = css(el('div', 'abs', g, typo('Biznesingiz tartibda,')), {
      left: '0px', top: '640px', width: '1080px', textAlign: 'center', color: '#fff', fontWeight: 800, fontSize: '74px',
      letterSpacing: '-1px', textShadow: '0 14px 34px rgba(4,20,70,0.35)',
    });
    const l2 = css(el('div', 'abs', g, `${typo('siz esa ')}<span style="display:inline-block;background:#fff;color:#0B4FE0;border-radius:22px;padding:2px 22px 10px;transform:rotate(-2deg)">${typo('xotirjam!')}</span>`), {
      left: '0px', top: '738px', width: '1080px', textAlign: 'center', color: '#fff', fontWeight: 800, fontSize: '74px',
      letterSpacing: '-1px', textShadow: '0 14px 34px rgba(4,20,70,0.25)',
    });
    const site = css(el('div', 'pill', g, `${ic('globe', 58, '#0B5FFF')}<span>${TL.contact.site}</span>`), {
      left: '160px', top: '930px', width: '760px', height: '118px', justifyContent: 'center', background: '#fff',
      color: '#0B2E77', fontSize: '58px', boxShadow: '0 20px 44px -14px rgba(4,20,70,0.45)', boxSizing: 'border-box',
    });
    site._disp = 'inline-flex';
    const tel = css(el('div', 'pill', g, `${ic('call', 54, '#16A34A')}<span>${TL.contact.phone}</span>`), {
      left: '160px', top: '1070px', width: '760px', height: '118px', justifyContent: 'center', background: '#fff',
      color: '#0B2E77', fontSize: '54px', boxShadow: '0 20px 44px -14px rgba(4,20,70,0.45)', boxSizing: 'border-box',
    });
    tel._disp = 'inline-flex';
    const price = css(el('div', 'pill', g, `<span>${typo('Oyiga atigi')}</span><span style="font-size:56px">${typo(TL.contact.price)}</span>`), {
      left: '160px', top: '1222px', width: '760px', height: '112px', justifyContent: 'center',
      background: 'linear-gradient(90deg,#FF4D5E,#FF7A45)', color: '#fff', fontSize: '42px', gap: '18px',
      boxShadow: '0 22px 46px -14px rgba(255,77,94,0.6)', boxSizing: 'border-box',
    });
    price._disp = 'inline-flex';
    const plat = css(el('div', 'abs', g, `${ic('android', 38, '#fff', 'vertical-align:-8px')} Android &nbsp;·&nbsp; iPhone &nbsp;·&nbsp; ${ic('laptop', 38, '#fff', 'vertical-align:-8px')} Kompyuter`), {
      left: '0px', top: '1370px', width: '1080px', textAlign: 'center', color: 'rgba(255,255,255,0.95)', fontWeight: 700,
      fontSize: '36px',
    });
    const tIn = O.start - 0.2;
    cue(O.chunks[0].t, 'shimmer', { dur: 1.2, gain: 0.7 });
    cue(O.chunks[0].t, 'pop', { pitch: 0.9 });
    cue(O.chunks[1].t, 'tick', { pitch: 1.2, gain: 0.5 });
    cue(O.chunks[2].t, 'pop', { pitch: 1.2, gain: 0.6 });
    [0, 1, 2].forEach((i) => cue(O.chunks[1].t + 0.45 + i * 0.22, 'pop', { pitch: 1 + i * 0.15, gain: 0.55 }));
    scenes.push((t) => {
      if (t < tIn - 0.05) {
        tf(g, { o: 0 });
        return;
      }
      tf(g, { o: 1 });
      const lk = spring(t - O.chunks[0].t, 2.2, 0.45);
      tf(logo, { s: lk * (1 + 0.02 * Math.sin(t * 2.5)), r: (1 - lk) * -14, o: clamp(lk * 3) });
      const a1 = spring(t - O.chunks[1].t, 2.6, 0.55);
      tf(l1, { y: (1 - a1) * 60, o: t < O.chunks[1].t ? 0 : clamp(a1 * 3) });
      const a2 = spring(t - O.chunks[2].t, 2.6, 0.5);
      tf(l2, { y: (1 - a2) * 60, s: mix(0.85, 1, a2), o: t < O.chunks[2].t ? 0 : clamp(a2 * 3) });
      [site, tel, price].forEach((p, i) => {
        const pt = O.chunks[1].t + 0.45 + i * 0.22;
        const k = spring(t - pt, 2.4, 0.55);
        tf(p, { y: (1 - k) * 90, s: mix(0.8, 1, k), o: t < pt ? 0 : clamp(k * 3) });
      });
      const pk = spring(t - (O.chunks[2].t + 0.6), 2.2, 0.6);
      tf(plat, { y: (1 - pk) * 40, o: t < O.chunks[2].t + 0.6 ? 0 : clamp(pk * 2) });
    });
    return g;
  }

  // ------------------------------------------------------------------ fon boshqaruvi
  function sceneBackgrounds(bg) {
    const turn = TL.lines.turn;
    const R = TL.lines.reveal;
    const J = TL.lines.journey;
    const U = TL.lines.unlimited;
    const O = TL.lines.outro;
    const tReveal = turn.chunks[1].t - 0.14;
    const tLight = J.start - 0.62;
    const tBrand2 = U.start - 0.3;
    const tEnd = O.start - 0.2;
    scenes.unshift((t) => {
      // Qorong'i fon (hook) va qizil signal nuri.
      tf(bg.dark, { o: t < tReveal + 0.7 ? 1 : 0 });
      const ringPulse = 0.35 + 0.65 * Math.abs(Math.sin(t * 6.5));
      tf(bg.alarm, { o: t < turn.start ? ringPulse * 0.9 : Math.max(0, 0.9 - (t - turn.start) * 2) * ringPulse });

      // Brend fon: (1) doira bilan ochiladi, (2) "cheksiz" va narxda.
      const rk = E.io3(prog(t, tReveal, 0.55));
      const brand1 = t >= tReveal && t < tLight + 0.75;
      const b2 = E.io3(prog(t, tBrand2, 0.4));
      const brand2 = t >= tBrand2 && t < tEnd + 0.6;
      // Yorug' fon pastdan chiqqanda brend fon yuqoriga suriladi (bir-birini itaradi).
      const lk0 = E.io3(prog(t, tLight, 0.6));
      if (brand1 || brand2) {
        tf(bg.brand, { y: brand1 ? -lk0 * H : 0, o: 1 });
        if (brand1 && rk < 1) bg.brand.style.clipPath = `circle(${(rk * 2300).toFixed(1)}px at 540px 1450px)`;
        else if (brand2 && !brand1 && b2 < 1) bg.brand.style.clipPath = `circle(${(b2 * 1250).toFixed(1)}px at 540px 900px)`;
        else bg.brand.style.clipPath = 'none';
      } else tf(bg.brand, { o: 0 });
      tf(bg.rays, { r: t * 7, o: 1 });
      tf(bg.brandGlow, { o: 0.7 + 0.3 * Math.sin(t * 2) });
      bg.sparkles.forEach((s) => {
        const k = 0.5 + 0.5 * Math.sin(t * s._sp + s._ph);
        tf(s, { s: 0.3 + k * 0.9, r: t * 40 + s._ph * 30, o: k * 0.9 });
      });
      // Doira chegarasidagi oq halqa.
      if (rk > 0 && rk < 1) {
        const R2 = rk * 2300;
        css(bg.ring, { width: `${R2 * 2}px`, height: `${R2 * 2}px`, left: `${540 - R2}px`, top: `${1450 - R2}px` });
        tf(bg.ring, { o: (1 - rk) * 0.9 });
      } else if (b2 > 0 && b2 < 1) {
        const R2 = b2 * 1250;
        css(bg.ring, { width: `${R2 * 2}px`, height: `${R2 * 2}px`, left: `${540 - R2}px`, top: `${900 - R2}px` });
        tf(bg.ring, { o: (1 - b2) * 0.9 });
      } else tf(bg.ring, { o: 0 });

      // Yorug' fon (telefon sahnalari) — pastdan parda kabi chiqadi.
      const lk = E.io3(prog(t, tLight, 0.6));
      tf(bg.light, { y: (1 - lk) * H, o: t >= tLight && t < tBrand2 + 0.5 ? 1 : 0 });
      bg.blobs.forEach((b, i) => tf(b, { x: Math.sin(t * 0.35 + i * 1.7) * 60, y: Math.cos(t * 0.3 + i) * 50 }));

      // Yakuniy fon.
      const ek = E.io3(prog(t, tEnd, 0.5));
      tf(bg.end, { o: t >= tEnd ? ek : 0 });
      tf(bg.endGlow, { o: 0.8 + 0.2 * Math.sin(t * 2) });
    });
  }

  // ------------------------------------------------------------------ kamera silkinishi (narx)
  function worldShake(t) {
    const d = t - TL.slam;
    if (d < 0 || d > 0.5) {
      world.style.transform = '';
      return;
    }
    const a = 16 * Math.exp(-d * 9);
    world.style.transform = `translate(${(Math.sin(d * 83) * a).toFixed(2)}px,${(Math.cos(d * 71) * a).toFixed(2)}px)`;
  }

  // ------------------------------------------------------------------ API
  let captions = null;
  const AD = {
    async init(tl) {
      TL = tl;
      const bg = makeBackgrounds();
      sceneHook();
      sceneTurn();
      sceneReveal(bg);
      scenePhone();
      sceneUnlimited();
      scenePrice();
      sceneOutro();
      sceneBackgrounds(bg);
      const capLayer = el('div', 'layer', world);
      captions = makeCaptions(capLayer);
      if (tl.debug) {
        AD.dbg = css(el('div', 'abs', stage), {
          left: '20px', top: '20px', padding: '6px 14px', background: 'rgba(0,0,0,0.6)', color: '#0f0',
          font: '700 34px monospace', zIndex: 99, borderRadius: '8px',
        });
      }
      await document.fonts.ready;
      await Promise.all(
        ['400 20px Inter', '500 20px Inter', '600 20px Inter', '700 20px Inter', '800 20px Inter', '900 20px Logo', '20px MI'].map((f) =>
          document.fonts.load(f, 'Aa\u2018\u2019'),
        ),
      );
      await document.fonts.load('20px MI', String.fromCodePoint(ICON.van));
      const all = Array.from(document.images);
      await Promise.all(all.map((im) => (im.complete ? im.decode().catch(() => {}) : new Promise((r) => { im.onload = () => im.decode().then(r, r); im.onerror = r; }))));
      AD.seek(0);
      CUES.sort((a, b) => a.t - b.t);
      return { images: all.length, duration: TL.duration, cues: CUES };
    },
    seek(t) {
      for (const fn of scenes) fn(t);
      captions.render(t);
      worldShake(t);
      if (AD.dbg) AD.dbg.textContent = t.toFixed(2);
    },
  };
  window.AD = AD;
})();
