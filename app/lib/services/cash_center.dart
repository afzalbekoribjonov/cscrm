import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/cash.dart';
import 'tenant_scope.dart';

/// Kassa va qo'ldagi pul — butun ilova uchun BITTA jonli nusxa.
///
///  * Boshqaruvchida — butun `cash_balance` (kassa + hamma qo'llar):
///    tugun juda kichik (bir necha raqam).
///  * Xodimda — faqat O'Z qo'lidagi pul.
///
/// [ready] — 2026-12 baza qoidalari joylanganmi. Yangi tugunlar (kassa,
/// oylik yig'indi, xizmatlar bo'yicha hisob) faqat shundan keyin
/// yoziladi: eski qoidalar noma'lum kalitni o'z ichiga olgan BUTUN
/// yozuvni rad etadi, ya'ni yangi maydon bilan birga eski (zarur) hisob
/// ham yo'qolib ketardi.
///
/// Oxirgi ma'lum holat qurilmada saqlanadi: ilova internetsiz ochilsa
/// ham dastavchik olgan pul hisobdan tushib qolmaydi.
class CashCenter {
  CashCenter._();

  static final CashCenter instance = CashCenter._();

  static const _kReady = 'erp_rules_2026_12_ready';
  static const _kSince = 'erp_rules_2026_12_since';

  /// Oylik nusxa (`work_months`) eng erta shu oydan ishonchli bo'ladi.
  static const firstMirrorMonth = '202701';

  /// 2026-12 qoidalari joylangan.
  final ready = ValueNotifier<bool>(false);

  /// Boshqaruvchi uchun: kassa va barcha qo'llar.
  final balance = ValueNotifier<CashBalance>(CashBalance.empty);

  /// Joriy foydalanuvchining o'z qo'lidagi pul.
  final myHand = ValueNotifier<HandBalance?>(null);

  StreamSubscription<Object?>? _sub;
  String? _key;
  Timer? _retry;

  /// Joriy foydalanuvchi biznes EGASI — kassaga faqat u yozadi (qoidalar).
  /// Xodim chiqimi o'z qo'lidagi puldan yoki shaxsiy pulidan.
  bool get isOwner => _isOwner;
  var _isOwner = false;

  /// Bu qurilma yangi qoidalarni BIRINCHI marta ko'rgan vaqt (ms).
  int? _readySince;

  /// Oylik nusxa (`work_months`) to'liq bo'lgan BIRINCHI oy ("yyyymm").
  ///
  /// Nusxa faqat yangi qoidalar joylangach yoziladi — joylangan oyning
  /// o'zi chala. Shu sabab: qoidalar ko'ringan oydan KEYINGI oy (va
  /// [firstMirrorMonth] dan oldin emas). Qoidalar hali yo'q — `null`
  /// (faqat kunlik yozuvlar o'qiladi).
  String? get monthsFrom {
    if (!ready.value) return null;
    final since = _readySince;
    if (since == null) return null;
    final d = DateTime.fromMillisecondsSinceEpoch(since);
    final next = DateTime(d.year, d.month + 1);
    final key = '${next.year}${next.month.toString().padLeft(2, '0')}';
    return key.compareTo(firstMirrorMonth) < 0 ? firstMirrorMonth : key;
  }

  Future<void> start({required String actorId, required bool isOwner}) async {
    final scope = TenantScope.maybeCurrent;
    if (scope == null || actorId.isEmpty) return;
    final key = '${scope.tenantId}/$actorId/$isOwner';
    if (_key == key && _sub != null) return;
    _retry?.cancel();
    await _sub?.cancel();
    _key = key;
    _isOwner = isOwner;

    final prefs = await SharedPreferences.getInstance();
    final prefKey = '$_kReady/${scope.tenantId}';
    final sinceKey = '$_kSince/${scope.tenantId}';
    _readySince = prefs.getInt(sinceKey);
    ready.value = prefs.getBool(prefKey) ?? false;

    void markReady(bool value) {
      if (value && _readySince == null) {
        _readySince = DateTime.now().millisecondsSinceEpoch;
        unawaited(prefs.setInt(sinceKey, _readySince!));
      }
      if (ready.value != value) ready.value = value;
      unawaited(prefs.setBool(prefKey, value));
    }

    void listen() {
      void onError(Object error) {
        // Faqat RUXSAT yo'qligi "qoidalar joylanmagan" degani. Tarmoq
        // xatosi holatni o'zgartirmaydi — oxirgi ma'lum qiymat qoladi.
        if (error is FirebaseException && error.code == 'permission-denied') {
          markReady(false);
          // Rad etilgan tinglovchi yopiladi. Qoidalar ilova ochiq turganda
          // joylanishi mumkin — 15 daqiqadan keyin yana bir marta
          // tekshiriladi (bitta kichik o'qish).
          _retry?.cancel();
          _retry = Timer(const Duration(minutes: 15), () {
            if (_key == key) listen();
          });
        }
        debugPrint('Kassa o\'qilmadi: $error');
      }

      unawaited(_sub?.cancel());
      if (isOwner) {
        _sub = scope.ref('cash_balance').onValue.listen((event) {
          final b = CashBalance.fromMap(event.snapshot.value);
          balance.value = b;
          myHand.value = b.handOf(actorId);
          markReady(true);
        }, onError: onError);
      } else {
        _sub = scope.ref('cash_balance/hand/$actorId').onValue.listen((event) {
          myHand.value = HandBalance.fromMap(actorId, event.snapshot.value);
          markReady(true);
        }, onError: onError);
      }
    }

    listen();
  }

  Future<void> stop() async {
    _retry?.cancel();
    _retry = null;
    await _sub?.cancel();
    _sub = null;
    _key = null;
    _isOwner = false;
    balance.value = CashBalance.empty;
    myHand.value = null;
    // `ready` atayin o'chirilmaydi: keyingi kirishda prefs'dan o'qiladi.
  }

  /// Faqat sinov va ekran rasmlari uchun.
  @visibleForTesting
  void debugSet({
    bool? isReady,
    CashBalance? cash,
    HandBalance? hand,
    int? readySince,
    bool? owner,
  }) {
    if (owner != null) _isOwner = owner;
    if (readySince != null) _readySince = readySince;
    if (isReady != null) ready.value = isReady;
    if (cash != null) balance.value = cash;
    if (hand != null) myHand.value = hand;
  }
}
