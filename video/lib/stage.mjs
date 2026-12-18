import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { chromium } from 'playwright-core';

import { isAllowedUrl } from './config.mjs';

/**
 * Sahna — yozib olinadigan brauzer.
 *
 * - Brauzer haqiqiy piksel zichligida ishga tushadi (`--force-device-scale-factor`):
 *   screencast kadrlari shunda to'liq aniqlikda keladi (telefon 975×2110,
 *   kompyuter 2160×1215) va montajda kattalashtirilganda ham matn tiniq.
 * - Tarmoq faqat shu kompyuterdagi manzillarga ochiq (`isAllowedUrl`):
 *   yozib olish paytida jonli serverga hech qanday so'rov chiqmaydi.
 * - Har bir harakat (bosish, yozish, skroll) vaqt belgisi bilan jurnalga
 *   yoziladi — montaj kursorni, bosish izini va kamerani shundan chizadi.
 */

export const DEVICES = {
  phone: { viewport: { width: 390, height: 844 }, dpr: 2.5, mobile: true },
  desktop: { viewport: { width: 1440, height: 810 }, dpr: 1.5, mobile: false },
};

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1';

const ANDROID_UA =
  'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Bitta brauzerda bir nechta sahna (har biri alohida kontekst) uchun. */
export function launchBrowser(device = 'phone') {
  const d = DEVICES[device];
  return chromium.launch({
    channel: 'msedge',
    headless: true,
    args: [`--force-device-scale-factor=${d.dpr}`, '--hide-scrollbars', '--lang=uz-UZ', '--disable-features=Translate'],
  });
}

export async function openStage({ device = 'phone', storageState, userAgent, browser: shared, skin } = {}) {
  const d = DEVICES[device];
  const browser = shared ?? await chromium.launch({
    channel: 'msedge',
    headless: true,
    args: [`--force-device-scale-factor=${d.dpr}`, '--hide-scrollbars', '--lang=uz-UZ', '--disable-features=Translate'],
  });
  const context = await browser.newContext({
    viewport: d.viewport,
    deviceScaleFactor: d.dpr,
    isMobile: d.mobile,
    hasTouch: d.mobile,
    locale: 'uz-UZ',
    timezoneId: 'Asia/Tashkent',
    colorScheme: 'light',
    userAgent: userAgent ?? (d.mobile ? (skin === 'iphone' ? IPHONE_UA : ANDROID_UA) : undefined),
    storageState,
  });
  const blocked = new Set();
  await context.route('**/*', (route) => {
    const url = route.request().url();
    if (isAllowedUrl(url)) return route.continue();
    blocked.add(url.slice(0, 120));
    return route.abort();
  });
  // iPhone ko'rinishi: Flutter platformani navigator.platform'dan aniqlaydi.
  if (skin === 'iphone') {
    await context.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'iPhone' });
      Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 5 });
    });
  }
  // Emulyator ogohlantirishi (Firebase JS SDK) videoga tushmasin.
  await context.addInitScript(() => {
    const css = '.firebase-emulator-warning{display:none!important}';
    const add = () => {
      const s = document.createElement('style');
      s.textContent = css;
      (document.head ?? document.documentElement).appendChild(s);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add);
    else add();
  });
  const page = await context.newPage();
  const stage = new Stage({ browser, context, page, device: d, kind: device, blocked });
  stage.sharedBrowser = Boolean(shared);
  return stage;
}

export class Stage {
  constructor({ browser, context, page, device, kind, blocked }) {
    this.browser = browser;
    this.context = context;
    this.page = page;
    this.device = device;
    this.kind = kind;
    this.blocked = blocked;
    this.events = [];
    this.frames = [];
    this.cursor = { x: device.viewport.width * 0.62, y: device.viewport.height * 0.72 };
    this.t0 = Date.now();
    this.cdp = null;
    this.capturing = false;
    this.beat = null;
    /** Tez rejim: kursor sakraydi, matn tez yoziladi (yozib olinmaydigan ishlar uchun). */
    this.fast = false;
  }

  /** Yozib olish boshlanganidan beri o'tgan vaqt (ms). */
  now() {
    return Date.now() - this.t0;
  }

  log(event) {
    this.events.push({ t: this.now(), ...event });
  }

  async wait(ms) {
    await sleep(ms);
  }

  // --- Ekran yozish ---

  async startCapture(dir) {
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    this.frameDir = dir;
    this.frames = [];
    this.events = [];
    this.cdp = await this.context.newCDPSession(this.page);
    this.t0 = Date.now();
    this.capturing = true;
    this.cdp.on('Page.screencastFrame', async ({ data, metadata, sessionId }) => {
      if (this.capturing) {
        const file = `${String(this.frames.length).padStart(6, '0')}.jpg`;
        writeFileSync(join(dir, file), Buffer.from(data, 'base64'));
        // CDP vaqti — soniyalarda (devor soati).
        this.frames.push({ t: metadata.timestamp * 1000 - this.t0, file });
      }
      await this.cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
    await this.cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92, everyNthFrame: 1 });
    await this.nudge();
  }

  /** Sahifa o'zgarmasa screencast kadr yubormaydi — boshida bitta kadr majburlanadi. */
  async nudge() {
    await this.page
      .evaluate(() => {
        const d = document.createElement('div');
        d.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0.01;pointer-events:none;z-index:2147483647';
        document.body.appendChild(d);
        requestAnimationFrame(() => requestAnimationFrame(() => d.remove()));
      })
      .catch(() => {});
    await sleep(120);
  }

  async stopCapture() {
    await this.nudge();
    await sleep(300);
    const end = this.now();
    this.capturing = false;
    await this.cdp?.send('Page.stopScreencast').catch(() => {});
    const meta = {
      kind: this.kind,
      viewport: this.device.viewport,
      dpr: this.device.dpr,
      duration: end,
      frames: this.frames,
      events: this.events,
    };
    writeFileSync(join(this.frameDir, 'capture.json'), JSON.stringify(meta));
    return meta;
  }

  // --- Ovoz bilan bog'lash ---

  /** Bo'lak (jumla) boshlandi: `at(f)` shu bo'lak ovozining f-ulushigacha kutadi. */
  beginBeat(id, duration) {
    this.beat = { id, t0: this.now(), duration };
    this.log({ type: 'beat', id, duration });
  }

  async at(fraction) {
    if (!this.beat) return;
    const target = this.beat.t0 + this.beat.duration * fraction;
    const wait = target - this.now();
    if (wait > 0) await sleep(wait);
  }

  /** Bo'lak ovozi tugaguncha (+ tanaffus) kutadi. */
  async finishBeat(pauseMs = 350) {
    if (!this.beat) return;
    const wait = this.beat.t0 + this.beat.duration + pauseMs - this.now();
    if (wait > 0) await sleep(wait);
    this.log({ type: 'beat-end', id: this.beat.id });
    this.beat = null;
  }

  // --- Flutter ---

  async flutterReady(timeout = 60_000) {
    await this.page.waitForSelector('flutter-view, flt-glass-pane', { timeout });
    // Semantika yoqiladi — elementlar nomi bilan topiladi.
    await this.page.waitForSelector('flt-semantics-placeholder', { state: 'attached', timeout }).catch(() => {});
    await this.page.evaluate(() => document.querySelector('flt-semantics-placeholder')?.click());
    await this.page.waitForSelector('flt-semantics', { state: 'attached', timeout });
    await sleep(400);
  }

  // --- Elementlar ---

  /**
   * Nishonni topadi va uning to'rtburchagini (CSS px) qaytaradi.
   * Nishon: matn ("Kirish"), {role, name}, {label} (kiritish maydoni),
   * {css}, {text}, {near: {x,y}} yoki to'g'ridan-to'g'ri {x,y,w,h}.
   */
  async box(target, opts = {}) {
    const { timeout = 15_000, index = 0, exact = true, scroll = false } = opts;
    if (scroll) {
      // Avval joyida qisqa qidiruv, keyin ro'yxatni pastga aylantirib; oxirigacha
      // topilmasa — tepaga qaytib, yana pastga (nishon yuqorida qolgan bo'lishi mumkin).
      // Ekran siljimay qolsa (ro'yxat oxiri) — shu yo'nalishda qidiruv to'xtaydi:
      // ilgari yo'q nishonni qidirish ~40 s qotgan kadr berardi.
      const started = Date.now();
      // Sahifa hali yuklanayotgan bo'lishi mumkin: aylantirish tugasa ham joyida
      // kutiladi — berilgan timeout (berilmagan bo'lsa, 6 s) tugaguncha.
      const budget = opts.timeout !== undefined ? timeout : 6000;
      const firstWait = Math.min(1500, budget);
      let raised = false;
      let lastHit = null;
      let movedDown = false;
      for (let pass = 0; pass < 2; pass += 1) {
        if (pass === 1) {
          const movedUp = await this.scrollTop();
          // Sahifa umuman siljimaydi — boshqa qismi yo'q, qayta qidirish behuda.
          if (!movedDown && !movedUp) break;
          lastHit = null;
        }
        for (let i = 0; i < 10; i += 1) {
          const hit = await this.box(target, { timeout: i === 0 ? firstWait : 600, index, exact }).catch(() => null);
          if (hit) {
            // Aylantirgandan keyin joyidan qimirlamagan — qotirilgan (pastki tugma,
            // sarlavha): shundayligicha qaytadi.
            const pinned = lastHit && Math.abs(lastHit.y - hit.y) < 2;
            lastHit = hit;
            if (pinned) return hit;
            // Pastki menyu/tugmalar ostida qolmasin.
            if (hit.y + hit.h > this.device.viewport.height - 120) {
              await this.scroll(Math.min(320, hit.y + hit.h - this.device.viewport.height + 200), { steps: 4 });
              continue;
            }
            // Yuqoridagi sarlavha ostida qolmasin (bir marta tuzatiladi:
            // sarlavhaning o'zidagi element bo'lsa, shundayligicha qaytadi).
            if (hit.y < 60 && !raised) {
              raised = true;
              await this.scroll(Math.max(-320, hit.y - 160), { steps: 4 });
              continue;
            }
            return hit;
          }
          if (!(await this.scrollMoves(300, { steps: 4 }))) break;
          if (pass === 0) movedDown = true;
        }
      }
      const left = started + budget - Date.now();
      if (left > 0) {
        const hit = await this.box(target, { timeout: left, index, exact }).catch(() => null);
        if (hit) return hit;
      }
      throw new Error(`Topilmadi (aylantirib ham): ${JSON.stringify(target)}`);
    }
    if (target && typeof target === 'object' && 'w' in target) return target;
    if (target && typeof target === 'object' && 'x' in target && 'y' in target) {
      return { x: target.x - 1, y: target.y - 1, w: 2, h: 2 };
    }
    const deadline = Date.now() + timeout;
    let last = null;
    // Kamida bir marta qidiriladi (timeout juda kichik bo'lsa ham).
    for (let first = true; first || Date.now() < deadline; first = false) {
      last = await this.page.evaluate(
        ({ target, index, exact }) => {
          const norm = (s) => (s ?? '').replace(/\s+/g, ' ').replace(/[ʻ‘’`']/g, "'").trim().toLowerCase();
          const visible = (el) => {
            const r = el.getBoundingClientRect();
            if (r.width < 2 || r.height < 2) return null;
            if (r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth) return null;
            const st = getComputedStyle(el);
            if (st.visibility === 'hidden' || st.display === 'none') return null;
            return r;
          };
          // Ichki matn bo'laklari probel bilan qo'shiladi ("1" + "Aziza opa" → "1 Aziza opa").
          const textOf = (el) => {
            const parts = [];
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
            for (let n = walker.nextNode(); n; n = walker.nextNode()) {
              const t = n.nodeValue.trim();
              if (t) parts.push(t);
            }
            return parts.join(' ');
          };
          const labelOf = (el) =>
            el.getAttribute('aria-label') ?? (el.matches('input,textarea') ? el.getAttribute('placeholder') ?? '' : textOf(el));
          let candidates = [];
          const matched = [];
          if (typeof target === 'string' || target.text || target.name || target.label) {
            const want = norm(typeof target === 'string' ? target : target.text ?? target.name ?? target.label);
            const roleWant = typeof target === 'object' ? target.role : undefined;
            const els = document.querySelectorAll(
              target.label ? 'input, textarea, [role="textbox"], label' : 'flt-semantics, button, a, [role], input, textarea, label, h1, h2, h3, h4, p, span, td, th, li, div',
            );
            for (const el of els) {
              // HTML teglari ham rol hisoblanadi: <button>, <a>, <h1>…<h6> (kabinet sarlavhalarida role yo'q).
              if (roleWant && el.getAttribute('role') !== roleWant && !(roleWant === 'button' && el.tagName === 'BUTTON') && !(roleWant === 'link' && el.tagName === 'A') && !(roleWant === 'heading' && /^H[1-6]$/.test(el.tagName))) continue;
              const l = norm(labelOf(el));
              if (!l) continue;
              // exact: aniq mos; 'prefix': shu bilan boshlanadi (masalan, nishonli
              // tugma "Yetgazma 1 Yetgazma"); false: ichida bor.
              const ok = exact === 'prefix' ? l.startsWith(want) : exact ? l === want : l.includes(want);
              if (ok) {
                matched.push(el);
                const r = visible(el);
                if (r) candidates.push({ el, r, l });
              }
            }
            // Eng ichki element — aniqroq nishon. Ichida mos element bor konteyner
            // (o'sha element hozir ekrandan tashqarida bo'lsa ham) tanlanmaydi:
            // aks holda bosish konteyner markaziga — boshqa tugmaga tushadi.
            candidates = candidates.filter((c) => !matched.some((o) => o !== c.el && c.el.contains(o)));
          } else if (target.css) {
            for (const el of document.querySelectorAll(target.css)) {
              const r = visible(el);
              if (r) candidates.push({ el, r });
            }
          }
          candidates.sort((a, b) => a.r.top - b.r.top || a.r.left - b.r.left);
          const c = index < 0 ? candidates[candidates.length + index] : candidates[index];
          return c ? { x: c.r.left, y: c.r.top, w: c.r.width, h: c.r.height, count: candidates.length } : { count: candidates.length };
        },
        { target, index, exact },
      );
      if (last && 'x' in last) return last;
      // Aniq mos yo'q — "shu bilan boshlanadi" bo'yicha (nishonli tugmalar uchun).
      if (exact === true && !(typeof target === 'object' && target.css)) {
        const loose = await this.box(target, { timeout: 0, index, exact: 'prefix' }).catch(() => null);
        if (loose) return loose;
      }
      if (Date.now() >= deadline) break;
      await sleep(250);
    }
    throw new Error(`Topilmadi: ${JSON.stringify(target)} (nomzodlar: ${last?.count ?? 0})`);
  }

  async exists(target, opts = {}) {
    try {
      await this.box(target, { timeout: 1200, ...opts });
      return true;
    } catch {
      return false;
    }
  }

  // --- Harakatlar ---

  /** Kursor nishonga boradi (montajda silliq chiziladi), keyin bosadi. */
  /**
   * Pastdan chiqadigan xabar (SnackBar) nishonni yopib turgan bo'lsa,
   * u yo'qolguncha kutadi. Xabar — ekran kengligidagi, pastki qismdagi
   * past bo'yli guruh.
   */
  async waitSnackbarClear(point, timeout = 6000) {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const covered = await this.page.evaluate(({ x, y }) => {
        for (const el of document.querySelectorAll('flt-semantics')) {
          const r = el.getBoundingClientRect();
          const snack = r.width >= innerWidth - 2 && r.height > 40 && r.height < 90 && r.top > innerHeight - 150 && r.left <= 1;
          if (snack && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) return true;
        }
        return false;
      }, point);
      if (!covered) return false;
      await sleep(250);
    }
    return true;
  }

  async click(target, opts = {}) {
    const t0 = Date.now();
    try {
      return await this._click(target, opts);
    } finally {
      if (this.fast && Date.now() - t0 > 3000) console.log(`    [sekin] bosish ${JSON.stringify(target).slice(0, 80)}: ${Date.now() - t0} ms`);
    }
  }

  async _click(target, { offset, highlight = false, travel, settle = 250, ...find } = {}) {
    let b = await this.box(target, find);
    if (this.kind === 'phone' && b.y + b.h > this.device.viewport.height - 160) {
      const cx = b.x + (offset?.x ?? b.w / 2);
      const cy = b.y + (offset?.y ?? b.h / 2);
      if (await this.waitSnackbarClear({ x: cx, y: cy }) === false) b = await this.box(target, find);
    }
    if (this.fast) {
      travel = 40;
      settle = Math.min(settle, 200);
    }
    const x = b.x + (offset?.x ?? b.w / 2);
    const y = b.y + (offset?.y ?? b.h / 2);
    // Element qisman ko'rinsa (masalan, gorizontal qatordagi chip), uning
    // markazi ekrandan tashqarida bo'lishi mumkin — bunday bosish jimgina
    // o'tmaydi. Shuni jurnalga yozamiz, repetitsiyada topib tuzatish uchun.
    const { width: vw, height: vh } = this.device.viewport;
    if (x < 0 || y < 0 || x >= vw || y >= vh) {
      console.log(`    [ekrandan tashqarida] bosish (${Math.round(x)}, ${Math.round(y)}), ekran ${vw}×${vh}: ${JSON.stringify(target).slice(0, 80)}`);
    }
    await this.travel(x, y, travel);
    if (highlight) this.log({ type: 'highlight', rect: b });
    this.log({ type: 'click', x, y, rect: b });
    if (this.kind === 'phone') {
      // Barmoq bilan: sichqoncha sahifaga kirmaydi — Flutter maslahat (tooltip)
      // va "hover" bo'yoqlarini ko'rsatmaydi.
      await this.page.touchscreen.tap(x, y);
    } else {
      await this.page.mouse.down();
      await sleep(70);
      await this.page.mouse.up();
    }
    await sleep(settle);
    return b;
  }

  /** Kursorni (va haqiqiy sichqonchani) silliq olib boradi. */
  async travel(x, y, duration) {
    const from = { ...this.cursor };
    const dist = Math.hypot(x - from.x, y - from.y);
    const ms = duration ?? Math.round(Math.min(950, Math.max(380, 300 + dist * 0.55)));
    this.log({ type: 'move', from, to: { x, y }, duration: ms });
    if (this.kind === 'phone') {
      // Barmoq ko'rinmaydi: harakat o'rniga qisqa tanaffus (sur'at tabiiy bo'lsin).
      await sleep(this.fast ? 0 : Math.min(ms, 420));
      this.cursor = { x, y };
      return;
    }
    const steps = Math.max(4, Math.round(ms / 45));
    for (let i = 1; i <= steps; i += 1) {
      const k = i / steps;
      const e = k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2;
      await this.page.mouse.move(from.x + (x - from.x) * e, from.y + (y - from.y) * e);
      await sleep(ms / steps);
    }
    this.cursor = { x, y };
  }

  /** Matn yozish: avval maydonni bosadi (berilsa), keyin harfma-harf yozadi. */
  /**
   * Matn yozish: maydonni bosadi (berilsa), fokus o'rnashishini kutadi va
   * harfma-harf yozadi. Keyin maydondagi qiymat tekshiriladi — Flutter
   * yangi ochilgan oynada birinchi harflarni yo'qotib qo'yishi mumkin;
   * bunday holda maydon tozalanib, qayta yoziladi.
   */
  async type(target, text, opts = {}) {
    const t0 = Date.now();
    try {
      return await this._type(target, text, opts);
    } finally {
      if (this.fast && Date.now() - t0 > 3000) console.log(`    [sekin] yozish ${JSON.stringify(target).slice(0, 60)}: ${Date.now() - t0} ms`);
    }
  }

  async _type(target, text, { delay = 75, clear = false, focusDelay = 350, verify = true, ...find } = {}) {
    if (this.fast) delay = 12;
    const lettersOf = (v) => String(v ?? '').replace(/[^\p{L}\p{N}]/gu, '').toLowerCase();
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      if (target) await this.click(target, find);
      await sleep(focusDelay);
      if (clear || attempt > 1) {
        await this.page.keyboard.press('Control+A');
        await this.page.keyboard.press('Backspace');
        await sleep(120);
      }
      this.log({ type: 'type', text, x: this.cursor.x, y: this.cursor.y, attempt });
      for (const ch of text) {
        await this.page.keyboard.type(ch);
        await sleep(delay * (0.7 + Math.random() * 0.6));
      }
      await sleep(200);
      if (!verify) return;
      const value = await this.page.evaluate(() => {
        const el = document.activeElement;
        return el && 'value' in el ? el.value : null;
      });
      // Qiymatni o'qib bo'lmasa (fokus boshqa joyda) — tekshirmaymiz.
      if (value === null) return;
      const want = lettersOf(text);
      const got = lettersOf(value);
      // Telefon maydoni "+998" ni o'zi qo'shishi mumkin — oxiri mos bo'lsa yetarli.
      if (got === want || got.endsWith(want)) return;
      this.log({ type: 'type-retry', want: text, got: value });
    }
    throw new Error(`Yozib bo'lmadi: ${JSON.stringify(text)}`);
  }

  async press(key) {
    this.log({ type: 'key', key });
    await this.page.keyboard.press(key);
    await sleep(200);
  }

  /** Skroll — bir necha kichik qadamda (silliq ko'rinadi). */
  async scroll(dy, { at, steps } = {}) {
    const p = at ?? { x: this.device.viewport.width / 2, y: this.device.viewport.height * 0.55 };
    if (this.kind === 'phone') {
      this.log({ type: 'scroll', dy, x: p.x, y: p.y });
      await this.swipe(dy, p);
      return;
    }
    if (Math.hypot(p.x - this.cursor.x, p.y - this.cursor.y) > 8) await this.travel(p.x, p.y, 400);
    const n = steps ?? Math.max(6, Math.round(Math.abs(dy) / 45));
    this.log({ type: 'scroll', dy, x: p.x, y: p.y, duration: n * 28 });
    for (let i = 0; i < n; i += 1) {
      await this.page.mouse.wheel(0, dy / n);
      await sleep(28);
    }
    await sleep(350);
  }

  /**
   * Barmoq bilan surish (telefon). Flutter barmoq qo'yib yuborilgandagi
   * tezlikdan inersiya hisoblaydi — shuning uchun oxirida barmoq ~0.1 s
   * to'xtab turadi: ro'yxat aynan kerakli joyda to'xtaydi va keyingi bosish
   * siljimaydi. Katta masofa — bir necha surishda.
   */
  async swipe(dy, p) {
    this.inputCdp ??= await this.context.newCDPSession(this.page);
    const H = this.device.viewport.height;
    const SLOP = 18; // Flutter surishni shu masofadan keyin boshlaydi
    const maxStroke = H * 0.5;
    let left = dy;
    while (Math.abs(left) > 2) {
      const part = Math.sign(left) * Math.min(Math.abs(left), maxStroke);
      left -= part;
      const dist = Math.abs(part) + SLOP;
      // Barmoq kontentga teskari yo'nalishda: pastga aylantirish — barmoq yuqoriga.
      const y0 = part > 0 ? Math.min(H * 0.82, p.y + dist / 2) : Math.max(H * 0.18, p.y - dist / 2);
      const y1 = part > 0 ? y0 - dist : y0 + dist;
      const x = Math.round(p.x);
      const dur = this.fast ? 160 : Math.min(650, Math.max(320, dist * 1.1));
      const steps = Math.max(6, Math.round(dur / 16));
      const send = (type, y) => this.inputCdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y: Math.round(y) }] });
      await send('touchStart', y0);
      for (let i = 1; i <= steps; i += 1) {
        const k = i / steps;
        const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
        await send('touchMove', y0 + (y1 - y0) * e);
        await sleep(dur / steps);
      }
      // To'xtab turish — tezlik nolga tushadi, inersiya bo'lmaydi.
      for (let i = 0; i < 4; i += 1) {
        await send('touchMove', y1);
        await sleep(30);
      }
      await send('touchEnd', y1);
      await sleep(this.fast ? 60 : 120);
    }
    await sleep(this.fast ? 120 : 300);
  }

  /** Elementni ko'rsatish (bosmasdan): kursor boradi va atrofi ajratiladi. */
  async point(target, { hold = 900, ...find } = {}) {
    if (this.fast) hold = Math.min(hold, 80);
    const b = await this.box(target, find);
    if (this.kind === 'desktop') await this.travel(b.x + b.w / 2, b.y + b.h / 2);
    this.log({ type: 'highlight', rect: b });
    await sleep(hold);
    return b;
  }

  /** Kamera: `zoom` (1 — umumiy ko'rinish), markaz (CSS px). `lock` — keyingi hodisalar siljitmaydi. */
  camera(zoom = 1, at = {}, lock = false) {
    this.log({ type: 'camera', zoom, x: at.x, y: at.y, lock });
  }

  /**
   * Ro'yxat boshiga qaytish. Telefonda — siljish to'xtaguncha surish
   * (sahifa allaqachon tepada bo'lsa, bitta surish: ilgari har doim 6 ta
   * surish ≈ 6 s bo'sh, qotgan kadr bo'lardi). Siljigan bo'lsa — true.
   */
  async scrollTop() {
    if (this.kind !== 'phone') {
      await this.scroll(-2400, { steps: 6 });
      return true;
    }
    const stroke = -Math.round(this.device.viewport.height * 0.5);
    let moved = false;
    for (let i = 0; i < 8; i += 1) {
      if (!(await this.scrollMoves(stroke))) break;
      moved = true;
    }
    return moved;
  }

  /** Aylantiradi; ekran haqiqatan siljiganini qaytaradi (ro'yxat oxirida — false). */
  async scrollMoves(dy, opts) {
    const before = await this.viewSignature();
    await this.scroll(dy, opts);
    const after = await this.viewSignature();
    return before === null || after === null || before !== after;
  }

  /**
   * Ekrandagi ko'rinadigan elementlar o'rni — qisqa imzo. Aylantirishdan
   * oldin va keyin solishtiriladi: o'zgarmagan bo'lsa, ro'yxat oxiriga
   * (boshiga) yetilgan. Xato bo'lsa null ("noma'lum — siljigan deb hisobla").
   */
  async viewSignature() {
    return this.page
      .evaluate(() => {
        const tops = [];
        for (const el of document.querySelectorAll('flt-semantics, [role], a, button, input, h1, h2, h3, h4, p, td, li, label')) {
          const r = el.getBoundingClientRect();
          if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight) continue;
          tops.push(Math.round(r.top));
          if (tops.length >= 80) break;
        }
        return tops.join(',');
      })
      .catch(() => null);
  }

  /** Montaj uchun belgi: kamera, sarlavha va h.k. */
  mark(type, data = {}) {
    this.log({ type, ...data });
  }

  async close() {
    if (this.sharedBrowser) await this.context.close().catch(() => {});
    else await this.browser.close().catch(() => {});
  }
}
