import 'dart:math';

/// Xodim PIN-kodi qoidalari (2026-12-11 dan).
///
/// * YANGI PIN — 8–12 raqam: xodim yaratilganda, egasi almashtirganda va
///   xodim o'zi almashtirganda. Juda oson PIN'lar (11111111, 12345678,
///   12121212) qabul qilinmaydi.
/// * KIRISHDA — 4–12 raqam: talabdan oldin qo'yilgan qisqa PIN'lar
///   ishlayveradi (foydalanuvchi qarori), egasi ularni "Eski PIN" belgisi
///   bilan ko'radi.
///
/// Server ham xuddi shunday tekshiradi (`backend/src/services/pin.ts`) —
/// bu yerdagisi faqat darhol tushunarli xabar berish uchun.
const kPinMinLength = 8;
const kPinMaxLength = 12;
const kLegacyPinMinLength = 4;

final _digits = RegExp(r'^\d+$');

/// Tanlab topishda birinchi sinaladigan PIN: hammasi bir xil, ketma-ket
/// o'suvchi/kamayuvchi (aylanib ham: 90123456) yoki takrorlanuvchi qism.
bool isTrivialPin(String pin) {
  if (pin.length < 2 || !_digits.hasMatch(pin)) return false;
  final d = pin.codeUnits.map((c) => c - 48).toList();
  final steps = <int>{
    for (var i = 1; i < d.length; i++) (d[i] - d[i - 1] + 10) % 10,
  };
  if (steps.length == 1 && const {0, 1, 9}.contains(steps.first)) return true;
  for (var size = 1; size <= pin.length ~/ 2; size++) {
    if (pin.length % size != 0) continue;
    if (pin.substring(0, size) * (pin.length ~/ size) == pin) return true;
  }
  return false;
}

/// Yangi PIN tekshiruvi: `null` — to'g'ri, aks holda tushunarli xato.
String? newPinProblem(String pin) {
  if (pin.isEmpty) return 'PIN-kodni kiriting';
  if (!_digits.hasMatch(pin)) return 'Faqat raqamlar';
  if (pin.length < kPinMinLength) {
    return 'Kamida $kPinMinLength ta raqam (hozir ${pin.length} ta)';
  }
  if (pin.length > kPinMaxLength) return 'Ko\'pi bilan $kPinMaxLength ta raqam';
  if (isTrivialPin(pin)) {
    return 'Juda oson PIN: bir xil yoki ketma-ket raqamlar bo\'lmasin';
  }
  return null;
}

/// Kirish uchun: eski qisqa PIN ham (4–12 raqam).
bool isPinInput(String pin) =>
    pin.length >= kLegacyPinMinLength &&
    pin.length <= kPinMaxLength &&
    _digits.hasMatch(pin);

/// Tasodifiy, oson bo'lmagan PIN — egasi xodimga berishi uchun.
///
/// `Random.secure()` — oldindan taxmin qilib bo'lmaydigan manba.
String generatePin({int length = kPinMinLength, Random? random}) {
  final rng = random ?? Random.secure();
  while (true) {
    final pin = List.generate(length, (_) => rng.nextInt(10)).join();
    if (!isTrivialPin(pin)) return pin;
  }
}
