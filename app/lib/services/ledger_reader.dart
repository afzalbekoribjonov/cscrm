import 'dart:async';

import '../models/payroll.dart';
import '../ui/range_picker.dart';
import '../utils/combine_streams.dart';
import '../utils/date_utils.dart';
import '../utils/ledger_segments.dart';
import 'cash_center.dart';
import 'payroll_service.dart';
import 'tenant_scope.dart';

/// Ish hisobini (`work_days` / `work_months`) istalgan davr uchun o'qiydi.
///
/// Firebase'ni tejash uchun davr bo'laklarga ajratiladi: oylik nusxa
/// ishonchli bo'lgan TO'LIQ oylar — bitta o'qish (31 kun o'rniga), qolgan
/// kunlar — kunlik yozuvlardan. "Bugun" — bitta kichik tugun.
class LedgerReader {
  LedgerReader({PayrollService? payroll, TenantScope? scope})
      : _payroll = payroll ?? PayrollService(scope: scope),
        _scope = scope ?? TenantScope.current;

  final PayrollService _payroll;
  final TenantScope _scope;

  List<LedgerSegment> _segments(DateRange range) => ledgerSegments(
        range.start,
        range.end,
        monthsFrom: CashCenter.instance.monthsFrom,
      );

  /// Boshqaruvchi uchun: davrdagi butun jamoa ishi (xodim → yig'indi).
  Stream<Map<String, WorkTally>> streamTeam(DateRange range) {
    final parts = <Stream<Map<String, WorkTally>>>[
      for (final seg in _segments(range))
        if (seg.isMonth)
          _payroll.streamWorkMonth(_monthOf(seg.month!))
        else
          _payroll
              .streamWorkDays(seg.from!, seg.to!)
              .map((days) => mergeTeamDays(days.values)),
    ];
    return combineLatestList(parts, mergeTeamDays);
  }

  /// Xodimning o'zi uchun: davrdagi o'z ishi.
  ///
  /// Xodim butun `work_days` ni o'qiy olmaydi (faqat o'z yozuvini) —
  /// shu sabab kunlar alohida o'qiladi; to'liq oylar esa oylik
  /// nusxadan bitta o'qish bilan.
  Stream<WorkTally> streamMine(String employeeId, DateRange range) {
    final parts = <Stream<WorkTally>>[
      for (final seg in _segments(range))
        if (seg.isMonth)
          _payroll.streamMyMonth(employeeId, _monthOf(seg.month!))
        else
          for (final day in seg.days) _payroll.streamMyDay(employeeId, day),
    ];
    return combineLatestList(parts, (list) {
      final total = WorkTally();
      for (final t in list) {
        total.addAll(t);
      }
      return total;
    });
  }

  TenantScope get scope => _scope;
}

DateTime _monthOf(String month6) => DateTime(
      int.parse(month6.substring(0, 4)),
      int.parse(month6.substring(4, 6)),
    );

/// Bir nechta (kun yoki oy) jamoa yig'indisini xodim bo'yicha qo'shadi.
Map<String, WorkTally> mergeTeamDays(Iterable<Map<String, WorkTally>> parts) {
  final out = <String, WorkTally>{};
  for (final part in parts) {
    for (final e in part.entries) {
      (out[e.key] ??= WorkTally()).addAll(e.value);
    }
  }
  return out;
}

/// Davr bugungi kunni o'z ichiga oladimi.
bool rangeIncludesToday(DateRange range, {DateTime? now}) =>
    range.contains(startOfDay(now ?? DateTime.now()));
