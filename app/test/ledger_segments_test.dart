import 'package:cscrm/utils/ledger_segments.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  final now = DateTime(2027, 3, 15, 10);

  test('bitta kun — kunlar bo\'lagi', () {
    final s = ledgerSegments(DateTime(2027, 3, 15), DateTime(2027, 3, 15),
        monthsFrom: '202701', now: now);
    expect(s.map((e) => e.toString()), ['D(20270315..20270315)']);
  });

  test('to\'liq oylar — oylik nusxa, joriy oy bugungacha ham to\'liq', () {
    final s = ledgerSegments(DateTime(2027, 1, 1), DateTime(2027, 3, 15),
        monthsFrom: '202701', now: now);
    expect(s.map((e) => e.toString()), ['M(202701)', 'M(202702)', 'M(202703)']);
  });

  test('nusxa ishonchsiz oylar — kunlar, ketma-ket bo\'laklar birlashadi', () {
    final s = ledgerSegments(DateTime(2026, 11, 20), DateTime(2027, 1, 31),
        monthsFrom: '202701', now: now);
    expect(s.map((e) => e.toString()),
        ['D(20261120..20261231)', 'M(202701)']);
  });

  test('oy o\'rtasidan boshlangan oraliq — kunlar', () {
    final s = ledgerSegments(DateTime(2027, 1, 10), DateTime(2027, 2, 28),
        monthsFrom: '202701', now: now);
    expect(s.map((e) => e.toString()), ['D(20270110..20270131)', 'M(202702)']);
    expect(s.first.days.length, 22);
  });

  test('qoidalar yo\'q — faqat kunlar', () {
    final s = ledgerSegments(DateTime(2027, 1, 1), DateTime(2027, 2, 28),
        now: now);
    expect(s.map((e) => e.toString()), ['D(20270101..20270228)']);
  });
}
