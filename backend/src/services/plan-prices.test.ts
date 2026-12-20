import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { Plan } from '../types/license.js';
import {
  isTrialDays,
  mergePrices,
  TRIAL_DAYS_MAX,
  TRIAL_DAYS_MIN,
  trialDescription,
  type PlanOverride,
} from './plan-prices.js';

const base: Plan[] = [
  {
    id: 'm1',
    name: '1 oylik',
    months: 1,
    price: 199000,
    kind: 'subscription',
    description: '',
    highlight: false,
  },
  {
    id: 'lifetime',
    name: 'Bir umrlik',
    months: null,
    price: 4500000,
    kind: 'lifetime',
    description: '',
    highlight: false,
    lifetimeAnnualFeeUsd: 50,
  },
];

function override(o: Partial<PlanOverride>): PlanOverride {
  return { price: 0, updatedAt: 1, updatedBy: 'admin', ...o };
}

describe('reja narxlarini birlashtirish', () => {
  it('bazadagi narx fayl qiymatining ustiga qo\'yiladi', () => {
    const out = mergePrices(base, { m1: override({ price: 250000 }) });
    assert.equal(out[0]?.price, 250000);
  });

  it('bazada yo\'q reja fayl qiymatida qoladi', () => {
    const out = mergePrices(base, {});
    assert.equal(out[0]?.price, 199000);
    assert.equal(out[1]?.price, 4500000);
  });

  it('reja TUZILISHI o\'zgarmaydi', () => {
    // Narx bilan birga oy soni ham o'zgarsa, muddat hisobi buzilardi.
    const out = mergePrices(base, { m1: override({ price: 1 }) });
    assert.equal(out[0]?.months, 1);
    assert.equal(out[0]?.kind, 'subscription');
    assert.equal(out[0]?.name, '1 oylik');
  });

  it('bir umrlik yillik to\'lovi ham o\'zgartiriladi', () => {
    const out = mergePrices(base, {
      lifetime: override({ price: 5000000, lifetimeAnnualFeeUsd: 60 }),
    });
    assert.equal(out[1]?.price, 5000000);
    assert.equal(out[1]?.lifetimeAnnualFeeUsd, 60);
  });

  it('yillik to\'lov berilmasa eskisi qoladi', () => {
    const out = mergePrices(base, { lifetime: override({ price: 5000000 }) });
    assert.equal(out[1]?.lifetimeAnnualFeeUsd, 50);
  });

  it('nolga teng narx qabul qilinadi', () => {
    // "Narx kelishiladi" holati — 0 haqiqiy qiymat, uni tashlab
    // yubormaslik kerak.
    const out = mergePrices(base, { m1: override({ price: 0 }) });
    assert.equal(out[0]?.price, 0);
  });

  it('buzuq qiymat fayl narxini almashtirmaydi', () => {
    // Bazaga qandaydir yo'l bilan yaroqsiz qiymat tushsa, narx
    // yo'qolib ketmasligi kerak.
    const out = mergePrices(base, {
      m1: override({ price: -5 }),
    });
    assert.equal(out[0]?.price, 199000);

    const broken = mergePrices(base, {
      m1: { price: 'ko\'p' as unknown as number, updatedAt: 1, updatedBy: 'x' },
    });
    assert.equal(broken[0]?.price, 199000);
  });

  it('ro\'yxat tartibi va soni saqlanadi', () => {
    const out = mergePrices(base, { m1: override({ price: 1 }) });
    assert.equal(out.length, 2);
    assert.equal(out[0]?.id, 'm1');
    assert.equal(out[1]?.id, 'lifetime');
  });
});

describe('sinov muddati (kun) — panelda o\'zgartiriladi', () => {
  const trial: Plan = {
    id: 'trial',
    name: 'Sinov muddati',
    months: 0,
    days: 1,
    price: 0,
    kind: 'trial',
    description: "Ro'yxatdan o'tgan har bir biznes uchun 1 kun bepul — barcha imkoniyatlar ochiq.",
    highlight: false,
  };
  const days = (d: unknown): PlanOverride => ({ days: d as number, updatedAt: 1, updatedBy: 'admin' });

  it('bazadagi kun fayl qiymati ustiga qo\'yiladi, tavsif ham yangilanadi', () => {
    const [out] = mergePrices([trial], { trial: days(7) });
    assert.equal(out?.days, 7);
    assert.equal(out?.description, "Ro'yxatdan o'tgan har bir biznes uchun 7 kun bepul — barcha imkoniyatlar ochiq.");
  });

  it('sinov doim bepul — bazada narx bo\'lsa ham', () => {
    const [out] = mergePrices([trial], { trial: { price: 99000, days: 3, updatedAt: 1, updatedBy: 'x' } });
    assert.equal(out?.price, 0);
    assert.equal(out?.days, 3);
  });

  it('yaroqsiz kun fayl qiymatini almashtirmaydi', () => {
    // 0 kun — "muddatsiz" (computeExpiry → null) bo'lib qolardi.
    for (const bad of [0, -1, TRIAL_DAYS_MAX + 1, 2.5, '7', null, undefined]) {
      const [out] = mergePrices([trial], { trial: days(bad) });
      assert.equal(out?.days, 1, String(bad));
    }
  });

  it('chegaralar', () => {
    assert.equal(isTrialDays(TRIAL_DAYS_MIN), true);
    assert.equal(isTrialDays(TRIAL_DAYS_MAX), true);
    assert.equal(isTrialDays(TRIAL_DAYS_MIN - 1), false);
    assert.equal(isTrialDays(TRIAL_DAYS_MAX + 1), false);
    assert.equal(isTrialDays(Number.NaN), false);
  });

  it('tavsifda raqam bo\'lmasa — o\'zgarmaydi', () => {
    assert.equal(trialDescription('Barcha imkoniyatlar ochiq.', 5), 'Barcha imkoniyatlar ochiq.');
    assert.equal(trialDescription('14 kun bepul', 30), '30 kun bepul');
  });

  it('pullik rejalar sinov kuni bilan o\'zgarmaydi', () => {
    const out = mergePrices(base, { m1: { price: 250000, days: 30, updatedAt: 1, updatedBy: 'x' } });
    assert.equal(out[0]?.price, 250000);
    assert.equal(out[0]?.days, undefined);
  });
});
