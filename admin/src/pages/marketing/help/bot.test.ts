import { describe, expect, it } from 'vitest';

import { formatPrice, plans } from '@/lib/plans';

import { allReplies, answer, detectIntent, GREETING, STARTERS } from './bot';

describe('yordamchi: savolni tanish', () => {
  it.each([
    ['Narxlar qancha?', 'narx'],
    ['Нарх қанча?', 'narx'],
    ['salom, narx qancha?', 'narx'],
    ['bir umrlik tarif', 'narx'],
    ["Xodimni qanday qo'shaman?", 'xodim_qoshish'],
    ['xodm qoshish', 'xodim_qoshish'],
    ['Obunani qanday uzaytiraman?', 'obuna_tolov'],
    ["Obuna uchun to'lov", 'obuna_tolov'],
    ["to'lov", 'tolov_qaysi'],
    ['как оплатить', 'tolov_qaysi'],
    ["Mijozdan to'lov olish", 'topshirish'],
    ["Oldindan to'lov", 'oldindan'],
    ["to'lanmagan buyurtmalar", 'qarz'],
    ['kassaga topshirish', 'kassa'],
    ["iPhone'da ishlaydimi?", 'iphone'],
    ['Excel hisobot', 'excel'],
    ['exel', 'excel'],
    ['bugungi hisobot', 'hisobot'],
    ['bildirshnoma kelmayapti', 'bildirishnoma'],
    ['android bildirishnoma', 'bildirishnoma'],
    ['video rolik', 'video'],
    ['kira olmayapman', 'kira_olmayman'],
    ['Xodim sifatida kira olmayapman', 'xodim_kirish'],
    ['Biznes egasi parolini unutdim', 'parol'],
    ['pin kodni unutdim', 'pin'],
    ['xodim ishdan ketdi', 'xodim_blok'],
    ["buyurtmani o'chirsam bo'ladimi", 'buyurtma_tahrir'],
    ["gilam o'lchami", 'olchash'],
    ['obuna holati', 'muddat'],
    ['ilova ochilmayapti', 'ishlamayapti'],
    ["telefonim yo'qoldi", 'telefon_almash'],
    ["internet yo'q", 'internet'],
    ['Привет', 'salom'],
    ['rahmat', 'rahmat'],
    ["Operator bilan bog'lanish", 'aloqa'],
  ])('«%s» → %s', (message, intent) => {
    expect(detectIntent(message)).toBe(intent);
  });

  it("tanilmagan savol maqolalardan qidiriladi, topilmasa — yordam xizmati", () => {
    expect(answer('dastavchik foizi').intent).toBe('search');
    const none = answer('asdfgh qwerty');
    expect(none.intent).toBe('unknown');
    expect(none.handoff).toBe(true);
  });
});

describe('yordamchi: javoblar sifati', () => {
  const replies = allReplies();

  it("har bir tayyor variant haqiqiy javobga olib boradi (tugab qolmaydi)", () => {
    const quick = new Set([...STARTERS, ...GREETING.quick, ...replies.flatMap((r) => r.quick)]);
    for (const q of quick) {
      const r = answer(q);
      expect(['unknown', 'search'], `«${q}» → ${r.intent}`).not.toContain(r.intent);
    }
  });

  it("javob bo'sh emas va maqolaga yoki yordam xizmatiga yo'l beradi", () => {
    for (const r of replies) {
      expect(r.text.length, r.intent).toBeGreaterThan(10);
      // "Rahmat"ga javob — suhbat odobi, unga havola kerak emas.
      if (r.intent === 'rahmat') continue;
      const leadsSomewhere = r.links.length > 0 || r.handoff || r.quick.length > 0;
      expect(leadsSomewhere, r.intent).toBe(true);
      for (const l of r.links) expect(l.href, r.intent).toMatch(/^\//);
    }
  });

  it('narx javobi barcha pullik tariflarni plans.json dan oladi', () => {
    const r = answer('narx');
    const paid = plans.filter((p) => p.kind !== 'trial');
    expect(r.list).toHaveLength(paid.length);
    for (const p of paid) expect(r.list!.some((l) => l.includes(formatPrice(p))), p.id).toBe(true);
  });
});
