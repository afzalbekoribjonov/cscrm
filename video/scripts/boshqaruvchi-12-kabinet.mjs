// Boshqaruvchi seriyasi, 12-dars: kabinet — biznesni kompyuterdan boshqarish.
// Manba: yordam markazi «Kabinet: biznesni kompyuterdan boshqarish»,
// «Kabinetda buyurtmalar»; admin/src/pages/cabinet (Biznes boshqaruvi,
// Buyurtmalar: qidiruv, «№ N — amallar» → «Kartani ochish», Kassa,
// Xodimlar, Maosh). «Obuna va to'lov» sahifasi OCHILMAYDI (to'lov
// rekvizitlari) — faqat menyudagi havolasi ko'rsatiladi.

import { BUSINESS } from '../lib/demo.mjs';
import { allItems, findOrder, isToday } from '../lib/demo-data.mjs';

let order;

/** Repetitsiyada ham odamdek yozish: kabinet qidiruvi juda tez yozilganda harf yo'qotadi. */
async function typeLikeHuman(s, target, text) {
  const fast = s.fast;
  s.fast = false;
  try {
    await s.type(target, text, { delay: 150, verify: false });
  } finally {
    s.fast = fast;
  }
}

export default {
  id: 'boshqaruvchi-12-kabinet',
  title: 'Kabinet: kompyuterdan boshqarish',
  summary: "cscrm.uz/kabinet: ko'rsatkichlar va tafsilotlar, buyurtmalarni qidirish va buyurtma kartasi, kassa, xodimlar va maosh.",
  layout: 'landscape',
  snapshot: 'demo',
  article: 'kabinet',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'Kabinet',
      subtitle: 'Biznesni kompyuterdan boshqarish',
      padStart: 0.9,
      beats: [
        { text: 'Bu darsda biznes egasi uchun kompyuterdagi kabinetni ko\'rib chiqamiz.' },
      ],
    },
    {
      type: 'capture',
      device: 'desktop',
      stage: 'kabinet',
      url: 'cscrm.uz/kabinet',
      chip: 'Kompyuter · Kabinet',
      zoom: 1.5,
      setup: async () => {
        order = await findOrder((o) => isToday(o) && o.status !== 'yetgazildi' && allItems(o, 'tayyor'), { label: 'tayyor buyurtma' });
      },
      beats: [
        {
          text: 'Kompyuter brauzerida cscrm.uz/kabinet manzilini oching va ilovadagi login hamda parol bilan kiring.',
          say: 'Kompyuter brauzerida Si-es-si-er-em nuqta uz, kabinet manzilini oching va ilovadagi login hamda parol bilan kiring.',
          do: async (s) => {
            await s.at(0.5);
            await s.type({ css: 'input[type=text],input:not([type])' }, BUSINESS.login, { delay: 110 });
            await s.type({ css: 'input[type=password]' }, BUSINESS.password, { delay: 90, verify: false });
            await s.click({ text: 'Kirish', role: 'button' });
            await s.box({ text: 'Biznes boshqaruvi', role: 'heading' }, { timeout: 20_000 });
          },
        },
        {
          text: '«Biznes boshqaruvi» — tanlangan davr bo\'yicha asosiy ko\'rsatkichlar: sof tushum, tushum, chiqim, ishbayi va qarzlar.',
          do: async (s) => {
            await s.at(0.3);
            await s.point({ text: 'Sof tushum', role: 'heading' }, { exact: 'prefix', hold: 900 });
            await s.at(0.75);
            await s.point({ text: 'Qarzdorlik (hozir) — tafsilot', role: 'button' }, { hold: 800 });
          },
        },
        {
          text: 'Har bir kartani bossangiz, tafsiloti ochiladi: masalan, tushumning naqd va karta bo\'yicha taqsimoti.',
          do: async (s) => {
            await s.at(0.3);
            await s.click({ text: 'Tushum — tafsilot', role: 'button' });
            await s.box({ text: 'Tushumlar', role: 'heading' }, { timeout: 10_000 });
            await s.at(0.9);
            await s.click({ text: 'Yopish', role: 'button' });
          },
        },
        {
          text: 'Davrni tepadagi tugmalar bilan tanlaysiz: bugun, kecha, yetti kun yoki butun oy. Pastda — kunlik dinamika.',
          do: async (s) => {
            await s.at(0.35);
            await s.click({ text: 'Shu oy', role: 'button' });
            await s.at(0.7);
            s.camera(1);
            await s.scroll(520);
          },
        },
        {
          text: '«Buyurtmalar»da ishdagi buyurtmalar, istalgan davr va qarzdorlar. Qidiruvga buyurtma raqami, telefon yoki mijoz ismini yozing.',
          do: async (s) => {
            await s.scroll(-520);
            await s.at(0.15);
            await s.click({ text: 'Buyurtmalar', role: 'link' });
            await s.box({ label: 'Buyurtma qidirish: raqam, telefon yoki ism' }, { timeout: 15_000 });
            await s.at(0.7);
            await typeLikeHuman(s, { label: 'Buyurtma qidirish: raqam, telefon yoki ism' }, order.customerName);
          },
        },
        {
          text: 'Buyurtma kartasida mijoz, sanalar, xizmatlar, to\'lov va butun tarix — kim, qachon, nima qilgani.',
          do: async (s) => {
            await s.at(0.15);
            await s.click({ text: `№ ${order.id} — amallar`, role: 'button' });
            await s.click({ text: 'Kartani ochish', role: 'menuitem' });
            await s.box({ text: `№ ${order.id} · ${order.customerName}`, role: 'heading' }, { timeout: 10_000 });
            await s.at(0.55);
            await s.point({ text: 'Tarix', role: 'heading' }, { exact: 'prefix', scroll: true, hold: 1400 });
          },
        },
        {
          text: '«Kassa»da qoldiq, xodimlar qo\'lidagi pul, jurnal va chiqimlar. Pulni kassaga shu yerdan ham qabul qilish mumkin.',
          do: async (s) => {
            await s.at(0.05);
            await s.click({ text: 'Yopish', role: 'button' });
            await s.click({ text: 'Kassa', role: 'link' });
            await s.box({ text: 'Xodimlar qo\'lidagi pul', role: 'heading' }, { timeout: 15_000 });
            await s.at(0.6);
            await s.point({ text: 'Xodimlar qo\'lidagi pul', role: 'heading' }, { hold: 800 });
            await s.point({ text: 'Qabul qilish', role: 'button' }, { index: 0, hold: 900 });
          },
        },
        {
          text: '«Xodimlar»da kim qancha ishlagani, yangi xodim qo\'shish, PIN-kod va vakolatlar.',
          do: async (s) => {
            await s.at(0.1);
            await s.click({ text: 'Xodimlar', role: 'link' });
            await s.box({ text: 'Kim qancha ishladi', role: 'heading' }, { timeout: 15_000 });
            await s.at(0.6);
            await s.point({ text: 'Kim qancha ishladi', role: 'heading' }, { hold: 800 });
            await s.point({ text: 'Xodim qo\'shish', role: 'button' }, { hold: 800 });
          },
        },
        {
          text: '«Maosh»da oy hisobi, bo\'limlar bo\'yicha maosh, avans, bonus va jarimalar hamda oyni yopish.',
          do: async (s) => {
            await s.at(0.1);
            await s.click({ text: 'Maosh', role: 'link' });
            await s.box({ text: 'Oy hisobi', role: 'heading' }, { timeout: 15_000 });
            await s.at(0.6);
            await s.point({ text: 'Bo\'limlar bo\'yicha', role: 'heading' }, { hold: 1200 });
          },
        },
        {
          text: 'Obuna holati va to\'lovlar — «Obuna va to\'lov» bo\'limida. Kabinet faqat biznes egasi uchun: xodimlar ilovadan foydalanadi.',
          pause: 0.7,
          do: async (s) => {
            await s.at(0.2);
            await s.point({ text: 'Obuna va to\'lov', role: 'link' }, { hold: 1500 });
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Keyingi dars: sozlamalar va obuna',
      subtitle: 'Batafsil — cscrm.uz/yordam saytidagi «Kabinet» maqolasida',
      links: ['cscrm.uz/yordam', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.2,
      beats: [
        { text: 'Keyingi darsda ilova sozlamalari va obunani ko\'ramiz. Rahmat!' },
      ],
    },
  ],
};
