import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { normalizePhone } from '../lib/phone.js';
import {
  hashPin,
  isPinInput,
  isStrongPinLength,
  isTrivialPin,
  isValidPin,
  newPinProblem,
  PIN_RULE_MESSAGE,
  PIN_TRIVIAL_MESSAGE,
  verifyPin,
} from './pin.js';

describe('isValidPin — YANGI PIN (2026-12-11 dan 8–12 raqam)', () => {
  it('8–12 xonali raqamni qabul qiladi', () => {
    assert.equal(isValidPin('48213907'), true);
    assert.equal(isValidPin('482139075512'), true);
  });

  it('qisqa, uzun yoki raqam bo\'lmagan PIN\'ni rad etadi', () => {
    assert.equal(isValidPin('4821'), false, 'eski 4 xonali endi yangi PIN bo\'la olmaydi');
    assert.equal(isValidPin('4821390'), false);
    assert.equal(isValidPin('4821390755123'), false);
    assert.equal(isValidPin('4821a907'), false);
    assert.equal(isValidPin(''), false);
  });
});

describe('isPinInput — kirishda eski qisqa PIN\'lar ham', () => {
  it('4–12 raqam', () => {
    assert.equal(isPinInput('4821'), true);
    assert.equal(isPinInput('48213907'), true);
    assert.equal(isPinInput('482139075512'), true);
    assert.equal(isPinInput('482'), false);
    assert.equal(isPinInput('4821390755123'), false);
    assert.equal(isPinInput('48 21'), false);
  });

  it('8+ xonali — yangi talabda', () => {
    assert.equal(isStrongPinLength('4821'), false);
    assert.equal(isStrongPinLength('48213907'), true);
  });
});

describe('isTrivialPin — birinchi sinaladigan PIN\'lar', () => {
  it('bir xil, ketma-ket (aylanib ham), takrorlanuvchi', () => {
    for (const pin of ['11111111', '12345678', '87654321', '90123456', '01234567', '12121212', '12341234', '123123123']) {
      assert.equal(isTrivialPin(pin), true, pin);
    }
  });

  it('oddiy bo\'lmaganlar', () => {
    for (const pin of ['48213907', '15031990', '11223344', '12345679', '97531864']) {
      assert.equal(isTrivialPin(pin), false, pin);
    }
  });

  it('newPinProblem: aniq xabar', () => {
    assert.equal(newPinProblem('48213907'), null);
    assert.equal(newPinProblem('4821'), PIN_RULE_MESSAGE);
    assert.equal(newPinProblem('11111111'), PIN_TRIVIAL_MESSAGE);
  });
});

describe('hashPin / verifyPin', () => {
  it('to\'g\'ri PIN tasdiqlanadi', async () => {
    const hash = await hashPin('4821');
    assert.equal(await verifyPin('4821', hash), true);
  });

  it('noto\'g\'ri PIN rad etiladi', async () => {
    const hash = await hashPin('4821');
    assert.equal(await verifyPin('4822', hash), false);
  });

  it('bir xil PIN har safar BOSHQA hash beradi (tuz ishlaydi)', async () => {
    const a = await hashPin('1111');
    const b = await hashPin('1111');
    assert.notEqual(a, b, 'tuzsiz hash lug\'at hujumiga ochiq bo\'lardi');
    // Ikkalasi ham baribir to'g'ri tekshiriladi.
    assert.equal(await verifyPin('1111', a), true);
    assert.equal(await verifyPin('1111', b), true);
  });

  it('hash yo\'q bo\'lsa yiqilmaydi, false qaytaradi', async () => {
    assert.equal(await verifyPin('1234', undefined), false);
  });
});

describe('normalizePhone — Dart tomoni bilan bir xil bo\'lishi shart', () => {
  it('har xil formatni bir xil natijaga keltiradi', () => {
    const expected = '998901234567';
    assert.equal(normalizePhone('+998 90 123 45 67'), expected);
    assert.equal(normalizePhone('998901234567'), expected);
    assert.equal(normalizePhone('901234567'), expected);
    assert.equal(normalizePhone('+998901234567'), expected);
    assert.equal(normalizePhone('90-123-45-67'), expected);
  });

  it('bo\'sh kiritmada bo\'sh qaytaradi', () => {
    assert.equal(normalizePhone(''), '');
    assert.equal(normalizePhone('   '), '');
  });
});
