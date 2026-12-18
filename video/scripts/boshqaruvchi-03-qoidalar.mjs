// Boshqaruvchi seriyasi, 3-dars: Ishxonam qoidalari.
// Manba: yordam markazi «Ishxonam qoidalari» (ishxonam-qoidalari) va
// ilovadagi qoidalar oynasi (policies_screen.dart): har bir qoida —
// kalit, o'zgarish darhol saqlanadi va jamoaga jonli yetadi.

export default {
  id: 'boshqaruvchi-03-qoidalar',
  title: 'Ishxonam qoidalari',
  summary: "Topshirish muddati, majburiy qadamlar, qarzga topshirish, kassa chegarasi va maosh qoidalari.",
  layout: 'portrait',
  snapshot: 'demo',
  article: 'ishxonam-qoidalari',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'Ishxonam qoidalari',
      subtitle: 'Muddatlar, majburiy qadamlar, qarz va kassa chegarasi',
      padStart: 0.9,
      beats: [
        { text: 'Bu darsda biznesingizning ish tartibini — qaysi qadam majburiy, qaysi biri ixtiyoriy ekanini qanday belgilashni ko\'rib chiqamiz.' },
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
        await s.box({ text: 'Ishxonam qoidalari' }, { exact: 'prefix', scroll: true });
      },
      steps: ['«Ishxonam qoidalari»', 'Muddatlar', 'Yangi buyurtma', 'Yetgazma', 'Yuvish va qadoqlash', 'Kassa va maosh'],
      beats: [
        {
          text: 'Ish tartibi «Boshqaruv paneli»dagi «Ishxonam qoidalari»da belgilanadi. Qoidalarni faqat biznes egasi o\'zgartiradi.',
          step: 0,
          do: async (s) => {
            await s.at(0.45);
            await s.click({ text: 'Ishxonam qoidalari' }, { exact: 'prefix', scroll: true });
            await s.box({ text: 'Muddatlar' }, { exact: 'prefix', timeout: 10_000 });
          },
        },
        {
          text: 'Har bir qoida — kalit: yoqilsa majburiy, o\'chirilsa ixtiyoriy. O\'zgarish shu zahoti saqlanadi va barcha xodimlarning telefonida darhol kuchga kiradi.',
          do: async (s) => {
            await s.at(0.2);
            await s.point({ text: 'Biznesingizning ish qoidalari' }, { exact: 'prefix', hold: 2200 });
          },
        },
        {
          text: 'Muddatlar. Topshirish muddati — buyurtma qabul qilingandan keyin necha kunda tayyor bo\'lishi kerakligi. Uni plyus va minus tugmalari bilan o\'zgartirasiz.',
          step: 1,
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Muddatlar', role: 'group' }, { exact: 'prefix', hold: 900 });
            await s.at(0.75);
            await s.click({ text: 'Ko‘paytirish', role: 'button' }, { index: 0 });
          },
        },
        {
          text: 'Tayyor buyurtma uzoq olib ketilmasa, omborxonaga o\'tadi. Necha kundan keyin o\'tishini ham shu yerda belgilaysiz.',
          do: async (s) => {
            await s.at(0.45);
            await s.point({ text: 'Ko‘paytirish', role: 'button' }, { index: 1, scroll: true, hold: 1500 });
          },
        },
        {
          text: 'Yangi buyurtma: mijoz manzili majburiymi yoki yo\'q, buyurtma yaratishda oldindan to\'lov olinadimi.',
          step: 2,
          do: async (s) => {
            await s.at(0.05);
            await s.point({ text: 'Manzil', role: 'group' }, { exact: 'prefix', scroll: true, hold: 900 });
            await s.at(0.6);
            await s.point({ text: 'Oldindan to‘lov', role: 'group' }, { exact: 'prefix', scroll: true, hold: 900 });
          },
        },
        {
          text: 'Masalan, manzilni majburiy qilamiz. Endi manzilsiz buyurtma saqlanmaydi.',
          do: async (s) => {
            await s.at(0.25);
            await s.click({ text: 'Manzil', role: 'group' }, { exact: 'prefix', scroll: true });
            await s.at(0.6);
            await s.point({ text: 'Manzil Majburiy', role: 'group' }, { exact: 'prefix', hold: 1300 });
          },
        },
        {
          text: 'Yetgazma: olib kelishda GPS manzil, sexga qabul qilishda topshirish sanasi, qarzga va bo\'lib topshirish.',
          step: 3,
          do: async (s) => {
            await s.at(0.02);
            await s.scroll(380);
            await s.point({ text: 'Olib kelishda GPS manzil', role: 'group' }, { exact: 'prefix', scroll: true, hold: 700 });
            await s.at(0.35);
            await s.point({ text: 'Qabul qilishda topshirish sanasi', role: 'group' }, { exact: 'prefix', scroll: true, hold: 700 });
            await s.at(0.62);
            await s.point({ text: 'Qarzga topshirish', role: 'group' }, { exact: 'prefix', scroll: true, hold: 600 });
            await s.at(0.8);
            await s.point({ text: 'Bo‘lib topshirish', role: 'group' }, { exact: 'prefix', scroll: true, hold: 600 });
          },
        },
        {
          text: '«Qarzga topshirish» yoqilgan bo\'lsa, mijoz to\'liq to\'lamasa ham buyurtma topshiriladi, qolgan summa esa qarz bo\'lib yoziladi.',
          do: async (s) => {
            await s.at(0.2);
            await s.point({ text: 'Qarzga topshirish', role: 'group' }, { exact: 'prefix', scroll: true, hold: 2200 });
          },
        },
        {
          text: 'Yuvish va qadoqlash: o\'lchanmagan xizmat keyingi bosqichga o\'tmasligi uchun o\'lchashni majburiy qilish mumkin. Qayta yuvishga qaytarishda esa sabab yozishni talab qilasiz.',
          step: 4,
          do: async (s) => {
            await s.at(0.02);
            await s.scroll(380);
            await s.point({ text: 'Yuvishdan oldin o‘lchash' }, { exact: false, scroll: true, hold: 700 });
            await s.at(0.35);
            await s.point({ text: 'Qadoqlashdan oldin o‘lchash' }, { exact: false, scroll: true, hold: 700 });
            await s.at(0.72);
            await s.point({ text: 'Qayta yuvish sababi' }, { exact: false, scroll: true, hold: 900 });
          },
        },
        {
          text: 'Kassa: xodim qo\'lidagi pul belgilangan chegaradan oshsa, sizga ogohlantirish, xodimga esa eslatma keladi.',
          step: 5,
          do: async (s) => {
            await s.at(0.05);
            await s.point({ text: 'Qo‘ldagi pul chegarasi' }, { exact: false, scroll: true, hold: 2000 });
          },
        },
        {
          text: 'Maosh: ishbayi summalarini xodimga ko\'rsatish yoki yashirish, qayta yuvishda esa xizmatni yuvgan xodimga jarima.',
          do: async (s) => {
            await s.at(0.05);
            await s.point({ text: 'Ishbayini xodimga ko‘rsatish' }, { exact: false, scroll: true, hold: 1100 });
            await s.at(0.55);
            await s.point({ text: 'Qayta yuvishda jarima' }, { exact: false, scroll: true, hold: 1100 });
          },
        },
        {
          text: 'Birinchi kunlarda qoidalarni yumshoqroq qoldirib, jamoa ko\'nikkach kerakli qadamlarni majburiy qilish qulay.',
          pause: 0.5,
          do: async (s) => {
            await s.at(0.3);
            await s.scrollTop();
            await s.point({ text: 'Muddatlar', role: 'group' }, { exact: 'prefix', hold: 1200 });
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Keyingi dars: xodim qo\'shish va PIN-kod',
      subtitle: 'Batafsil — cscrm.uz/yordam saytidagi «Ishxonam qoidalari» maqolasida',
      links: ['cscrm.uz/yordam', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.2,
      beats: [
        { text: 'Keyingi darsda jamoangizga yangi xodim qo\'shishni ko\'ramiz. Rahmat!' },
      ],
    },
  ],
};
