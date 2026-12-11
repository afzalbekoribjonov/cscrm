import 'package:flutter/foundation.dart';

import 'api_client.dart';

/// "Eski PIN"li xodimlar — faqat biznes egasi uchun.
///
/// 2026-12-11 dan yangi PIN 8–12 raqam. Undan oldin qo'yilgan qisqa
/// PIN'lar ishlayveradi; egasi ularni ro'yxatda ko'rib, xohlagan payt
/// almashtiradi. PIN uzunligini hash'dan bilib bo'lmaydi — server buni
/// yopiq tugundagi belgidan biladi va faqat egasiga xodim ID'larini beradi
/// (hamkasblar kimning PIN'i zaifligini ko'rmaydi).
class PinStatusCenter extends ChangeNotifier {
  PinStatusCenter._();

  static final PinStatusCenter instance = PinStatusCenter._();

  Set<String> _weak = const {};

  /// Xodimning PIN'i yangi talabga javob berishi ma'lum emas.
  bool isWeak(String employeeId) => _weak.contains(employeeId);

  int get weakCount => _weak.length;

  /// Xatolik jim yutiladi — bu faqat ogohlantirish, ish ekranini buzmasin.
  Future<void> refresh({ApiClient? api}) async {
    try {
      final response =
          await (api ?? ApiClient.instance).get('/api/v1/employees/pin-status');
      final raw = response['weak'];
      if (raw is! List) return;
      final next = {for (final id in raw) if (id is String) id};
      if (setEquals(next, _weak)) return;
      _weak = next;
      notifyListeners();
    } catch (e) {
      debugPrint('PIN holatini olib bo\'lmadi: $e');
    }
  }

  /// PIN almashtirilgach — server so'rovini kutmasdan belgi olinadi.
  void markStrong(String employeeId) {
    if (!_weak.contains(employeeId)) return;
    _weak = {..._weak}..remove(employeeId);
    notifyListeners();
  }

  /// Chiqishda.
  void clear() {
    if (_weak.isEmpty) return;
    _weak = const {};
    notifyListeners();
  }

  @visibleForTesting
  void debugSet(Set<String> weak) {
    _weak = {...weak};
    notifyListeners();
  }
}
