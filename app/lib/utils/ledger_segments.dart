import '../models/payroll.dart' show dayKey;
import 'date_utils.dart';

/// Davrning bir bo'lagi: yoki BUTUN OY (oylik nusxadan bitta o'qish),
/// yoki ketma-ket KUNLAR.
class LedgerSegment {
  const LedgerSegment.month(this.month)
      : from = null,
        to = null;

  const LedgerSegment.days(DateTime this.from, DateTime this.to)
      : month = null;

  /// "202612" — butun oy.
  final String? month;

  /// Kunlar oralig'i (ikkalasi ham kun boshi).
  final DateTime? from;
  final DateTime? to;

  bool get isMonth => month != null;

  /// Bo'lakdagi kunlar ro'yxati.
  List<DateTime> get days {
    if (isMonth) return const [];
    final out = <DateTime>[];
    for (var d = from!; !d.isAfter(to!); d = DateTime(d.year, d.month, d.day + 1)) {
      out.add(d);
    }
    return out;
  }

  @override
  String toString() =>
      isMonth ? 'M($month)' : 'D(${dayKey(from!)}..${dayKey(to!)})';
}

String _month6(DateTime d) => '${d.year}${d.month.toString().padLeft(2, '0')}';

/// Davrni o'qish bo'laklariga ajratadi.
///
/// To'liq qamralgan oy — oylik nusxadan (`work_months`) bitta o'qish,
/// lekin faqat [monthsFrom] dan boshlab: oylik nusxa yangi qoidalar
/// joylangan oyning KEYINGISIDAN to'liq (undan oldingi oylarda faqat
/// kunlik yozuvlar bor). Qolgan qismlar — kunlar.
List<LedgerSegment> ledgerSegments(
  DateTime start,
  DateTime end, {
  String? monthsFrom,
  DateTime? now,
}) {
  final first = startOfDay(start);
  final last = startOfDay(end);
  if (last.isBefore(first)) return const [];
  final today = startOfDay(now ?? DateTime.now());
  final out = <LedgerSegment>[];
  var m = DateTime(first.year, first.month);
  while (!m.isAfter(DateTime(last.year, last.month))) {
    final monthStart = DateTime(m.year, m.month);
    final monthEnd = DateTime(m.year, m.month + 1, 0);
    final segStart = first.isAfter(monthStart) ? first : monthStart;
    final segEnd = last.isBefore(monthEnd) ? last : monthEnd;
    final coversAll = segStart == monthStart &&
        (segEnd == monthEnd ||
            (segEnd == today && monthEnd.isAfter(today)));
    final key = _month6(m);
    final mirrored = monthsFrom != null && key.compareTo(monthsFrom) >= 0;
    if (coversAll && mirrored) {
      out.add(LedgerSegment.month(key));
    } else {
      // Ketma-ket kunlar bo'lagi oldingisiga qo'shiladi.
      final prev = out.isEmpty ? null : out.last;
      if (prev != null &&
          !prev.isMonth &&
          DateTime(prev.to!.year, prev.to!.month, prev.to!.day + 1) ==
              segStart) {
        out
          ..removeLast()
          ..add(LedgerSegment.days(prev.from!, segEnd));
      } else {
        out.add(LedgerSegment.days(segStart, segEnd));
      }
    }
    m = DateTime(m.year, m.month + 1);
  }
  return out;
}
