import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { pickPinHash, pinHashUpdates, secretPath, weakPinEmployees } from './pin-store.js';

/**
 * RTDB ko'p-yo'lli yozuvda bir yo'l boshqasining OTASI bo'lsa, butun
 * yozuv rad etiladi. Yangilanishlar boshqa yo'llar bilan birga
 * yuborilgani uchun bu shart sinovda tekshiriladi.
 */
function assertNoOverlap(paths: string[]) {
  for (const a of paths) {
    for (const b of paths) {
      if (a !== b) {
        assert.ok(!b.startsWith(`${a}/`), `${a} — ${b} ning otasi`);
      }
    }
  }
}

describe('pickPinHash — qaysi hash amal qiladi', () => {
  it('yangi joydagi hash ustun', () => {
    assert.deepEqual(pickPinHash({ pinHash: 'new' }, 'old'), {
      hash: 'new',
      legacy: false,
      strong: false,
    });
  });

  it('8+ xonali ekani ma\'lum PIN — strong', () => {
    assert.deepEqual(pickPinHash({ pinHash: 'new', strong: true }, undefined), {
      hash: 'new',
      legacy: false,
      strong: true,
    });
  });

  it('yangi joyda bo\'lmasa — eski hash, ko\'chirish kerak deb belgilanadi', () => {
    assert.deepEqual(pickPinHash(null, 'old'), { hash: 'old', legacy: true, strong: false });
  });

  it('ikkalasi ham yo\'q — hash yo\'q', () => {
    assert.deepEqual(pickPinHash(null, undefined), {
      hash: undefined,
      legacy: false,
      strong: false,
    });
  });

  it('bo\'sh yoki noto\'g\'ri turdagi qiymat hash hisoblanmaydi', () => {
    assert.deepEqual(pickPinHash({ pinHash: '', strong: true }, 42), {
      hash: undefined,
      legacy: false,
      strong: false,
    });
  });
});

describe('pinHashUpdates — ko\'chirish yozuvi', () => {
  const u = pinHashUpdates('t1', 'e1', 'hash', true);

  it('hash YOPIQ tugunga yoziladi', () => {
    assert.equal(u[`${secretPath('t1', 'e1')}/pinHash`], 'hash');
  });

  it('8+ xonali PIN belgisi ham yopiq tugunda; qisqasida belgi olinadi', () => {
    assert.equal(u[`${secretPath('t1', 'e1')}/strong`], true);
    assert.equal(pinHashUpdates('t1', 'e1', 'hash', false)[`${secretPath('t1', 'e1')}/strong`], null);
  });

  it('xodim yozuvidagi eski hash o\'chiriladi', () => {
    assert.equal(u['tenants/t1/employees/e1/pinHash'], null);
  });

  it('boshqa maydonlar bilan birga yuborilganda yo\'llar to\'qnashmaydi', () => {
    assertNoOverlap([
      ...Object.keys(u),
      'tenants/t1/employees/e1/failedAttempts',
      'tenants/t1/employees/e1/lockedUntil',
    ]);
  });
});

describe('weakPinEmployees — "Eski PIN" ro\'yxati', () => {
  it('belgisiz faol xodimlar; nofaollar va 8+ xonalilar chiqmaydi', () => {
    const employees = {
      e3: { firstName: 'C', active: true },
      e1: { firstName: 'A', active: true },
      e2: { firstName: 'B', active: true },
      off: { firstName: 'D', active: false },
      old: { firstName: 'E' },
    };
    const secrets = {
      e1: { pinHash: 'h', strong: true },
      e2: { pinHash: 'h' },
      off: { pinHash: 'h' },
    };
    assert.deepEqual(weakPinEmployees(employees, secrets), ['e2', 'e3', 'old']);
  });

  it('bo\'sh yoki buzilgan kirish — bo\'sh ro\'yxat', () => {
    assert.deepEqual(weakPinEmployees(null, null), []);
    assert.deepEqual(weakPinEmployees({ e1: 'x' }, null), []);
    assert.deepEqual(weakPinEmployees({ e1: { active: true } }, null), ['e1']);
  });
});
