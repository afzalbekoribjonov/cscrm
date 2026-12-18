// Boshqaruvchi seriyasi, 6-dars: maosh sozlamasi (ishbayi narxlari va ulushlar).
// Manba: yordam markazi «Maosh» (maosh) va ilovadagi «Maosh sozlamasi»
// (payroll_settings_screen.dart, models/payroll.dart).
// Namunadagi narxlar: Gilam yuvish 1 500 / 500 so'm (1 m²), dastavchik
// ulushi: olib kelgani uchun 3%, yetkazgani uchun 5%; dispetcher —
// har buyurtmaga 2 000 so'm (tools/seed-history.mjs).

export default {
  id: 'boshqaruvchi-06-maosh-sozlamasi',
  title: 'Maosh sozlamasi',
  summary: "Ishbayi narxlari, dastavchik va dispetcher ulushi — hisob-kitob misollari bilan.",
  layout: 'portrait',
  snapshot: 'demo',
  article: 'maosh',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'Maosh sozlamasi',
      subtitle: 'Ishbayi narxlari, dastavchik va dispetcher ulushi',
      padStart: 0.9,
      beats: [
        { text: 'Bu darsda ishbayi maosh qanday hisoblanishini va narxlarni qayerda belgilashni ko\'rib chiqamiz.' },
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
        await s.box({ text: 'Maosh sozlamasi' }, { exact: 'prefix', scroll: true });
      },
      steps: ['«Maosh sozlamasi»', 'Ishbayi narxlari', 'Dastavchik ulushi', 'Dispetcher ulushi', '«Saqlash»'],
      beats: [
        {
          text: 'Ishbayi narxlari «Boshqaruv paneli»dagi «Maosh sozlamasi»da belgilanadi.',
          step: 0,
          do: async (s) => {
            await s.at(0.55);
            await s.click({ text: 'Maosh sozlamasi' }, { exact: 'prefix', scroll: true });
            await s.box({ text: 'Ishbayi narxlari' }, { exact: 'prefix', timeout: 10_000 });
          },
        },
        {
          text: 'Avval muhim qoida: narx o\'zgarsa, u faqat shundan keyingi ishga qo\'llanadi. O\'tgan kunlar qayta hisoblanmaydi.',
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Narx o‘zgarsa' }, { exact: 'prefix', hold: 2000 });
          },
        },
        {
          text: 'Har bir xizmat uchun eng kichik birlikning narxi yoziladi: bir kvadrat metr, bir kilogramm yoki bir dona. Gilam uchun — bir kvadrat metrni yuvish va qadoqlash narxi.',
          step: 1,
          do: async (s) => {
            await s.at(0.1);
            await s.point({ text: 'Ishbayi narxlari' }, { exact: 'prefix', hold: 900 });
            await s.at(0.6);
            await s.point({ text: 'Gilam yuvish', role: 'group' }, { exact: 'prefix', hold: 1200 });
          },
        },
        {
          text: 'Masalan, ikki metrga uch metrli gilam — olti kvadrat metr. Uni yuvgan xodimga olti karra bir ming besh yuz — to\'qqiz ming so\'m, qadoqlagan xodimga esa uch ming so\'m yoziladi.',
          do: async (s) => {
            await s.at(0.3);
            await s.point({ label: 'Yuvish' }, { hold: 1200 });
            await s.at(0.75);
            await s.point({ label: 'Qadoqlash' }, { hold: 1200 });
          },
        },
        {
          text: 'Adyol kabi kichik va katta o\'lchamli xizmatlarda har bir o\'lcham uchun narx alohida yoziladi.',
          do: async (s) => {
            await s.at(0.2);
            await s.point({ text: 'Adyol yuvish', role: 'group' }, { exact: 'prefix', scroll: true, hold: 1600 });
          },
        },
        {
          text: 'Xizmat qadoqlanmasa, «Qadoqlanmaydi»ni yoqing: qadoqlash uchun ishbayi yozilmaydi. Ish tartibi esa o\'zgarmaydi.',
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Qadoqlanmaydi', role: 'switch' }, { exact: 'prefix', index: 1, hold: 1600 });
          },
        },
        {
          text: 'Narxni o\'zgartirish uchun maydonga yangi summani yozing. Masalan, gilam yuvish narxini bir ming yetti yuz so\'mga oshiramiz.',
          do: async (s) => {
            await s.at(0.6);
            await s.type({ label: 'Yuvish' }, '1700', { clear: true, delay: 160 });
          },
        },
        {
          text: 'Pastda dastavchik ulushi. U buyurtma mijozga topshirilganda yakuniy summadan foiz bo\'lib yoziladi: olib kelgan va yetkazgan dastavchikka alohida.',
          step: 2,
          do: async (s) => {
            await s.at(0.05);
            await s.scroll(1500);
            await s.point({ text: 'Dastavchik ulushi' }, { exact: 'prefix', scroll: true, hold: 1000 });
            await s.at(0.6);
            await s.point({ text: 'Olib kelgani uchun', role: 'group' }, { exact: 'prefix', hold: 1400 });
          },
        },
        {
          text: 'Masalan, yetkazish ulushi besh foiz bo\'lsa, ikki yuz ming so\'mlik buyurtmani topshirgan dastavchikka o\'n ming so\'m yoziladi.',
          do: async (s) => {
            await s.at(0.3);
            await s.point({ text: 'Olib kelgani uchun', role: 'group' }, { exact: 'prefix', hold: 1800 });
          },
        },
        {
          text: 'Dispetcher ulushi — buyurtmani qabul qilgan xodim uchun: buyurtma narxidan foiz yoki har bir buyurtmaga qat\'iy summa. Bu ham buyurtma topshirilganda yoziladi.',
          step: 3,
          do: async (s) => {
            await s.at(0.1);
            await s.point({ text: 'Dispetcher ulushi' }, { exact: 'prefix', scroll: true, hold: 900 });
            await s.at(0.45);
            await s.point({ text: 'Foiz (%)', role: 'radio' }, { hold: 800 });
            await s.at(0.65);
            await s.point({ text: 'Har buyurtmaga', role: 'radio' }, { hold: 1000 });
          },
        },
        {
          text: 'O\'zgarishlar «Saqlash» tugmasi bosilgandagina kuchga kiradi.',
          step: 4,
          do: async (s) => {
            await s.at(0.5);
            await s.click({ text: 'Saqlash', role: 'button' });
            await s.box({ text: 'Saqlangan', role: 'button' }, { timeout: 15_000 });
          },
        },
        {
          text: 'Qaysi xodimga qaysi ish uchun ishbayi yozilishi esa uning maosh turida belgilanadi. Buni xodim qo\'shish darsida ko\'rgan edik.',
          pause: 0.5,
          do: async (s) => {
            await s.at(0.3);
            await s.point({ text: 'Saqlangan', role: 'button' }, { hold: 1500 });
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Keyingi dars: buyurtmalar nazorati',
      subtitle: 'Batafsil — cscrm.uz/yordam saytidagi «Maosh» maqolasida',
      links: ['cscrm.uz/yordam', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.2,
      beats: [
        { text: 'Keyingi darsda barcha buyurtmalarni qanday kuzatib borishni ko\'ramiz. Rahmat!' },
      ],
    },
  ],
};
