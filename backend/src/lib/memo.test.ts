import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { memoAsync } from './memo.js';

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('memoAsync', () => {
  it('muddat ichida bazaga qayta bormaydi, muddat o\'tgach — boradi', async () => {
    let t = 0;
    let loads = 0;
    const memo = memoAsync(1000, async () => ++loads, () => t);
    assert.equal(await memo.get(), 1);
    t = 999;
    assert.equal(await memo.get(), 1);
    t = 1000;
    assert.equal(await memo.get(), 2);
    assert.equal(loads, 2);
  });

  it('bir vaqtdagi so\'rovlar bitta o\'qishni kutadi', async () => {
    let loads = 0;
    const d = deferred<string>();
    const memo = memoAsync(1000, () => {
      loads += 1;
      return d.promise;
    });
    const a = memo.get();
    const b = memo.get();
    d.resolve('ok');
    assert.deepEqual(await Promise.all([a, b]), ['ok', 'ok']);
    assert.equal(loads, 1);
  });

  it('xato keshlanmaydi', async () => {
    let calls = 0;
    const memo = memoAsync(1000, async () => {
      calls += 1;
      if (calls === 1) throw new Error('tarmoq');
      return 'ok';
    });
    await assert.rejects(memo.get(), /tarmoq/);
    assert.equal(await memo.get(), 'ok');
    assert.equal(calls, 2);
  });

  it('invalidate: yozishdan oldin boshlangan o\'qish natijasi keshga tushmaydi', async () => {
    const first = deferred<string>();
    let calls = 0;
    const memo = memoAsync(60_000, () => {
      calls += 1;
      return calls === 1 ? first.promise : Promise.resolve('yangi');
    });
    const stale = memo.get();
    memo.invalidate(); // shu payt panel yangi qiymat yozdi
    first.resolve('eski');
    assert.equal(await stale, 'eski');
    assert.equal(await memo.get(), 'yangi');
    assert.equal(await memo.get(), 'yangi');
    assert.equal(calls, 2);
  });
});
