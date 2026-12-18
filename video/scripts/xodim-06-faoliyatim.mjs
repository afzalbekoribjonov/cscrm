// Xodim seriyasi, 6-dars: «Faoliyatim» — xodimning o'z hisobi.
// Manba: yordam markazi «Faoliyatim» (faoliyatim); ilovadagi
// my_work_screen.dart va my_work_list_screen.dart. Namunada Sardor —
// dastavchik (qat'iy + ishbayi), bugun 3 ta buyurtma topshirgan.

// Joriy oy nomi (Toshkent vaqti) — oylik kartaning sarlavhasi shu bilan boshlanadi.
const MONTHS = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
const NOW = new Date(Date.now() + 5 * 3600_000);
const MONTH = `${MONTHS[NOW.getUTCMonth()]} ${NOW.getUTCFullYear()}`;

export default {
  id: 'xodim-06-faoliyatim',
  title: 'Faoliyatim: xodimning o\'z hisobi',
  summary: 'Bugungi va istalgan davrdagi ish, har bir buyurtmadan tushgan ulush, qo\'ldagi pul va hisoblangan ish haqi.',
  layout: 'portrait',
  snapshot: 'demo',
  article: 'faoliyatim',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'Faoliyatim',
      subtitle: 'Bajargan ishingiz va ish haqingiz',
      padStart: 0.9,
      beats: [
        { text: 'Bu darsda xodim o\'z ishini va ish haqini qayerda kuzatib borishini ko\'rib chiqamiz.' },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'android',
      stage: 'sardor',
      chip: 'Xodim: dastavchik',
      setup: async (s, { flows }) => {
        await flows.loginEmployee(s, 'sardor');
        await s.box({ text: 'Faoliyatim' }, { exact: 'prefix', timeout: 20_000 });
      },
      steps: ['Sana', 'Qo‘limdagi pul', 'Bajarilgan ish', 'Hisoblangan ish haqi', 'Oylik hisob'],
      beats: [
        {
          text: 'Ilova xodimda «Faoliyatim» sahifasida ochiladi. Bu yerda faqat o\'z ishingiz va o\'z hisobingiz ko\'rinadi.',
          do: async (s) => {
            await s.at(0.25);
            await s.point({ text: 'Faoliyatim' }, { exact: 'prefix', hold: 1500 });
          },
        },
        {
          text: 'Yuqorida sana. Uni bosib, kecha, shu oy yoki istalgan davrni tanlash mumkin.',
          step: 0,
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Bugun · ' }, { exact: 'prefix', hold: 1800 });
          },
        },
        {
          text: 'Dastavchikda — qo\'lidagi pul: mijozlardan olingan naqd va karta puli. Rahbar uni kassaga qabul qilgach, bu yerdan o\'chadi.',
          step: 1,
          do: async (s) => {
            await s.at(0.1);
            await s.point({ text: 'Qo‘limdagi pul' }, { exact: 'prefix', scroll: true, hold: 2400 });
          },
        },
        {
          text: 'Kasbingiz bo\'yicha kartalar: dastavchikda — «Olib keldim» va «Yetgazdim». Har birida soni va ishbayi.',
          step: 2,
          do: async (s) => {
            await s.at(0.1);
            await s.point({ text: 'Yetkazish' }, { exact: 'prefix', scroll: true, hold: 1000 });
            await s.at(0.55);
            await s.point({ text: 'Olib keldim' }, { exact: 'prefix', hold: 700 });
            await s.point({ text: 'Yetgazdim' }, { exact: 'prefix', hold: 700 });
          },
        },
        {
          text: 'Ko\'rsatkichni bossangiz, o\'sha buyurtmalar va har biridan tushgan ulush chiqadi.',
          do: async (s) => {
            await s.at(0.25);
            await s.click({ text: 'Yetgazdim' }, { exact: 'prefix' });
            await s.box({ text: 'Orqaga Orqaga' }, { timeout: 10_000 });
            await s.at(0.85);
          },
        },
        {
          text: 'Narxi hali aniqlanmagan buyurtma — masalan, o\'lchanmagani — «tez orada» deb ko\'rsatiladi.',
          do: async (s, { flows }) => {
            await s.at(0.6);
            await flows.back(s);
          },
        },
        {
          text: 'Pastda — hisoblangan ish haqi: tanlangan davr uchun, kasblar bo\'yicha.',
          step: 3,
          do: async (s) => {
            await s.at(0.1);
            await s.point({ text: 'Hisoblangan ish haqi' }, { exact: 'prefix', scroll: true, hold: 2000 });
          },
        },
        {
          text: 'Oylik kartada esa oylik maosh, oy boshidan ishbayi, bonus va jarimalar.',
          step: 4,
          do: async (s) => {
            await s.at(0.1);
            await s.point({ text: `${MONTH} — maosh` }, { exact: 'prefix', scroll: true, hold: 2200 });
          },
        },
        {
          text: 'Rahbar ishbayi summalarini yashirgan bo\'lsa, faqat bajarilgan ish ko\'rinadi — summalarsiz.',
          pause: 0.5,
          do: async (s) => {
            await s.at(0.3);
            await s.scrollTop();
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Savollaringiz bo\'lsa — yozing',
      subtitle: 'Barcha darslar va maqolalar — cscrm.uz saytida',
      links: ['cscrm.uz/video-darslar', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.2,
      beats: [
        { text: 'Xodimlar uchun darslar shu yerda tugadi. Savollaringiz bo\'lsa, rahbaringizga yoki bizga Telegram orqali yozing. Rahmat!' },
      ],
    },
  ],
};
