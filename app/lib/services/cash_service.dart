import 'dart:async';

import 'package:firebase_database/firebase_database.dart';
import 'package:flutter/foundation.dart';

import '../models/cash.dart';
import '../utils/firebase_map.dart';
import '../utils/offline_write.dart';
import 'cash_center.dart';
import 'tenant_scope.dart';

String _clip(String s, int max) {
  final t = s.trim();
  return t.length <= max ? t : t.substring(0, max);
}

/// Bir nechta kassa harakatini BITTA yozuvga yig'adi.
///
/// Sof Dart — Firebase'siz sinovdan o'tadi. Bir qoldiq yo'liga bir necha
/// harakat tegsa (masalan chiqim tahririda: eskisi qaytadi, yangisi
/// yoziladi) o'zgarishlar JAMLANADI — bitta `update` da bir kalit ikki
/// marta bo'la olmaydi.
class CashBatch {
  final _moves = <String, Map<String, Object?>>{};
  final _deltas = <String, double>{};
  final _names = <String, String>{};

  /// Harakat qo'shadi. [key] — `cash_moves` ostidagi yangi (push) kalit.
  void move({
    required String key,
    required CashMoveKind kind,
    required double amount,
    required PayMethod method,
    CashSource? source,
    String employeeId = '',
    String employeeName = '',
    required String byId,
    required String byName,
    int? orderId,
    String? expenseId,
    String? paymentId,
    String? category,
    String? note,
  }) {
    if (!amount.isFinite || amount <= 0) return;
    final value = amount.roundToDouble();
    if (value <= 0) return;
    final m = CashMove(
      id: key,
      at: 0,
      kind: kind,
      amount: value,
      method: method,
      source: source,
      employeeId: employeeId,
    );
    _moves[key] = {
      'at': ServerValue.timestamp,
      'kind': kind.key,
      'amount': value,
      'method': method.key,
      if (source != null) 'source': source.key,
      if (employeeId.isNotEmpty) 'employeeId': employeeId,
      if (employeeName.trim().isNotEmpty)
        'employeeName': _clip(employeeName, 120),
      'byId': byId,
      'byName': _clip(byName.isEmpty ? 'Xodim' : byName, 120),
      if (orderId != null) 'orderId': orderId,
      if (expenseId != null && expenseId.isNotEmpty)
        'expenseId': _clip(expenseId, 64),
      if (paymentId != null && paymentId.isNotEmpty)
        'paymentId': _clip(paymentId, 64),
      if (category != null && category.trim().isNotEmpty)
        'category': _clip(category, 60),
      if (note != null && note.trim().isNotEmpty) 'note': _clip(note, 300),
    };
    _add('cash_balance/kassa/${method.key}', m.kassaDelta);
    if (employeeId.isNotEmpty) {
      _add('cash_balance/hand/$employeeId/${method.key}', m.handDelta);
      if (m.handDelta != 0 && employeeName.trim().isNotEmpty) {
        _names['cash_balance/hand/$employeeId/name'] =
            _clip(employeeName, 120);
      }
    }
  }

  void _add(String path, double delta) {
    if (delta == 0) return;
    final next = (_deltas[path] ?? 0) + delta;
    if (next == 0) {
      _deltas.remove(path);
    } else {
      _deltas[path] = next;
    }
  }

  bool get isEmpty => _moves.isEmpty;

  /// Sinov uchun: qoldiq yo'li → o'zgarish.
  Map<String, double> get deltas => Map.unmodifiable(_deltas);

  /// Sinov uchun: yozilgan harakatlar.
  Map<String, Map<String, Object?>> get moves => Map.unmodifiable(_moves);

  /// Biznes ildiziga nisbatan `update` xaritasi.
  Map<String, Object?> toUpdate() => {
        for (final e in _moves.entries) 'cash_moves/${e.key}': e.value,
        for (final e in _deltas.entries) e.key: ServerValue.increment(e.value),
        ..._names,
      };
}

/// Kassa: qoldiq, jurnal va pul harakatlari.
class CashService {
  CashService({TenantScope? scope}) : _scope = scope ?? TenantScope.current;

  final TenantScope _scope;

  /// 2026-12 qoidalari joylangan — kassa yozuvlari ruxsat etilgan.
  static bool get enabled => CashCenter.instance.ready.value;

  /// Yangi harakat kaliti (push kalit — vaqt bo'yicha tartiblanadi).
  String newKey() => _scope.ref('cash_moves').push().key!;

  // ------------------------------------------------------------ o'qish

  /// Davrdagi harakatlar — eng yangisi birinchi. `at` indeksi bilan.
  Stream<List<CashMove>> streamMoves(DateTime from, DateTime to) => _scope
      .ref('cash_moves')
      .orderByChild('at')
      .startAt(from.millisecondsSinceEpoch)
      .endAt(to.millisecondsSinceEpoch)
      .onValue
      .map((e) => parseMoves(e.snapshot.value));

  /// Bitta xodim bilan bog'liq oxirgi harakatlar.
  Stream<List<CashMove>> streamEmployeeMoves(String employeeId,
          {int limit = 60}) =>
      _scope
          .ref('cash_moves')
          .orderByChild('employeeId')
          .equalTo(employeeId)
          .limitToLast(limit)
          .onValue
          .map((e) => parseMoves(e.snapshot.value));

  // ------------------------------------------------------------ yozish

  /// Batch'ni yozadi — "yubor va kutma": internet bo'lmasa navbatda
  /// turadi (persistence yoqilgan — ilova yopilsa ham yo'qolmaydi).
  Future<void> commit(CashBatch batch) async {
    if (batch.isEmpty) return;
    await awaitOrQueue(_scope.root.update(batch.toUpdate()));
  }

  /// Xodim mijozdan pul oldi — uning qo'lidagi pulga qo'shiladi.
  ///
  /// Buyurtma tranzaksiyasi TASDIQLANGACH chaqiriladi (ikki marta
  /// yozilmasin). Kutilmaydi — topshirish ekrani bunga bog'liq emas.
  void collect({
    required String employeeId,
    required String employeeName,
    required PayMethod method,
    required double amount,
    required int orderId,
    String? note,
  }) {
    if (!enabled || employeeId.isEmpty || amount <= 0) return;
    final batch = CashBatch()
      ..move(
        key: newKey(),
        kind: CashMoveKind.collect,
        amount: amount,
        method: method,
        employeeId: employeeId,
        employeeName: employeeName,
        byId: employeeId,
        byName: employeeName,
        orderId: orderId,
        note: note,
      );
    unawaited(commit(batch).catchError((Object e) {
      debugPrint('Olingan pul kassa hisobiga yozilmadi: $e');
    }));
  }

  /// Xodim qo'lidagi pulni kassaga qabul qilish.
  Future<void> accept({
    required String employeeId,
    required String employeeName,
    required CashPair amount,
    required String byId,
    required String byName,
  }) async {
    final batch = CashBatch();
    for (final method in PayMethod.values) {
      final value = amount.of(method);
      if (value <= 0) continue;
      batch.move(
        key: newKey(),
        kind: CashMoveKind.accept,
        amount: value,
        method: method,
        employeeId: employeeId,
        employeeName: employeeName,
        byId: byId,
        byName: byName,
      );
    }
    await commit(batch);
  }

  /// Qo'lda kirim yoki kassadan pul olish (xarajat emas).
  Future<void> manual({
    required bool income,
    required double amount,
    required PayMethod method,
    required String note,
    required String byId,
    required String byName,
  }) async {
    final batch = CashBatch()
      ..move(
        key: newKey(),
        kind: income ? CashMoveKind.income : CashMoveKind.withdraw,
        amount: amount,
        method: method,
        source: CashSource.kassa,
        byId: byId,
        byName: byName,
        note: note,
      );
    await commit(batch);
  }
}

/// `cash_moves` snapshot'i → harakatlar (eng yangisi birinchi).
List<CashMove> parseMoves(Object? raw) {
  final out = <CashMove>[];
  for (final e in asFirebaseMap(raw).entries) {
    final m = CashMove.fromMap(e.key, e.value);
    if (m != null) out.add(m);
  }
  out.sort((a, b) => b.at.compareTo(a.at));
  return out;
}
