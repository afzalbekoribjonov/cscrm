/**
 * Faylni brauzerning o'zida yuklab berish (serverga hech narsa
 * yuborilmaydi). Telefonda ham ishlaydi: Android — "Yuklanmalar",
 * iPhone — "Fayllar"ga saqlash oynasi.
 */
export function downloadBytes(bytes: Uint8Array, fileName: string, mime: string): void {
  const blob = new Blob([bytes as BlobPart], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Darhol bekor qilinsa, ba'zi brauzerlar (Safari) yuklashni boshlay olmaydi.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
