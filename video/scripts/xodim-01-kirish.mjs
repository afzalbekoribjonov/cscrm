// Xodim seriyasi, 1-dars: ilovaga kirish (Android va iPhone).
// Manba: yordam markazi «Xodim ilovaga qanday kiradi» (xodim-qanday-kiradi),
// «iPhone'da ishlatish» (iphone-da-ishlatish), «PIN-kodni almashtirish».

import { EMPLOYEES } from '../lib/demo.mjs';

const jasur = EMPLOYEES.find((e) => e.key === 'jasur');
const malika = EMPLOYEES.find((e) => e.key === 'malika');
const digits = (p) => p.replace(/\D/g, '').replace(/^998/, '');

export default {
  id: 'xodim-01-kirish',
  title: 'Ilovaga kirish',
  summary: "Android ilova va iPhone'dagi work.cscrm.uz orqali telefon raqami va PIN-kod bilan kirish.",
  layout: 'portrait',
  snapshot: 'demo',
  article: 'xodim-qanday-kiradi',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'Ilovaga kirish',
      subtitle: 'Xodimlar uchun: Android ilova va iPhone',
      padStart: 0.9,
      beats: [
        { text: 'Bu darsda xodim CSCRM ilovasiga qanday kirishini ko\'rib chiqamiz.' },
      ],
    },
    {
      type: 'card',
      card: 'steps',
      kicker: 'Boshlash',
      title: 'Ilova qayerdan olinadi',
      items: [
        'Android — Telegram\'dagi @cscrmuz_bot orqali',
        'iPhone — Safari\'da work.cscrm.uz',
        'Kirish — telefon raqami va PIN-kod',
      ],
      beats: [
        { text: 'Android telefonda ilovani Telegram\'dagi rasmiy bot orqali o\'rnating. cscrm.uz saytidagi «Yuklab olish» tugmasi shu botni ochadi.', item: 0 },
        { text: 'iPhone\'da ilova o\'rnatish shart emas: Safari\'da work.cscrm.uz manzilini oching va uni bosh ekranga qo\'shing.', item: 1 },
        { text: 'Kirish uchun rahbaringiz bergan telefon raqami va PIN-kod kerak.', item: 2 },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'android',
      stage: 'jasur',
      fresh: true,
      chip: 'Xodim · Android',
      steps: ['«Xodim» bo‘limi', 'Telefon raqami', 'PIN-kod va «Kirish»', '«Faoliyatim»'],
      beats: [
        {
          text: 'Ilovani oching va kirish oynasida «Xodim» bo\'limini tanlang.',
          step: 0,
          do: async (s) => {
            await s.at(0.55);
            await s.click('Xodim');
          },
        },
        {
          text: 'Telefon raqamingizni kiriting.',
          step: 1,
          do: async (s) => {
            await s.at(0.05);
            await s.type({ label: 'Telefon raqami' }, digits(jasur.phone), { delay: 120 });
          },
        },
        {
          text: 'Keyin PIN-kodni kiriting va «Kirish» tugmasini bosing.',
          step: 2,
          do: async (s) => {
            await s.at(0.05);
            await s.type({ label: 'PIN-kod' }, jasur.pin, { delay: 130, verify: false });
            await s.at(0.75);
            await s.click('Kirish');
            await s.box({ text: 'Faoliyatim' }, { exact: 'prefix', timeout: 20_000 });
          },
        },
        {
          text: 'Ilova «Faoliyatim» sahifasida ochiladi: bugungi ishingiz va hisoblangan ish haqingiz shu yerda.',
          step: 3,
          pause: 0.4,
          do: async (s) => {
            await s.at(0.2);
            await s.point({ text: 'Hisoblangan ish haqi' }, { exact: 'prefix', scroll: true, hold: 1600 });
          },
        },
        {
          text: 'Pastki menyuda faqat sizga berilgan bo\'limlar bo\'ladi. Jasur — yuvuvchi, unda «Yuvish» bo\'limi bor.',
          do: async (s) => {
            await s.at(0.4);
            await s.point({ text: 'Yuvish', role: 'button' }, { exact: 'prefix', index: -1, hold: 1500 });
          },
        },
        {
          text: 'Kirilgan holat saqlanadi: har safar qayta kirish shart emas.',
          do: async (s) => {
            await s.at(0.3);
            await s.scrollTop();
          },
        },
        {
          text: 'PIN-kodni o\'zingiz almashtirmoqchi bo\'lsangiz, yuqoridagi menyudan «Sozlamalar»ni oching. «Xavfsizlik» bo\'limida «Kirish PIN-kodi» bandi bor.',
          do: async (s) => {
            await s.at(0.15);
            await s.click({ text: 'Imkoniyatlar', role: 'button' });
            await s.at(0.4);
            await s.click({ text: 'Sozlamalar' }, { exact: false });
            await s.at(0.75);
            await s.point({ text: 'Xavfsizlik', role: 'group' }, { exact: 'prefix', scroll: true, hold: 900 });
            await s.point({ text: 'Kirish PIN-kodi' }, { exact: 'prefix', scroll: true, hold: 1100 });
          },
        },
        {
          text: 'Esda tuting: PIN-kod ketma-ket besh marta xato kiritilsa, kirish o\'n besh daqiqaga yopiladi. PIN-kodni unutsangiz, rahbaringiz yangisini beradi.',
          pause: 0.5,
          do: async (s) => {
            await s.at(0.3);
            await s.point({ text: 'Kirish PIN-kodi' }, { exact: 'prefix', scroll: true, hold: 1800 });
          },
        },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'iphone',
      stage: 'malika',
      fresh: true,
      chip: 'Xodim · iPhone',
      steps: ['work.cscrm.uz', 'Kirish — xuddi shunday'],
      beats: [
        {
          text: 'iPhone\'da ham hammasi xuddi shunday: bosh ekrandagi CSCRM belgisini oching, «Xodim»ni tanlang, raqam va PIN-kodni kiriting.',
          step: 1,
          do: async (s) => {
            await s.at(0.3);
            await s.click('Xodim');
            await s.type({ label: 'Telefon raqami' }, digits(malika.phone), { delay: 90 });
            await s.type({ label: 'PIN-kod' }, malika.pin, { delay: 90, verify: false });
            await s.click('Kirish');
            await s.box({ text: 'Faoliyatim' }, { exact: 'prefix', timeout: 20_000 });
          },
        },
        {
          text: 'Malika qadoqlovchi — uning menyusida «Qadoqlash» bo\'limi.',
          pause: 0.5,
          do: async (s) => {
            await s.at(0.35);
            await s.point({ text: 'Qadoqlash', role: 'button' }, { exact: 'prefix', index: -1, hold: 1400 });
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Keyingi dars: yangi buyurtma',
      subtitle: 'Batafsil — cscrm.uz/yordam saytidagi «Xodim ilovaga qanday kiradi» maqolasida',
      links: ['cscrm.uz/yordam', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.2,
      beats: [
        { text: 'Keyingi darsda buyurtma qabul qiluvchi xodim yangi buyurtmani qanday yaratishini ko\'ramiz. Rahmat!' },
      ],
    },
  ],
};
