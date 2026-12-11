import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { newEmployeeRecord, sanitizeLogin } from './tenant.js';

/** Familiya 2026-12-11 dan saqlanmaydi; vakolatlar bitta yozuvda. */
describe('newEmployeeRecord', () => {
  const base = {
    firstName: '  Jasur ',
    phone: '998901234567',
    sections: ['yuvish'],
    permissions: ['measure', 'comment'],
    createdBy: 'owner',
    now: 5,
  };

  it('familiya bo\'lmasa kalit umuman yozilmaydi', () => {
    const r = newEmployeeRecord(base);
    assert.equal(r.firstName, 'Jasur');
    assert.equal('lastName' in r, false);
    assert.equal('lastName' in newEmployeeRecord({ ...base, lastName: '   ' }), false);
  });

  it('eski ilova familiya yuborsa — saqlanadi', () => {
    assert.equal(newEmployeeRecord({ ...base, lastName: ' Valiyev ' }).lastName, 'Valiyev');
  });

  it('bo\'lim va vakolatlar faqat true qiymat bilan', () => {
    const r = newEmployeeRecord(base);
    assert.deepEqual(r.sections, { yuvish: true });
    assert.deepEqual(r.permissions, { measure: true, comment: true });
    assert.equal(r.active, true);
    assert.equal(r.createdAt, 5);
  });
});

/**
 * Login `admin_logins/{login}` yo'lida BAZA KALITI bo'lib yoziladi.
 * RTDB kalitida taqiqlangan belgi qolib ketsa, ro'yxatdan o'tish 500
 * bilan yiqiladi — foydalanuvchi esa sababini bilmaydi.
 *
 * `app/lib/services/auth_service.dart` dagi nusxasi shu qoidalarga
 * AYNAN mos bo'lishi shart.
 */
describe('sanitizeLogin', () => {
  const forbidden = ['.', '#', '$', '/', '[', ']'];

  it('RTDB kalitida taqiqlangan belgilarni olib tashlaydi', () => {
    for (const ch of forbidden) {
      const out = sanitizeLogin(`ali${ch}vali`);
      assert.equal(
        out,
        'alivali',
        `"${ch}" belgisi qolib ketdi: "${out}"`,
      );
    }
  });

  it('nuqtali login ro\'yxatdan o\'tishni buzmaydi', () => {
    // Eng ehtimolli holat: odam "ali.vali" deb yozadi.
    assert.equal(sanitizeLogin('ali.vali'), 'alivali');
  });

  it('bir xil kiritma har doim bir xil natija beradi', () => {
    // Ro'yxatdan o'tishda va kirishda bir xil tozalash qo'llanadi -
    // shuning uchun foydalanuvchi o'zi yozgan matn bilan kira oladi.
    const typed = '  Ali.Vali  ';
    assert.equal(sanitizeLogin(typed), sanitizeLogin(sanitizeLogin(typed)));
  });

  it('ruxsat etilgan belgilarni saqlaydi', () => {
    assert.equal(sanitizeLogin('ali_vali-99'), 'ali_vali-99');
  });

  it('katta harfni kichkinaga aylantiradi', () => {
    assert.equal(sanitizeLogin('AliVali'), 'alivali');
  });

  it('bo\'sh joy va yozuv belgilarini tashlaydi', () => {
    assert.equal(sanitizeLogin(' ali vali! '), 'alivali');
  });
});
