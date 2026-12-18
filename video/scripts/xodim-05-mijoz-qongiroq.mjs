// Xodim seriyasi, 5-dars: mijoz qo'ng'iroq qilsa — buyurtmani topish va
// mas'ul xodimga xabar yuborish.
// Manba: yordam markazi «Mijoz qo'ng'iroq qilsa» (mijoz-qongiroq-qilsa);
// ilovadagi today_orders_screen.dart (qidiruv, "Xodimlarga xabar") va
// call_alert_sheet.dart ("Mijoz qo'ng'iroq qildi", "Xabar yuborish").
// Buyurtma namunadan: bugungi, hozir yuvilayotgan (xabar Jasurga boradi).

import { allItems, findOrder, isToday } from '../lib/demo-data.mjs';

let order;
let last4;

export default {
  id: 'xodim-05-mijoz-qongiroq',
  title: 'Mijoz qo\'ng\'iroq qilsa',
  summary: 'Buyurtmani telefon raqami yoki ism bo\'yicha bir zumda topish va mas\'ul xodimga «Mijoz qo\'ng\'iroq qildi» xabarini yuborish.',
  layout: 'portrait',
  snapshot: 'demo',
  article: 'mijoz-qongiroq-qilsa',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'Mijoz qo\'ng\'iroq qilsa',
      subtitle: 'Buyurtmani topish va xodimga xabar yuborish',
      padStart: 0.9,
      beats: [
        { text: 'Mijoz qo\'ng\'iroq qilib, buyurtmasi haqida so\'rasa, uni bir zumda topish mumkin. Bu darsda shuni ko\'rib chiqamiz.' },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'android',
      stage: 'dilnoza',
      chip: 'Xodim: qabul qiluvchi',
      setup: async (s, { flows }) => {
        order = await findOrder((o) => isToday(o) && allItems(o, 'yuvilmoqda'), { label: 'yuvilayotgan buyurtma' });
        last4 = String(order.customerPhone ?? '').replace(/\D/g, '').slice(-4);
        await flows.loginEmployee(s, 'dilnoza');
        await flows.openTab(s, 'Yangi');
      },
      steps: ['Qidiruv', 'Buyurtma topildi', '«Xodimlarga xabar»', 'Sabab va qabul qiluvchilar', '«Xabar yuborish»'],
      beats: [
        {
          text: '«Yangi» bo\'limidagi qidiruvga mijoz telefon raqamining oxirgi raqamlarini yoki ismini yozing.',
          step: 0,
          do: async (s) => {
            await s.at(0.45);
            await s.type({ label: 'Mijoz telefoni, ismi yoki № — tez qidirish' }, last4, { exact: 'prefix', delay: 220, verify: false });
          },
        },
        {
          text: 'Buyurtma darhol chiqadi: u hozir qaysi bosqichda ekani va muddati ko\'rinib turadi.',
          step: 1,
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: order.customerName }, { exact: false, scroll: true, hold: 2200 });
          },
        },
        {
          text: 'Mijoz biror narsa so\'rasa yoki iltimos qilsa, «Xodimlarga xabar» tugmasini bosing.',
          step: 2,
          do: async (s) => {
            await s.at(0.55);
            await s.click({ text: 'Xodimlarga xabar', role: 'button' }, { scroll: true });
            await s.box({ text: 'Mijoz qo‘ng‘iroq qildi' }, { exact: 'prefix', timeout: 10_000 });
          },
        },
        {
          text: 'Tayyor sabablardan birini tanlang — masalan, «Buyurtma qachon tayyor bo\'ladi?» — yoki mijoz nima deganini izohga yozing.',
          step: 3,
          do: async (s) => {
            await s.at(0.35);
            await s.click({ text: 'Buyurtma qachon tayyor bo‘ladi?' }, { exact: 'prefix' });
          },
        },
        {
          text: 'Qabul qiluvchilar oldindan belgilangan: buyurtma hozir turgan bosqichning xodimlari. Kerak bo\'lsa, boshqasini ham qo\'shasiz.',
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Kimga' }, { exact: 'prefix', scroll: true, hold: 900 });
            await s.at(0.5);
            await s.point({ text: 'Jasur', role: 'checkbox' }, { exact: false, scroll: true, hold: 1300 });
          },
        },
        {
          text: '«Xabar yuborish»ni bosing.',
          step: 4,
          do: async (s) => {
            await s.at(0.3);
            await s.click({ text: 'Xabar yuborish', role: 'button' }, { scroll: true });
          },
        },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'android',
      stage: 'jasur',
      chip: 'Xodim: yuvuvchi',
      setup: async (s, { flows }) => {
        await flows.loginEmployee(s, 'jasur');
      },
      beats: [
        {
          text: 'Xabar xodim ilovasining tepasida qizil banner bo\'lib chiqadi: qaysi buyurtma va mijoz nima so\'ragani.',
          do: async (s) => {
            await s.at(0.3);
            await s.point({ text: 'qo‘ng‘iroq qildi' }, { exact: false, hold: 2400 });
          },
        },
        {
          text: 'Xodim «Ko\'rdim»ni bosgach, banner yopiladi. Bu xabar faqat ilova ichida ko\'rinadi — telefon bildirishnomasi bilan kelmaydi.',
          pause: 0.5,
          do: async (s) => {
            await s.at(0.25);
            await s.click({ text: 'Ko‘rdim', role: 'button' });
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Keyingi dars: Faoliyatim',
      subtitle: 'Batafsil — cscrm.uz/yordam saytidagi «Mijoz qo\'ng\'iroq qilsa» maqolasida',
      links: ['cscrm.uz/yordam', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.2,
      beats: [
        { text: 'Keyingi darsda xodim o\'z ishini va ish haqini qayerda ko\'rishini ko\'ramiz. Rahmat!' },
      ],
    },
  ],
};
