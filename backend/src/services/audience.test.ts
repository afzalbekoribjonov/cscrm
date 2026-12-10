import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  AUDIENCE_GROUPS,
  audienceFromDb,
  audienceLabel,
  audienceMatches,
  audienceToDb,
  parseAudience,
  viewerGroups,
} from './audience.js';
import { tokenInAudience, type PushToken } from './push.js';

describe('parseAudience — paneldan kelgan qiymat', () => {
  it('berilmasa yoki "all" — hammaga', () => {
    assert.equal(parseAudience(undefined), 'all');
    assert.equal(parseAudience('all'), 'all');
  });

  it('guruhlar doimiy tartibda, takrorsiz', () => {
    assert.deepEqual(parseAudience(['yuvish', 'managers', 'yuvish']), ['managers', 'yuvish']);
  });

  it('hamma guruh belgilansa — "all"', () => {
    assert.equal(parseAudience([...AUDIENCE_GROUPS]), 'all');
  });

  it("bo'sh ro'yxat va noma'lum guruh — xato", () => {
    assert.equal(parseAudience([]), null);
    assert.equal(parseAudience(['yuvish', 'admin']), null);
    assert.equal(parseAudience('managers'), null);
    assert.equal(parseAudience(42), null);
  });
});

describe('audienceFromDb / audienceToDb', () => {
  it("eski xabarda maydon yo'q — hammaga", () => {
    assert.equal(audienceFromDb(undefined), 'all');
    assert.equal(audienceFromDb(null), 'all');
    assert.equal(audienceFromDb('all'), 'all');
  });

  it('bazadagi xarita guruhlar ro\'yxatiga aylanadi', () => {
    assert.deepEqual(audienceFromDb({ yetgazma: true, managers: true, x: true, ombor: false }), [
      'managers',
      'yetgazma',
    ]);
  });

  it("tushunarsiz qiymat hech kimni chetda qoldirmaydi — hammaga", () => {
    assert.equal(audienceFromDb({ nimadir: true }), 'all');
    assert.equal(audienceFromDb(5), 'all');
  });

  it('yozish va o\'qish bir-biriga mos', () => {
    assert.deepEqual(audienceToDb(['yuvish', 'qadoqlash']), { yuvish: true, qadoqlash: true });
    assert.equal(audienceToDb('all'), 'all');
    assert.deepEqual(audienceFromDb(audienceToDb(['yuvish', 'qadoqlash'])), ['yuvish', 'qadoqlash']);
  });
});

describe('viewerGroups — kim qaysi guruhda', () => {
  it('ega — faqat boshqaruvchi', () => {
    assert.deepEqual(viewerGroups('owner', { yuvish: true }), ['managers']);
  });

  it("xodim — o'ziga berilgan bo'limlar", () => {
    assert.deepEqual(viewerGroups('staff', { yetgazma: true, yuvish: true, ombor: false }), [
      'yuvish',
      'yetgazma',
    ]);
  });

  it("xodim o'zini boshqaruvchi qilib qo'ya olmaydi", () => {
    assert.deepEqual(viewerGroups('staff', { managers: true, yangi: true }), ['yangi']);
  });

  it("bo'limsiz xodim — hech qaysi guruhda emas", () => {
    assert.deepEqual(viewerGroups('staff', null), []);
    assert.deepEqual(viewerGroups('staff', undefined), []);
  });
});

describe('audienceMatches', () => {
  it('hammaga — hammaga, guruhsizga ham', () => {
    assert.ok(audienceMatches('all', []));
    assert.ok(audienceMatches('all', ['managers']));
  });

  it('kamida bitta umumiy guruh kerak', () => {
    assert.ok(audienceMatches(['yuvish', 'qadoqlash'], ['qadoqlash']));
    assert.ok(!audienceMatches(['yuvish'], ['yetgazma']));
    assert.ok(!audienceMatches(['managers'], ['yuvish', 'yetgazma']));
    assert.ok(!audienceMatches(['yuvish'], []));
  });
});

describe('audienceLabel', () => {
  it('odam o\'qiydigan nom', () => {
    assert.equal(audienceLabel('all'), 'Hammaga');
    assert.equal(audienceLabel(['managers', 'yetgazma']), 'Boshqaruvchilar, Yetgazma');
  });
});

describe('tokenInAudience — bildirishnoma kimga boradi', () => {
  const base: PushToken = { tenantId: 't1', uid: 'u1', platform: 'android', updatedAt: 1 };

  it('hammaga — guruhi noma\'lum eski token ham oladi', () => {
    assert.ok(tokenInAudience(base, 'all'));
  });

  it("tanlangan guruhga — faqat guruhi mos token", () => {
    assert.ok(tokenInAudience({ ...base, groups: { yuvish: true } }, ['yuvish']));
    assert.ok(!tokenInAudience({ ...base, groups: { yetgazma: true } }, ['yuvish']));
  });

  it("guruhi noma'lum eski token tanlangan guruhga OLMAYDI", () => {
    assert.ok(!tokenInAudience(base, ['managers']));
  });
});
