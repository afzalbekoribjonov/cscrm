// Boshqaruvchi seriyasi, 10-dars: maosh hisobi, avans va oyni yopish.
// Manba: yordam markazi «Maosh» (maosh); ilovadagi «Maosh» va xodimning
// maosh sahifasi (employee_payroll_screen.dart). Namunada Jasur — ishbayi
// yuvuvchi, unga 5 kun oldin 300 000 so'm avans berilgan (seed-extras).

export default {
  id: 'boshqaruvchi-10-maosh-hisobi',
  title: 'Maosh hisobi va oyni yopish',
  summary: "Xodimning oylik hisobi, avans, bonus va jarima, oyni yopish.",
  layout: 'portrait',
  snapshot: 'demo',
  article: 'maosh',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'Maosh hisobi',
      subtitle: 'Hisoblangan maosh, avans, bonus va jarima, oyni yopish',
      padStart: 0.9,
      beats: [
        { text: 'Bu darsda xodimlar maoshi qanday hisoblanishini, avans berishni va oyni yopishni ko\'rib chiqamiz.' },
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
        await s.box({ text: 'Maosh' }, { exact: 'prefix', scroll: true, index: 0 });
      },
      steps: ['«Maosh»', 'Xodimning hisobi', 'Avans', 'Bonus, mukofot, jarima', 'Oyni yopish'],
      beats: [
        {
          text: 'Xodimlar maoshi «Moliya» bo\'limidagi «Maosh»da hisoblanadi.',
          step: 0,
          do: async (s) => {
            await s.at(0.5);
            await s.click({ text: 'Maosh' }, { exact: 'prefix', scroll: true, index: 0 });
            await s.box({ text: 'Shu oy hisoblangan maosh' }, { exact: 'prefix', timeout: 10_000 });
          },
        },
        {
          text: 'Yuqorida shu oyning jami: hisoblangan maosh, berilgan pul va qoldiq.',
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Shu oy hisoblangan maosh' }, { exact: 'prefix', hold: 2200 });
          },
        },
        {
          text: 'Pastda — bo\'limlar bo\'yicha xodimlar va har birining shu oy hisoblangan maoshi.',
          do: async (s) => {
            await s.at(0.05);
            await s.point({ text: 'Bo‘limlar va xodimlar' }, { exact: 'prefix', scroll: true, hold: 900 });
            await s.at(0.5);
            await s.point({ text: 'J Jasur Ishbayi' }, { exact: 'prefix', scroll: true, hold: 1200 });
          },
        },
        {
          text: 'Xodimni bosing — uning oylik hisobi ochiladi. Masalan, yuvuvchi Jasur.',
          step: 1,
          do: async (s) => {
            await s.at(0.35);
            await s.click({ text: 'J Jasur Ishbayi' }, { exact: 'prefix', scroll: true });
            await s.box({ text: 'Oyni yopish', role: 'button' }, { scroll: true, timeout: 10_000 });
            await s.scrollTop();
          },
        },
        {
          text: 'Yuqorida maosh turi. Jasur ishbayi oladi: har bir yuvilgan kvadrat metr, kilogramm yoki dona uchun.',
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Maosh turi', role: 'group' }, { exact: 'prefix', hold: 2000 });
          },
        },
        {
          text: '«Oylik hisob»da shu oy qancha ish qilgani va unga qancha hisoblangani ko\'rinadi.',
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Oylik hisob' }, { exact: 'prefix', scroll: true, hold: 2200 });
          },
        },
        {
          text: 'Avans berish uchun «Avans» tugmasini bosing.',
          step: 2,
          do: async (s) => {
            await s.at(0.5);
            await s.click({ text: 'Avans' }, { scroll: true });
            await s.box({ text: 'Avans berish' }, { exact: 'prefix', timeout: 10_000 });
          },
        },
        {
          text: 'Summani yozing va qanday berilishini tanlang: naqd yoki karta. Pul kassadan chiqim bo\'lib yoziladi.',
          do: async (s) => {
            await s.at(0.05);
            await s.type({ label: 'Summa' }, '200000', { exact: 'prefix', delay: 140 });
            await s.at(0.45);
            await s.point({ text: 'Naqd', role: 'radio' }, { hold: 900 });
            await s.at(0.85);
            await s.click({ text: 'Saqlash', role: 'button' });
          },
        },
        {
          text: 'Avans «To\'lovlar» ro\'yxatiga qo\'shildi va qoldiqdan ayiriladi.',
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'To‘lovlar' }, { exact: 'prefix', scroll: true, hold: 2000 });
          },
        },
        {
          text: 'Bonus, mukofot va jarima ham shu yerda yoziladi. Har biri oy hisobiga alohida qator bo\'lib qo\'shiladi va xodim ularni o\'z hisobida ko\'radi.',
          step: 3,
          do: async (s) => {
            await s.at(0.1);
            await s.point({ text: 'Bonus' }, { scroll: true, hold: 700 });
            await s.at(0.3);
            await s.point({ text: 'Mukofot' }, { hold: 700 });
            await s.at(0.5);
            await s.point({ text: 'Jarima' }, { hold: 900 });
          },
        },
        {
          text: 'Oy oxirida qolgan maoshni «Oylik to\'lash» bilan berasiz yoki to\'g\'ridan-to\'g\'ri «Oyni yopish»ni bosasiz.',
          step: 4,
          do: async (s) => {
            await s.at(0.25);
            await s.point({ text: 'Oylik to‘lash', role: 'button' }, { scroll: true, hold: 900 });
            await s.at(0.75);
            await s.click({ text: 'Oyni yopish', role: 'button' });
            await s.box({ text: 'Jami hisoblangan' }, { exact: 'prefix', timeout: 10_000 });
          },
        },
        {
          text: 'Oynada hisob-kitob ko\'rinadi: jami hisoblangan, berilgan avans va beriladigan qoldiq. Qoldiqni berib, oyni yopasiz.',
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Jami hisoblangan' }, { exact: 'prefix', hold: 900 });
            await s.at(0.4);
            await s.point({ text: 'Avans' }, { exact: 'prefix', hold: 800 });
            await s.at(0.62);
            await s.point({ text: 'Beriladi (qolgan)' }, { exact: 'prefix', hold: 1200 });
          },
        },
        {
          text: 'Yopilgan oy muzlatiladi va kalendarda yashil bo\'lib ko\'rinadi. Zarur bo\'lsa, oyni qayta ochish mumkin.',
          pause: 0.5,
          do: async (s) => {
            await s.at(0.2);
            await s.point({ text: 'Yopilgan oy kalendarda yashil' }, { exact: 'prefix', scroll: true, hold: 1500 });
            await s.at(0.85);
            await s.click({ text: 'Yopish', role: 'button' });
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Keyingi dars: hisobotlar, Excel va PDF',
      subtitle: 'Batafsil — cscrm.uz/yordam saytidagi «Maosh» maqolasida',
      links: ['cscrm.uz/yordam', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.2,
      beats: [
        { text: 'Keyingi darsda biznes hisobotlarini ko\'rish va yuklab olishni ko\'ramiz. Rahmat!' },
      ],
    },
  ],
};
