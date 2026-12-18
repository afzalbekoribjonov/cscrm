// Boshqaruvchi seriyasi, 5-dars: bo'limlar va vakolatlar.
// Manba: yordam markazi «Bo'limlar va vakolatlar» (bolimlar-va-vakolatlar);
// ilovadagi «Vakolatlar» oynasi (access_editor.dart, access_preset.dart).

export default {
  id: 'boshqaruvchi-05-vakolatlar',
  title: 'Bo\'limlar va vakolatlar',
  summary: "Xodim qaysi bo'limlarni ko'rishi va qanday amallarni bajara olishini belgilash.",
  layout: 'portrait',
  snapshot: 'demo',
  article: 'bolimlar-va-vakolatlar',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'Bo\'limlar va vakolatlar',
      subtitle: 'Xodim nimani ko\'radi va nima qila oladi',
      padStart: 0.9,
      beats: [
        { text: 'Har bir xodim ilovada nimani ko\'rishi va nima qila olishini siz belgilaysiz. Bu darsda shuni ko\'rib chiqamiz.' },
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
        await s.click({ text: 'Xodimlar' }, { exact: 'prefix', scroll: true });
        await s.box({ text: 'D Dilnoza' }, { exact: 'prefix', timeout: 10_000 });
      },
      steps: ['Xodimni oching', '«O‘zgartirish»', 'Bo‘limlar', 'Qo‘shimcha vakolatlar', '«Saqlash»'],
      beats: [
        {
          text: '«Xodimlar» ro\'yxatidan kerakli xodimni oching. Masalan, buyurtma qabul qiluvchi Dilnoza.',
          step: 0,
          do: async (s) => {
            await s.at(0.55);
            await s.click({ text: 'D Dilnoza' }, { exact: 'prefix' });
            await s.box({ text: 'Vakolatlar' }, { exact: 'prefix', timeout: 10_000 });
          },
        },
        {
          text: 'Xodim sahifasida uning bugungi ishi va vakolatlari ko\'rinadi. Ularni o\'zgartirish uchun «O\'zgartirish» tugmasini bosing.',
          step: 1,
          do: async (s) => {
            await s.at(0.2);
            await s.point({ text: 'Vakolatlar', role: 'group' }, { exact: 'prefix', hold: 1300 });
            await s.at(0.75);
            await s.click({ text: 'O‘zgartirish', role: 'button' });
            await s.box({ text: 'Tez tanlash' }, { exact: 'prefix', timeout: 10_000 });
          },
        },
        {
          text: 'Yuqorida — tez tanlash. Lavozimni bossangiz, unga mos bo\'lim va vakolatlar birdaniga belgilanadi. Keyin istalganini qo\'shish yoki olib tashlash mumkin.',
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Olib kelish, topshirish va ombor Dastavchik', role: 'button' }, { hold: 500 });
            await s.point({ text: 'Buyurtma qabul qilish, dastavchik biriktirish Dispetcher', role: 'button' }, { hold: 500 });
            await s.point({ text: 'Kassa, qarzdorlar va chiqimlar Kassir', role: 'button' }, { hold: 500 });
            await s.point({ text: 'Barcha bo‘lim va vakolatlar Menejer', role: 'button' }, { hold: 500 });
          },
        },
        {
          text: 'Pastda bo\'limlar. Bo\'lim — xodim ilovada qaysi sahifada ishlashi. Berilmagan bo\'lim xodimning menyusida umuman ko\'rinmaydi.',
          step: 2,
          do: async (s) => {
            await s.at(0.05);
            await s.scroll(400);
            await s.point({ text: 'Bo‘limlar' }, { exact: 'prefix', scroll: true, hold: 1000 });
          },
        },
        {
          text: '«Yangi buyurtma» — buyurtma qabul qilish. «Yuvish» — o\'lchash va yuvish. «Qadoqlash» — tayyor gilamni qadoqlash. «Yetgazma» — mijozdan olib kelish va topshirish. «Omborxona» — uzoq olib ketilmagan buyurtmalar.',
          do: async (s) => {
            await s.at(0.02);
            await s.point({ text: 'Yangi buyurtma', role: 'checkbox' }, { exact: 'prefix', scroll: true, hold: 900 });
            await s.at(0.2);
            await s.point({ text: 'Yuvish', role: 'checkbox' }, { exact: 'prefix', scroll: true, hold: 900 });
            await s.at(0.4);
            await s.point({ text: 'Qadoqlash', role: 'checkbox' }, { exact: 'prefix', scroll: true, hold: 900 });
            await s.at(0.6);
            await s.point({ text: 'Yetgazma', role: 'checkbox' }, { exact: 'prefix', scroll: true, hold: 900 });
            await s.at(0.8);
            await s.point({ text: 'Omborxona', role: 'checkbox' }, { exact: 'prefix', scroll: true, hold: 900 });
          },
        },
        {
          text: 'Keyin qo\'shimcha vakolatlar. Ular bo\'lim ichidagi amallarni kengaytiradi: masalan, mijoz ma\'lumotlarini tahrirlash yoki buyurtmaga dastavchik biriktirish.',
          step: 3,
          do: async (s) => {
            await s.at(0.05);
            await s.scroll(380);
            await s.point({ text: 'Ma’lumotlarni tahrirlash', role: 'checkbox' }, { exact: 'prefix', scroll: true, hold: 1000 });
            await s.at(0.7);
            await s.point({ text: 'Dastavchik biriktirish', role: 'checkbox' }, { exact: 'prefix', scroll: true, hold: 1000 });
          },
        },
        {
          text: 'Esda tuting: o\'lchash vakolati ishlashi uchun xodimda «Yuvish» bo\'limi ham bo\'lishi kerak. Vakolat faqat o\'z bo\'limi ichida ishlaydi.',
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'O‘lchash va narx', role: 'checkbox' }, { exact: 'prefix', scroll: true, hold: 1600 });
          },
        },
        {
          text: '«Muhim» belgili vakolatlar pulga yoki qaytarib bo\'lmaydigan o\'zgarishga tegadi: skidka berish, buyurtmani o\'chirish, kassa, chiqimlar va hisobotlar. Ularni faqat ishonchli xodimga bering.',
          do: async (s) => {
            await s.at(0.1);
            await s.point({ text: 'Skidka berish', role: 'checkbox' }, { exact: 'prefix', scroll: true, hold: 700 });
            await s.point({ text: 'Buyurtmani o‘chirish', role: 'checkbox' }, { exact: 'prefix', scroll: true, hold: 700 });
            await s.at(0.45);
            await s.scroll(520);
            await s.point({ text: 'Kassa', role: 'checkbox' }, { exact: 'prefix', scroll: true, hold: 700 });
            await s.point({ text: 'Hisobotlarni ko‘rish', role: 'checkbox' }, { exact: 'prefix', scroll: true, hold: 700 });
          },
        },
        {
          text: 'Masalan, Dilnozaga qarzdorlar ro\'yxatini ochib beramiz: «Qarzdorlar» belgisini qo\'yamiz.',
          do: async (s) => {
            await s.at(0.6);
            await s.click({ text: 'Qarzdorlar', role: 'checkbox' }, { exact: 'prefix', scroll: true });
          },
        },
        {
          text: 'O\'zgarish faqat «Saqlash» bosilganda yoziladi. Saqlamay chiqmoqchi bo\'lsangiz, ilova albatta so\'raydi.',
          step: 4,
          do: async (s) => {
            await s.at(0.45);
            await s.click({ text: 'Saqlash', role: 'button' });
            await s.box({ text: 'Vakolatlar', role: 'group' }, { exact: 'prefix', timeout: 15_000 });
          },
        },
        {
          text: 'Saqlandi. Endi xodim sahifasida yangi vakolat ham ko\'rinadi.',
          pause: 0.5,
          do: async (s) => {
            await s.at(0.25);
            await s.point({ text: 'Vakolatlar', role: 'group' }, { exact: 'prefix', scroll: true, hold: 1600 });
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Keyingi dars: maosh sozlamasi',
      subtitle: 'Batafsil — cscrm.uz/yordam saytidagi «Bo\'limlar va vakolatlar» maqolasida',
      links: ['cscrm.uz/yordam', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.2,
      beats: [
        { text: 'Keyingi darsda ishbayi narxlari va dastavchik ulushlarini qanday belgilashni ko\'ramiz. Rahmat!' },
      ],
    },
  ],
};
