// Studiya muhitining qismlarini ishga tushiradi (har biri alohida jarayon):
//
//   node tools/stack.mjs emulators [--import=<papka>]   Firebase Auth + Database emulyatori
//   node tools/stack.mjs api                            mahalliy backend (emulyatorga ulangan)
//   node tools/stack.mjs admin                          kabinet (Vite, emulyatorga ulangan)
//   node tools/stack.mjs web-build                      Flutter veb-ilovani emulyator uchun yig'adi
//   node tools/stack.mjs web                            yig'ilgan veb-ilovani tarqatadi
//
// Jonli baza, jonli Auth va `backend/.env` ISHLATILMAYDI.

import { spawn } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';

import {
  adminEnvFile,
  backendEnv,
  HOST,
  PORTS,
  PROJECT_ID,
  webDefines,
} from '../lib/config.mjs';
import { PATHS } from '../lib/env.mjs';

const JAVA_HOME = 'C:/Program Files/Android/Android Studio/jbr';
const [cmd, ...args] = process.argv.slice(2);
const opt = Object.fromEntries(
  args.filter((a) => a.startsWith('--')).map((a) => {
    const [k, v] = a.slice(2).split('=');
    return [k, v ?? true];
  }),
);

function run(command, commandArgs, options = {}) {
  const child = spawn(command, commandArgs, { stdio: 'inherit', shell: false, ...options });
  const stop = () => child.kill();
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  child.on('exit', (code) => process.exit(code ?? 0));
  return child;
}

if (cmd === 'emulators') {
  const dir = join(PATHS.cache, 'firebase');
  mkdirSync(dir, { recursive: true });
  const rules = join(PATHS.repo, 'firebase', 'database.rules.deploy.json').replaceAll('\\', '/');
  writeFileSync(
    join(dir, 'firebase.json'),
    JSON.stringify(
      {
        database: { rules },
        emulators: {
          auth: { host: HOST, port: PORTS.auth },
          database: { host: HOST, port: PORTS.database },
          ui: { enabled: false },
          singleProjectMode: true,
        },
      },
      null,
      2,
    ),
  );
  const bin = join(PATHS.repo, 'firebase', 'node_modules', 'firebase-tools', 'lib', 'bin', 'firebase.js');
  const extra = [];
  // Oxirgi eksport (akkauntlar + baza) bo'lsa — o'sha bilan boshlanadi:
  // emulyator to'xtab qolsa ham PIN/parollar qayta yaratilmaydi.
  const lastExport = join(PATHS.cache, 'firebase-export');
  if (opt.import) extra.push(`--import=${resolve(String(opt.import))}`);
  else if (existsSync(join(lastExport, 'firebase-export-metadata.json'))) extra.push(`--import=${lastExport}`);
  run(process.execPath, [bin, 'emulators:start', '--only', 'auth,database', '--project', PROJECT_ID, ...extra], {
    cwd: dir,
    env: {
      ...process.env,
      JAVA_HOME,
      PATH: `${JAVA_HOME}/bin;${process.env.PATH}`,
      FIREBASE_CLI_EXPERIMENTS: '',
    },
  });
} else if (cmd === 'api') {
  // `dotenv` .env faylni JORIY papkadan o'qiydi — bo'sh papkada ishga tushiramiz.
  const cwd = join(PATHS.cache, 'run-api');
  mkdirSync(cwd, { recursive: true });
  if (existsSync(join(cwd, '.env'))) throw new Error(`${cwd}\\.env bo'lmasligi kerak`);
  const entry = join(PATHS.repo, 'backend', 'dist', 'index.js');
  if (!existsSync(entry)) throw new Error('backend yig\'ilmagan: npm --prefix backend run build');
  const env = { ...backendEnv() };
  // Jonli sozlamalar aralashmasin: tashqaridan kelgan Firebase/Telegram qiymatlari olib tashlanadi.
  const base = Object.fromEntries(
    Object.entries(process.env).filter(([k]) => !/^(FIREBASE|LICENSE|TELEGRAM|PAYMENT|SUPER_ADMIN|RENDER)/.test(k)),
  );
  run(process.execPath, [entry], { cwd, env: { ...base, ...env } });
} else if (cmd === 'admin') {
  writeFileSync(join(PATHS.repo, 'admin', '.env.video.local'), adminEnvFile());
  const vite = join(PATHS.repo, 'admin', 'node_modules', 'vite', 'bin', 'vite.js');
  run(process.execPath, [vite, '--mode', 'video', '--host', HOST, '--port', String(PORTS.admin), '--strictPort'], {
    cwd: join(PATHS.repo, 'admin'),
  });
} else if (cmd === 'web-build') {
  const defines = join(PATHS.cache, 'web-env.json');
  mkdirSync(PATHS.cache, { recursive: true });
  writeFileSync(defines, JSON.stringify(webDefines(), null, 1));
  const out = join(PATHS.cache, 'web');
  run('flutter.bat', ['build', 'web', '--release', '--no-web-resources-cdn', '--pwa-strategy=none', `--dart-define-from-file=${defines}`, '-o', out], {
    cwd: join(PATHS.repo, 'app'),
    shell: true,
  });
} else if (cmd === 'web') {
  const root = join(PATHS.cache, 'web');
  if (!existsSync(join(root, 'index.html'))) throw new Error('avval: node tools/stack.mjs web-build');
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.wasm': 'application/wasm',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.woff2': 'font/woff2',
    '.map': 'application/json',
    '.bin': 'application/octet-stream',
  };
  createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = normalize(join(root, path));
    if (!file.startsWith(root + sep) && file !== root) {
      res.writeHead(403).end();
      return;
    }
    if (!existsSync(file) || statSync(file).isDirectory()) {
      // SPA: kengaytmasiz yo'l — ilovaning o'zi.
      if (extname(path)) {
        res.writeHead(404).end();
        return;
      }
      file = join(root, 'index.html');
    }
    res.writeHead(200, {
      'content-type': types[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'cache-control': 'no-store',
    });
    createReadStream(file).pipe(res);
  }).listen(PORTS.web, HOST, () => console.log(`veb-ilova: http://${HOST}:${PORTS.web}`));
} else {
  console.log('buyruq: emulators | api | admin | web-build | web');
  process.exit(1);
}
