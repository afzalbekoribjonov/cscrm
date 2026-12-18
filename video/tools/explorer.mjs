// Ilovani qadamma-qadam o'rganish uchun: brauzer ochiq turadi, buyruqlar HTTP orqali.
//   node tools/explorer.mjs phone|desktop [url] [port]
//   curl -s localhost:8799/do -d '{"click":"Kirish"}'
//   curl -s localhost:8799/do -d '{"type":["Telefon raqami","901234567"]}'
//   curl -s localhost:8799/do -d '{"dump":true}'      — ko'rinib turgan elementlar
//   curl -s localhost:8799/do -d '{"shot":"nom"}'     — rasm: out/explore/nom.png
import { mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

import { URLS } from '../lib/config.mjs';
import { PATHS } from '../lib/env.mjs';
import * as flowsInitial from '../lib/flows.mjs';
import { openStage } from '../lib/stage.mjs';

const kind = process.argv[2] ?? 'phone';
const url = process.argv[3] ?? (kind === 'phone' ? URLS.web : `${URLS.admin}/kabinet`);
const port = Number(process.argv[4] ?? 8799);
const out = join(PATHS.out, 'explore');
mkdirSync(out, { recursive: true });

const stage = await openStage({ device: kind });
let flows = flowsInitial;
let version = 0;
const page = stage.page;
page.on('console', (m) => console.log(`[${m.type()}]`, m.text().slice(0, 600)));
page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 600)));
await page.goto(url);
if (kind === 'phone') await stage.flutterReady();
else await page.waitForLoadState('networkidle').catch(() => {});

async function dump() {
  return page.evaluate(() => {
    const rows = [];
    const seen = new Set();
    for (const el of document.querySelectorAll('flt-semantics, button, a, input, textarea, select, [role], h1, h2, h3, label')) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight) continue;
      let label = (el.getAttribute('aria-label') ?? (el.matches('input,textarea') ? el.getAttribute('placeholder') ?? el.value : '') ?? '').trim();
      if (!label) {
        const parts = [];
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = w.nextNode(); n; n = w.nextNode()) if (n.nodeValue.trim()) parts.push(n.nodeValue.trim());
        label = parts.join(' ');
      }
      if (!label && el.tagName.startsWith('FLT')) continue;
      const role = el.getAttribute('role') ?? el.tagName.toLowerCase();
      const key = `${role}|${label}|${Math.round(r.x)}|${Math.round(r.y)}`;
      if (seen.has(key) || (!label && !['input', 'textarea', 'select'].includes(role))) continue;
      seen.add(key);
      const extra = [el.getAttribute('aria-checked') && `checked=${el.getAttribute('aria-checked')}`, el.getAttribute('aria-selected') && `sel=${el.getAttribute('aria-selected')}`, el.getAttribute('aria-disabled') === 'true' && 'disabled'].filter(Boolean).join(' ');
      rows.push(`${role.padEnd(9)} "${label.replace(/\s+/g, ' ').slice(0, 70)}" @${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)} ${extra}`);
    }
    return rows.join('\n');
  });
}

createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  let result = '';
  try {
    const cmd = JSON.parse(body || '{}');
    if (cmd.reload) {
      // Kodni qayta yuklash: brauzer holati saqlanadi, yangi metodlar ulanadi.
      version += 1;
      const { Stage } = await import(`../lib/stage.mjs?v=${version}`);
      Object.setPrototypeOf(stage, Stage.prototype);
      flows = await import(`../lib/flows.mjs?v=${version}`);
      result += `qayta yuklandi (${version})\n`;
    }
    if (cmd.flow) {
      await flows[cmd.flow](stage, ...(Array.isArray(cmd.args) ? cmd.args : cmd.args === undefined ? [] : [cmd.args]));
      result += `amal: ${cmd.flow}\n`;
    }
    if (cmd.goto) await page.goto(cmd.goto.startsWith('http') ? cmd.goto : `${new URL(page.url()).origin}${cmd.goto}`);
    if (cmd.click) {
      const [target, opts] = Array.isArray(cmd.click) ? cmd.click : [cmd.click, {}];
      const b = await stage.click(target, { travel: 120, ...opts });
      result += `bosildi @${Math.round(b.x)},${Math.round(b.y)}\n`;
    }
    if (cmd.type) {
      const [target, text, opts] = cmd.type;
      await stage.type(target, text, { delay: 10, travel: 120, ...(opts ?? {}) });
      result += 'yozildi\n';
    }
    if (cmd.press) await stage.press(cmd.press);
    if (cmd.scroll) await stage.scroll(cmd.scroll, { steps: 6 });
    if (cmd.wait) await stage.wait(cmd.wait);
    if (cmd.eval) result += `${JSON.stringify(await page.evaluate(cmd.eval))}\n`;
    await stage.wait(cmd.settle ?? 900);
    if (cmd.shot) {
      await page.screenshot({ path: join(out, `${cmd.shot}.png`) });
      result += `rasm: ${cmd.shot}.png\n`;
    }
    if (cmd.dump !== false) result += await dump();
  } catch (e) {
    result += `XATO: ${e.message}\n${await dump().catch(() => '')}`;
  }
  res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
  res.end(result);
}).listen(port, '127.0.0.1', () => console.log(`explorer tayyor: ${port}`));
