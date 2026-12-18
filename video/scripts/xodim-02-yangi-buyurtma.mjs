// Xodim seriyasi, 2-dars: yangi buyurtma (qabul qiluvchi — Dilnoza).
// Manba: yordam markazi «Yangi buyurtma yaratish» (yangi-buyurtma) va
// ilovadagi «Yangi buyurtma» oynasi (new_order_screen.dart).

export default {
  id: 'xodim-02-yangi-buyurtma',
  title: 'Yangi buyurtma',
  summary: "Mijoz ma'lumotlari, olib kelish turi, dastavchik va xizmatlar — yangi buyurtma bosqichma-bosqich.",
  layout: 'portrait',
  snapshot: 'demo',
  article: 'yangi-buyurtma',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'Yangi buyurtma',
      subtitle: 'Mijoz, olib kelish turi, dastavchik va xizmatlar',
      padStart: 0.9,
      beats: [
        { text: 'Bu darsda buyurtma qabul qiluvchi xodim yangi buyurtmani qanday yaratishini ko\'rib chiqamiz.' },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'android',
      stage: 'dilnoza',
      chip: 'Xodim: qabul qiluvchi',
      setup: async (s, { flows }) => {
        await flows.loginEmployee(s, 'dilnoza');
        await flows.openTab(s, 'Yangi');
      },
      steps: ['«Yangi buyurtma»', 'Mijoz', 'Olib kelish yoki o\'zi keldi', 'Xizmatlar', 'Saqlash'],
      beats: [
        {
          text: 'Buyurtma «Yangi» bo\'limida qabul qilinadi. Pastdagi «Yangi buyurtma» tugmasini bosing.',
          step: 0,
          do: async (s) => {
            await s.at(0.6);
            await s.click('Yangi buyurtma');
            await s.box({ label: 'Telefon raqami' }, { timeout: 10_000 });
          },
        },
        {
          text: 'Avval mijozning telefon raqamini yozing. Doimiy mijoz bo\'lsa, ismi va manzili o\'zi to\'ladi.',
          step: 1,
          do: async (s) => {
            await s.at(0.1);
            await s.type({ label: 'Telefon raqami' }, '935551234', { delay: 130 });
          },
        },
        {
          text: 'Yangi mijozning ismi va manzilini kiriting.',
          do: async (s) => {
            await s.at(0.05);
            await s.type({ label: 'Ism familiya' }, 'Lola opa', { delay: 110, clear: true });
            await s.type({ label: 'Manzil (ixtiyoriy)' }, 'Chilonzor, 9-mavze', { delay: 90, clear: true });
          },
        },
        {
          text: 'Keyin buyurtma turini tanlang. «Olib kelish» — dastavchik gilamni mijozdan olib keladi. «O\'zi keldi» — mijoz gilamni o\'zi olib kelgan bo\'lsa.',
          step: 2,
          do: async (s) => {
            await s.at(0.3);
            await s.point({ text: 'Olib kelish', role: 'radio' }, { scroll: true, hold: 900 });
            await s.at(0.7);
            await s.point({ text: 'O‘zi keldi', role: 'radio' }, { hold: 900 });
          },
        },
        {
          text: 'Dastavchikni shu yerning o\'zida biriktirish mumkin. Biriktirilmasa, buyurtmani barcha dastavchiklar ko\'radi.',
          do: async (s) => {
            await s.at(0.15);
            await s.click({ text: 'Dastavchik' }, { exact: 'prefix', scroll: true });
            await s.at(0.55);
            await s.point({ text: 'Biriktirilmasin' }, { exact: 'prefix', hold: 700 });
            await s.at(0.8);
            await s.click({ text: 'Sardor' }, { exact: 'prefix' });
          },
        },
        {
          text: 'Xizmatlarni qo\'shish uchun «Qo\'shish»ni bosing va kerakli xizmatni tanlang. Har bir bosish — bitta dona.',
          step: 3,
          do: async (s) => {
            await s.at(0.25);
            await s.click({ text: 'Qo‘shish', role: 'button' }, { scroll: true });
            await s.box({ text: 'Xizmat qo‘shish' }, { exact: 'prefix' });
            await s.at(0.6);
            await s.click({ text: 'Gilam yuvish', role: 'group' }, { exact: 'prefix' });
            await s.click({ text: 'Gilam yuvish', role: 'group' }, { exact: 'prefix' });
            await s.click({ text: 'Adyol yuvish', role: 'group' }, { exact: 'prefix' });
            await s.click({ text: 'ta xizmatni qo‘shish' }, { exact: false });
          },
        },
        {
          text: 'O\'lchamni hozir kiritish shart emas: gilam sexda o\'lchanadi va narx o\'zi hisoblanadi.',
          pause: 0.5,
          do: async (s) => {
            await s.at(0.2);
            await s.point({ text: 'Xizmatlar' }, { exact: 'prefix', scroll: true, hold: 1200 });
          },
        },
        {
          text: 'Oxirida «Buyurtmani saqlash» tugmasini bosing.',
          step: 4,
          do: async (s) => {
            await s.at(0.55);
            await s.click({ text: 'Buyurtmani saqlash' }, { exact: 'prefix' });
            await s.box({ text: 'Yangi buyurtmalar' }, { exact: 'prefix', timeout: 15_000 });
          },
        },
        {
          text: 'Buyurtma ro\'yxatga tushdi. Endi u dastavchikning «Yetgazma» bo\'limida ko\'rinadi: u gilamni mijozdan olib keladi.',
          pause: 0.7,
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Lola opa' }, { exact: false, hold: 1500 });
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Keyingi dars: o\'lchash, yuvish va qadoqlash',
      subtitle: 'Batafsil — cscrm.uz/yordam saytidagi «Yangi buyurtma yaratish» maqolasida',
      links: ['cscrm.uz/yordam', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.2,
      beats: [
        { text: 'Keyingi darsda gilam sexda qanday o\'lchanishi, yuvilishi va qadoqlanishini ko\'ramiz. Rahmat!' },
      ],
    },
  ],
};
