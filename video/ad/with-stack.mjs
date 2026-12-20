import { execFileSync, spawn } from 'node:child_process';
import { openSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';

import { HOST, PORTS } from '../lib/config.mjs';
import { PATHS } from '../lib/env.mjs';

/**
 * Studiya muhitini (emulyator + API + veb-ilova) ishga tushirib, berilgan
 * buyruqni bajaradi va oxirida FAQAT o'zi ochgan jarayonlarni to'xtatadi.
 *
 *   node ad/with-stack.mjs node ad/capture.mjs tayyor maosh
 */

const cmd = process.argv.slice(2);
if (!cmd.length) {
  console.log('foydalanish: node ad/with-stack.mjs <buyruq ...>');
  process.exit(1);
}

const children = [];
function start(part) {
  const out = openSync(join(PATHS.cache, `${part}.log`), 'w');
  const child = spawn(process.execPath, [join(PATHS.root, 'tools', 'stack.mjs'), part], {
    cwd: PATHS.root,
    stdio: ['ignore', out, out],
    windowsHide: true,
  });
  children.push(child);
  return child;
}

function portOpen(port) {
  return new Promise((resolve) => {
    const s = connect(port, HOST);
    s.once('connect', () => {
      s.destroy();
      resolve(true);
    });
    s.once('error', () => resolve(false));
  });
}

async function waitPort(port, label, timeoutMs = 180_000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    if (await portOpen(port)) return;
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`${label} (${port}) ${timeoutMs / 1000} s ichida ishga tushmadi`);
}

function stopAll() {
  for (const c of children) {
    if (c.exitCode !== null) continue;
    try {
      // Jarayon daraxti (masalan, emulyatorning Java jarayoni) ham to'xtasin.
      execFileSync('taskkill', ['/PID', String(c.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch {
      /* allaqachon to'xtagan */
    }
  }
}

process.on('SIGINT', () => {
  stopAll();
  process.exit(130);
});

let code = 1;
try {
  start('emulators');
  await waitPort(PORTS.database, 'emulyator');
  await waitPort(PORTS.auth, 'auth emulyatori');
  start('api');
  start('web');
  await waitPort(PORTS.api, 'API');
  await waitPort(PORTS.web, 'veb-ilova');
  console.log('  [muhit] tayyor');
  code = await new Promise((resolve) => {
    const child = spawn(cmd[0] === 'node' ? process.execPath : cmd[0], cmd.slice(1), { cwd: PATHS.root, stdio: 'inherit' });
    child.on('exit', (c) => resolve(c ?? 1));
  });
} catch (e) {
  console.error(e.message);
} finally {
  stopAll();
  console.log('  [muhit] to\'xtatildi');
}
process.exit(code);
