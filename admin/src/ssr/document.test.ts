import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { assetsFor, buildDocument, type DocumentPage, type Manifest } from './document';

/** Haqiqiy qolip — `index.html` o'zgarsa, sinov ham shuni ko'radi. */
const TEMPLATE = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');

const page = (over: Partial<DocumentPage> = {}): DocumentPage => ({
  path: '/narxlar',
  html: '<main><h1>Narxlar</h1></main>',
  head: { title: 'Narxlar', description: "Tariflar va to'lov shartlari." },
  css: [],
  js: [],
  ...over,
});

const count = (s: string, sub: string) => s.split(sub).length - 1;

describe('buildDocument — tayyor sahifa HTML', () => {
  it("sarlavha, tavsif va kartochka teglari sahifaniki bo'ladi", () => {
    const doc = buildDocument(TEMPLATE, page());
    expect(doc).toContain('<title>Narxlar — CSCRM</title>');
    expect(doc).toContain(`<meta name="description" content="Tariflar va to'lov shartlari." />`);
    expect(doc).toContain(`<meta property="og:description" content="Tariflar va to'lov shartlari." />`);
    expect(doc).toContain('<meta property="og:title" content="Narxlar" />');
    expect(doc).toContain('<meta property="og:url" content="https://cscrm.uz/narxlar" />');
    expect(doc).toContain('<link rel="canonical" href="https://cscrm.uz/narxlar" />');
    // Har biri bir martadan — qolipdagi standart nusxalar olib tashlangan.
    expect(count(doc, 'name="description"')).toBe(1);
    expect(count(doc, 'property="og:title"')).toBe(1);
    expect(count(doc, 'property="og:description"')).toBe(1);
    expect(count(doc, '<title>')).toBe(1);
  });

  it('umumiy teglar (og:image, til, rejim skripti) saqlanadi', () => {
    const doc = buildDocument(TEMPLATE, page());
    expect(doc).toContain('<html lang="uz">');
    expect(doc).toContain('property="og:image"');
    expect(doc).toContain('property="og:type"');
    expect(doc).toContain('src="/theme-init.js"');
  });

  it("mazmun #root ichiga, jonlantirish belgisi bilan qo'yiladi", () => {
    const doc = buildDocument(TEMPLATE, page());
    expect(doc).toContain('<div id="root" data-ssr=""><main><h1>Narxlar</h1></main></div>');
    expect(doc).not.toContain('<div id="root"></div>');
  });

  it("maxsus belgilar ekranlanadi; mazmundagi \"$&\" o'zgarmaydi", () => {
    const doc = buildDocument(
      TEMPLATE,
      page({ head: { title: 'A & B <C>', description: 'Narx "199 000" so\'m' }, html: '<p>$& $1 $$</p>' }),
    );
    expect(doc).toContain('<title>A &amp; B &lt;C&gt; — CSCRM</title>');
    expect(doc).toContain('content="Narx &quot;199 000&quot; so\'m"');
    expect(doc).toContain('<p>$& $1 $$</p>');
  });

  it("tavsif berilmasa — qolipdagi standart tavsif qoladi", () => {
    const doc = buildDocument(TEMPLATE, page({ head: { title: 'Aloqa' } }));
    expect(count(doc, 'name="description"')).toBe(1);
    expect(doc).toMatch(/name="description"\s+content="Gilam yuvish/);
  });

  it('kanonik manzil: oxirgi "/" siz; bosh sahifa — domen', () => {
    expect(buildDocument(TEMPLATE, page({ path: '/' }))).toContain('href="https://cscrm.uz/"');
    expect(buildDocument(TEMPLATE, page({ path: '/yordam/moliya/kassa' }))).toContain(
      'href="https://cscrm.uz/yordam/moliya/kassa"',
    );
  });

  it("bo'lak fayllari </head> dan oldin, noindex — talab qilinganda", () => {
    const doc = buildDocument(
      TEMPLATE,
      page({ css: ['/assets/HelpArea-H.css'], js: ['/assets/HelpArea-H.js'], head: { title: 'X', noindex: true } }),
    );
    const head = doc.slice(0, doc.indexOf('</head>'));
    expect(head).toContain('<link rel="stylesheet" crossorigin href="/assets/HelpArea-H.css">');
    expect(head).toContain('<link rel="modulepreload" crossorigin href="/assets/HelpArea-H.js">');
    expect(head).toContain('<meta name="robots" content="noindex" />');
  });

  it("qolip buzilgan bo'lsa — xato (yarim sahifa joylanmasin)", () => {
    expect(() => buildDocument(TEMPLATE.replace('<div id="root"></div>', ''), page())).toThrow(/root/);
    expect(() => buildDocument(TEMPLATE.replace(/<title>[^<]*<\/title>/, ''), page())).toThrow(/title/);
  });
});

describe("assetsFor — sahifa bo'lagi fayllari", () => {
  const manifest: Manifest = {
    'index.html': { file: 'assets/index-A.js', isEntry: true, css: ['assets/index-A.css'], imports: ['_vendor-V.js'] },
    '_vendor-V.js': { file: 'assets/vendor-V.js' },
    '_text-T.js': { file: 'assets/text-T.js' },
    'src/pages/marketing/help/HelpArea.ts': {
      file: 'assets/HelpArea-H.js',
      css: ['assets/HelpArea-H.css'],
      imports: ['index.html', '_vendor-V.js', '_text-T.js'],
    },
  };

  it("faqat qo'shimcha fayllar: kirish nuqtasi yuklaydiganlari takrorlanmaydi", () => {
    expect(assetsFor(manifest, ['src/pages/marketing/help/HelpArea.ts'])).toEqual({
      css: ['/assets/HelpArea-H.css'],
      js: ['/assets/HelpArea-H.js', '/assets/text-T.js'],
    });
  });

  it("bo'laksiz sahifa — hech narsa", () => {
    expect(assetsFor(manifest, [])).toEqual({ css: [], js: [] });
  });

  it("manifestda yo'q manba — aniq xato", () => {
    expect(() => assetsFor(manifest, ['src/pages/Yoq.tsx'])).toThrow(/manifestida/);
  });
});
