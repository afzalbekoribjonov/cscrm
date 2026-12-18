import {
  connectDatabaseEmulator,
  endAt,
  equalTo,
  getDatabase,
  limitToLast,
  onValue,
  orderByChild,
  orderByKey,
  push,
  query,
  ref,
  startAt,
  update,
  type QueryConstraint,
} from 'firebase/database';

import { emulatorHost, emulatorPorts, firebaseApp } from '@/lib/firebase';

import type { CabinetSource } from './source';

/**
 * Haqiqiy manba — Realtime Database, egasining o'z tokeni bilan.
 *
 * Ruxsatni bazaning QOIDALARI tekshiradi (ilovadagi kabi): token
 * da'vosida `tenantId` va `role: owner` bo'lmasa, hech narsa o'qilmaydi
 * va yozilmaydi. So'rovlar ilovadagi bilan AYNAN bir xil indekslardan
 * foydalanadi.
 */
let emulatorConnected = false;

export function firebaseSource(tenantId: string): CabinetSource {
  const db = getDatabase(firebaseApp());
  // Emulyatorga ulanish bazaga BIRINCHI murojaatdan oldin, bir marta.
  if (emulatorHost && !emulatorConnected) {
    connectDatabaseEmulator(db, emulatorHost, emulatorPorts.database);
    emulatorConnected = true;
  }
  const base = `tenants/${tenantId}`;
  return {
    listen(spec, next, fail) {
      const c: QueryConstraint[] = [];
      if (spec.orderByKey) c.push(orderByKey());
      else if (spec.orderByChild) c.push(orderByChild(spec.orderByChild));
      if (spec.equalTo !== undefined) c.push(equalTo(spec.equalTo));
      if (spec.startAt !== undefined) c.push(startAt(spec.startAt));
      if (spec.endAt !== undefined) c.push(endAt(spec.endAt));
      if (spec.limitToLast !== undefined) c.push(limitToLast(spec.limitToLast));
      const q = query(ref(db, `${base}/${spec.path}`), ...c);
      return onValue(
        q,
        (snap) => next(snap.val()),
        (err) => fail(err),
      );
    },
    onConnection(cb) {
      return onValue(ref(db, '.info/connected'), (snap) => cb(snap.val() === true));
    },
    // Server qiymatlari (`{'.sv': ...}`) SDK'ning `serverTimestamp()` /
    // `increment()` bilan aynan bir xil shaklda — o'zgarishsiz uzatiladi.
    update(updates) {
      return update(ref(db, base), updates);
    },
    newKey(path) {
      const key = push(ref(db, `${base}/${path}`)).key;
      if (!key) throw new Error('Kalit yaratilmadi');
      return key;
    },
  };
}
