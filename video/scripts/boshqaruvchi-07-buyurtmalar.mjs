// Boshqaruvchi seriyasi, 7-dars: buyurtmalar nazorati.
// Manba: yordam markazi «Buyurtma bosqichlari va holatlar», «Buyurtmani
// tahrirlash yoki o'chirish»; ilovadagi manager_home_screen.dart («Asosiy»:
// kassa, Savdo jarayoni, Ish jarayoni, xodimlar), qidiruv ekrani
// («№, telefon, ism, manzil yoki xizmat», holat filtrlari), buyurtma menyusi
// va orders_admin_screen.dart («Buyurtmalar tarixi», davr tanlash).
// Buyurtma namunadan olinadi: bugungi, tayyor (topshirilmagan).

import { allItems, findOrder, isToday, rowOf } from '../lib/demo-data.mjs';

let order;

export default {
  id: 'boshqaruvchi-07-buyurtmalar',
  title: 'Buyurtmalar nazorati',
  summary: "Bosh sahifadagi bugungi holat, bo'limlar, istalgan buyurtmani qidirish, buyurtma amallari va davr bo'yicha buyurtmalar tarixi.",
  layout: 'portrait',
  snapshot: 'demo',
  article: 'buyurtma-bosqichlari',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'Buyurtmalar nazorati',
      subtitle: 'Bugungi holat, qidiruv va buyurtmalar tarixi',
      padStart: 0.9,
      beats: [
        { text: 'Bu darsda biznes egasi buyurtmalarni qanday kuzatib borishini ko\'rib chiqamiz.' },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'android',
      stage: 'egasi',
      chip: 'Boshqaruvchi',
      setup: async (s, { flows }) => {
        order = await findOrder((o) => isToday(o) && o.status !== 'yetgazildi' && allItems(o, 'tayyor'), { label: 'tayyor buyurtma' });
        await flows.loginOwner(s);
        await s.box({ text: 'Savdo jarayoni' }, { exact: 'prefix', scroll: true, timeout: 20_000 });
        await s.scrollTop();
      },
      steps: ['«Asosiy» sahifa', 'Bo‘limlar', 'Qidiruv', 'Buyurtma amallari', 'Buyurtmalar tarixi'],
      beats: [
        {
          text: 'Ilova biznes egasida «Asosiy» sahifada ochiladi. Yuqorida — kassadagi pul.',
          step: 0,
          do: async (s) => {
            await s.at(0.55);
            await s.point({ text: 'Kassa' }, { exact: 'prefix', hold: 1400 });
          },
        },
        {
          text: '«Savdo jarayoni»da bugun qabul qilingan va olib kelingan xizmatlar: hajmi va summasi bilan.',
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Savdo jarayoni' }, { exact: 'prefix', scroll: true, hold: 2000 });
          },
        },
        {
          text: '«Ish jarayoni»da sexdagi holat: navbatda, yuvilgan, qadoqlangan, tayyor va topshirilgan buyurtmalar.',
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Ish jarayoni' }, { exact: 'prefix', scroll: true, hold: 900 });
            await s.at(0.6);
            await s.point({ text: 'To‘liq tayyor' }, { exact: 'prefix', scroll: true, hold: 900 });
          },
        },
        {
          text: 'Pastroqda har bir xodim bugun qancha ish qilgani va ishbayi ko\'rinadi.',
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Yuvuvchilar' }, { exact: 'prefix', scroll: true, hold: 1800 });
          },
        },
        {
          text: 'Pastdagi bo\'limlarda buyurtmalar bosqichlar bo\'yicha turadi. Siz hammasini ko\'rasiz: masalan, «Yetgazma»da olib kelinadigan va tayyor buyurtmalar.',
          step: 1,
          do: async (s, { flows }) => {
            await s.at(0.45);
            await flows.openTab(s, 'Yetgazma');
            await s.at(0.8);
            await s.point({ text: 'Tayyor' }, { exact: 'prefix', index: 0, hold: 900 });
          },
        },
        {
          text: 'Istalgan buyurtmani topish uchun yuqoridagi «Qidiruv»ni bosing. Raqami, telefoni, ismi, manzili yoki xizmati bo\'yicha qidiriladi.',
          step: 2,
          do: async (s) => {
            await s.at(0.2);
            await s.click({ text: 'Qidiruv', role: 'button' });
            await s.at(0.6);
            await s.type({ label: '№, telefon, ism, manzil yoki xizmat' }, order.customerName, { delay: 150, verify: false });
          },
        },
        {
          text: 'Holat bo\'yicha saralash ham bor: olib kelinadigan, sexdagi, tayyor va boshqalar.',
          do: async (s) => {
            await s.at(0.2);
            await s.point({ text: 'Hammasi · ' }, { exact: 'prefix', hold: 1500 });
          },
        },
        {
          text: 'Buyurtmani oching. Yuqoridagi menyuda barcha amallar bor: xodimlarga xabar, dastavchik biriktirish, ma\'lumotlarni tahrirlash.',
          step: 3,
          do: async (s, { flows }) => {
            await s.at(0.15);
            await flows.openOrder(s, rowOf(order));
            await s.at(0.45);
            await s.click({ text: 'Imkoniyatlar', role: 'button' });
            await s.at(0.7);
            await s.point({ text: 'Dastavchik biriktirish' }, { exact: 'prefix', hold: 900 });
            await s.point({ text: 'Ma’lumotlarni tahrirlash' }, { exact: 'prefix', hold: 900 });
          },
        },
        {
          text: 'Buyurtmani o\'chirib bo\'lgach, qaytarib bo\'lmaydi. Shuning uchun bu vakolatni faqat ishonchli xodimga bering.',
          do: async (s, { flows }) => {
            await s.at(0.15);
            await s.point({ text: 'Buyurtmani o‘chirish' }, { exact: 'prefix', hold: 1800 });
            await s.at(0.9);
            await flows.back(s);
          },
        },
        {
          text: 'Barcha buyurtmalar ro\'yxati — «Boshqaruv paneli»dagi «Buyurtmalar tarixi»da.',
          step: 4,
          do: async (s, { flows }) => {
            await s.at(0.05);
            await flows.back(s);
            await flows.back(s);
            await flows.openTab(s, 'Asosiy');
            await s.click({ text: 'Boshqaruv paneli', role: 'button' });
            await s.at(0.6);
            await s.click({ text: 'Buyurtmalar tarixi' }, { exact: 'prefix', scroll: true });
            await s.box({ text: 'Summasi' }, { timeout: 15_000 });
          },
        },
        {
          text: 'Sanani bosib, kun, hafta, oy yoki istalgan oraliqni tanlang. Masalan, oxirgi yetti kun.',
          do: async (s) => {
            await s.at(0.2);
            await s.click({ text: 'Bugun · ' }, { exact: 'prefix', index: -1 });
            await s.at(0.55);
            await s.click({ text: '7 kun', role: 'button' });
            await s.at(0.85);
            await s.click({ text: 'Tanlash', role: 'button' });
          },
        },
        {
          text: 'Tepada shu davrdagi buyurtmalar soni va summasi, jadvalda esa har birining holati, muddati, dastavchigi va narxi.',
          pause: 0.6,
          do: async (s) => {
            await s.at(0.15);
            await s.point({ text: 'Summasi' }, { hold: 1300 });
            await s.at(0.6);
            await s.point({ text: `${order.id} ${order.customerName}` }, { exact: 'prefix', scroll: true, hold: 1500 });
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Keyingi dars: kassa',
      subtitle: 'Batafsil — cscrm.uz/yordam saytidagi «Buyurtma bosqichlari» maqolasida',
      links: ['cscrm.uz/yordam', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.2,
      beats: [
        { text: 'Keyingi darsda kassa bilan ishlashni ko\'ramiz. Rahmat!' },
      ],
    },
  ],
};
