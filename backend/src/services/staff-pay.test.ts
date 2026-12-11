import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { staffPayProblem, staffPayRecord, staffPaySchema } from './staff-pay.js';

/**
 * Xodimni yaratishda beriladigan maosh turi. Yozuv shakli ilovadagi
 * `StaffPay.toMap()` va RTDB qoidasidagi `payroll_staff` bilan bir xil
 * bo'lishi shart — keyin uni ilova (qoidalar orqali) tahrirlaydi.
 */
describe('staffPayRecord', () => {
  it('ishbayi: oylik 0, faqat tanlangan ish turlari', () => {
    const r = staffPayRecord({ type: 'piece', monthly: 900000, pieces: ['wash', 'pack'] }, 7);
    assert.deepEqual(r, {
      type: 'piece',
      monthly: 0,
      pieces: { wash: true, pack: true, courier: false, dispatch: false },
      updatedAt: 7,
    });
  });

  it('qat\'iy oylik: ish turlari yozilmaydi (hammasi false)', () => {
    const r = staffPayRecord({ type: 'fixed', monthly: 3000000, pieces: ['wash'] }, 1);
    assert.equal(r.monthly, 3000000);
    assert.deepEqual(r.pieces, { wash: false, pack: false, courier: false, dispatch: false });
  });

  it('aralash: oylik va ish turlari birga', () => {
    const r = staffPayRecord({ type: 'mixed', monthly: 1500000.4, pieces: ['courier'] }, 1);
    assert.equal(r.monthly, 1500000);
    assert.equal(r.pieces.courier, true);
  });

  it('qoidada ruxsat etilmagan kalit yo\'q', () => {
    const r = staffPayRecord({ type: 'mixed', monthly: 1, pieces: ['dispatch'] }, 1);
    assert.deepEqual(Object.keys(r).sort(), ['monthly', 'pieces', 'type', 'updatedAt']);
  });
});

describe('staffPayProblem / staffPaySchema', () => {
  it('oylik turi summasiz bo\'lmaydi', () => {
    assert.match(staffPayProblem({ type: 'fixed', monthly: 0, pieces: [] }) ?? '', /Oylik/);
    assert.match(staffPayProblem({ type: 'mixed', monthly: 0, pieces: ['wash'] }) ?? '', /Oylik/);
  });

  it('ishbayi ish turisiz bo\'lmaydi', () => {
    assert.match(staffPayProblem({ type: 'piece', monthly: 0, pieces: [] }) ?? '', /ish turini/);
  });

  it('to\'g\'ri qiymatlar o\'tadi', () => {
    assert.equal(staffPayProblem({ type: 'piece', monthly: 0, pieces: ['wash'] }), null);
    assert.equal(staffPayProblem({ type: 'fixed', monthly: 2000000, pieces: [] }), null);
  });

  it('noma\'lum tur, manfiy yoki juda katta summa rad etiladi', () => {
    assert.equal(staffPaySchema.safeParse({ type: 'daily', pieces: ['wash'] }).success, false);
    assert.equal(staffPaySchema.safeParse({ type: 'fixed', monthly: -5 }).success, false);
    assert.equal(staffPaySchema.safeParse({ type: 'fixed', monthly: 2e9 }).success, false);
    assert.equal(staffPaySchema.safeParse({ type: 'piece', pieces: ['cook'] }).success, false);
  });

  it('schema o\'z xabarini beradi (inglizcha emas)', () => {
    const r = staffPaySchema.safeParse({ type: 'fixed' });
    assert.equal(r.success, false);
    if (!r.success) {
      assert.equal(r.error.issues[0]?.code, 'custom');
      assert.match(r.error.issues[0]?.message ?? '', /Oylik summani/);
    }
  });
});
