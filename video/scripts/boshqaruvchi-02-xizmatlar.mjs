// Boshqaruvchi seriyasi, 2-dars: xizmatlar va narxlar.
// Manba: yordam markazi «Xizmatlar, o'lchash va narx» (olchash-va-narx) va
// ilovadagi «Xizmatlar va narxlar» oynasi (products_admin_screen.dart).

export default {
  id: 'boshqaruvchi-02-xizmatlar',
  title: 'Xizmatlar va narxlar',
  summary: "Xizmat qo'shish, narx hisoblash usulini tanlash, narxni o'zgartirish va keraksiz xizmatni o'chirish.",
  layout: 'portrait',
  snapshot: 'demo',
  article: 'olchash-va-narx',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'Xizmatlar va narxlar',
      subtitle: 'Xizmat qo\'shish, narx turini tanlash va narxni o\'zgartirish',
      padStart: 0.9,
      beats: [
        { text: 'Bu darsda xizmat qo\'shish, narx qanday hisoblanishini tanlash va narxni o\'zgartirishni ko\'rib chiqamiz.' },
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
      },
      steps: ['«Boshqaruv paneli»ni oching', '«Xizmatlar va narxlar»', 'Xizmatlar ro\'yxati'],
      beats: [
        {
          text: 'Xizmatlar Boshqaruv panelida. Bosh sahifaning yuqori o\'ng burchagidagi tugmani bosing.',
          step: 0,
          do: async (s) => {
            await s.at(0.55);
            await s.click('Boshqaruv paneli');
          },
        },
        {
          text: '«Xizmatlar va narxlar» bo\'limini oching.',
          step: 1,
          do: async (s) => {
            await s.at(0.3);
            await s.click({ text: 'Xizmatlar va narxlar' }, { exact: 'prefix', scroll: true });
          },
        },
        {
          text: 'Ro\'yxatda har bir xizmat, uning hisoblash usuli va narxi ko\'rinadi.',
          step: 2,
          pause: 0.6,
          do: async (s) => {
            await s.at(0.3);
            await s.point({ text: 'Gilam yuvish' }, { exact: 'prefix', hold: 700 });
            await s.point({ text: 'Adyol yuvish' }, { exact: 'prefix', hold: 500 });
          },
        },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'android',
      stage: 'egasi',
      chip: 'Boshqaruvchi',
      steps: ['«Yangi xizmat»', 'Nomi', 'Narx qanday hisoblanadi', 'Narxi va «Qo\'shish»'],
      beats: [
        {
          text: 'Yangi xizmat qo\'shish uchun pastdagi «Yangi xizmat» tugmasini bosing.',
          step: 0,
          do: async (s) => {
            await s.at(0.5);
            await s.click('Yangi xizmat');
          },
        },
        {
          text: 'Avval nomini yozing yoki tayyor nomlardan birini tanlang. Masalan, «Yostiq».',
          step: 1,
          do: async (s) => {
            await s.at(0.15);
            await s.point({ label: 'Xizmat nomi' }, { hold: 600 });
            await s.at(0.75);
            await s.click({ text: 'Yostiq', role: 'button' });
          },
        },
        {
          text: 'Keyin narx qanday hisoblanishini tanlang.',
          step: 2,
          do: async (s) => {
            await s.at(0.3);
            await s.point({ text: 'Narx qanday hisoblanadi' }, { hold: 500 });
          },
        },
        {
          text: 'Metr kvadrat — gilam uchun: eni va bo\'yi o\'lchanadi, narx o\'zi hisoblanadi.',
          do: async (s) => {
            await s.at(0.1);
            await s.point({ text: 'Metr kvadrat' }, { exact: 'prefix', hold: 400 });
          },
        },
        {
          text: 'Metriga — parda uchun, kilogramm — kiyim uchun.',
          do: async (s) => {
            await s.at(0.05);
            await s.point({ text: 'Metriga' }, { exact: 'prefix', hold: 300 });
            await s.at(0.55);
            await s.point({ text: 'Kilogramm' }, { exact: 'prefix', hold: 300 });
          },
        },
        {
          text: 'Kichik va katta — adyol va ko\'rpa uchun: har biriga alohida narx.',
          do: async (s) => {
            await s.at(0.1);
            await s.point({ text: 'Kichik/Katta' }, { exact: 'prefix', hold: 300 });
          },
        },
        {
          text: 'Yostiq har dona uchun bir xil narxda, shuning uchun «Soniga»ni tanlaymiz.',
          do: async (s) => {
            await s.at(0.6);
            await s.click({ text: 'Soniga' }, { exact: 'prefix' });
          },
        },
        {
          text: 'Bir dona narxini kiriting va «Qo\'shish» tugmasini bosing.',
          step: 3,
          do: async (s) => {
            await s.at(0.15);
            await s.type({ label: 'Narxi' }, '15000', { delay: 120 });
            await s.at(0.8);
            await s.click({ text: 'Qo‘shish', role: 'button' });
          },
        },
        {
          text: 'Yangi xizmat ro\'yxatga qo\'shildi — endi uni buyurtmada tanlash mumkin.',
          pause: 0.6,
          do: async (s) => {
            await s.at(0.25);
            await s.point({ text: 'Yostiq' }, { exact: 'prefix', scroll: true, hold: 900 });
          },
        },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'android',
      stage: 'egasi',
      chip: 'Boshqaruvchi',
      steps: ['Xizmatni bosing', 'Yangi narx va «Saqlash»', 'Keraksiz xizmat — «O\'chirish»'],
      beats: [
        {
          text: 'Narxni o\'zgartirish uchun xizmatni bosing.',
          step: 0,
          do: async (s) => {
            await s.at(0.35);
            await s.click({ text: 'Gilam yuvish' }, { exact: 'prefix', scroll: true });
          },
        },
        {
          text: 'Pastda hisob namunasi bor: ikki metrga uch metr — olti metr kvadrat.',
          do: async (s) => {
            await s.at(0.2);
            await s.point({ text: 'Masalan:' }, { exact: 'prefix', hold: 1200 });
          },
        },
        {
          text: 'Yangi narxni yozing va «Saqlash»ni bosing.',
          step: 1,
          do: async (s) => {
            await s.at(0.1);
            await s.type({ label: 'Narxi' }, '13000', { delay: 120, clear: true });
            await s.at(0.85);
            await s.click('Saqlash');
          },
        },
        {
          text: 'Kerak bo\'lmay qolgan xizmat shu oynadagi «O\'chirish» tugmasi bilan olib tashlanadi. Avvalgi buyurtmalar o\'zgarmaydi.',
          step: 2,
          pause: 0.7,
          do: async (s) => {
            await s.at(0.05);
            await s.click({ text: 'Yostiq' }, { exact: 'prefix', scroll: true });
            await s.at(0.35);
            await s.point('O‘chirish', { hold: 1000 });
            await s.at(0.9);
            await s.click('Yopish');
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Keyingi dars: Ishxonam qoidalari',
      subtitle: 'Batafsil — cscrm.uz/yordam saytidagi «Xizmatlar, o\'lchash va narx» maqolasida',
      links: ['cscrm.uz/yordam', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.2,
      beats: [
        {
          text: 'Keyingi darsda Ishxonam qoidalarini ko\'rib chiqamiz. E\'tiboringiz uchun rahmat!',
        },
      ],
    },
  ],
};
