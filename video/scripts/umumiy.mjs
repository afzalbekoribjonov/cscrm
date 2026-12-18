// Umumiy tanishuv videosi: CSCRM nima, kim qayerdan kiradi, Android ilova,
// xodim kirishi, iPhone (work.cscrm.uz) va kompyuterdagi kabinet.
//
// Har bir sahna: `beats` — ovoz bo'laklari (subtitr matni `text`, ovozda
// boshqacha aytilishi kerak bo'lsa `say`), `do` — shu jumla davomida
// ekranda bajariladigan harakatlar (`s.at(0.3)` — jumlaning 30% iga kutish).

import { BUSINESS, EMPLOYEES } from '../lib/demo.mjs';

const sardor = EMPLOYEES.find((e) => e.key === 'sardor');
const digits = (p) => p.replace(/\D/g, '').replace(/^998/, '');

export default {
  id: 'umumiy',
  title: 'CSCRM bilan tanishuv',
  summary: "CSCRM qanday ishlaydi: Android ilova, xodimlar kirishi, iPhone uchun work.cscrm.uz va kompyuterdagi kabinet.",
  layout: 'landscape',
  snapshot: 'demo',
  article: 'cscrm-qanday-ishlaydi',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'CSCRM bilan tanishuv',
      subtitle: 'Android ilova, iPhone va kompyuterdagi kabinet — qisqa umumiy ko\'rinish',
      padStart: 0.9,
      beats: [
        { text: 'Assalomu alaykum! CSCRM — gilam yuvish va shunga o\'xshash xizmat bizneslari uchun boshqaruv tizimi.' },
        { text: 'Bu videoda tizimdan qayerda va qanday foydalanishni qisqacha ko\'rib chiqamiz.' },
      ],
    },
    {
      type: 'card',
      card: 'steps',
      title: 'Kim qayerdan kiradi',
      items: [
        'Biznes egasi — ilovada login va parol bilan',
        'Xodim — o\'z telefonida, raqami va PIN-kod bilan',
        'iPhone — Safari\'da work.cscrm.uz',
        'Kompyuter — cscrm.uz saytidagi kabinet',
      ],
      beats: [
        { text: 'Biznes egasi Android ilovaga login va parol bilan kiradi.', item: 0 },
        { text: 'Xodimlar esa o\'z telefonlarida — telefon raqami va PIN-kod bilan.', item: 1 },
        { text: 'iPhone uchun alohida ilova shart emas: veb-versiya Safari\'da ochiladi.', item: 2 },
        { text: 'Kompyuterdan esa biznes egasi kabinet orqali hammasini kuzatib boradi.', item: 3 },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'android',
      stage: 'egasi',
      chip: 'Android ilova',
      kicker: 'Biznes egasi',
      title: 'Ilovaga kirish',
      steps: ['«Boshqaruvchi»ni tanlang', 'Login va parolni kiriting', '«Kirish»ni bosing'],
      beats: [
        {
          text: 'Ilovani oching. Kirish oynasida ikki bo\'lim bor: «Xodim» va «Boshqaruvchi».',
          do: async (s) => {
            await s.at(0.5);
            await s.point('Xodim', { hold: 700 });
            await s.at(0.8);
            await s.point('Boshqaruvchi', { hold: 500 });
          },
        },
        {
          text: 'Biznes egasi «Boshqaruvchi» bo\'limini tanlaydi va login bilan parolini kiritadi.',
          step: 0,
          do: async (s) => {
            await s.at(0.2);
            await s.click('Boshqaruvchi');
            await s.at(0.45);
            await s.type({ label: 'Login' }, BUSINESS.login, { delay: 110 });
            await s.type({ label: 'Parol' }, BUSINESS.password, { delay: 90, verify: false });
          },
        },
        {
          text: 'Keyin «Kirish» tugmasini bosing.',
          step: 2,
          do: async (s) => {
            await s.at(0.35);
            await s.click('Kirish');
            await s.box('Asosiy Asosiy', { timeout: 20_000 });
          },
        },
        {
          text: 'Bosh sahifada bugungi kassa, savdo jarayoni va ish jarayoni bir qarashda ko\'rinadi.',
          pause: 0.6,
          do: async (s) => {
            await s.at(0.25);
            await s.point({ text: 'Kassa' }, { exact: 'prefix', hold: 600 });
            await s.at(0.5);
            await s.scroll(380);
            await s.at(0.9);
            await s.scroll(-380);
          },
        },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'android',
      stage: 'egasi',
      chip: 'Android ilova',
      kicker: 'Ish bo\'limlari',
      title: 'Buyurtma yo\'li',
      steps: ['Yangi — qabul qilish', 'Yuvish va qadoqlash', 'Yetgazma — topshirish', 'Boshqaruv paneli'],
      beats: [
        {
          text: 'Pastdagi menyuda ish bo\'limlari joylashgan. «Yangi» bo\'limida buyurtma qabul qilinadi.',
          step: 0,
          do: async (s, { flows }) => {
            await s.at(0.55);
            await flows.openTab(s, 'Yangi');
          },
        },
        {
          text: '«Yuvish» va «Qadoqlash» bo\'limlarida sex xodimlari gilamni o\'lchaydi, yuvadi va qadoqlaydi.',
          step: 1,
          do: async (s, { flows }) => {
            await s.at(0.25);
            await flows.openTab(s, 'Yuvish');
            await s.at(0.7);
            await flows.openTab(s, 'Qadoqlash');
          },
        },
        {
          text: '«Yetgazma» bo\'limida esa dastavchik gilamni mijozdan olib keladi va tayyor bo\'lgach, unga topshiradi.',
          step: 2,
          do: async (s, { flows }) => {
            await s.at(0.25);
            await flows.openTab(s, 'Yetgazma');
          },
        },
        {
          text: 'Har bir bosqichda kim, qachon, nima qilgani saqlanib boradi.',
          pause: 0.3,
        },
        {
          text: 'Xizmatlar va narxlar, xodimlar, maosh va boshqa sozlamalar esa yuqoridagi «Boshqaruv paneli»da.',
          step: 3,
          pause: 0.8,
          do: async (s) => {
            await s.at(0.55);
            await s.click('Boshqaruv paneli');
            await s.wait(1600);
            await s.scroll(300);
          },
        },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'android',
      stage: 'xodim',
      fresh: true,
      chip: 'Android ilova',
      kicker: 'Xodim',
      title: 'Xodim qanday kiradi',
      steps: ['«Xodim» bo\'limi', 'Telefon raqami va PIN-kod', 'Faqat o\'z bo\'limlari'],
      beats: [
        {
          text: 'Xodim ilovaga o\'z telefon raqami va PIN-kodi bilan kiradi. PIN-kodni unga boshqaruvchi beradi.',
          step: 1,
          do: async (s) => {
            await s.at(0.15);
            await s.type({ label: 'Telefon raqami' }, digits(sardor.phone), { delay: 100 });
            await s.type({ label: 'PIN-kod' }, sardor.pin, { delay: 110, verify: false });
          },
        },
        {
          text: '«Kirish»ni bosgach, xodim faqat o\'ziga berilgan bo\'limlarni ko\'radi.',
          step: 2,
          do: async (s) => {
            await s.at(0.25);
            await s.click('Kirish');
            await s.box({ text: 'Faoliyatim' }, { exact: 'prefix', timeout: 20_000 });
          },
        },
        {
          text: 'Masalan, dastavchikda «Faoliyatim» va «Yetgazma» bor. «Faoliyatim»da u qo\'lidagi pulni, bajargan ishini va hisoblangan ish haqini ko\'rib boradi.',
          pause: 0.7,
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Yetgazma', role: 'button' }, { exact: 'prefix', index: -1, hold: 600 });
            await s.at(0.5);
            await s.scroll(420);
            await s.at(0.95);
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'steps',
      title: 'iPhone\'da: work.cscrm.uz',
      items: [
        'Safari\'da work.cscrm.uz manzilini oching',
        'Pastdagi «Ulashish» tugmasini bosing',
        '«Bosh ekranga qo\'shish»ni tanlang',
        'CSCRM\'ni bosh ekrandagi belgidan oching',
      ],
      beats: [
        {
          text: 'iPhone\'da Safari brauzerini oching va work.cscrm.uz manziliga kiring.',
          say: 'iPhone\'da Safari brauzerini oching va uork nuqta Si-es-si-er-em nuqta uz manziliga kiring.',
          item: 0,
        },
        { text: 'Pastdagi «Ulashish» tugmasini bosing va «Bosh ekranga qo\'shish»ni tanlang.', item: [1, 2] },
        { text: 'Shundan so\'ng CSCRM bosh ekranda oddiy ilova kabi paydo bo\'ladi.', item: 3, pause: 0.4 },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'iphone',
      stage: 'iphone',
      fresh: true,
      chip: 'iPhone · work.cscrm.uz',
      kicker: 'iPhone',
      title: 'Xuddi shu ilova',
      steps: ['Kirish — bir xil', 'Bo\'limlar — bir xil'],
      beats: [
        {
          text: 'Ko\'rinishi va imkoniyatlari Android ilova bilan bir xil. Kirish ham xuddi shunday.',
          step: 0,
          do: async (s) => {
            await s.at(0.3);
            await s.click('Boshqaruvchi');
            await s.type({ label: 'Login' }, BUSINESS.login, { delay: 80 });
            await s.type({ label: 'Parol' }, BUSINESS.password, { delay: 70, verify: false });
            await s.click('Kirish');
            await s.box('Asosiy Asosiy', { timeout: 20_000 });
          },
        },
        {
          text: 'Bildirishnomalarni yoqish uchun esa CSCRM\'ni albatta bosh ekrandagi belgidan oching.',
          step: 1,
          pause: 0.6,
          do: async (s, { flows }) => {
            await s.at(0.4);
            await flows.openTab(s, 'Yetgazma');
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
          text: 'Kompyuterda cscrm.uz saytidagi kabinetga kiring. Login va parol — ilovadagi bilan bir xil.',
          say: 'Kompyuterda Si-es-si-er-em nuqta uz saytidagi kabinetga kiring. Login va parol — ilovadagi bilan bir xil.',
          do: async (s) => {
            await s.at(0.45);
            await s.type({ css: 'input[type=text],input:not([type])' }, BUSINESS.login, { delay: 110 });
            await s.type({ css: 'input[type=password]' }, BUSINESS.password, { delay: 90, verify: false });
            await s.click({ text: 'Kirish', role: 'button' });
            await s.box({ text: 'Biznes boshqaruvi' }, { timeout: 20_000 });
          },
        },
        {
          text: 'Kabinetda biznesingizning tushumi, chiqimlari va sof tushumi bir qarashda ko\'rinadi.',
          do: async (s) => {
            await s.at(0.3);
            await s.point({ text: 'SOF TUSHUM' }, { exact: 'prefix', hold: 900 });
            await s.at(0.7);
            await s.point({ text: 'Tushum', role: 'button' }, { exact: 'prefix', hold: 600 });
          },
        },
        {
          text: 'Davrni tanlash mumkin: bugun, kecha, yetti kun yoki butun oy.',
          do: async (s) => {
            await s.at(0.4);
            await s.click({ text: '7 kun' });
            await s.at(0.8);
            await s.click({ text: 'Shu oy' });
          },
        },
        {
          text: 'Pastda esa kunlik dinamika: har kungi tushum va sof tushum.',
          do: async (s) => {
            await s.at(0.2);
            s.camera(1);
            await s.scroll(520);
          },
        },
        {
          text: 'Buyurtmalar, kassa, xodimlar, maosh va hisobotlar — chap menyuda.',
          do: async (s) => {
            await s.scroll(-520);
            await s.at(0.15);
            for (const name of ['Buyurtmalar', 'Kassa', 'Xodimlar', 'Maosh', 'Hisobotlar']) {
              await s.point({ text: name, role: 'link' }, { hold: 380 });
            }
          },
        },
        {
          text: 'Hisobotlarni Excel yoki PDF ko\'rinishida yuklab olish ham mumkin.',
          pause: 0.8,
          do: async (s) => {
            await s.at(0.35);
            await s.point({ text: 'Hisobot (Excel, PDF)' }, { exact: 'prefix', hold: 900 });
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Keyingi darslarda — har bir imkoniyat batafsil',
      subtitle: 'Savollar bo\'lsa — yordam markazi yoki Telegram',
      links: ['cscrm.uz/yordam', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.4,
      beats: [
        { text: 'Keyingi darslarda har bir imkoniyatni alohida, batafsil ko\'rib chiqamiz.' },
        {
          text: 'Savollaringiz bo\'lsa, saytdagi yordam markaziga yoki Telegram orqali bizga yozing. E\'tiboringiz uchun rahmat!',
        },
      ],
    },
  ],
};
