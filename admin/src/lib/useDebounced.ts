import { useEffect, useState } from 'react';

/**
 * Qiymatni kechiktirib qaytaradi: foydalanuvchi yozishdan to'xtagach
 * (`ms` dan keyin). Qidiruv bazaga so'rov yuborsa — har bir harf uchun
 * emas, faqat oxirgi matn uchun yuboriladi.
 */
export function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}
