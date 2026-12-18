// "Namuna Gilam" demo biznesini emulyatorda noldan yaratadi.
//   node tools/seed.mjs            — bazani tozalaydi va asosiy holatni yaratadi (snapshot "base")
import { BUSINESS, EMPLOYEES, PRODUCTS } from '../lib/demo.mjs';
import {
  api,
  idTokenWithPassword,
  resetAll,
  rtdb,
  saveSnapshot,
  SERVER_TIME,
  superAdminToken,
  writeState,
} from '../lib/studio.mjs';

const DAY = 24 * 60 * 60 * 1000;

await resetAll();
console.log('emulyator tozalandi');

const reg = await api('/auth/register', {
  method: 'POST',
  body: { businessName: BUSINESS.name, login: BUSINESS.login, password: BUSINESS.password, phone: BUSINESS.phone },
});
const tenantId = reg.tenantId;
console.log('biznes:', tenantId);

// Obuna: 1 yillik (yozib olish davomida sinov muddati tugab qolmasin).
const superToken = await superAdminToken();
await api(`/admin/tenants/${tenantId}/license`, {
  method: 'PUT',
  token: superToken,
  body: { planId: 'y1', expiresAt: Date.now() + 365 * DAY, reason: 'Video darslar uchun namunaviy biznes' },
});
console.log('obuna: 1 yillik');

const owner = await idTokenWithPassword(`${BUSINESS.login}@cscrm.local`, BUSINESS.password);

// Xizmatlar — egasi nomidan (bazaning qoidalari tekshiradi).
for (const p of PRODUCTS) {
  await rtdb(`tenants/${tenantId}/products`, {
    method: 'POST',
    token: owner,
    body: {
      name: p.name,
      method: p.method,
      price: p.price ?? 0,
      priceSmall: p.priceSmall ?? 0,
      priceLarge: p.priceLarge ?? 0,
      createdAt: SERVER_TIME,
    },
  });
}
console.log('xizmatlar:', PRODUCTS.length);

// Xodimlar — backend orqali (PIN xeshlanadi, kirish ma'lumotlari yaratiladi).
const employees = {};
for (const e of EMPLOYEES) {
  const r = await api('/employees', {
    method: 'POST',
    token: owner,
    body: { firstName: e.firstName, phone: e.phone, pin: e.pin, sections: e.sections, permissions: e.permissions, pay: e.pay },
  });
  employees[e.key] = r.employeeId ?? r.id ?? r.employee?.id;
}
console.log('xodimlar:', Object.keys(employees).join(', '));

writeState({ tenantId, employees });
await saveSnapshot('base');
console.log('snapshot: base');
