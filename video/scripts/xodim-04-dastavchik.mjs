// Xodim seriyasi, 4-dars: dastavchik — olib kelish va topshirish.
// Manba: yordam markazi «Buyurtma bosqichlari», «Topshirish, to'lov va
// qarz»; ilovadagi buyurtma oynasi (order_detail_screen.dart: pastki
// panel "GPS saqlash | Qabul qilindi" va "Yo'lga chiqish | Topshirish").
// Buyurtmalar namunadan holati bo'yicha olinadi (lib/demo-data.mjs).

import { allItems, findOrder, isToday, rowOf } from '../lib/demo-data.mjs';

let pickup; // mijozdan olib kelinadigan
let ready; // tayyor, topshiriladigan

export default {
  id: 'xodim-04-dastavchik',
  title: 'Dastavchik: olib kelish va topshirish',
  summary: "Mijozdan olib kelish, «Qabul qilindi», tayyor buyurtmani topshirish va to'lovni kiritish.",
  layout: 'portrait',
  snapshot: 'demo',
  article: 'topshirish-tolov-va-qarz',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'Dastavchik',
      subtitle: 'Mijozdan olib kelish, topshirish va to\'lov',
      padStart: 0.9,
      beats: [
        { text: 'Bu darsda dastavchik buyurtmani mijozdan qanday olib kelishi va tayyor bo\'lgach qanday topshirishini ko\'rib chiqamiz.' },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'android',
      stage: 'sardor',
      chip: 'Xodim: dastavchik',
      setup: async (s, { flows }) => {
        pickup = await findOrder((o) => isToday(o) && o.status === 'olib_kelish', { label: 'olib kelinadigan buyurtma' });
        ready = await findOrder((o) => isToday(o) && o.status !== 'yetgazildi' && allItems(o, 'tayyor'), { label: 'tayyor buyurtma' });
        await flows.loginEmployee(s, 'sardor');
      },
      steps: ['«Yetgazma» bo‘limi', 'Olib kelish', '«Qabul qilindi»', 'Tayyor buyurtma', '«Topshirish» va to‘lov'],
      beats: [
        {
          text: 'Dastavchik «Yetgazma» bo\'limida ishlaydi. Unda ikki yorliq bor: «Olib kelish» va «Tayyor».',
          step: 0,
          do: async (s, { flows }) => {
            await s.at(0.2);
            await flows.openTab(s, 'Yetgazma');
            await s.at(0.6);
            await s.point({ text: 'Olib kelish' }, { exact: 'prefix', index: 0, hold: 800 });
            await s.point({ text: 'Tayyor' }, { exact: 'prefix', index: 0, hold: 800 });
          },
        },
        {
          text: '«Olib kelish»da mijozdan olib kelinadigan buyurtmalar turadi. Buyurtmani oching.',
          step: 1,
          do: async (s, { flows }) => {
            await s.at(0.1);
            await flows.openSubTab(s, 'Olib kelish');
            await s.at(0.7);
            await flows.openOrder(s, rowOf(pickup));
          },
        },
        {
          text: 'Bu yerda mijozning ismi, manzili, telefoni va xizmatlari.',
          do: async (s) => {
            await s.at(0.2);
            await s.point({ text: `${pickup.id} ${pickup.customerName}` }, { exact: 'prefix', hold: 1600 });
          },
        },
        {
          // Namunada olib kelinadigan buyurtmalarga dastavchik biriktirilmagan.
          text: 'Buyurtmaga dastavchik biriktirilmagan bo\'lsa, «Men olaman»ni bosing — buyurtma sizga biriktiriladi.',
          do: async (s) => {
            await s.at(0.45);
            const take = await s.box({ text: 'Men olaman', role: 'button' }, { timeout: 1500 }).catch(() => null);
            if (take) await s.click({ text: 'Men olaman', role: 'button' });
            else await s.point({ text: 'Dastavchik', role: 'group' }, { exact: 'prefix', hold: 1200 });
          },
        },
        {
          text: 'Mijozga qo\'ng\'iroq qilish uchun yuqoridagi menyuni oching va «Qo\'ng\'iroq qilish»ni tanlang.',
          do: async (s, { flows }) => {
            await s.at(0.2);
            await s.click({ text: 'Imkoniyatlar', role: 'button' });
            await s.at(0.55);
            await s.point({ text: 'Qo‘ng‘iroq qilish' }, { exact: 'prefix', hold: 1300 });
            await s.at(0.9);
            await flows.back(s);
          },
        },
        {
          text: 'Mijoz manzilida «GPS saqlash»ni bossangiz, keyingi safar xaritada aniq nuqta chiqadi.',
          do: async (s) => {
            await s.at(0.25);
            await s.point({ text: 'GPS saqlash' }, { exact: 'prefix', hold: 1600 });
          },
        },
        {
          text: 'Gilamni sexga olib kelgach, «Qabul qilindi»ni bosing. Buyurtma «Yuvish» bo\'limiga o\'tadi.',
          step: 2,
          do: async (s, { flows }) => {
            await s.at(0.4);
            await s.click('Qabul qilindi');
            await s.at(0.85);
            await flows.back(s);
          },
        },
        {
          text: '«Tayyor»da esa qadoqlangan, mijozga yetkaziladigan buyurtmalar.',
          step: 3,
          do: async (s, { flows }) => {
            await s.at(0.1);
            await flows.openSubTab(s, 'Tayyor');
            await s.at(0.6);
            await flows.openOrder(s, rowOf(ready));
          },
        },
        {
          text: '«Yo\'lga chiqish» tugmasi xaritani ochadi va mijoz manziligacha yo\'lni ko\'rsatadi.',
          do: async (s) => {
            await s.at(0.25);
            await s.point({ text: 'Yo‘lga chiqish' }, { exact: 'prefix', hold: 1600 });
          },
        },
        {
          text: 'Mijozga topshirgach, «Topshirish» tugmasini bosing.',
          step: 4,
          do: async (s) => {
            await s.at(0.5);
            await s.click('Topshirish');
            await s.box('Topshirildi', { timeout: 8000 });
          },
        },
        {
          text: 'Oynada olinishi kerak bo\'lgan summa ko\'rinadi. Pul qanday to\'langanini tanlang — naqd yoki karta — va olingan summani tekshiring.',
          do: async (s) => {
            await s.at(0.1);
            // «Buyurtma narxi» va «Olinishi kerak» bitta kartada (semantik tugun).
            await s.point({ text: 'Olinishi kerak' }, { exact: false, hold: 1000 });
            await s.at(0.45);
            await s.point({ text: 'Naqd pul', role: 'radio' }, { hold: 700 });
            await s.point({ text: 'Karta', role: 'radio' }, { hold: 700 });
            await s.at(0.8);
            await s.point({ label: 'Olingan summa' }, { hold: 900 });
          },
        },
        {
          text: 'Mijoz to\'liq to\'lamasa, olgan summangizni yozasiz: qolgani mijoz qarzi bo\'lib yoziladi.',
          do: async (s) => {
            await s.at(0.3);
            await s.point({ label: 'Olingan summa' }, { hold: 1400 });
          },
        },
        {
          text: '«Topshirildi»ni bosing. Buyurtma yopiladi.',
          do: async (s) => {
            await s.at(0.3);
            await s.click('Topshirildi');
            await s.at(0.8);
          },
        },
        {
          text: 'Mijozdan olingan pul sizning qo\'lingizga yoziladi. Uni «Faoliyatim»da ko\'rasiz va kassaga topshirasiz.',
          pause: 0.5,
          do: async (s, { flows }) => {
            await s.at(0.05);
            await flows.back(s);
            await flows.openTab(s, 'Faoliyatim');
            await s.point({ text: 'Qo‘limdagi pul' }, { exact: 'prefix', scroll: true, hold: 1800 });
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Keyingi dars: mijoz qo\'ng\'iroq qilsa',
      subtitle: 'Batafsil — cscrm.uz/yordam saytidagi «Topshirish, to\'lov va qarz» maqolasida',
      links: ['cscrm.uz/yordam', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.2,
      beats: [
        { text: 'Keyingi darsda mijoz qo\'ng\'iroq qilganda buyurtmani tez topishni ko\'ramiz. Rahmat!' },
      ],
    },
  ],
};
