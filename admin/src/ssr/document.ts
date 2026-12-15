import { canonicalUrl, fullTitle, type HeadData } from '@/lib/seo';

/**
 * Tayyor sahifa HTML'ini yig'adi: Vite chiqargan `dist/index.html`
 * qolipiga sahifaning mazmuni va o'z `<head>` teglari qo'yiladi.
 *
 * Sof funksiyalar — sinovda tekshiriladi (`document.test.ts`). Qolip
 * kutilgan ko'rinishda bo'lmasa XATO tashlanadi: yig'ish to'xtaydi va
 * buzilgan sahifa joylanmaydi.
 */

/** Vite manifestidagi bitta yozuv (`dist/.vite/manifest.json`). */
export interface ManifestChunk {
  file: string;
  src?: string;
  isEntry?: boolean;
  css?: string[];
  imports?: string[];
}

export type Manifest = Record<string, ManifestChunk>;

export interface PageAssets {
  /** Sahifa bo'lagining CSS fayllari — ularsiz mazmun bezaksiz ko'rinardi. */
  css: string[];
  /** JS bo'laklar — oldindan yuklash uchun (jonlantirish tezroq boshlanadi). */
  js: string[];
}

/**
 * Sahifa bo'laklari (`lazyPage` manbalari) uchun qo'shimcha fayllar.
 * Asosiy kirish nuqtasi allaqachon yuklaydigan fayllar qaytarilmaydi.
 */
export function assetsFor(manifest: Manifest, sources: readonly string[]): PageAssets {
  const entry = Object.entries(manifest).find(([, c]) => c.isEntry);
  if (!entry) throw new Error('Vite manifestida kirish nuqtasi (isEntry) topilmadi.');

  const preloaded = new Set<string>();
  walk(manifest, entry[0], new Set(), (c) => {
    preloaded.add(c.file);
    c.css?.forEach((f) => preloaded.add(f));
  });

  const css: string[] = [];
  const js: string[] = [];
  for (const source of sources) {
    if (!manifest[source]) {
      throw new Error(
        `Vite manifestida "${source}" yo'q. Fayl ko'chirilgan bo'lsa, App.tsx dagi ` +
          'lazyPage(...) ning uchinchi qiymatini yangilang.',
      );
    }
    walk(manifest, source, new Set(), (c) => {
      if (!preloaded.has(c.file) && !js.includes(c.file)) js.push(c.file);
      for (const f of c.css ?? []) if (!preloaded.has(f) && !css.includes(f)) css.push(f);
    });
  }
  return { css: css.map(toUrl), js: js.map(toUrl) };
}

function walk(manifest: Manifest, key: string, seen: Set<string>, visit: (c: ManifestChunk) => void): void {
  if (seen.has(key)) return;
  seen.add(key);
  const chunk = manifest[key];
  if (!chunk) return;
  visit(chunk);
  for (const dep of chunk.imports ?? []) walk(manifest, dep, seen, visit);
}

const toUrl = (file: string) => `/${file}`;

export interface DocumentPage extends PageAssets {
  path: string;
  /** `renderToString` natijasi. */
  html: string;
  head: HeadData;
}

/** `<div id="root">` belgisi: brauzer sahifani qayta chizmay, jonlantiradi. */
export const SSR_ATTR = 'data-ssr';

export function buildDocument(template: string, page: DocumentPage): string {
  const { head } = page;
  const url = canonicalUrl(page.path);
  let doc = template;

  if (head.title) {
    doc = replaceOnce(doc, /<title>[^<]*<\/title>/, `<title>${escapeText(fullTitle(head.title))}</title>`);
  }

  // Sahifa o'zinikini bergan teglar qolipdan olib tashlanadi; bermaganlari
  // (masalan, umumiy og:image) qoladi.
  const replaced = ['og:url'];
  if (head.title) replaced.push('og:title');
  if (head.description) replaced.push('description', 'og:description');
  for (const key of replaced) {
    doc = doc.replace(new RegExp(`[ \\t]*<meta\\s+(?:name|property)="${key}"[^>]*>\\n?`, 'g'), '');
  }
  doc = doc.replace(/[ \t]*<link\s+rel="canonical"[^>]*>\n?/g, '');

  const tags: string[] = [];
  if (head.description) {
    tags.push(`<meta name="description" content="${escapeAttr(head.description)}" />`);
    tags.push(`<meta property="og:description" content="${escapeAttr(head.description)}" />`);
  }
  if (head.title) tags.push(`<meta property="og:title" content="${escapeAttr(head.title)}" />`);
  tags.push(`<meta property="og:url" content="${escapeAttr(url)}" />`);
  tags.push(`<link rel="canonical" href="${escapeAttr(url)}" />`);
  if (head.noindex) tags.push('<meta name="robots" content="noindex" />');
  // `crossorigin` — Vite o'z teglariga qo'yganidek: aks holda brauzer
  // oldindan yuklangan faylni qayta yuklab oladi.
  for (const href of page.css) tags.push(`<link rel="stylesheet" crossorigin href="${escapeAttr(href)}">`);
  for (const href of page.js) tags.push(`<link rel="modulepreload" crossorigin href="${escapeAttr(href)}">`);

  doc = replaceOnce(doc, /\n?[ \t]*<\/head>/, `\n    ${tags.join('\n    ')}\n  </head>`);
  doc = replaceOnce(doc, /<div id="root"><\/div>/, `<div id="root" ${SSR_ATTR}="">${page.html}</div>`);
  return doc;
}

function replaceOnce(doc: string, pattern: RegExp, replacement: string): string {
  const flags = pattern.flags.includes('g') ? pattern.flags : `${pattern.flags}g`;
  const count = doc.match(new RegExp(pattern.source, flags))?.length ?? 0;
  if (count !== 1) {
    throw new Error(`index.html qolipida ${pattern} ${count} marta uchradi (aynan 1 marta kutilgan).`);
  }
  // Funksiya bilan: `replacement` ichidagi "$&", "$1" kabi belgilar maxsus
  // ma'noga ega bo'lmasin (sahifa matnida "$" bo'lishi mumkin).
  return doc.replace(pattern, () => replacement);
}

function escapeText(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(s: string): string {
  return escapeText(s).replace(/"/g, '&quot;');
}
