import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';

import express from 'express';

import { isSpaRoute, loadPrerendered, mountWeb, resolvePage, resolveWebDir } from './web.js';

describe('isSpaRoute — qaysi yo\'lga index.html beriladi', () => {
  it('sahifa yo\'llari SPA\'ga ketadi', () => {
    for (const p of ['/', '/narxlar', '/admin/tenants/t_abc', '/kirish']) {
      assert.equal(isSpaRoute(p), true, p);
    }
  });

  it('noma\'lum API yo\'li HTML olmaydi', () => {
    assert.equal(isSpaRoute('/api/v1/nope'), false);
  });

  it('eski yoki yo\'q JS fayl HTML olmaydi — 404', () => {
    assert.equal(isSpaRoute('/assets/index-OLD123.js'), false);
    assert.equal(isSpaRoute('/assets/index-OLD123.js.map'), false);
  });

  it('kengaytmali fayllar (robots.txt va h.k.) HTML olmaydi', () => {
    assert.equal(isSpaRoute('/robots.txt'), false);
    assert.equal(isSpaRoute('/sitemap.xml'), false);
  });

  it('nuqtali biznes ID\'si sahifa yo\'lini buzmaydi', () => {
    // Kengaytma faqat oxirgi bo'lakdagi harf-raqamli qo'shimcha.
    assert.equal(isSpaRoute('/admin/tenants/abc-123'), true);
  });
});

describe('resolvePage — tayyor sahifa, SPA qobig\'i yoki 404', () => {
  const pages = new Map([
    ['/', '/w/.prerender/index.html'],
    ['/narxlar', '/w/.prerender/narxlar.html'],
    ['/yordam/moliya/kassa', '/w/.prerender/yordam/moliya/kassa.html'],
  ]);

  it('ochiq sahifa — tayyor HTML', () => {
    assert.deepEqual(resolvePage('/', pages), { file: '/w/.prerender/index.html', status: 200 });
    assert.deepEqual(resolvePage('/narxlar', pages), { file: '/w/.prerender/narxlar.html', status: 200 });
    assert.equal(resolvePage('/yordam/moliya/kassa', pages).file, '/w/.prerender/yordam/moliya/kassa.html');
  });

  it('oxirgi "/" va katta harf — o\'sha sahifa', () => {
    assert.equal(resolvePage('/narxlar/', pages).file, '/w/.prerender/narxlar.html');
    assert.equal(resolvePage('/Narxlar', pages).file, '/w/.prerender/narxlar.html');
  });

  it('panel, kirish va kabinet — SPA qobig\'i, 200', () => {
    for (const p of ['/kabinet', '/kabinet/buyurtmalar', '/admin', '/admin/tenants/t_1', '/kirish']) {
      assert.deepEqual(resolvePage(p, pages), { file: null, status: 200 }, p);
    }
  });

  it('noma\'lum sahifa — qobiq, lekin 404 holati', () => {
    for (const p of ['/yoq', '/yordam/moliya/yoq-maqola', '/kabinetlar', '/administrator']) {
      assert.deepEqual(resolvePage(p, pages), { file: null, status: 404 }, p);
    }
  });

  it('prerender bo\'lmasa — avvalgidek hamma narsa 200', () => {
    assert.deepEqual(resolvePage('/yoq', new Map()), { file: null, status: 200 });
  });
});

describe('mountWeb — haqiqiy so\'rovlar bilan', () => {
  // Faqat sayt qismi: baza, kalitlar va .env ishlatilmaydi.
  const dir = mkdtempSync(join(tmpdir(), 'cscrm-web-'));
  writeFileSync(join(dir, 'index.html'), '<!doctype html><div id="root"></div>');
  mkdirSync(join(dir, 'assets'));
  writeFileSync(join(dir, 'assets', 'app-1.js'), 'console.log(1)');
  mkdirSync(join(dir, '.prerender', 'yordam'), { recursive: true });
  writeFileSync(join(dir, '.prerender', 'index.html'), '<!doctype html><div id="root" data-ssr="">BOSH</div>');
  writeFileSync(join(dir, '.prerender', 'yordam.html'), '<!doctype html><div id="root" data-ssr="">YORDAM</div>');
  writeFileSync(
    join(dir, '.prerender', 'routes.json'),
    JSON.stringify({ '/': 'index.html', '/yordam': 'yordam.html', '/buzuq': '../index.html', '/yoq-fayl': 'yoq.html' }),
  );

  let server: Server;
  let base = '';
  before(async () => {
    const app = express();
    mountWeb(app, dir);
    app.use((_req, res) => res.status(404).json({ error: 'not_found' }));
    server = app.listen(0);
    await once(server, 'listening');
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  after(() => {
    server.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('ro\'yxatdagi faqat xavfsiz va mavjud fayllar olinadi', () => {
    assert.deepEqual([...loadPrerendered(dir).keys()], ['/', '/yordam']);
  });

  it('tayyor sahifa: 200, mazmun bilan, keshlanmaydi', async () => {
    const res = await fetch(`${base}/yordam?q=kassa`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'no-cache');
    assert.match(await res.text(), /YORDAM/);
    assert.match(await (await fetch(`${base}/`)).text(), /BOSH/);
  });

  it('kabinet — SPA qobig\'i, 200', async () => {
    const res = await fetch(`${base}/kabinet/buyurtmalar`);
    assert.equal(res.status, 200);
    assert.doesNotMatch(await res.text(), /data-ssr/);
  });

  it('noma\'lum sahifa — qobiq bilan 404, shartli so\'rovda ham 304 emas', async () => {
    const res = await fetch(`${base}/yoq-sahifa`);
    assert.equal(res.status, 404);
    assert.match(await res.text(), /<div id="root"><\/div>/);
    const again = await fetch(`${base}/yoq-sahifa`, { headers: { 'if-modified-since': new Date().toUTCString() } });
    assert.equal(again.status, 404);
    await again.text();
  });

  it('tayyor sahifa papkasi to\'g\'ridan-to\'g\'ri ochilmaydi', async () => {
    for (const p of ['/.prerender/yordam.html', '/.prerender/routes.json']) {
      const res = await fetch(`${base}${p}`);
      assert.equal(res.status, 404, p);
      assert.doesNotMatch(await res.text(), /YORDAM|yordam\.html/, p);
    }
  });

  it('statik fayllar avvalgidek', async () => {
    const res = await fetch(`${base}/assets/app-1.js`);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('cache-control') ?? '', /immutable/);
    await res.text();
  });
});

describe('resolveWebDir — sayt papkasi', () => {
  it("WEB_DIR: to'liq yo'l — o'sha papka; index.html yo'q papka — null", () => {
    const dir = mkdtempSync(join(tmpdir(), 'cscrm-webdir-'));
    try {
      assert.equal(resolveWebDir(dir), null);
      writeFileSync(join(dir, 'index.html'), '<!doctype html>');
      assert.equal(resolveWebDir(dir), dir);
      assert.equal(resolveWebDir(join(dir, 'yoq')), null);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
