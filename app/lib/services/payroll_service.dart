import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_database/firebase_database.dart';

import '../models/cash.dart';
import '../models/payroll.dart';
import '../utils/firebase_map.dart';
import '../utils/offline_write.dart';
import 'cash_center.dart';
import 'cash_service.dart';
import 'tenant_scope.dart';

/// Maosh bo'limi hali ochilmagan (baza qoidalari yangilanmagan) yoki
/// saqlab bo'lmadi — foydalanuvchiga tushunarli xabar bilan.
class PayrollException implements Exception {
  const PayrollException(this.message, {this.unavailable = false});

  final String message;

  /// Tizim hali yangilanmagan — bo'lim umuman ishlamaydi.
  final bool unavailable;

  @override
  String toString() => message;
}

PayrollException _friendly(Object error, String action) {
  if (error is FirebaseException && error.code == 'permission-denied') {
    return const PayrollException(
      'Maosh bo\'limi tizim yangilangach ishlaydi. Birozdan keyin qayta '
      'urinib ko\'ring.',
      unavailable: true,
    );
  }
  if (error is TimeoutException) {
    return PayrollException(
        'Internet aloqasi yo\'q. $action aloqa tiklanganda saqlanadi.');
  }
  return PayrollException('$action saqlanmadi. Qayta urinib ko\'ring.');
}

/// Maosh ma'lumotlari — FAQAT biznes egasi uchun (narxlardan tashqari:
/// ularni hamma o'qiydi, qarang: [PayrollCenter]).
class PayrollService {
  PayrollService({TenantScope? scope}) : _scope = scope ?? TenantScope.current;

  final TenantScope _scope;

  Stream<T> _guard<T>(Stream<T> stream) => stream.handleError(
        (Object e) => throw _friendly(e, 'Ma\'lumot'),
        test: (e) => e is FirebaseException,
      );

  // ------------------------------------------------------------- narxlar

  Stream<PayrollRates> streamRates() => _guard(_scope
      .ref('payroll_rates')
      .onValue
      .map((e) => PayrollRates.fromMap(e.snapshot.value)));

  Future<void> saveRates(PayrollRates rates) async {
    try {
      await awaitOrFail(
        _scope.ref('payroll_rates').set({
          ...rates.toMap(extended: CashCenter.instance.ready.value),
          'updatedAt': ServerValue.timestamp,
        }),
        timeout: const Duration(seconds: 10),
      );
    } catch (e) {
      throw _friendly(e, 'Narxlar');
    }
  }

  // ------------------------------------------------- xodim maosh sozlamasi

  Stream<Map<String, StaffPay>> streamStaff() =>
      _guard(_scope.ref('payroll_staff').onValue.map((e) {
        final raw = asFirebaseMap(e.snapshot.value);
        return {
          for (final entry in raw.entries)
            if (entry.value is Map) entry.key: StaffPay.fromMap(entry.value),
        };
      }));

  Future<void> saveStaff(String employeeId, StaffPay pay) async {
    try {
      await awaitOrFail(
        _scope.ref('payroll_staff/$employeeId').set({
          ...pay.toMap(),
          'updatedAt': ServerValue.timestamp,
        }),
        timeout: const Duration(seconds: 10),
      );
    } catch (e) {
      throw _friendly(e, 'Maosh sozlamasi');
    }
  }

  // ---------------------------------------------------------- ish hisobi

  /// Kunlar oralig'idagi ish: kun ("20261120") → xodim → yig'indi.
  ///
  /// Kalit bo'yicha so'rov — indeks shart emas. Bir oy = 30 ta kichik
  /// yozuv, tarixdagi minglab yozuv o'rniga.
  Stream<Map<String, Map<String, WorkTally>>> streamWorkDays(
    DateTime from,
    DateTime to,
  ) =>
      _guard(_scope
          .ref('work_days')
          .orderByKey()
          .startAt(dayKey(from))
          .endAt(dayKey(to))
          .onValue
          .map((e) => parseWorkDays(e.snapshot.value)));

  /// Bir oyning ishi: xodim → yig'indi (`work_months`, BITTA o'qish).
  Stream<Map<String, WorkTally>> streamWorkMonth(DateTime month) => _guard(
      _scope.ref('work_months/${month6(month)}').onValue.map((e) {
        final raw = asFirebaseMap(e.snapshot.value);
        return {
          for (final entry in raw.entries)
            if (entry.value is Map) entry.key: WorkTally.fromMap(entry.value),
        };
      }));

  // ------------------------------------------------ xodimning o'zi uchun

  /// Xodimning o'z kunlik ishi (Faoliyatim).
  Stream<WorkTally> streamMyDay(String employeeId, DateTime day) => _guard(
      _scope
          .ref('work_days/${dayKey(day)}/$employeeId')
          .onValue
          .map((e) => WorkTally.fromMap(e.snapshot.value)));

  /// Xodimning o'z oylik ishi.
  Stream<WorkTally> streamMyMonth(String employeeId, DateTime month) => _guard(
      _scope
          .ref('work_months/${month6(month)}/$employeeId')
          .onValue
          .map((e) => WorkTally.fromMap(e.snapshot.value)));

  /// Xodimning o'z maosh turi (null — sozlanmagan).
  Stream<StaffPay?> streamMyStaff(String employeeId) => _guard(_scope
      .ref('payroll_staff/$employeeId')
      .onValue
      .map((e) => e.snapshot.value is Map
          ? StaffPay.fromMap(e.snapshot.value)
          : null));

  /// Xodimga ko'rinadigan oylik xulosa (avans, bonus, jarima, yopilganmi).
  Stream<PayrollSelf> streamMySelf(String employeeId, String month) => _guard(
      _scope
          .ref('payroll_self/$employeeId/$month')
          .onValue
          .map((e) => PayrollSelf.fromMap(e.snapshot.value)));

  // ------------------------------------------------------------ to'lovlar

  Stream<List<PayrollPayment>> streamPayments(String month) =>
      _guard(_scope
          .ref('payroll_payments')
          .orderByChild('month')
          .equalTo(month)
          .onValue
          .map((e) {
        final raw = asFirebaseMap(e.snapshot.value);
        final list = <PayrollPayment>[
          for (final entry in raw.entries)
            if (entry.value is Map)
              PayrollPayment.fromMap(entry.key, entry.value as Map),
        ]..sort((a, b) => b.at.compareTo(a.at));
        return list;
      }));

  Stream<List<PayrollAdjustment>> streamAdjustments(String month) =>
      _guard(_scope
          .ref('payroll_adjustments')
          .orderByChild('month')
          .equalTo(month)
          .onValue
          .map((e) {
        final raw = asFirebaseMap(e.snapshot.value);
        final list = <PayrollAdjustment>[
          for (final entry in raw.entries)
            if (PayrollAdjustment.fromMap(entry.key, entry.value) != null)
              PayrollAdjustment.fromMap(entry.key, entry.value)!,
        ]..sort((a, b) => b.at.compareTo(a.at));
        return list;
      }));

  /// Barcha yopilgan oylar: oy → xodim → hisob. Tugun kichik (oylar ×
  /// xodimlar), xodim kalendaridagi yashil oylar shundan.
  Stream<Map<String, Map<String, MonthClose>>> streamCloses() =>
      _guard(_scope.ref('payroll_closed').onValue.map((e) {
        final out = <String, Map<String, MonthClose>>{};
        for (final m in asFirebaseMap(e.snapshot.value).entries) {
          final byEmployee = <String, MonthClose>{};
          for (final x in asFirebaseMap(m.value).entries) {
            final c = MonthClose.fromMap(x.value);
            if (c != null) byEmployee[x.key] = c;
          }
          if (byEmployee.isNotEmpty) out[m.key] = byEmployee;
        }
        return out;
      }));

  Future<void> _write(Map<String, Object?> update, String action) async {
    try {
      await awaitOrFail(
        _scope.root.update(update),
        timeout: const Duration(seconds: 10),
      );
    } catch (e) {
      throw _friendly(e, action);
    }
  }

  /// Avans yoki oylik berish. Kassa yoqilgan bo'lsa — pul kassadan
  /// chiqim bo'lib yoziladi va xodim xulosasi yangilanadi (BITTA yozuvda).
  Future<void> addPayment({
    required String employeeId,
    String employeeName = '',
    required double amount,
    required PaymentKind kind,
    required String month,
    String note = '',
    String byId = '',
    String byName = '',
    PayMethod method = PayMethod.naqd,
  }) async {
    final key = _scope.ref('payroll_payments').push().key!;
    final cash = CashService.enabled;
    final batch = CashBatch();
    if (cash) {
      batch.move(
        key: CashService(scope: _scope).newKey(),
        kind: CashMoveKind.salary,
        amount: amount,
        method: method,
        source: CashSource.kassa,
        employeeId: employeeId,
        employeeName: employeeName,
        byId: byId,
        byName: byName,
        paymentId: key,
        note: '${kind.label} · $month',
      );
    }
    await _write({
      'payroll_payments/$key': {
        'employeeId': employeeId,
        'amount': amount,
        'kind': kind.key,
        'month': month,
        'at': ServerValue.timestamp,
        if (note.trim().isNotEmpty) 'note': note.trim(),
        if (byName.isNotEmpty) 'byName': byName,
        if (cash) 'method': method.key,
      },
      if (cash) ...batch.toUpdate(),
      if (cash)
        'payroll_self/$employeeId/$month/${kind.key}':
            ServerValue.increment(amount),
    }, 'To\'lov');
  }

  /// To'lovni o'chirish: kassadan berilgan bo'lsa pul kassaga qaytadi.
  Future<void> deletePayment(
    PayrollPayment p, {
    String employeeName = '',
    String byId = '',
    String byName = '',
  }) async {
    final cash = CashService.enabled;
    final batch = CashBatch();
    if (cash && p.method != null) {
      batch.move(
        key: CashService(scope: _scope).newKey(),
        kind: CashMoveKind.salaryBack,
        amount: p.amount,
        method: PayMethod.fromKey(p.method),
        source: CashSource.kassa,
        employeeId: p.employeeId,
        employeeName: employeeName,
        byId: byId,
        byName: byName,
        paymentId: p.id,
        note: '${p.kind.label} bekor qilindi · ${p.month}',
      );
    }
    await _write({
      'payroll_payments/${p.id}': null,
      if (cash) ...batch.toUpdate(),
      if (cash && p.method != null)
        'payroll_self/${p.employeeId}/${p.month}/${p.kind.key}':
            ServerValue.increment(-p.amount),
    }, 'O\'chirish');
  }

  /// Bonus, mukofot yoki jarima (pul harakati emas).
  Future<void> addAdjustment({
    required String employeeId,
    required double amount,
    required AdjustmentKind kind,
    required String month,
    String note = '',
    String byName = '',
  }) async {
    final key = _scope.ref('payroll_adjustments').push().key!;
    await _write({
      'payroll_adjustments/$key': {
        'employeeId': employeeId,
        'amount': amount,
        'kind': kind.key,
        'month': month,
        'at': ServerValue.timestamp,
        if (note.trim().isNotEmpty) 'note': note.trim(),
        if (byName.isNotEmpty) 'byName': byName,
      },
      'payroll_self/$employeeId/$month/${kind.key}':
          ServerValue.increment(amount),
    }, kind.label);
  }

  Future<void> deleteAdjustment(PayrollAdjustment a) => _write({
        'payroll_adjustments/${a.id}': null,
        'payroll_self/${a.employeeId}/${a.month}/${a.kind.key}':
            ServerValue.increment(-a.amount),
      }, 'O\'chirish');

  /// Oyni yopish: qolgan oylik kassadan beriladi (agar qolgan bo'lsa) va
  /// oy yopilgan deb belgilanadi — hammasi BITTA yozuvda.
  Future<void> closeMonth({
    required String employeeId,
    required String employeeName,
    required String month,
    required double accrued,
    required double paidBefore,
    required PayMethod method,
    required String byId,
    required String byName,
  }) async {
    final remaining = (accrued - paidBefore).roundToDouble();
    final payKey = _scope.ref('payroll_payments').push().key!;
    final batch = CashBatch();
    if (remaining > 0) {
      batch.move(
        key: CashService(scope: _scope).newKey(),
        kind: CashMoveKind.salary,
        amount: remaining,
        method: method,
        source: CashSource.kassa,
        employeeId: employeeId,
        employeeName: employeeName,
        byId: byId,
        byName: byName,
        paymentId: payKey,
        note: 'Oylik · $month (oy yopildi)',
      );
    }
    await _write({
      if (remaining > 0) ...{
        'payroll_payments/$payKey': {
          'employeeId': employeeId,
          'amount': remaining,
          'kind': PaymentKind.salary.key,
          'month': month,
          'at': ServerValue.timestamp,
          'note': 'Oy yopildi',
          if (byName.isNotEmpty) 'byName': byName,
          'method': method.key,
        },
        ...batch.toUpdate(),
        'payroll_self/$employeeId/$month/salary':
            ServerValue.increment(remaining),
      },
      'payroll_closed/$month/$employeeId': {
        'at': ServerValue.timestamp,
        'accrued': accrued,
        'paid': paidBefore + (remaining > 0 ? remaining : 0),
        if (byName.isNotEmpty) 'byName': byName,
      },
      'payroll_self/$employeeId/$month/closedAt': ServerValue.timestamp,
    }, 'Oyni yopish');
  }

  /// Yopilgan oyni qayta ochish (xato yopilganda). To'lovlar qoladi.
  Future<void> reopenMonth(String employeeId, String month) => _write({
        'payroll_closed/$month/$employeeId': null,
        'payroll_self/$employeeId/$month/closedAt': null,
      }, 'Qayta ochish');
}

/// "202612" — oylik yig'indi kaliti.
String month6(DateTime d) => '${d.year}${d.month.toString().padLeft(2, '0')}';

/// `work_days` snapshot'ini o'qiydi. Buzilgan yozuv o'tkazib yuboriladi.
Map<String, Map<String, WorkTally>> parseWorkDays(Object? raw) {
  final out = <String, Map<String, WorkTally>>{};
  for (final day in asFirebaseMap(raw).entries) {
    if (day.key.length != 8 || day.value is! Map) continue;
    final byEmployee = <String, WorkTally>{};
    for (final e in asFirebaseMap(day.value).entries) {
      if (e.value is! Map) continue;
      byEmployee[e.key] = WorkTally.fromMap(e.value);
    }
    out[day.key] = byEmployee;
  }
  return out;
}
