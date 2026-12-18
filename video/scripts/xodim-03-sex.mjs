// Xodim seriyasi, 3-dars: sexdagi ish — o'lchash, yuvish va qadoqlash.
// Manba: yordam markazi «O'lchash va narx» (olchash-va-narx), «Buyurtma
// bosqichlari», «Qayta yuvish»; ilovadagi buyurtma oynasi va o'lchash
// oynasi ("Eni (m)", "Bo'yi (m)", "Narxi", "Saqlash").
// Buyurtma namunadan olinadi: bugun sexga qabul qilingan, hali o'lchanmagan.

import { allItems, findOrder, isToday, rowOf } from '../lib/demo-data.mjs';

let order;

/**
 * Ko'rinib turgan shu tugmalarning hammasini birma-bir bosadi. Ekranda
 * qolmasa — bir marta pastga surib tekshiradi; u yerda ham yo'q (yoki
 * ro'yxat oxiri) — tamom. Ilgari har gal butun sahifani aylantirib
 * qidirish oxirgi tekshiruvda ~40 s qotgan kadr berardi.
 */
async function pressAll(s, target) {
  for (let guard = 0; guard < 12; guard += 1) {
    let visible = await s.exists(target, { timeout: 1000 });
    if (!visible && (await s.scrollMoves(300))) visible = await s.exists(target, { timeout: 600 });
    if (!visible) break;
    await s.click(target, { index: 0, scroll: true });
    await s.wait(700);
  }
}

/** Xizmat turiga qarab namunaviy o'lcham (gilamlar navbat bilan turlicha). */
const sizes = [{ w: '2', l: '3' }, { w: '1.5', l: '2' }, { w: '3', l: '4' }, { w: '2.5', l: '3.5' }];
let sizeIndex = 0;
function measureFor(name) {
  if (/adyol/i.test(name)) return { size: 'Katta' };
  if (/parda/i.test(name)) return { len: '3.5' };
  if (/kiyim/i.test(name)) return { kg: '4' };
  return sizes[sizeIndex++ % sizes.length];
}

export default {
  id: 'xodim-03-sex',
  title: 'O\'lchash, yuvish va qadoqlash',
  summary: "Yuvuvchi va qadoqlovchi: o'lchash, yuvish, qadoqlashga o'tkazish va «Qadoqlandi».",
  layout: 'portrait',
  snapshot: 'demo',
  article: 'olchash-va-narx',
  posterAt: 1.6,
  scenes: [
    {
      type: 'card',
      card: 'intro',
      title: 'Sexdagi ish',
      subtitle: 'O\'lchash, yuvish va qadoqlash',
      padStart: 0.9,
      beats: [
        { text: 'Bu darsda sexdagi xodimlar — yuvuvchi va qadoqlovchi — ilovada qanday ishlashini ko\'rib chiqamiz.' },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'android',
      stage: 'jasur',
      chip: 'Xodim: yuvuvchi',
      setup: async (s, { flows }) => {
        order = await findOrder((o) => isToday(o) && o.status !== 'olib_kelish' && allItems(o, 'navbatda'), { label: 'o\'lchanmagan buyurtma' });
        sizeIndex = 0;
        await flows.loginEmployee(s, 'jasur');
      },
      steps: ['«Yuvish» bo‘limi', 'O‘lchash', 'Yuvish', 'Qadoqlashga o‘tkazish'],
      beats: [
        {
          text: 'Yuvuvchi «Yuvish» bo\'limida ishlaydi. Sexga qabul qilingan buyurtmalar shu yerda navbatda turadi.',
          step: 0,
          do: async (s, { flows }) => {
            await s.at(0.15);
            await flows.openTab(s, 'Yuvish');
            await s.at(0.6);
            await s.point({ text: `${order.id} ${order.customerName}` }, { exact: 'prefix', scroll: true, hold: 1200 });
          },
        },
        {
          text: 'Buyurtmani oching. Har bir xizmat avval o\'lchanadi: «O\'lchash» tugmasini bosing.',
          step: 1,
          do: async (s, { flows }) => {
            await s.at(0.1);
            await flows.openOrder(s, rowOf(order));
            await s.at(0.7);
            await s.click('O‘lchash', { index: 0, scroll: true });
            await s.box('Saqlash', { timeout: 8000 });
          },
        },
        {
          text: 'Gilam uchun eni va bo\'yini metrda kiriting. Narx o\'zi hisoblanadi.',
          do: async (s, { flows }) => {
            const name = await flows.nextUnmeasured(s);
            const m = measureFor(name ?? 'Gilam');
            await s.at(0.1);
            if (m.w !== undefined) {
              await s.type({ label: 'Eni (m)' }, m.w, { delay: 160 });
              await s.type({ label: "Bo'yi (m)" }, m.l, { delay: 160 });
            } else if (m.len !== undefined) {
              await s.type({ label: 'Uzunligi (m)' }, m.len, { delay: 160 });
            } else if (m.kg !== undefined) {
              await s.type({ label: "Og'irligi (kg)" }, m.kg, { delay: 160 });
            } else {
              await s.click({ text: m.size }, { exact: 'prefix' });
            }
            await s.at(0.7);
            await s.point({ text: 'Narxi' }, { exact: 'prefix', hold: 1000 });
          },
        },
        {
          text: '«Saqlash»ni bosing.',
          do: async (s) => {
            await s.at(0.3);
            await s.click('Saqlash');
          },
        },
        {
          text: 'Qolgan xizmatlar ham shunday o\'lchanadi: adyol — kichik yoki katta, parda — uzunligi, kiyim — og\'irligi bo\'yicha.',
          do: async (s, { flows }) => {
            await s.at(0.05);
            for (let guard = 0, misses = 0; guard < 12; guard += 1) {
              const name = await flows.nextUnmeasured(s);
              if (!name) {
                // Pastroqda bo'lishi mumkin; ro'yxat oxiri bo'lsa — tamom.
                if (misses >= 3 || !(await s.scrollMoves(300))) break;
                misses += 1;
                continue;
              }
              await flows.measureNext(s, measureFor(name));
            }
          },
        },
        {
          text: 'Hamma xizmat o\'lchangach, «Hammasini yuvish» tugmasini bosing. Xizmat bitta bo\'lsa — uning o\'zidagi «Yuvish» tugmasi.',
          step: 2,
          do: async (s) => {
            await s.at(0.2);
            await s.scrollTop();
            const many = await s.box({ text: 'Hammasini yuvish' }, { exact: 'prefix', scroll: true, timeout: 1200 }).catch(() => null);
            await s.at(0.45);
            if (many) await s.click({ text: 'Hammasini yuvish' }, { exact: 'prefix', scroll: true });
            else await s.click({ text: 'Yuvish', role: 'button' }, { exact: true, index: 0, scroll: true });
          },
        },
        {
          text: 'Yuvib bo\'lingach, «Qadoqlashga o\'tkazish»ni bosing — xizmat qadoqlovchiga o\'tadi.',
          step: 3,
          do: async (s) => {
            await s.at(0.35);
            await pressAll(s, 'Qadoqlashga o‘tkazish');
          },
        },
        {
          text: 'Barcha xizmat o\'tkazilgach, buyurtma «Qadoqlash» bo\'limiga tushadi.',
          pause: 0.4,
          do: async (s, { flows }) => {
            await s.at(0.4);
            await flows.back(s);
          },
        },
      ],
    },
    {
      type: 'capture',
      device: 'phone',
      skin: 'android',
      stage: 'malika',
      chip: 'Xodim: qadoqlovchi',
      setup: async (s, { flows }) => {
        await flows.loginEmployee(s, 'malika');
      },
      steps: ['«Qadoqlash» bo‘limi', 'Qayta yuvish', '«Qadoqlandi»'],
      beats: [
        {
          text: 'Qadoqlovchi «Qadoqlash» bo\'limida yuvilgan xizmatlarni ko\'radi. Buyurtmani oching.',
          step: 0,
          do: async (s, { flows }) => {
            await s.at(0.1);
            await flows.openTab(s, 'Qadoqlash');
            await s.at(0.65);
            await flows.openOrder(s, rowOf(order));
          },
        },
        {
          text: 'Har bir xizmatda ikki tugma bor. Xizmat yaxshi yuvilmagan bo\'lsa, «Qayta yuvish»ni bosasiz: sabab yoziladi va xizmat yana yuvuvchiga qaytadi.',
          step: 1,
          do: async (s) => {
            await s.at(0.3);
            await s.point({ text: 'Qayta yuvish', role: 'button' }, { index: 0, scroll: true, hold: 2200 });
          },
        },
        {
          text: 'Xizmat qadoqlangach, «Qadoqlandi»ni bosing.',
          step: 2,
          do: async (s) => {
            await s.at(0.3);
            await pressAll(s, { text: 'Qadoqlandi', role: 'button' });
          },
        },
        {
          // Hammasi qadoqlangach xizmatlar «Boshqa bo'limlarda · tayyor» ostiga o'tadi.
          text: 'Hammasi qadoqlangach, buyurtma tayyor bo\'ladi va dastavchikning «Yetgazma» bo\'limiga o\'tadi.',
          pause: 0.5,
          do: async (s) => {
            await s.at(0.3);
            await s.scrollTop();
            await s.point({ text: 'Tayyor', role: 'heading' }, { hold: 900 });
            await s.point({ text: 'Boshqa bo‘limlarda' }, { exact: 'prefix', scroll: true, hold: 1400 });
          },
        },
      ],
    },
    {
      type: 'card',
      card: 'outro',
      title: 'Keyingi dars: dastavchik',
      subtitle: 'Batafsil — cscrm.uz/yordam saytidagi «O\'lchash va narx» maqolasida',
      links: ['cscrm.uz/yordam', 'Telegram: @cscrm_uz'],
      fadeOut: true,
      padEnd: 1.2,
      beats: [
        { text: 'Keyingi darsda dastavchik buyurtmani qanday olib kelishi va topshirishini ko\'ramiz. Rahmat!' },
      ],
    },
  ],
};
