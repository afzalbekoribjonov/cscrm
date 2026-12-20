import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

import { chromium } from 'playwright-core';

import { PATHS } from '../lib/env.mjs';
import { buildTimeline } from './timeline.mjs';

/**
 * Kompozitsiyani kadrma-kadr chizadi va videoga yig'adi (ovozsiz).
 *
 *   node ad/render.mjs                    — to'liq, 1080×1920, 30 kadr/s → out/ad/video.mp4
 *   node ad/render.mjs --draft            — yarim o'lcham, tez (tekshirish uchun)
 *   node ad/render.mjs --stills=1,5.5,9   — faqat shu soniyalardagi kadrlar (PNG)
 *   node ad/render.mjs --from=8 --to=14   — bo'lak
 */

const AD = join(PATHS.root, 'ad');
const OUT = join(PATHS.out, 'ad');
const STILLS = join(PATHS.cache, 'ad', 'stills');
const FLUTTER_FONTS = 'C:/flutter/bin/cache/artifacts/material_fonts';

const arg = (name, def) => {
  const m = process.argv.find((a) => a.startsWith(`--${name}=`));
  return m ? m.slice(name.length + 3) : def;
};
const flag = (name) => process.argv.includes(`--${name}`);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.json': 'application/json',
};

/** Kichik statik server: kompozitsiya, suratlar va shriftlar bitta manbadan (CORS muammosiz). */
function serve() {
  const roots = [
    ['/comp/', join(AD, 'comp')],
    ['/shots/', join(PATHS.cache, 'ad', 'shots')],
    ['/fonts/inter/', join(PATHS.repo, 'app', 'assets', 'fonts', 'inter')],
  ];
  const files = {
    '/fonts/cscrm-logo.ttf': join(PATHS.repo, 'app', 'assets', 'fonts', 'cscrm-logo.ttf'),
    '/fonts/materialicons-regular.otf': join(FLUTTER_FONTS, 'materialicons-regular.otf'),
  };
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = files[path];
    if (!file) {
      for (const [prefix, dir] of roots) {
        if (path.startsWith(prefix)) {
          const f = normalize(join(dir, path.slice(prefix.length)));
          if (f.startsWith(dir + sep)) file = f;
        }
      }
    }
    if (!file || !existsSync(file) || statSync(file).isDirectory()) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream', 'cache-control': 'no-store' });
    createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

export async function render({ draft = false, stills = null, from = 0, to = null, debug = false, cuesOnly = false } = {}) {
  const tl = buildTimeline({ debug });
  mkdirSync(join(PATHS.cache, 'ad'), { recursive: true });
  writeFileSync(join(PATHS.cache, 'ad', 'timeline.json'), JSON.stringify(tl, null, 1));
  const server = await serve();
  const port = server.address().port;
  const scale = draft ? 0.5 : 1;
  const browser = await chromium.launch({
    channel: 'msedge',
    headless: true,
    args: ['--hide-scrollbars', '--force-color-profile=srgb', '--disable-features=Translate', '--font-render-hinting=none'],
  });
  try {
    const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: scale });
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e.message)));
    page.on('console', (m) => {
      // 404 haqidagi umumiy xabar o'rniga quyida aniq manzil yoziladi.
      if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text());
    });
    page.on('response', (r) => {
      if (r.status() >= 400 && !/favicon\.ico$/.test(r.url())) errors.push(`${r.status()} ${r.url()}`);
    });
    await page.goto(`http://127.0.0.1:${port}/comp/index.html`);
    const info = await page.evaluate((t) => window.AD.init(t), tl);
    if (errors.length) throw new Error(`Sahifa xatosi: ${errors.join(' | ').slice(0, 600)}`);
    console.log(`  [render] ${info.images} ta surat, davomiylik ${tl.duration.toFixed(2)} s`);
    writeFileSync(join(PATHS.cache, 'ad', 'cues.json'), JSON.stringify(info.cues, null, 1));
    if (cuesOnly) return { cues: info.cues, tl };
    const cdp = await page.context().newCDPSession(page);
    const grab = async (format, quality) => {
      const { data } = await cdp.send('Page.captureScreenshot', { format, quality, optimizeForSpeed: true, fromSurface: true });
      return Buffer.from(data, 'base64');
    };

    if (stills) {
      mkdirSync(STILLS, { recursive: true });
      const files = [];
      for (const t of stills) {
        await page.evaluate((x) => window.AD.seek(x), t);
        const f = join(STILLS, `still-${t.toFixed(2).padStart(6, '0')}.png`);
        writeFileSync(f, await grab('png'));
        files.push(f);
      }
      if (errors.length) console.log(`  [render] ogohlantirish: ${errors.join(' | ').slice(0, 400)}`);
      return { stills: files, tl };
    }

    mkdirSync(OUT, { recursive: true });
    const out = join(OUT, draft ? 'video-draft.mp4' : 'video.mp4');
    const fps = tl.fps;
    const t0 = from;
    const t1 = to ?? tl.duration;
    const n0 = Math.round(t0 * fps);
    const n1 = Math.round(t1 * fps);
    const ff = spawn(
      PATHS.ffmpeg,
      [
        '-hide_banner', '-loglevel', 'error', '-y',
        '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
        '-vf', 'scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709:flags=lanczos+accurate_rnd+full_chroma_int,format=yuv420p',
        '-c:v', 'libx264', '-preset', draft ? 'veryfast' : 'slow', '-crf', draft ? '23' : '15',
        '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
        '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709',
        '-r', String(fps), '-movflags', '+faststart', out,
      ],
      { stdio: ['pipe', 'inherit', 'inherit'] },
    );
    const done = new Promise((resolve, reject) => ff.on('exit', (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg: ${c}`)))));
    const started = Date.now();
    for (let n = n0; n < n1; n += 1) {
      await page.evaluate((x) => window.AD.seek(x), n / fps);
      const buf = await grab('jpeg', draft ? 85 : 95);
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
      if ((n - n0) % 60 === 0 && n > n0) {
        const el = (Date.now() - started) / 1000;
        const per = el / (n - n0);
        process.stdout.write(`  [render] ${n - n0}/${n1 - n0} kadr · ${(per * 1000).toFixed(0)} ms/kadr · qoldi ~${Math.round(per * (n1 - n))} s\n`);
      }
    }
    ff.stdin.end();
    await done;
    if (errors.length) console.log(`  [render] ogohlantirish: ${errors.join(' | ').slice(0, 400)}`);
    console.log(`  [render] tayyor: ${out} (${((Date.now() - started) / 1000).toFixed(0)} s)`);
    return { out, tl };
  } finally {
    await browser.close();
    server.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const stillsArg = arg('stills', null);
  render({
    draft: flag('draft'),
    debug: flag('debug'),
    stills: stillsArg ? stillsArg.split(',').map(Number) : null,
    cuesOnly: flag('cues'),
    from: Number(arg('from', 0)),
    to: arg('to', null) === null ? null : Number(arg('to')),
  }).catch((e) => {
    console.error(e.stack || e.message);
    process.exit(1);
  });
}
