/**
 * Kabinet raqam formatlari.
 *
 * Umumiy `formatSom` dan farqi: manfiy qiymat haqiqiy minus belgisi
 * bilan ("−250 000", chiziqcha emas) va so'zdan oldin UZILMAYDIGAN bo'sh
 * joy — tor kartada "so'm" yolg'iz keyingi qatorga tushmaydi.
 */
const NBSP = ' ';
const MINUS = '−';

const grouped = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

/** "1 250 000" (yaxlitlangan, belgisi bilan). */
export function num(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const r = Math.round(n);
  const body = grouped.format(Math.abs(r)).replace(/,/g, NBSP);
  return r < 0 ? `${MINUS}${body}` : body;
}

/** "1 250 000 so'm". */
export function som(n: number): string {
  return `${num(n)}${NBSP}so'm`;
}

/** "+1 250 000 so'm" — o'zgarish uchun (nol — belgisiz). */
export function signedSom(n: number): string {
  const r = Math.round(n);
  return r > 0 ? `+${som(r)}` : som(r);
}

/** Qisqa: "12,5 mln", "850 ming", "9 500". */
export function compact(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const sign = n < 0 ? MINUS : '';
  const a = Math.abs(n);
  const one = (v: number) => {
    const r = Math.round(v * 10) / 10;
    return (Number.isInteger(r) ? String(r) : r.toFixed(1)).replace('.', ',');
  };
  if (a < 10_000) return sign + num(a);
  if (a < 1_000_000) return `${sign}${one(a / 1_000)}${NBSP}ming`;
  if (a < 1_000_000_000) return `${sign}${one(a / 1_000_000)}${NBSP}mln`;
  return `${sign}${one(a / 1_000_000_000)}${NBSP}mlrd`;
}

/** "12" yoki "1 250" ta. */
export function count(n: number, word = 'ta'): string {
  return `${num(n)}${NBSP}${word}`;
}

/**
 * O'zgarish foizi: "+12%", "−4%", "0%". O'sish 1000% dan oshsa — necha
 * barobar ("12×"): "+1150%" o'qishga noqulay. Kamayish −100% dan
 * oshmaydi.
 */
export function pct(share: number): string {
  if (!Number.isFinite(share)) return '—';
  const p = Math.round(share * 100);
  if (p >= 1000) return `${Math.round(share + 1)}×`;
  if (p > 0) return `+${p}%`;
  if (p < 0) return `${MINUS}${Math.abs(p)}%`;
  return '0%';
}

/** Ulush: "64%" (0..1). */
export function share(v: number): string {
  return `${Math.round(v * 100)}%`;
}
