// Boshqaruvchi seriyasi, 4-dars: xodim qo'shish va PIN-kod.
// Manba: yordam markazi «Xodim qo'shish» (xodim-qoshish), «PIN-kodni
// almashtirish» (pin-kod); ilovadagi «Yangi xodim» oynasi
// (employee_form_screen.dart, access_editor.dart, pay_editor.dart).

export default {
  id: 'boshqaruvchi-04-xodim-qoshish',
  title: 'Xodim qo\'shish va PIN-kod',
  summary: "Yangi xodim: ism, telefon, PIN-kod, lavozim andozasi va maosh turi. Xodimga yangi PIN-kod berish.",
  layout: 'portrait',
  snapshot: 'demo',
  article: 'xodim-qoshish',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'Xodim qo\'shish',
      subtitle: 'Ism, telefon, PIN-kod, vakolatlar va maosh',
      padStart: 0.9,
      beats: [
        { text: 'Bu darsda yangi xodim qo\'shishni va unga PIN-kod berishni ko\'rib chiqamiz.' },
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
        await s.box({ text: 'Xodim qo‘shish', role: 'button' }, { timeout: 10_000 });
      },
      steps: ['«Xodim qo‘shish»', 'Ism, telefon, PIN-kod', 'Vakolatlar', 'Maosh', '«Xodimni qo‘shish»'],
      beats: [
        {
          text: 'Xodimlar «Boshqaruv paneli»dagi «Xodimlar» bo\'limida. Har bir xodimning telefon raqami va bo\'limlari shu yerda ko\'rinadi.',
          do: async (s) => {
            await s.at(0.45);
            await s.point({ text: 'D Dilnoza' }, { exact: 'prefix', hold: 1400 });
          },
        },
        {
          text: 'Yangi xodim qo\'shish uchun pastdagi «Xodim qo\'shish» tugmasini bosing.',
          step: 0,
          do: async (s) => {
            await s.at(0.55);
            await s.click({ text: 'Xodim qo‘shish', role: 'button' });
            await s.box({ label: 'Ism *' }, { timeout: 10_000 });
          },
        },
        {
          text: 'Uchta qadam bor. Birinchisi — xodim ma\'lumotlari. Xodimning ismini yozing.',
          step: 1,
          do: async (s) => {
            await s.at(0.55);
            await s.type({ label: 'Ism *' }, 'Bekzod', { delay: 140 });
          },
        },
        {
          text: 'Telefon raqamini kiriting: xodim ilovaga aynan shu raqam bilan kiradi. Bitta raqam faqat bitta xodimga beriladi.',
          do: async (s) => {
            await s.at(0.1);
            await s.type({ label: 'Telefon raqami *' }, '905556677', { delay: 130 });
          },
        },
        {
          text: 'PIN-kod — 8 tadan 12 tagacha raqam. 12345678 kabi oson kodlar qabul qilinmaydi. «Yaratish» tugmasi ishonchli PIN-kodni o\'zi tuzib beradi.',
          do: async (s) => {
            await s.at(0.62);
            await s.click({ text: 'Yaratish', role: 'button' });
            await s.at(0.8);
            await s.point({ label: 'PIN-kod *' }, { hold: 1000 });
          },
        },
        {
          text: 'Ikkinchi qadam — vakolatlar. Eng oson yo\'li — lavozimni tanlash. Masalan, «Dastavchik».',
          step: 2,
          do: async (s) => {
            await s.at(0.2);
            await s.point({ text: 'Tez tanlash' }, { exact: 'prefix', scroll: true, hold: 600 });
            await s.at(0.75);
            await s.click({ text: 'Olib kelish, topshirish va ombor Dastavchik', role: 'button' });
          },
        },
        {
          text: 'Andoza «Yetgazma» va «Omborxona» bo\'limlarini hamda kerakli vakolatlarni o\'zi belgiladi. Ularni keyingi darsda batafsil ko\'ramiz.',
          do: async (s) => {
            await s.at(0.05);
            await s.scroll(460);
            await s.point({ text: 'Yetgazma', role: 'checkbox' }, { exact: 'prefix', scroll: true, hold: 900 });
            await s.point({ text: 'Omborxona', role: 'checkbox' }, { exact: 'prefix', scroll: true, hold: 900 });
          },
        },
        {
          text: 'Uchinchi qadam — maosh. Uni hozir yoki keyinroq belgilash mumkin. Ishbayi — bajargan ishiga qarab. Qat\'iy oylik — har oy belgilangan summa. Yoki ikkalasi birga.',
          step: 3,
          do: async (s) => {
            await s.at(0.02);
            await s.scroll(1500);
            await s.point({ text: 'Keyinroq', role: 'button' }, { scroll: true, hold: 500 });
            await s.at(0.45);
            await s.point({ text: 'Ishbayi', role: 'button' }, { hold: 700 });
            await s.at(0.62);
            await s.point({ text: 'Qat’iy oylik', role: 'button' }, { hold: 700 });
            await s.at(0.85);
            await s.point({ text: 'Qat’iy + ishbayi', role: 'button' }, { hold: 700 });
          },
        },
        {
          text: 'Dastavchik uchun «Ishbayi»ni tanlaymiz. Ish turi bo\'limlarga qarab o\'zi belgilanadi, narxlari esa «Maosh sozlamasi»da turadi.',
          do: async (s) => {
            await s.at(0.15);
            await s.click({ text: 'Ishbayi', role: 'button' });
            await s.at(0.5);
            await s.point({ text: 'Yetkazish', role: 'button' }, { scroll: true, hold: 1200 });
          },
        },
        {
          text: 'Pastda tanlovingizning qisqacha xulosasi turadi. Hammasi to\'g\'ri bo\'lsa, «Xodimni qo\'shish»ni bosing.',
          step: 4,
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Yetgazma, Ombor' }, { exact: 'prefix', hold: 1000 });
            await s.at(0.75);
            await s.click({ text: 'Xodimni qo‘shish', role: 'button' });
            await s.box({ text: 'Xodim qo‘shildi' }, { exact: 'prefix', timeout: 20_000 });
          },
        },
        {
          text: 'Tayyor! Ilova xodimning telefon raqami va PIN-kodini ko\'rsatadi. Ularni xodimga bering: «Nusxa olish» tugmasi bilan Telegram orqali yuborish qulay.',
          pause: 0.4,
          do: async (s) => {
            await s.at(0.25);
            await s.point({ text: 'Kirish ma’lumotlarini xodimga bering' }, { exact: 'prefix', hold: 1200 });
            await s.at(0.75);
            await s.point({ text: 'Nusxa olish', role: 'button' }, { hold: 900 });
          },
        },
        {
          text: 'Esda tuting: PIN-kod hech qayerda ochiq saqlanmaydi. Xodim uni unutsa, unga yangisini berasiz.',
          do: async (s) => {
            await s.at(0.1);
            await s.point({ text: 'PIN-kod hech qayerda' }, { exact: 'prefix', hold: 1300 });
            await s.at(0.85);
            await s.click({ text: 'Tayyor', role: 'button' });
          },
        },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'android',
      stage: 'egasi',
      chip: 'Yangi PIN-kod berish',
      steps: ['Xodimni oching', '⋮ → «Ma’lumotlarni tahrirlash»', '«Yaratish» → «Saqlash»'],
      beats: [
        {
          text: 'Xodim PIN-kodini unutsa, uning sahifasini oching.',
          step: 0,
          do: async (s) => {
            await s.at(0.45);
            await s.click({ text: 'B Bekzod' }, { exact: 'prefix', scroll: true });
            await s.box({ text: 'Imkoniyatlar', role: 'button' }, { timeout: 10_000 });
          },
        },
        {
          text: 'Yuqoridagi menyudan «Ma\'lumotlarni tahrirlash»ni tanlang.',
          step: 1,
          do: async (s) => {
            await s.at(0.2);
            await s.click({ text: 'Imkoniyatlar', role: 'button' });
            await s.at(0.6);
            await s.click({ text: 'Ma’lumotlarni tahrirlash' }, { exact: 'prefix' });
            await s.box({ text: 'Yaratish', role: 'button' }, { timeout: 10_000 });
          },
        },
        {
          text: '«Yaratish»ni bosing va «Saqlash» bilan tasdiqlang. Eski PIN-kod shu zahoti ishlamay qoladi.',
          step: 2,
          do: async (s) => {
            await s.at(0.15);
            await s.click({ text: 'Yaratish', role: 'button' });
            await s.at(0.55);
            await s.click({ text: 'Saqlash', role: 'button' }, { scroll: true });
            await s.box({ text: 'B Bekzod' }, { exact: 'prefix', timeout: 15_000 });
          },
        },
        {
          text: 'Xodim o\'zi ham PIN-kodini almashtira oladi: ilovadagi «Sozlamalar», «Xavfsizlik» bo\'limida.',
          pause: 0.5,
          do: async (s) => {
            await s.at(0.3);
            await s.point({ text: 'B Bekzod' }, { exact: 'prefix', hold: 1200 });
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Keyingi dars: bo\'limlar va vakolatlar',
      subtitle: 'Batafsil — cscrm.uz/yordam saytidagi «Xodim qo\'shish» maqolasida',
      links: ['cscrm.uz/yordam', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.2,
      beats: [
        { text: 'Keyingi darsda xodimga qaysi bo\'lim va vakolatlarni berish mumkinligini batafsil ko\'ramiz. Rahmat!' },
      ],
    },
  ],
};
