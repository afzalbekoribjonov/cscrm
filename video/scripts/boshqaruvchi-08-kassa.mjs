// Boshqaruvchi seriyasi, 8-dars: kassa.
// Manba: yordam markazi «Kassa» (kassa); ilovadagi kassa oynasi
// (kassa_screen.dart, accept_cash.dart). Namunada bugun topshirilgan
// buyurtmalar puli Sardorning qo'lida turadi (seed-history, seed-extras).

export default {
  id: 'boshqaruvchi-08-kassa',
  title: 'Kassa',
  summary: "Kassa qoldig'i, xodimlar qo'lidagi pul, pulni kassaga qabul qilish va harakatlar jurnali.",
  layout: 'portrait',
  snapshot: 'demo',
  article: 'kassa',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'Kassa',
      subtitle: 'Naqd va karta, xodimlar qo\'lidagi pul, kirim va chiqim',
      padStart: 0.9,
      beats: [
        { text: 'Bu darsda kassani qanday kuzatish va xodimlardan pulni kassaga qabul qilishni ko\'rib chiqamiz.' },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'android',
      stage: 'egasi',
      chip: 'Boshqaruvchi',
      setup: async (s, { flows }) => {
        await flows.loginOwner(s);
        await s.click('Boshqaruv paneli');
        await s.box({ text: 'Kassa' }, { exact: 'prefix', scroll: true });
      },
      steps: ['«Kassa»', 'Xodim qo‘lidagi pul', '«Kassaga qabul qilish»', 'Harakatlar jurnali', 'Kirim va chiqim'],
      beats: [
        {
          text: 'Kassa «Boshqaruv paneli»ning «Moliya» bo\'limida.',
          step: 0,
          do: async (s) => {
            await s.at(0.5);
            await s.click({ text: 'Kassa' }, { exact: 'prefix', scroll: true });
            await s.box({ text: 'Kassadagi pul' }, { exact: 'prefix', timeout: 10_000 });
          },
        },
        {
          text: 'Yuqorida — kassadagi pul: naqd va karta alohida, hamda jami.',
          do: async (s) => {
            await s.at(0.2);
            await s.point({ text: 'Kassadagi pul' }, { exact: 'prefix', hold: 2000 });
          },
        },
        {
          text: 'Xodim mijozdan pul olganda, u avval xodimning qo\'liga yoziladi. Hali kassaga topshirilmagan pul shu yerda ko\'rinadi.',
          step: 1,
          do: async (s) => {
            await s.at(0.3);
            await s.point({ text: 'Qo‘llarda', role: 'group' }, { exact: 'prefix', hold: 2200 });
          },
        },
        {
          text: 'Dastavchik pulni olib kelganda, «Kassaga qabul qilish» tugmasini bosing.',
          step: 2,
          do: async (s) => {
            await s.at(0.55);
            await s.click({ text: 'Kassaga qabul qilish', role: 'button' });
            await s.box({ text: 'Pulni kassaga qabul qilish' }, { exact: 'prefix', timeout: 10_000 });
          },
        },
        {
          text: 'Oynada naqd va karta puli alohida ko\'rsatiladi. «Qabul qilish»ni bosing: pul kassaga o\'tadi, xodim qo\'lidagi hisob esa nolga tushadi.',
          do: async (s) => {
            await s.at(0.1);
            await s.point({ text: 'Naqd pul' }, { exact: 'prefix', hold: 700 });
            await s.point({ text: 'Jami' }, { hold: 900 });
            await s.at(0.62);
            await s.click({ text: 'Qabul qilish', role: 'button' });
          },
        },
        {
          text: 'Kassa qoldig\'i yangilandi. Har bir harakat jurnalga yoziladi: kim, qachon va qancha.',
          step: 3,
          do: async (s) => {
            await s.at(0.1);
            await s.point({ text: 'Kassadagi pul' }, { exact: 'prefix', hold: 1000 });
            await s.at(0.5);
            await s.point({ text: 'Harakatlar' }, { exact: 'prefix', scroll: true, hold: 1400 });
          },
        },
        {
          text: 'Sanani tanlab, istalgan kundagi kirim va chiqimni ko\'rish mumkin.',
          do: async (s) => {
            await s.at(0.2);
            await s.point({ text: 'Bugun · ' }, { exact: 'prefix', scroll: true, hold: 1500 });
          },
        },
        {
          text: 'Pastdagi «Kirim» va «Chiqim» tugmalari bilan kassaga qo\'lda pul qo\'shasiz yoki chiqim yozasiz.',
          step: 4,
          do: async (s) => {
            await s.at(0.25);
            await s.point({ text: 'Kirim', role: 'button' }, { hold: 1000 });
            await s.at(0.55);
            await s.point({ text: 'Chiqim', role: 'button' }, { hold: 1000 });
          },
        },
        {
          text: '«Kassa» vakolati berilgan xodim — kassir — kassani ko\'radi va xodimlardan pul qabul qiladi. Kirim, chiqim va maosh berish esa faqat biznes egasida.',
          pause: 0.5,
          do: async (s) => {
            await s.at(0.2);
            await s.scrollTop();
            await s.point({ text: 'Kassadagi pul' }, { exact: 'prefix', hold: 1800 });
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Keyingi dars: chiqimlar',
      subtitle: 'Batafsil — cscrm.uz/yordam saytidagi «Kassa» maqolasida',
      links: ['cscrm.uz/yordam', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.2,
      beats: [
        { text: 'Keyingi darsda chiqimlarni turkumlar bo\'yicha yozishni ko\'ramiz. Rahmat!' },
      ],
    },
  ],
};
