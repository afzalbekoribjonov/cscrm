import { BUSINESS, EMPLOYEES } from './demo.mjs';

/**
 * Ilovadagi takrorlanadigan amallar (veb-ilova, telefon ko'rinishi).
 *
 * Har bir amal `stage` ustida ishlaydi: videoda ham, demo ma'lumot
 * tayyorlashda ham bir xil. Video uchun `say` (ovoz bo'lagi) beriladi —
 * harakatlar ovozga moslab bajariladi; tayyorlashda esa tez o'tadi.
 */

const digits = (phone) => phone.replace(/\D/g, '').replace(/^998/, '');

export async function loginOwner(stage, { delay = 70 } = {}) {
  await stage.click('Boshqaruvchi');
  await stage.type({ label: 'Login' }, BUSINESS.login, { delay });
  await stage.type({ label: 'Parol' }, BUSINESS.password, { delay, verify: false });
  await stage.click('Kirish');
  await stage.box('Asosiy Asosiy', { timeout: 30_000 });
  await stage.wait(800);
}

export async function loginEmployee(stage, key, { delay = 70 } = {}) {
  const e = EMPLOYEES.find((x) => x.key === key);
  if (!e) throw new Error(`Xodim yo'q: ${key}`);
  await stage.click('Xodim');
  await stage.type({ label: 'Telefon raqami' }, digits(e.phone), { delay });
  await stage.type({ label: 'PIN-kod' }, e.pin, { delay, verify: false });
  await stage.click('Kirish');
  await stage.wait(2500);
}

/** Pastki menyudagi bo'lim (nishon bo'lsa ham topiladi). */
export async function openTab(stage, name) {
  // Pastki menyu — ekranning eng pastidagi shu nomli tugma (nishon soni bo'lishi mumkin).
  await stage.click({ text: name, role: 'button' }, { exact: 'prefix', index: -1 });
  await stage.wait(700);
}

/**
 * Yangi buyurtma: `items` — [{name, count}] (xizmat nomi to'liq).
 * `pickup` — true: "Olib kelish" (dastavchik olib keladi), false: "O'zi keldi".
 */
export async function createOrder(stage, { phone, name, address = '', pickup = true, items = [], delay = 60 }) {
  await openTab(stage, 'Yangi');
  await stage.click('Yangi buyurtma');
  // Forma ochilganini aniq belgi bilan kutamiz (ro'yxatda ham "Mijoz" sarlavhasi bor).
  await stage.box({ label: 'Telefon raqami' }, { timeout: 10_000 });
  await stage.wait(600);
  if (items.length) {
    await stage.click({ text: 'Qo‘shish', role: 'button' });
    await stage.box({ text: 'Xizmat qo‘shish' }, { exact: 'prefix' });
    for (const it of items) {
      for (let i = 0; i < (it.count ?? 1); i += 1) {
        await stage.click({ text: it.name, role: 'group' }, { exact: 'prefix', settle: 200 });
      }
    }
    await stage.click({ text: 'ta xizmatni qo‘shish' }, { exact: false });
    await stage.wait(500);
  }
  await stage.type({ label: 'Telefon raqami' }, digits(phone), { delay });
  // Doimiy mijozning ismi/manzili o'zi to'lishi mumkin — avval tozalanadi.
  await stage.type({ label: 'Ism familiya' }, name, { delay, clear: true });
  if (address) await stage.type({ label: 'Manzil (ixtiyoriy)' }, address, { delay, clear: true });
  if (!pickup) await stage.click({ text: 'O‘zi keldi', role: 'radio' });
  await stage.click({ text: 'Buyurtmani saqlash' }, { exact: 'prefix' });
  await stage.box({ text: 'Yangi buyurtmalar' }, { exact: 'prefix', timeout: 15_000 });
  await stage.wait(600);
}

// --- Buyurtma bosqichlari ---

/** Joriy ro'yxatdan buyurtmani ochadi (qator "№ Ism ..." bilan boshlanadi). */
export async function openOrder(stage, { id, name }) {
  await stage.scrollTop();
  // Qator turli ekranlarda turlicha belgilanadi (group yoki oddiy blok) — rolsiz qidiramiz.
  await stage.click({ text: `${id} ${name}` }, { exact: 'prefix', scroll: true });
  await stage.box({ text: 'Orqaga Orqaga' }, { timeout: 10_000 });
  await stage.wait(500);
}

export async function back(stage) {
  await stage.click('Orqaga Orqaga');
  await stage.wait(500);
}

/** Bo'lim ichidagi yuqori yorliq ("Olib kelish 2", "Tayyor" ...). */
export async function openSubTab(stage, name) {
  await stage.click({ text: name }, { exact: 'prefix', index: 0 });
  await stage.wait(500);
}

/** Dastavchik: mijozdan olib kelingan buyurtmani sexga topshiradi. */
export async function receivePickup(stage, order) {
  await openTab(stage, 'Yetgazma');
  await openSubTab(stage, 'Olib kelish');
  await openOrder(stage, order);
  await stage.click('Qabul qilindi');
  await stage.wait(900);
  await back(stage);
}

/**
 * Bitta xizmatni o'lchash. `m`: {w, l} (m²), {len} (metr), {kg}, {size: 'Kichik'|'Katta'}.
 * Ekrandagi birinchi o'lchanmagan xizmat o'lchanadi.
 */
export async function measureNext(stage, m) {
  await stage.click('O‘lchash', { index: 0, scroll: true });
  await stage.box('Saqlash', { timeout: 8000 });
  if (m.w !== undefined) {
    await stage.type({ label: 'Eni (m)' }, String(m.w));
    await stage.type({ label: "Bo'yi (m)" }, String(m.l));
  } else if (m.len !== undefined) {
    await stage.type({ label: 'Uzunligi (m)' }, String(m.len));
  } else if (m.kg !== undefined) {
    await stage.type({ label: "Og'irligi (kg)" }, String(m.kg));
  } else if (m.size) {
    await stage.click({ text: m.size }, { exact: 'prefix' });
  }
  await stage.click('Saqlash');
  await stage.wait(700);
}

/** Birinchi o'lchanmagan xizmat qaysi (nomi) — ekrandagi semantikadan. */
export async function nextUnmeasured(stage) {
  return stage.page.evaluate(() => {
    for (const el of document.querySelectorAll('flt-semantics[role="group"], flt-semantics')) {
      const label = (el.getAttribute('aria-label') ?? '').replace(/\s+/g, ' ');
      if (/O.lchanmagan/.test(label) && /№/.test(label)) return label.split('№')[0].trim();
    }
    return null;
  });
}

/** Yuvuvchi: buyurtmani o'lchaydi, yuvadi va qadoqlashga o'tkazadi. */
export async function washOrder(stage, order, { stopAt } = {}) {
  await openTab(stage, 'Yuvish');
  await openOrder(stage, order);
  // Har bir mahsulot uchun o'lchamlar navbati.
  const queue = new Map();
  for (const it of order.items) {
    for (const m of it.measures ?? []) {
      if (!queue.has(it.name)) queue.set(it.name, []);
      queue.get(it.name).push(m);
    }
  }
  const left = () => [...queue.values()].reduce((n, q) => n + q.length, 0);
  for (let guard = 0, misses = 0; guard < 30; guard += 1) {
    const name = await nextUnmeasured(stage);
    if (!name) {
      // Ro'yxat pastida qolgan bo'lishi mumkin.
      if (!left() || misses >= 4) break;
      misses += 1;
      await stage.scroll(300, { steps: 4 });
      continue;
    }
    const m = queue.get(name)?.shift();
    if (!m) break;
    await measureNext(stage, m);
  }
  if (stopAt === 'measured') return back(stage);
  // O'lchash paytida ro'yxat pastga surilgan bo'lishi mumkin — tugma tepada.
  await stage.scrollTop();
  // "Hammasini yuvish" faqat 2 va undan ko'p xizmat kutayotganda chiqadi;
  // bitta bo'lsa — xizmatning o'zidagi "Yuvish" tugmasi.
  if (await stage.box({ text: 'Hammasini yuvish' }, { exact: 'prefix', scroll: true, timeout: 800 }).catch(() => null)) {
    await stage.click({ text: 'Hammasini yuvish' }, { exact: 'prefix', scroll: true });
  } else {
    await stage.scrollTop();
    await stage.click({ text: 'Yuvish', role: 'button' }, { exact: true, index: 0, scroll: true });
  }
  await stage.wait(1200);
  if (stopAt === 'washing') return back(stage);
  for (let guard = 0; guard < 20; guard += 1) {
    if (!(await stage.exists('Qadoqlashga o‘tkazish'))) {
      // Ekran pastida qolgan bo'lishi mumkin.
      const more = await stage.box('Qadoqlashga o‘tkazish', { scroll: true, timeout: 800 }).catch(() => null);
      if (!more) break;
    }
    await stage.click('Qadoqlashga o‘tkazish', { index: 0, scroll: true });
    await stage.wait(900);
  }
  await back(stage);
}

/** Qadoqlovchi: buyurtmadagi hamma xizmatni "Qadoqlandi" qiladi. */
export async function packOrder(stage, order) {
  await openTab(stage, 'Qadoqlash');
  await openOrder(stage, order);
  for (let guard = 0; guard < 20; guard += 1) {
    const ok = await stage.box('Qadoqlandi', { scroll: true, timeout: 800 }).catch(() => null);
    if (!ok) break;
    await stage.click('Qadoqlandi', { index: 0, scroll: true });
    await stage.wait(900);
  }
  await back(stage);
}

/** Dastavchik: tayyor buyurtmani topshiradi va to'lovni kiritadi. */
export async function deliverOrder(stage, order, { method = 'Naqd pul', amount } = {}) {
  await openTab(stage, 'Yetgazma');
  await openSubTab(stage, 'Tayyor');
  await openOrder(stage, order);
  await stage.click('Topshirish');
  await stage.box('Topshirildi', { timeout: 8000 });
  if (method !== 'Naqd pul') await stage.click({ text: method, role: 'radio' });
  if (amount !== undefined) await stage.type({ label: 'Olingan summa' }, String(amount), { clear: true });
  await stage.click('Topshirildi');
  await stage.wait(1200);
  await back(stage);
}

/** Ilovani qayta ochadi (kirgan holat saqlanadi) — biror oynada qolib ketganda. */
export async function reopen(stage, url) {
  await stage.page.goto(url);
  await stage.flutterReady();
  await stage.wait(1500);
}
