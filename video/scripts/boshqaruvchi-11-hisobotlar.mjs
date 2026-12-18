// Boshqaruvchi seriyasi, 11-dars: hisobotlar — ilovada ko'rish, kabinetda
// Excel va PDF.
// Manba: yordam markazi «Ilovadagi hisobotlar», «Excel va PDF hisobotlar»;
// ilovadagi income_activity_screen.dart (davr tanlash, «Sof foyda»,
// «Asosiy ko'rsatkichlar», «Tushum tafsiloti», «Faollik», ko'z belgisi
// «Tafsilotlarni ko'rish») va kabinetdagi «Hisobotlar» sahifasi.
// «Excel yuklab olish» va «PDF saqlash / chop etish» BOSILMAYDI (fayl
// yuklanadi / chop etish oynasi ochiladi) — faqat ko'rsatiladi.

import { BUSINESS } from '../lib/demo.mjs';

export default {
  id: 'boshqaruvchi-11-hisobotlar',
  title: 'Hisobotlar: ilovada, Excel va PDF',
  summary: "Ilovadagi hisobotlar: sof foyda, asosiy ko'rsatkichlar, tushum tafsiloti va faollik. Kabinetda istalgan davr uchun Excel va PDF.",
  layout: 'landscape',
  snapshot: 'demo',
  article: 'excel-va-pdf',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'Hisobotlar',
      subtitle: 'Ilovada ko\'rish, kompyuterda Excel va PDF',
      padStart: 0.9,
      beats: [
        { text: 'Bu darsda biznes hisobotlarini ilovada ko\'rishni va kompyuterda Excel yoki PDF faylga olishni ko\'rib chiqamiz.' },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'android',
      stage: 'egasi',
      chip: 'Android ilova',
      kicker: 'Ilovada',
      title: 'Hisobotlar',
      steps: ['Davrni tanlang', 'Sof foyda', 'Asosiy ko‘rsatkichlar', 'Tushum tafsiloti', 'Faollik'],
      setup: async (s, { flows }) => {
        await flows.loginOwner(s);
      },
      beats: [
        {
          text: 'Ilovada hisobotlar «Boshqaruv paneli»dagi «Hisobotlar» bo\'limida.',
          do: async (s) => {
            await s.at(0.25);
            await s.click({ text: 'Boshqaruv paneli', role: 'button' });
            await s.at(0.6);
            await s.click({ text: 'Hisobotlar' }, { exact: 'prefix', scroll: true });
            // Sahifa tepada ochiladi — scrollTop() kerak emas (u ~6 s bo'sh surish qiladi).
            await s.box({ text: 'Sof foyda' }, { exact: 'prefix', timeout: 20_000 });
          },
        },
        {
          text: 'Yuqoridagi sanani bosib, davrni tanlang: kun, hafta, oy yoki istalgan oraliq. Masalan, butun oy.',
          step: 0,
          do: async (s) => {
            await s.at(0.2);
            await s.click({ text: 'Bugun · ' }, { exact: 'prefix', index: -1 });
            await s.at(0.55);
            // «Shu oy» tezkor tugmasi gorizontal qatorda ekrandan tashqarida —
            // bosish o'tmaydi. Kalendar ustidagi «Butun oy: <oy>» doim ko'rinadi.
            await s.click({ text: 'Butun oy: ' }, { exact: 'prefix' });
            await s.at(0.85);
            await s.click({ text: 'Tanlash', role: 'button' });
            // Davr haqiqatan o'zgarganini tekshirish: o'zgarmasa, sarlavhada «Bugun · …» qoladi.
            if (await s.exists({ text: 'Bugun · ' }, { exact: 'prefix', timeout: 300 })) {
              throw new Error("Davr o'zgarmadi — «Butun oy» bosilmadi");
            }
          },
        },
        {
          text: 'Eng muhim raqam — sof foyda: tushumdan chiqimlar va maosh ayirilgani.',
          step: 1,
          do: async (s) => {
            await s.at(0.2);
            await s.point({ text: 'Sof foyda' }, { exact: 'prefix', hold: 1800 });
          },
        },
        {
          text: '«Asosiy ko\'rsatkichlar»da o\'rtacha chek, yangi buyurtmalar, muddatida bajarilgani va foyda marjasi.',
          step: 2,
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Asosiy ko‘rsatkichlar' }, { exact: 'prefix', scroll: true, hold: 2000 });
          },
        },
        {
          text: '«Tushum tafsiloti» — pul qanday olingan: naqd, karta, qarzga qolgan va berilgan skidka.',
          step: 3,
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Tushum tafsiloti' }, { exact: 'prefix', scroll: true, hold: 1800 });
          },
        },
        {
          text: 'Ko\'z belgisini bossangiz, summa qaysi buyurtmalardan yig\'ilgani chiqadi.',
          do: async (s, { flows }) => {
            await s.at(0.3);
            await s.click({ text: 'Tafsilotlarni ko‘rish', role: 'button' }, { index: 0, scroll: true });
            await s.at(0.9);
            await flows.back(s);
          },
        },
        {
          text: '«Faollik»da sexda bajarilgan ish: yuvilgan va qadoqlangan hajm.',
          step: 4,
          pause: 0.5,
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Faollik' }, { exact: 'prefix', scroll: true, hold: 1800 });
          },
        },
      ],
    },
    {
      type: 'capture',
      device: 'desktop',
      stage: 'kabinet',
      url: 'cscrm.uz/kabinet',
      chip: 'Kompyuter · Kabinet',
      zoom: 1.5,
      beats: [
        {
          text: 'Hisobotni faylga olish uchun kompyuterda kabinetga kiring va «Hisobotlar» bo\'limini oching.',
          do: async (s) => {
            await s.at(0.35);
            await s.type({ css: 'input[type=text],input:not([type])' }, BUSINESS.login, { delay: 110 });
            await s.type({ css: 'input[type=password]' }, BUSINESS.password, { delay: 90, verify: false });
            await s.click({ text: 'Kirish', role: 'button' });
            await s.box({ text: 'Biznes boshqaruvi', role: 'heading' }, { timeout: 20_000 });
            await s.click({ text: 'Hisobotlar', role: 'link' });
            await s.box({ text: 'Excel yuklab olish', role: 'button' }, { timeout: 15_000 });
          },
        },
        {
          text: 'Avval davrni tanlang: bugun, kecha, yetti kun, o\'ttiz kun yoki butun oy.',
          do: async (s) => {
            await s.at(0.4);
            await s.click({ text: 'Shu oy', role: 'button' });
          },
        },
        {
          text: '«To\'liq hisobot» — barcha bo\'limlar bitta faylda. «Excel yuklab olish» faylni kompyuterga yuklaydi.',
          do: async (s) => {
            await s.at(0.5);
            await s.point({ text: 'Excel yuklab olish', role: 'button' }, { hold: 1500 });
          },
        },
        {
          text: '«PDF ko\'rish» hisobotni ochadi. Uni ko\'rib chiqib, PDF qilib saqlash yoki chop etish mumkin.',
          do: async (s) => {
            await s.at(0.15);
            await s.click({ text: 'PDF ko\'rish', role: 'button' });
            await s.box({ text: 'PDF saqlash / chop etish' }, { exact: 'prefix', timeout: 15_000 });
            await s.at(0.7);
            await s.point({ text: 'PDF saqlash / chop etish' }, { exact: 'prefix', hold: 1200 });
          },
        },
        {
          text: 'Hisobotda to\'qqiz bo\'lim bor: umumiy hisobot, tushumlar, chiqimlar, buyurtmalar, xizmatlar, xodimlar ishi, kassa jurnali, maosh va qarzdorlar.',
          do: async (s) => {
            await s.at(0.1);
            s.camera(1);
            await s.point({ text: 'Mundarija' }, { exact: 'prefix', hold: 1200 });
            await s.at(0.6);
            await s.scroll(420);
          },
        },
        {
          text: 'Faqat bitta bo\'lim kerak bo\'lsa, pastdagi kartalardan o\'shasini tanlang.',
          pause: 0.7,
          do: async (s) => {
            await s.at(0.1);
            await s.click({ text: 'Yopish', role: 'button' });
            await s.at(0.4);
            await s.point({ text: 'Tushumlar — PDF ko\'rish', role: 'button' }, { scroll: true, hold: 1300 });
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Keyingi dars: kabinet',
      subtitle: 'Batafsil — cscrm.uz/yordam saytidagi «Excel va PDF hisobotlar» maqolasida',
      links: ['cscrm.uz/yordam', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.2,
      beats: [
        { text: 'Keyingi darsda kabinetning boshqa bo\'limlarini ko\'ramiz. Rahmat!' },
      ],
    },
  ],
};
