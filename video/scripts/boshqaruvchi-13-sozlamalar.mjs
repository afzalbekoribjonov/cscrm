// Boshqaruvchi seriyasi, 13-dars: Profilim, obuna va ilova sozlamalari.
// Manba: yordam markazi «Obunani uzaytirish», «Obuna muddati tugasa»,
// «Ilova qulfi, yozuv va ko'rinish». To'lov oynasi (karta rekvizitlari)
// videoda OCHILMAYDI — faqat tartibi aytiladi.

export default {
  id: 'boshqaruvchi-13-sozlamalar',
  title: 'Profilim, obuna va sozlamalar',
  summary: 'Obuna holati va uzaytirish tartibi, ilova sozlamalari: yozuv, ko\'rinish, bildirishnomalar va ilova qulfi.',
  layout: 'portrait',
  snapshot: 'demo',
  article: 'obunani-uzaytirish',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'Profilim va sozlamalar',
      subtitle: 'Obuna, to\'lov tartibi va ilova sozlamalari',
      padStart: 0.9,
      beats: [
        { text: 'Bu darsda obuna holatini ko\'rish, uni uzaytirish va ilova sozlamalarini ko\'rib chiqamiz.' },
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
        await s.box({ text: 'Profilim' }, { exact: 'prefix', scroll: true });
      },
      steps: ['«Profilim»', 'Obuna va tariflar', '«Sozlamalar»', 'Login va parol'],
      beats: [
        {
          text: 'Biznesingiz va obuna haqidagi ma\'lumot «Boshqaruv paneli»dagi «Profilim»da.',
          step: 0,
          do: async (s) => {
            await s.at(0.5);
            await s.click({ text: 'Profilim' }, { exact: 'prefix', scroll: true });
            await s.box({ text: 'Joriy tarif' }, { exact: 'prefix', scroll: true, timeout: 10_000 });
            await s.scrollTop();
          },
        },
        {
          text: 'Yuqorida obuna holati: necha kun qolgani va qachon tugashi.',
          do: async (s) => {
            await s.at(0.2);
            await s.point({ text: 'NG Namuna Gilam' }, { exact: 'prefix', hold: 1800 });
          },
        },
        {
          text: '«Tariflar»da obunani uzaytirish yoki tarifni almashtirish mumkin.',
          step: 1,
          do: async (s) => {
            await s.at(0.1);
            await s.point({ text: 'Tariflar' }, { exact: 'prefix', scroll: true, hold: 900 });
            await s.at(0.55);
            await s.point({ text: '1 yillik', role: 'group' }, { exact: 'prefix', scroll: true, hold: 1200 });
          },
        },
        {
          text: 'To\'lov tartibi oddiy: tarifni tanlaysiz, ko\'rsatilgan kartaga pul o\'tkazasiz va «To\'lov haqida xabar berish»ni bosasiz. Tasdiqlangach, obuna o\'zi uzayadi.',
          do: async (s) => {
            await s.at(0.3);
            await s.point({ text: 'Uzaytirish', role: 'button' }, { scroll: true, hold: 2200 });
          },
        },
        {
          text: 'Muddat tugasa, ma\'lumotlaringiz o\'chmaydi: to\'lov tasdiqlangach, hammasi avvalgidek ochiladi.',
          do: async (s, { flows }) => {
            await s.at(0.55);
            await flows.back(s);
          },
        },
        {
          text: 'Ilova sozlamalari — «Sozlamalar»da.',
          step: 2,
          do: async (s) => {
            await s.at(0.4);
            await s.click({ text: 'Sozlamalar' }, { exact: 'prefix', scroll: true });
            await s.box({ text: 'Yozuv' }, { exact: 'prefix', timeout: 10_000 });
          },
        },
        {
          text: 'Yozuv — lotin yoki kirill. Ko\'rinish — kunduzgi yoki tungi.',
          do: async (s) => {
            await s.at(0.1);
            await s.point({ text: 'Yozuv' }, { exact: 'prefix', hold: 900 });
            await s.at(0.55);
            await s.point({ text: 'Ko‘rinish' }, { exact: 'prefix', hold: 900 });
          },
        },
        {
          text: 'Bildirishnomalar: yangi buyurtma va boshqa muhim xabarlar telefonga keladi.',
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Bildirishnomalar', role: 'switch' }, { exact: 'prefix', scroll: true, hold: 1600 });
          },
        },
        {
          text: 'Ilova qulfi yoqilsa, ilovani ochishda PIN-kod so\'raladi — telefon boshqa birovning qo\'liga tushsa ham ma\'lumotlar himoyalangan.',
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Xavfsizlik', role: 'switch' }, { exact: 'prefix', scroll: true, hold: 2000 });
          },
        },
        {
          text: 'Login va parolni almashtirish esa «Boshqaruv paneli»dagi «Login va parol» bo\'limida.',
          step: 3,
          pause: 0.5,
          do: async (s, { flows }) => {
            await s.at(0.2);
            await flows.back(s);
            await s.point({ text: 'Login va parol' }, { exact: 'prefix', scroll: true, hold: 1600 });
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Boshqaruvchi darslari tugadi',
      subtitle: 'Barcha darslar va maqolalar — cscrm.uz saytida',
      links: ['cscrm.uz/video-darslar', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.2,
      beats: [
        { text: 'Boshqaruvchi uchun darslar shu yerda tugadi. Savollaringiz bo\'lsa, Telegram orqali yozing. Rahmat!' },
      ],
    },
  ],
};
