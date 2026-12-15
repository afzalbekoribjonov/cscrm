import { describe, expect, it } from 'vitest';

import { editDistance, highlight, parseQuery, pickSnippet, search, splitSentences, stem } from './search';

describe("o'zak ajratish", () => {
  it.each([
    ['xodimlarga', 'xodim'],
    ['qoshaman', 'qosh'],
    ['qoshish', 'qosh'],
    ['qoshiladi', 'qosh'],
    ['tolovlar', 'tolov'],
    ['kassaga', 'kassa'],
    ['qarzdorlarni', 'qarzdor'],
    ['obunani', 'obuna'],
    ['ochirdim', 'ochir'],
    ['ochirilgan', 'ochir'],
    ['tugadi', 'tuga'],
    ['tugasa', 'tuga'],
  ])('%s → %s', (word, expected) => {
    expect(stem(word)).toBe(expected);
  });

  it.each(['kassa', 'chiqim', 'narxi', 'yangi', 'tungi', 'pul'])("%s — o'zak ortiqcha kesilmaydi", (word) => {
    expect(stem(word)).toBe(word);
  });
});

describe('tahrir masofasi', () => {
  it('almashish, tushib qolish va qo\'shni harflar o\'rni', () => {
    expect(editDistance('kassa', 'kassa', 1)).toBe(0);
    expect(editDistance('bildirshnoma', 'bildirishnoma', 2)).toBe(1);
    expect(editDistance('xodmi', 'xodim', 1)).toBe(1);
    expect(editDistance('kassa', 'maosh', 1)).toBe(2); // erta to'xtaydi: max + 1
  });
});

describe('qidiruv', () => {
  const top = (q: string) => search(q, { limit: 1 })[0];

  it.each([
    ["xodim qo'shish", 'xodim-qoshish'],
    ["xodimni qanday qo'shaman", 'xodim-qoshish'],
    ['pin kodni unutdim', 'pin-kod'],
    ['obunani uzaytirish', 'obunani-uzaytirish'],
    ['narx', 'tariflar'],
    ['iphone', 'iphone-da-ishlatish'],
    ['excel', 'excel-va-pdf'],
    ['hisobotni excelga yuklash', 'excel-va-pdf'],
    ['bildirishnoma kelmayapti', 'bildirishnomalar'],
    ['kassaga pul topshirish', 'kassa'],
    ["chiqim qo'shish", 'chiqimlar'],
    ["buyurtmani o'chirish", 'buyurtmani-tahrirlash-va-ochirish'],
    ['qayta yuvish', 'qayta-yuvish'],
    ["telefon yo'qoldi", 'telefon-almashsa'],
    ['tungi rejim', 'sozlamalar-qulf-va-korinish'],
    ['yangi versiya', 'ilovani-yangilash'],
    ['muddat tugadi', 'muddat-tugasa'],
    ['zakaz', 'yangi-buyurtma'],
    ['gps', 'ishxonam-qoidalari'],
  ])('«%s» → %s', (q, slug) => {
    expect(top(q)?.article?.slug).toBe(slug);
  });

  it('kirill va lotin bir xil topiladi', () => {
    expect(top('айфон')?.article?.slug).toBe('iphone-da-ishlatish');
    expect(top('оплата')?.article?.slug).toBe('obunani-uzaytirish');
  });

  it('xato bilan yozilgan so\'z ham topiladi', () => {
    expect(top('bildirshnoma')?.article?.slug).toBe('bildirishnomalar');
  });

  it('yozilayotgan so\'z boshi bo\'yicha topadi', () => {
    expect(top('xod')?.title).toMatch(/xodim/i);
  });

  it("savol-javob ham natijaga tushadi va o'z havolasiga ega", () => {
    const hit = search('filial').find((h) => h.kind === 'faq');
    expect(hit?.href).toMatch(/^\/yordam#savol-\d+$/);
  });

  it("faqat ma'nosiz so'zlardan iborat so'rov natija bermaydi", () => {
    expect(parseQuery('qanday qilib')).toEqual([]);
    expect(search('qanday')).toEqual([]);
    expect(search('')).toEqual([]);
  });

  it("ko'p so'zli so'rovda bitta umumiy so'z yetmaydi", () => {
    // "xodim" ko'p maqolada bor, lekin "pizza" hech qayerda — natija bo'lmasligi kerak.
    expect(search('xodim pizza')).toEqual([]);
  });

  it('natija parchasi qisqa va topilgan gapdan olinadi', () => {
    for (const q of ['kassa', 'qarzga berish', 'oylik berish']) {
      for (const h of search(q)) expect(h.snippet.length, `${q}: ${h.title}`).toBeLessThanOrEqual(192);
    }
    expect(search('gps')[0]?.snippet).toMatch(/GPS/);
  });
});

describe('yordamchi funksiyalar', () => {
  it("gaplarga bo'lishda manzil ichidagi nuqta gapni bo'lmaydi", () => {
    expect(splitSentences("Safari'da work.cscrm.uz ni oching. Keyin qo'shing.")).toEqual([
      "Safari'da work.cscrm.uz ni oching.",
      "Keyin qo'shing.",
    ]);
  });

  it("uzun gapdan topilgan so'z atrofi kesiladi", () => {
    const long = `${'Boshlanish '.repeat(30)}kassa bu yerda.`;
    const s = pickSnippet([long], parseQuery('kassa'));
    expect(s.startsWith('…')).toBe(true);
    expect(s).toContain('kassa');
  });

  it("belgilash so'zlarni ajratadi, matnni o'zgartirmaydi", () => {
    const parts = highlight("Xodimlarni qo'shish oson", "xodim qo'shish");
    expect(parts.map((p) => p.text).join('')).toBe("Xodimlarni qo'shish oson");
    // So'zlar orasidagi bo'sh joy belgilanmaydi — faqat so'zlarning o'zi.
    expect(parts.filter((p) => p.hit).map((p) => p.text)).toEqual(['Xodimlarni', "qo'shish"]);
  });
});
