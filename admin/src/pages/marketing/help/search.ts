import { foldText, foldWords } from '@/lib/text';

import { ARTICLES, articleHref, FAQ } from './content';
import { plainText } from './markup';
import type { Article, Block, Faq } from './types';

/*
 * Yordam markazi qidiruvi — to'liq brauzerda, serversiz.
 *
 * Nega o'zimizniki: kontent kichik (~40 hujjat), lekin so'rovlar
 * o'zbekcha — qo'shimchalar bilan ("xodimni", "qo'shaman", "to'lovlar"),
 * kirill yoki lotinda, apostrofsiz va xato bilan yoziladi. Tayyor
 * kutubxonalar buni bilmaydi. Shu sababli har bir so'z to'rt
 * bosqichda solishtiriladi:
 *
 *   1. aynan mos            "kassa"     = "kassa"
 *   2. boshlanishi          "xod"       → "xodim" (hali yozilmoqda)
 *   3. o'zak                "qo'shaman" ~ "qo'shish" (qosh)
 *   4. bitta-ikkita xato    "bildirshnoma" ~ "bildirishnoma"
 *
 * Maydonlar og'irligi: sarlavha > kalit so'zlar > qisqa tavsif >
 * bo'lim sarlavhalari > matn. Ko'p so'zli so'rovda so'zlarning kamida
 * 60% topilishi shart — aks holda "xodim" so'zi bor har bir maqola
 * natijaga tushib, keraklisi ko'milib ketardi.
 */

type FieldName = 'title' | 'keywords' | 'summary' | 'headings' | 'body';

const WEIGHT: Record<FieldName, number> = {
  title: 10,
  keywords: 7,
  summary: 4,
  headings: 3,
  body: 1,
};

/** So'rovdagi ma'no bermaydigan so'zlar (buklangan shaklda). */
const STOPWORDS = new Set([
  // o'zbekcha
  'qanday', 'qanaqa', 'qanaqasiga', 'qilib', 'qilish', 'qilsa', 'qilaman', 'qilamiz',
  'kerak', 'nima', 'nimaga', 'nimani', 'nega', 'uchun', 'bilan', 'va', 'ham', 'yoki',
  'men', 'meni', 'mening', 'menga', 'biz', 'bizni', 'bizning', 'bizga', 'siz', 'sizning',
  'sizga', 'u', 'bu', 'shu', 'ushbu', 'ana', 'mana', 'bor', 'yoq', 'boladi', 'bolsa',
  'bolib', 'bolyapti', 'mumkin', 'mumkinmi', 'qayerda', 'qayerdan', 'qayerga', 'qachon',
  'qancha', 'qaysi', 'kim', 'kimga', 'ekan', 'edi', 'emas', 'endi', 'yana', 'iltimos',
  'salom', 'assalomu', 'alaykum', 'rahmat', 'ha', 'xop', 'mi', 'agar', 'lekin', 'ammo',
  'deb', 'degan', 'qilsam', 'qilay', 'kerakmi', 'qani', 'nechta', 'necha',
  // ruscha (kirildan buklangan)
  'kak', 'chto', 'gde', 'pochemu', 'mojno', 'nado', 'eto', 'v', 'na', 'i', 's', 'ne',
]);

/*
 * Yengil o'zak ajratish: so'z oxiridagi ma'lum qo'shimchalar kesiladi,
 * o'zak kamida 4 harf qoladi. To'liq morfologik tahlil emas — faqat
 * "xodimlarga" va "xodim" bir so'z ekanini bilish uchun yetarli.
 */
const SUFFIXES = [
  'larimizni', 'laringizni', 'larimizga', 'laringizga', 'larimiz', 'laringiz',
  'larining', 'larini', 'laridan', 'larida', 'lariga', 'larning', 'lardan', 'larda',
  'larga', 'larni', 'lari', 'lar',
  'mayapti', 'yapman', 'yapsiz', 'yapti', 'yotgan', 'moqda', 'moqchi', 'moq',
  'iladi', 'ilgan', 'ildi', 'ilsa', 'inadi', 'ingan', 'indi',
  'madim', 'madi', 'maydi', 'masa', 'may',
  'ganman', 'ganmi', 'gan', 'aydi', 'adi', 'aman', 'ayman', 'asiz',
  'dingiz', 'dim', 'ding', 'dik', 'di', 'sam', 'sang', 'sak', 'sa',
  'ishni', 'ishga', 'ishi', 'ish', 'ash', 'ib',
  'ning', 'dagi', 'gacha', 'dan', 'da', 'ga', 'ka', 'qa', 'ni', 'cha',
  'imiz', 'ingiz', 'im', 'ing', 'si', 'mi', 'chi', 'i',
].sort((a, b) => b.length - a.length);

const MIN_STEM = 4;

/**
 * Ot qo'shimchalari (egalik, kelishik — 1–2 harf) faqat 5+ harfli
 * o'zakdan kesiladi: "xodimi" → "xodim", lekin "chiqim" → "chiq" emas
 * (aks holda "chiqim" so'rovi "chiqadi", "chiqish" kabi so'zlarga ham mos
 * kelib qolardi). Fe'l qo'shimchalari ("tugadi", "tugasa" → "tuga") —
 * odatdagidek, 4 harfgacha.
 */
const STRICT = new Set(['i', 'im', 'si', 'mi', 'ni', 'ga', 'da', 'ka', 'qa', 'ng', 'ing', 'chi', 'cha']);

function minStemFor(suffix: string): number {
  return STRICT.has(suffix) ? MIN_STEM + 1 : MIN_STEM;
}

export function stem(word: string): string {
  let w = word;
  for (let pass = 0; pass < 3; pass++) {
    const suf = SUFFIXES.find((s) => w.length - s.length >= minStemFor(s) && w.endsWith(s));
    if (!suf) break;
    w = w.slice(0, -suf.length);
  }
  return w;
}

/**
 * Damerau–Levenshtein (OSA) masofasi, `max` dan oshsa — erta to'xtaydi.
 * Qisqa so'zlar uchun: bir harf tushib qolgan, ortiqcha, almashgan yoki
 * ikki qo'shni harf o'rni almashgan.
 */
export function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const m = b.length;
  let prev2: number[] = new Array<number>(m + 1).fill(0);
  let prev: number[] = Array.from({ length: m + 1 }, (_, j) => j);
  let cur: number[] = new Array<number>(m + 1).fill(0);
  for (let i = 1; i <= a.length; i++) {
    cur[0] = i;
    let rowMin = i;
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, prev2[j - 2]! + 1);
      }
      cur[j] = v;
      if (v < rowMin) rowMin = v;
    }
    if (rowMin > max) return max + 1;
    [prev2, prev, cur] = [prev, cur, prev2];
  }
  return prev[m]!;
}

export interface QueryTerm {
  text: string;
  stem: string;
  /** Boshlanishi bo'yicha moslik uchun eng kam uzunlik (oxirgi so'z hali yozilayotgan bo'lishi mumkin). */
  minPrefix: number;
}

export function parseQuery(query: string): QueryTerm[] {
  const words = foldWords(query).filter((w) => !STOPWORDS.has(w) && (w.length > 1 || /\d/.test(w)));
  const unique = [...new Set(words)];
  return unique.map((w, i) => ({
    text: w,
    stem: stem(w),
    minPrefix: i === unique.length - 1 ? 2 : 3,
  }));
}

/** So'z so'rovdagi atamaga qanchalik mos: 0 — umuman emas, 1 — aynan. */
export function termQuality(term: QueryTerm, token: string, tokenStem = stem(token)): number {
  const q = term.text;
  if (token === q) return 1;
  if (q.length >= term.minPrefix && token.startsWith(q)) return 0.85;
  if (term.stem.length >= MIN_STEM && tokenStem === term.stem) return 0.85;
  if (term.stem.length >= MIN_STEM && token.startsWith(term.stem)) return 0.7;
  if (token.length >= MIN_STEM && q.startsWith(token)) return 0.7;
  const maxDist = q.length >= 8 ? 2 : q.length >= 4 ? 1 : 0;
  if (maxDist > 0 && editDistance(q, token, maxDist) <= maxDist) return 0.55;
  return 0;
}

/* ------------------------------------------------------------------ */
/* Indeks                                                              */
/* ------------------------------------------------------------------ */

interface Doc {
  kind: 'article' | 'faq';
  article?: Article;
  faq?: Faq;
  faqIndex?: number;
  title: string;
  /** Natijada ko'rsatiladigan, qidiruvga mos parcha tanlanadigan gaplar. */
  sentences: string[];
  foldedTitle: string;
  foldedKeywords: string[];
  popular: number;
}

interface Posting {
  doc: number;
  weight: number;
}

interface Index {
  docs: Doc[];
  vocab: Map<string, { stem: string; postings: Posting[] }>;
}

function blockText(b: Block): string[] {
  switch (b.type) {
    case 'p':
    case 'h':
    case 'note':
      return [b.text];
    case 'steps':
    case 'list':
      return b.items;
    case 'path':
      return [b.items.join(' → ')];
    case 'table':
      return [...b.head, ...b.rows.flat()];
  }
}

/**
 * Matnni gaplarga bo'lish. "work.cscrm.uz" kabi nuqtalar gapni bo'lmaydi:
 * gap faqat tinish belgisi + bo'sh joy + bosh harf (yoki raqam) bilan tugaydi.
 *
 * Regex lookbehind (`(?<=…)`) ATAYLAB ishlatilmagan: iOS 16.4 dan eski
 * Safari uni tanimaydi va butun bo'lak yuklanmay qoladi.
 */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length - 2; i++) {
    const ch = text[i];
    if ((ch === '.' || ch === '!' || ch === '?') && text[i + 1] === ' ' && SENTENCE_START.test(text[i + 2]!)) {
      out.push(text.slice(start, i + 1).trim());
      start = i + 2;
    }
  }
  out.push(text.slice(start).trim());
  return out.filter(Boolean);
}

const SENTENCE_START = /[A-ZА-ЯЎҚҒҲ«"0-9]/u;

let cached: Index | null = null;

function buildIndex(): Index {
  const docs: Doc[] = [];
  const vocab: Index['vocab'] = new Map();

  const add = (doc: Doc, fields: Record<FieldName, string[]>) => {
    const id = docs.push(doc) - 1;
    const best = new Map<string, number>();
    const bodyCount = new Map<string, number>();
    (Object.keys(fields) as FieldName[]).forEach((f) => {
      for (const text of fields[f]) {
        for (const w of foldWords(text)) {
          if (f === 'body') bodyCount.set(w, (bodyCount.get(w) ?? 0) + 1);
          best.set(w, Math.max(best.get(w) ?? 0, WEIGHT[f]));
        }
      }
    });
    for (const [w, weight] of best) {
      // Matnda ko'p uchragan so'z — biroz muhimroq (lekin sarlavhadan oshmaydi).
      const extra = Math.min(bodyCount.get(w) ?? 0, 6) * 0.15;
      let entry = vocab.get(w);
      if (!entry) {
        entry = { stem: stem(w), postings: [] };
        vocab.set(w, entry);
      }
      entry.postings.push({ doc: id, weight: weight + extra });
    }
  };

  for (const a of ARTICLES) {
    const headings = a.body.filter((b) => b.type === 'h').map((b) => (b as { text: string }).text);
    const body = a.body.filter((b) => b.type !== 'h').flatMap(blockText).map(plainText);
    add(
      {
        kind: 'article',
        article: a,
        title: a.title,
        sentences: [a.summary, ...body.flatMap(splitSentences)],
        foldedTitle: foldText(a.title),
        foldedKeywords: a.keywords.map(foldText),
        popular: a.popular ?? 0,
      },
      { title: [a.title], keywords: a.keywords, summary: [a.summary], headings, body },
    );
  }

  FAQ.forEach((f, i) => {
    const answer = plainText(f.a);
    add(
      {
        kind: 'faq',
        faq: f,
        faqIndex: i,
        title: f.q,
        sentences: splitSentences(answer),
        foldedTitle: foldText(f.q),
        foldedKeywords: (f.keywords ?? []).map(foldText),
        popular: 0,
      },
      { title: [f.q], keywords: f.keywords ?? [], summary: [answer], headings: [], body: [] },
    );
  });

  return { docs, vocab };
}

function index(): Index {
  return (cached ??= buildIndex());
}

/* ------------------------------------------------------------------ */
/* Qidirish                                                            */
/* ------------------------------------------------------------------ */

export interface SearchHit {
  kind: 'article' | 'faq';
  article?: Article;
  faq?: Faq;
  /** FAQ ro'yxatidagi o'rni (0 dan) — `#savol-N` havolasi uchun. */
  faqIndex?: number;
  title: string;
  snippet: string;
  href: string;
  score: number;
}

export interface SearchOptions {
  limit?: number;
  /** So'rovdagi so'zlarning qancha qismi topilishi shart (0..1). */
  minCoverage?: number;
  kinds?: ('article' | 'faq')[];
}

export function faqHref(index: number): string {
  return `/yordam#savol-${index + 1}`;
}

export function search(query: string, opts: SearchOptions = {}): SearchHit[] {
  const terms = parseQuery(query);
  if (terms.length === 0) return [];
  const { docs, vocab } = index();
  const limit = opts.limit ?? 20;
  const minCoverage = opts.minCoverage ?? 0.6;

  // best[doc][term] — shu atama uchun hujjatdagi eng yaxshi ball.
  const best = docs.map(() => new Array<number>(terms.length).fill(0));
  for (const [token, entry] of vocab) {
    terms.forEach((term, t) => {
      const quality = termQuality(term, token, entry.stem);
      if (quality === 0) return;
      for (const p of entry.postings) {
        const s = quality * p.weight;
        if (s > best[p.doc]![t]!) best[p.doc]![t] = s;
      }
    });
  }

  const required = terms.length <= 1 ? 1 : Math.max(1, Math.ceil(terms.length * minCoverage));
  const foldedQuery = terms.map((t) => t.text).join(' ');
  const hits: SearchHit[] = [];

  docs.forEach((doc, i) => {
    if (opts.kinds && !opts.kinds.includes(doc.kind)) return;
    const scores = best[i]!;
    const matched = scores.filter((s) => s > 0).length;
    if (matched < required) return;

    let score = (scores.reduce((a, b) => a + b, 0) * matched) / terms.length;
    // Butun so'rov sarlavhada yoki kalit so'zda turibdi — eng aniq moslik.
    if (terms.length > 1 && doc.foldedTitle.includes(foldedQuery)) score += 8;
    if (doc.foldedKeywords.some((k) => k === foldedQuery || (k.includes(' ') && foldedQuery.includes(k)))) {
      score += 5;
    }
    if (doc.popular) score += Math.max(0, 20 - doc.popular) * 0.02;

    hits.push({
      kind: doc.kind,
      article: doc.article,
      faq: doc.faq,
      faqIndex: doc.faqIndex,
      title: doc.title,
      snippet: pickSnippet(doc.sentences, terms),
      href: doc.article ? articleHref(doc.article) : faqHref(doc.faqIndex ?? 0),
      score,
    });
  });

  return hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title, 'uz')).slice(0, limit);
}

/* ------------------------------------------------------------------ */
/* Parcha va belgilash                                                 */
/* ------------------------------------------------------------------ */

const SNIPPET_MAX = 190;

function sentenceHits(sentence: string, terms: QueryTerm[]): { count: number; firstAt: number } {
  const seen = new Set<number>();
  let firstAt = -1;
  for (const part of wordParts(sentence)) {
    if (!part.word) continue;
    const folded = foldText(part.text);
    if (!folded) continue;
    const st = stem(folded);
    terms.forEach((t, i) => {
      if (termQuality(t, folded, st) > 0) {
        seen.add(i);
        if (firstAt < 0) firstAt = part.at;
      }
    });
  }
  return { count: seen.size, firstAt };
}

/**
 * Natija ostidagi parcha. Birinchi gap — maqolaning qisqa tavsifi: u
 * so'rovga deyarli boshqalar kabi mos kelsa, aynan u ko'rsatiladi (u
 * maqolani eng yaxshi tushuntiradi). Aks holda — eng ko'p so'z topilgan gap.
 */
export function pickSnippet(sentences: string[], terms: QueryTerm[]): string {
  let bestIdx = 0;
  let bestCount = 0;
  let bestAt = 0;
  let firstCount = 0;
  sentences.forEach((s, i) => {
    const { count, firstAt } = sentenceHits(s, terms);
    if (i === 0) firstCount = count;
    if (count > bestCount) {
      bestIdx = i;
      bestCount = count;
      bestAt = firstAt;
    }
  });
  if (bestIdx !== 0 && firstCount > 0 && firstCount >= bestCount - 1) {
    bestIdx = 0;
    bestAt = sentenceHits(sentences[0]!, terms).firstAt;
  }
  const s = sentences[bestIdx] ?? '';
  if (s.length <= SNIPPET_MAX) return s;
  // Uzun gap — topilgan so'z atrofidan kesiladi.
  const start = Math.max(0, Math.min(bestAt - 50, s.length - SNIPPET_MAX));
  const cut = s.slice(start, start + SNIPPET_MAX);
  const from = start > 0 ? cut.indexOf(' ') + 1 : 0;
  const to = start + SNIPPET_MAX < s.length ? cut.lastIndexOf(' ') : cut.length;
  return `${start > 0 ? '…' : ''}${cut.slice(from, to > from ? to : cut.length).trim()}${start + SNIPPET_MAX < s.length ? '…' : ''}`;
}

interface Part {
  text: string;
  word: boolean;
  at: number;
}

const WORD = /[\p{L}\p{N}ʻʼ'`‘’ʹ′]+/gu;

function wordParts(text: string): Part[] {
  const parts: Part[] = [];
  let last = 0;
  for (const m of text.matchAll(WORD)) {
    const at = m.index ?? 0;
    if (at > last) parts.push({ text: text.slice(last, at), word: false, at: last });
    parts.push({ text: m[0], word: true, at });
    last = at + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), word: false, at: last });
  return parts;
}

/** Matnni bo'laklarga ajratadi: so'rovga mos so'zlar `hit: true`. */
export function highlight(text: string, query: string | QueryTerm[]): { text: string; hit: boolean }[] {
  const terms = typeof query === 'string' ? parseQuery(query) : query;
  if (terms.length === 0) return [{ text, hit: false }];
  const out: { text: string; hit: boolean }[] = [];
  for (const part of wordParts(text)) {
    let hit = false;
    if (part.word) {
      const folded = foldText(part.text);
      const st = stem(folded);
      // Xato bilan topilgan moslik (0.55) faqat uzun so'zda belgilanadi —
      // aks holda qisqa so'zlar tasodifan bo'yalib ketardi.
      hit =
        folded.length > 0 &&
        terms.some((t) => {
          const q = termQuality(t, folded, st);
          return q >= 0.7 || (q > 0 && folded.length >= 5);
        });
    }
    const prev = out[out.length - 1];
    if (prev && prev.hit === hit) prev.text += part.text;
    else out.push({ text: part.text, hit });
  }
  return out;
}
