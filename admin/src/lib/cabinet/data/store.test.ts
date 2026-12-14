import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { CabinetSource, QuerySpec } from './source';
import { LINGER_MS, LiveStore } from './store';

/** Bazaga nechta tinglovchi qo'yilgani va yopilganini sanaydigan manba. */
function countingSource() {
  const stats = { listens: 0, stops: 0, open: new Set<string>() };
  const source: CabinetSource = {
    listen(spec, onValue) {
      stats.listens++;
      stats.open.add(spec.path);
      queueMicrotask(() => onValue({ path: spec.path }));
      return () => {
        stats.stops++;
        stats.open.delete(spec.path);
      };
    },
    onConnection: () => () => {},
    update: async () => {},
    newKey: (path) => `${path}-k`,
  };
  return { source, stats };
}

const spec = (path: string): QuerySpec => ({ path });

describe('LiveStore — tinglovchilarni tejash', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('bir xil so\'rov ikki joyda — bazaga bitta tinglovchi', () => {
    const { source, stats } = countingSource();
    const store = new LiveStore(source);
    const a = store.subscribe(spec('orders'), () => {});
    const b = store.subscribe(spec('orders'), () => {});
    expect(stats.listens).toBe(1);
    a();
    b();
    expect(stats.stops).toBe(0);
  });

  it('sahifadan chiqib 5 daqiqa ichida qaytilsa — qayta yuklanmaydi', () => {
    const { source, stats } = countingSource();
    const store = new LiveStore(source);
    const off = store.subscribe(spec('orders'), () => {});
    off();
    vi.advanceTimersByTime(LINGER_MS - 1000);
    const again = store.subscribe(spec('orders'), () => {});
    expect(stats.listens).toBe(1);
    expect(stats.stops).toBe(0);
    again();
    vi.advanceTimersByTime(LINGER_MS + 1);
    expect(stats.stops).toBe(1);
    expect(store.openCount).toBe(0);
  });

  it('ishlatilmaganlar chegaradan oshsa — eng eskisi darhol yopiladi', () => {
    const { source, stats } = countingSource();
    const store = new LiveStore(source, LINGER_MS, 2);
    for (const p of ['a', 'b', 'c']) store.subscribe(spec(p), () => {})();
    expect(stats.stops).toBe(1);
    expect([...stats.open].sort()).toEqual(['b', 'c']);
    // Qayta ishlatilgan so'rov navbatdan chiqadi va yopilmaydi.
    const keep = store.subscribe(spec('b'), () => {});
    store.subscribe(spec('d'), () => {})();
    store.subscribe(spec('e'), () => {})();
    expect(stats.open.has('b')).toBe(true);
    expect(stats.open.has('c')).toBe(false);
    keep();
  });

  it('yopilgan so\'rov keyin qayta so\'ralsa — yangidan ochiladi', () => {
    const { source, stats } = countingSource();
    const store = new LiveStore(source, 1000, 4);
    store.subscribe(spec('x'), () => {})();
    vi.advanceTimersByTime(1001);
    expect(stats.stops).toBe(1);
    store.subscribe(spec('x'), () => {});
    expect(stats.listens).toBe(2);
    expect(store.openCount).toBe(1);
  });

  it('dispose — hammasi yopiladi', () => {
    const { source, stats } = countingSource();
    const store = new LiveStore(source);
    store.subscribe(spec('a'), () => {});
    store.subscribe(spec('b'), () => {})();
    store.dispose();
    expect(stats.open.size).toBe(0);
    expect(store.openCount).toBe(0);
  });
});
