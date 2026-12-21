/**
 * Qisqa muddatli xotira keshi — tez-tez so'raladigan, lekin kam
 * o'zgaradigan ma'lumot uchun (sayt sozlamalari, reja narxlari).
 *
 * Nega kerak: server Render'da (AQSh, Oregon), baza esa Singapurda —
 * bazaga har bir murojaat ~0,2 soniya. Saytning narxlar va yuklab olish
 * sahifalari har ochilganda shu ma'lumotni so'raydi; keshdan esa javob
 * darhol qaytadi.
 *
 * Qoidalar:
 *  * XATO KESHLANMAYDI — keyingi so'rov yana bazaga boradi;
 *  * bir vaqtda kelgan so'rovlar BITTA o'qishni kutadi (bazaga bir marta);
 *  * `invalidate()` — ma'lumot yozilgandan keyin chaqiriladi: keyingi so'rov
 *    yangisini oladi. Yozishdan OLDIN boshlangan o'qishning (eskirgan)
 *    natijasi keshga tushmaydi — "avlod" hisobi shuni kuzatadi.
 *
 * Servis bitta nusxada ishlaydi (bepul tarif kengaymaydi), yozuvchi yo'llar
 * (panel) ham shu jarayonda — shuning uchun boshqa nusxani ogohlantirish
 * kerak emas.
 */
export interface Memo<T> {
  get(): Promise<T>;
  invalidate(): void;
}

export function memoAsync<T>(
  ttlMs: number,
  load: () => Promise<T>,
  now: () => number = Date.now,
): Memo<T> {
  let cached: { at: number; value: T } | null = null;
  let inflight: Promise<T> | null = null;
  let generation = 0;

  return {
    get() {
      if (cached && now() - cached.at < ttlMs) return Promise.resolve(cached.value);
      if (inflight) return inflight;

      const startedIn = generation;
      const pending: Promise<T> = load()
        .then((value) => {
          if (startedIn === generation) cached = { at: now(), value };
          return value;
        })
        .finally(() => {
          if (inflight === pending) inflight = null;
        });
      inflight = pending;
      return pending;
    },

    invalidate() {
      generation += 1;
      cached = null;
      inflight = null;
    },
  };
}
