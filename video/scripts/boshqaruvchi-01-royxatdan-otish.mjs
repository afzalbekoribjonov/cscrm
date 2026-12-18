// Boshqaruvchi seriyasi, 1-dars: biznesni ro'yxatdan o'tkazish va birinchi kun.
// Manba: yordam markazi «Biznesni ro'yxatdan o'tkazish», «Birinchi kun:
// sozlash tartibi»; ilovadagi register_business_screen.dart (4 qadam:
// nom → telefon → login → parol, «Davom etish» / «Tayyor») va
// «Boshqaruv paneli» bandlari. Sinov muddati shared/plans.json da — 1 kun.
//
// Ro'yxatdan o'tish mahalliy backend (/api/v1/auth/register) orqali
// emulyatorda yangi biznes ochadi. Snapshot RTDB'ni to'liq tiklaydi, Auth
// emulyatoridagi foydalanuvchi esa qoladi — shuning uchun har yozib olishdan
// oldin test logini o'chiriladi (aks holda «login band»).

import { PROJECT_ID } from '../lib/config.mjs';

const LOGIN = 'tozagilam';
const EMAIL = `${LOGIN}@cscrm.local`;

/** Auth emulyatoridan test foydalanuvchisini o'chiradi (faqat emulyator). */
async function forgetTestLogin() {
  const base = `http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/${PROJECT_ID}`;
  const headers = { 'content-type': 'application/json', authorization: 'Bearer owner' };
  const found = await fetch(`${base}/accounts:lookup`, { method: 'POST', headers, body: JSON.stringify({ email: [EMAIL] }) }).then((r) => r.json());
  for (const user of found.users ?? []) {
    await fetch(`${base}/accounts:delete`, { method: 'POST', headers, body: JSON.stringify({ localId: user.localId }) });
  }
}

export default {
  id: 'boshqaruvchi-01-royxatdan-otish',
  title: 'Ro\'yxatdan o\'tish va birinchi kun',
  summary: "Biznesni ro'yxatdan o'tkazish: nom, telefon, login va parol. Bepul sinov va birinchi kun sozlash tartibi.",
  layout: 'portrait',
  snapshot: 'demo',
  article: 'biznesni-royxatdan-otkazish',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'Ro\'yxatdan o\'tish',
      subtitle: 'Hisob ochish va birinchi kun sozlash tartibi',
      padStart: 0.9,
      beats: [
        { text: 'Bu darsda biznesingizni CSCRM tizimida ro\'yxatdan o\'tkazishni va birinchi kun nimalarni sozlash kerakligini ko\'rib chiqamiz.' },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'android',
      stage: 'yangi-biznes',
      chip: 'Yangi biznes',
      setup: async (s) => {
        await forgetTestLogin();
        await s.box({ text: 'Biznesni ro‘yxatdan o‘tkazish' }, { exact: 'prefix', scroll: true, timeout: 20_000 });
        await s.scrollTop();
      },
      steps: ['«Biznesni ro‘yxatdan o‘tkazish»', 'Biznes nomi', 'Telefon raqam', 'Login', 'Parol va «Tayyor»', 'Birinchi kun'],
      beats: [
        {
          text: 'Ilovani oching. Kirish oynasining pastidagi «Biznesni ro\'yxatdan o\'tkazish» tugmasini bosing.',
          step: 0,
          do: async (s) => {
            await s.at(0.6);
            await s.click({ text: 'Biznesni ro‘yxatdan o‘tkazish' }, { exact: 'prefix', scroll: true });
            await s.box({ label: 'Biznes nomini kiriting' }, { timeout: 10_000 });
          },
        },
        {
          text: 'Biznesingiz nomini yozing — ilovada sizga va xodimlaringizga shu nom ko\'rinadi. So\'ng «Davom etish»ni bosing.',
          step: 1,
          do: async (s) => {
            await s.at(0.15);
            await s.type({ label: 'Biznes nomini kiriting' }, 'Toza Gilam', { delay: 150 });
            await s.at(0.8);
            await s.click({ text: 'Davom etish', role: 'button' });
          },
        },
        {
          text: 'Telefon raqamingizni kiriting.',
          step: 2,
          do: async (s) => {
            await s.at(0.1);
            await s.type({ label: '+998 90 123 45 67' }, '901112233', { delay: 130 });
            await s.click({ text: 'Davom etish', role: 'button' });
          },
        },
        {
          text: 'Login o\'ylab toping — lotin harflari va raqamlardan. Tizimga shu login bilan kirasiz.',
          step: 3,
          do: async (s) => {
            await s.at(0.35);
            await s.type({ label: 'Lotin harflari va raqamlar' }, LOGIN, { delay: 150 });
            await s.at(0.85);
            await s.click({ text: 'Davom etish', role: 'button' });
          },
        },
        {
          text: 'Parol yarating — kamida olti belgi — va «Tayyor»ni bosing.',
          step: 4,
          do: async (s) => {
            await s.at(0.25);
            await s.type({ label: '••••••' }, 'Gilam2026', { delay: 140, verify: false });
            await s.at(0.85);
            await s.click({ text: 'Tayyor', role: 'button' });
            await s.box({ text: 'Asosiy Toza Gilam', role: 'heading' }, { exact: 'prefix', timeout: 30_000 });
          },
        },
        {
          text: 'Hisob ochildi! Ro\'yxatdan o\'tishingiz bilan bir kunlik bepul sinov boshlanadi: barcha imkoniyatlar ochiq.',
          do: async (s) => {
            await s.at(0.4);
            await s.point({ text: 'Obuna muddati tugashiga' }, { exact: 'prefix', hold: 1600 });
          },
        },
        {
          text: 'Login va parolni xavfsiz joyda saqlang: ular ilovaga ham, kompyuterdagi kabinetga ham kirish uchun kerak.',
          do: async (s) => {
            await s.at(0.3);
            await s.point({ text: 'Asosiy Toza Gilam', role: 'heading' }, { exact: 'prefix', hold: 1500 });
          },
        },
        {
          text: 'Endi biznesni sozlaymiz. Barcha sozlamalar «Boshqaruv paneli»da — yuqori o\'ng burchakdagi tugma.',
          step: 5,
          do: async (s) => {
            await s.at(0.55);
            await s.click({ text: 'Boshqaruv paneli', role: 'button' });
            await s.box({ text: 'Moliya', role: 'group' }, { timeout: 10_000 });
          },
        },
        {
          text: 'Tartib bunday: avval xizmatlar va narxlar, keyin ishxona qoidalari.',
          do: async (s) => {
            await s.at(0.1);
            await s.point({ text: 'Xizmatlar va narxlar' }, { exact: 'prefix', scroll: true, hold: 1100 });
            await s.at(0.55);
            await s.point({ text: 'Ishxonam qoidalari' }, { exact: 'prefix', scroll: true, hold: 1100 });
          },
        },
        {
          text: 'So\'ng xodimlarni qo\'shasiz va maosh sozlamasini belgilaysiz. Har biri uchun alohida dars bor.',
          do: async (s) => {
            await s.at(0.05);
            await s.point({ text: 'Xodimlar' }, { exact: 'prefix', scroll: true, hold: 1100 });
            await s.at(0.45);
            await s.point({ text: 'Maosh sozlamasi' }, { exact: 'prefix', scroll: true, hold: 1100 });
          },
        },
        {
          text: 'Shundan keyin «Yangi» bo\'limida birinchi buyurtmani yarating va uni jamoa bilan bosqichma-bosqich o\'tkazing.',
          pause: 0.6,
          do: async (s, { flows }) => {
            await s.at(0.15);
            await flows.back(s);
            await s.at(0.4);
            await s.point({ text: 'Yangi', role: 'button' }, { exact: 'prefix', hold: 1600 });
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Keyingi dars: xizmatlar va narxlar',
      subtitle: 'Batafsil — cscrm.uz/yordam saytidagi «Birinchi kun: sozlash tartibi» maqolasida',
      links: ['cscrm.uz/yordam', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.2,
      beats: [
        { text: 'Keyingi darsda xizmatlar va narxlarni kiritishni ko\'ramiz. Rahmat!' },
      ],
    },
  ],
};
