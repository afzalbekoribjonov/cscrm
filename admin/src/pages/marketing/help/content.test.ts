import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { SOLUTIONS } from '@/pages/marketing/SolutionPage';

import { allReplies } from './bot';
import { ARTICLES, articlesIn, CATEGORIES, FAQ, findArticle, popularArticles } from './content';
import { TRIAL_DAYS_TOKEN, trialDays, withTrialDays } from '@/lib/plans';

import { linksIn, plainText } from './markup';
import type { Block } from './types';

/**
 * Yordam markazi kontenti — matn sifati va havolalar butunligi.
 *
 * Maqolalar qo'lda yoziladi: bitta noto'g'ri slug yoki yopilmagan `**`
 * foydalanuvchiga buzilgan havola yoki yulduzchali matn bo'lib chiqadi.
 * Bu sinov ularni yig'ishdan oldin ushlaydi.
 */

const app = readFileSync(new URL('../../../App.tsx', import.meta.url), 'utf8');
const siteRoutes = new Set([
  '/',
  ...[...app.matchAll(/<Route path="([a-z-]+)"/g)].map((m) => `/${m[1]}`),
  ...SOLUTIONS.map((s) => `/${s.slug}`),
  '/kabinet',
]);

function blockTexts(b: Block): string[] {
  switch (b.type) {
    case 'p':
    case 'h':
    case 'note':
      return [b.text];
    case 'steps':
    case 'list':
    case 'path':
      return b.items;
    case 'table':
      return [...b.head, ...b.rows.flat()];
  }
}

/** Barcha belgilangan matnlar: [qayerdan, matn]. */
const allTexts: [string, string][] = [
  ...ARTICLES.flatMap((a) => [
    [`${a.slug}/title`, a.title] as [string, string],
    [`${a.slug}/summary`, a.summary] as [string, string],
    ...a.body.flatMap((b) => blockTexts(b).map((t): [string, string] => [`${a.slug}/${b.type}`, t])),
  ]),
  ...FAQ.flatMap((f, i): [string, string][] => [
    [`faq${i + 1}/q`, f.q],
    [`faq${i + 1}/a`, f.a],
  ]),
  ...allReplies().flatMap((r) => [
    [`bot:${r.intent}`, r.text] as [string, string],
    ...(r.list ?? []).map((t): [string, string] => [`bot:${r.intent}/list`, t]),
  ]),
];

describe('yordam markazi kontenti', () => {
  it('slug va bo\'lim nomlari takrorlanmaydi', () => {
    expect(new Set(ARTICLES.map((a) => a.slug)).size).toBe(ARTICLES.length);
    expect(new Set(CATEGORIES.map((c) => c.id)).size).toBe(CATEGORIES.length);
    for (const a of ARTICLES) expect(a.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("har bir bo'limda kamida 3 ta maqola, har bir maqola mavjud bo'limda", () => {
    const ids = new Set(CATEGORIES.map((c) => c.id));
    for (const a of ARTICLES) expect(ids.has(a.category), a.slug).toBe(true);
    for (const c of CATEGORIES) expect(articlesIn(c.id).length, c.id).toBeGreaterThanOrEqual(3);
  });

  it("maqola to'liq: rol, kalit so'z, matn, 2–4 ta bog'liq maqola", () => {
    for (const a of ARTICLES) {
      expect(a.roles.length, a.slug).toBeGreaterThan(0);
      expect(a.keywords.length, a.slug).toBeGreaterThan(0);
      expect(a.body.length, a.slug).toBeGreaterThan(0);
      expect(a.related.length, a.slug).toBeGreaterThanOrEqual(1);
      expect(a.related.length, a.slug).toBeLessThanOrEqual(4);
    }
  });

  it("bog'liq maqolalar mavjud, takrorsiz va o'ziga ishora qilmaydi", () => {
    for (const a of ARTICLES) {
      expect(new Set(a.related).size, a.slug).toBe(a.related.length);
      expect(a.related, a.slug).not.toContain(a.slug);
      for (const r of a.related) expect(findArticle(r), `${a.slug} → ${r}`).toBeDefined();
    }
  });

  it("sarlavha va qisqa tavsif o'lchami qidiruv natijasiga sig'adi", () => {
    for (const a of ARTICLES) {
      expect(a.title.length, a.slug).toBeLessThanOrEqual(60);
      expect(a.summary.length, a.slug).toBeGreaterThanOrEqual(50);
      expect(a.summary.length, a.slug).toBeLessThanOrEqual(170);
    }
  });

  it("ko'p o'qiladiganlar tartibi takrorlanmaydi", () => {
    const ranks = ARTICLES.flatMap((a) => (a.popular ? [a.popular] : []));
    expect(new Set(ranks).size).toBe(ranks.length);
    expect(popularArticles(8)).toHaveLength(8);
  });

  it('har bir havola joyiga olib boradi', () => {
    for (const [where, text] of allTexts) {
      for (const link of linksIn(text)) {
        if (link.kind === 'article') {
          expect(findArticle(link.target.slice('maqola:'.length)), `${where}: ${link.target}`).toBeDefined();
        } else if (link.kind === 'internal') {
          expect(siteRoutes.has(link.target.split('#')[0]!), `${where}: ${link.target}`).toBe(true);
        } else {
          expect(link.target, where).toMatch(/^(https:\/\/|tel:\+\d+$|mailto:)/);
        }
      }
    }
  });

  it("belgilash buzilmagan: yopilmagan ** yoki [..](..) qolmaydi", () => {
    for (const [where, text] of allTexts) {
      const plain = plainText(text);
      expect(plain, where).not.toMatch(/\*\*|\]\(|\[[^\]]*\]\(/);
      // «» qo'shtirnoqlari juft.
      expect((text.match(/«/g) ?? []).length, `${where}: «»`).toBe((text.match(/»/g) ?? []).length);
    }
  });

  it("matn toza: ikki bo'sh joy, tinish oldidan bo'sh joy, eskirgan va'dalar yo'q", () => {
    const banned = [
      /rejalashtirilgan/i, // ilgari Excel "rejalashtirilgan" deyilgan — u allaqachon bor
      /tarixda qoladi/i, // o'chirilgan buyurtma tarixda qolmaydi — butunlay o'chadi
      /lorem|todo|fixme|xxx/i,
    ];
    for (const [where, text] of allTexts) {
      expect(text, where).not.toMatch(/ {2,}/);
      expect(text, where).not.toMatch(/ [,.;:!?](?!\d)/);
      expect(text.trim(), where).toBe(text);
      for (const re of banned) expect(text, where).not.toMatch(re);
    }
  });

  it("savollar so'roq belgisi bilan tugaydi", () => {
    for (const f of FAQ) expect(f.q.endsWith('?'), f.q).toBe(true);
  });
});

describe('sinov muddati belgisi (panelda o\'zgartiriladi)', () => {
  it('belgi raqamga almashtiriladi', () => {
    expect(withTrialDays(`${TRIAL_DAYS_TOKEN} kunlik, yana ${TRIAL_DAYS_TOKEN}`, 7)).toBe('7 kunlik, yana 7');
    expect(withTrialDays('belgisiz matn', 7)).toBe('belgisiz matn');
  });

  it('toza matnda (qidiruv, JSON-LD) belgi qolmaydi — fayldagi qiymat', () => {
    const withToken = FAQ.filter((f) => f.a.includes(TRIAL_DAYS_TOKEN));
    expect(withToken.length).toBeGreaterThan(0);
    for (const f of withToken) {
      expect(plainText(f.a)).not.toContain(TRIAL_DAYS_TOKEN);
      expect(plainText(f.a)).toContain(`${trialDays} kunlik`);
      // FAQ JSON-LD joriy (panelda qo'yilgan) qiymat bilan yig'iladi.
      expect(plainText(f.a, 9)).toContain('9 kunlik');
      expect(plainText(f.a, 9)).not.toContain(TRIAL_DAYS_TOKEN);
    }
  });

  it('yordamchi javoblarida belgi faqat ataylab, raqam qo\'lda yozilmagan', () => {
    // "N kunlik bepul sinov" qo'lda yozilsa, panelda o'zgartirilgan muddat
    // u yerda eskirib qolardi.
    const texts = allReplies().flatMap((r) => [r.text, ...(r.list ?? [])]);
    expect(texts.some((t) => t.includes(TRIAL_DAYS_TOKEN))).toBe(true);
    for (const t of texts) expect(t).not.toMatch(/\b\d+ kunlik bepul sinov/);
  });
});
