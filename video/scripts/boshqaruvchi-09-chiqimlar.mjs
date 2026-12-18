// Boshqaruvchi seriyasi, 9-dars: chiqimlar va turkumlar.
// Manba: yordam markazi «Chiqimlar va turkumlar» (chiqimlar); ilovadagi
// chiqimlar oynasi va «Yangi chiqim» formasi (expense_form.dart,
// expense_categories_sheet.dart). Namunadagi chiqimlar — seed-extras.

// Joriy oy nomi (Toshkent vaqti) — ekrandagi sarlavhalar shu bilan boshlanadi.
const MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
const NOW = new Date(Date.now() + 5 * 3600_000);
const MONTH = `${MONTHS[NOW.getUTCMonth()]} ${NOW.getUTCFullYear()}`;

export default {
  id: 'boshqaruvchi-09-chiqimlar',
  title: 'Chiqimlar',
  summary: "Chiqimni turkum bilan yozish, oylik kalendar va ro'yxat, turkumlarni boshqarish.",
  layout: 'portrait',
  snapshot: 'demo',
  article: 'chiqimlar',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'Chiqimlar',
      subtitle: 'Turkumlar bo\'yicha xarajatlar va kassa',
      padStart: 0.9,
      beats: [
        { text: 'Bu darsda biznes xarajatlarini qanday yozish va kuzatishni ko\'rib chiqamiz.' },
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
        await s.box({ text: 'Chiqimlar' }, { exact: 'prefix', scroll: true });
      },
      steps: ['«Chiqimlar»', '«+» — yangi chiqim', 'Turkum, summa, izoh', '«Saqlash»', 'Turkumlar'],
      beats: [
        {
          text: 'Chiqimlar «Boshqaruv paneli»ning «Moliya» bo\'limida.',
          step: 0,
          do: async (s) => {
            await s.at(0.5);
            await s.click({ text: 'Chiqimlar' }, { exact: 'prefix', scroll: true });
            await s.box({ text: 'Chiqim qo‘shish', role: 'button' }, { timeout: 10_000 });
          },
        },
        {
          text: 'Yuqorida — shu oydagi jami chiqim. Kalendarda esa har kuni qancha sarflangani ko\'rinadi.',
          do: async (s) => {
            await s.at(0.1);
            await s.point({ text: `${MONTH} chiqimi` }, { exact: 'prefix', hold: 1100 });
            await s.at(0.55);
            await s.point({ text: MONTH, role: 'group' }, { exact: 'prefix', hold: 1500 });
          },
        },
        {
          text: 'Pastda oyning barcha chiqimlari ro\'yxati: turkumi, summasi va nima uchun sarflangani.',
          do: async (s) => {
            await s.at(0.05);
            await s.point({ text: `${MONTH} — barcha chiqimlar` }, { exact: 'prefix', scroll: true, hold: 1000 });
            await s.at(0.5);
            await s.scroll(300);
          },
        },
        {
          text: 'Yangi chiqim uchun pastdagi «+» tugmasini bosing.',
          step: 1,
          do: async (s) => {
            await s.at(0.55);
            await s.click({ text: 'Chiqim qo‘shish', role: 'button' });
            await s.box({ text: 'Yangi chiqim' }, { exact: 'prefix', timeout: 10_000 });
          },
        },
        {
          text: 'Avval turkumni tanlang: ijara, kommunal to\'lovlar, yoqilg\'i, kimyoviy vositalar va boshqalar.',
          step: 2,
          do: async (s) => {
            await s.at(0.25);
            await s.point({ text: 'Ijara', role: 'button' }, { hold: 400 });
            await s.point({ text: 'Kommunal to‘lovlar', role: 'button' }, { hold: 400 });
            await s.at(0.6);
            await s.click({ text: 'Yoqilg‘i', role: 'button' });
          },
        },
        {
          text: 'Keyin summani va nima uchun sarflanganini yozing.',
          do: async (s) => {
            await s.at(0.05);
            await s.type({ label: 'Summa' }, '150000', { delay: 140 });
            await s.type({ label: 'Nima uchun (ixtiyoriy)' }, 'Damas uchun benzin', { delay: 80 });
          },
        },
        {
          text: 'Biznes egasining chiqimi kassadan chiqadi — naqd yoki kartadan. Sana odatda bugun; kerak bo\'lsa, boshqa kunni tanlash mumkin.',
          do: async (s) => {
            await s.at(0.1);
            await s.point({ text: 'Naqd', role: 'radio' }, { exact: 'prefix', hold: 900 });
            await s.at(0.55);
            await s.point({ text: 'Sana' }, { exact: 'prefix', hold: 1300 });
          },
        },
        {
          text: '«Saqlash»ni bosing: summa kassa qoldig\'idan ayiriladi.',
          step: 3,
          do: async (s) => {
            await s.at(0.4);
            await s.click({ text: 'Saqlash', role: 'button' });
            await s.box({ text: 'Chiqim qo‘shish', role: 'button' }, { timeout: 15_000 });
          },
        },
        {
          text: 'Chiqim ro\'yxatga qo\'shildi. Uni bosib tahrirlash yoki o\'chirish mumkin — kassa qoldig\'i o\'zi to\'g\'rilanadi.',
          do: async (s) => {
            await s.at(0.2);
            await s.point({ text: 'Damas uchun benzin' }, { exact: false, scroll: true, hold: 2000 });
          },
        },
        {
          text: 'Turkumlar ro\'yxatini yuqoridagi tugma orqali o\'zgartirasiz: yangi turkum qo\'shish, nomini o\'zgartirish yoki keraksizini olib tashlash.',
          step: 4,
          do: async (s) => {
            await s.at(0.25);
            await s.click({ text: 'Turkumlar', role: 'button' });
            await s.box({ text: 'Chiqim turkumlari' }, { exact: 'prefix', timeout: 10_000 });
            await s.at(0.85);
            await s.point({ label: 'Yangi turkum' }, { scroll: true, hold: 800 });
          },
        },
        {
          text: 'Xodim ham chiqim yoza oladi: «O\'z pulidan chiqim» vakolati bo\'lsa — qo\'lidagi puldan, masalan, benzin uchun. Bunday chiqim kassaga tegmaydi.',
          pause: 0.5,
          do: async (s) => {
            await s.at(0.3);
            await s.click({ text: 'Yopish', role: 'button' });
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Keyingi dars: maosh hisoblash va oy yopish',
      subtitle: 'Batafsil — cscrm.uz/yordam saytidagi «Chiqimlar va turkumlar» maqolasida',
      links: ['cscrm.uz/yordam', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.2,
      beats: [
        { text: 'Keyingi darsda xodimlar maoshini hisoblash, avans berish va oyni yopishni ko\'ramiz. Rahmat!' },
      ],
    },
  ],
};
