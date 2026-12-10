import 'package:cscrm/models/cash.dart';
import 'package:cscrm/models/expense.dart';
import 'package:cscrm/models/payroll.dart';
import 'package:cscrm/services/cash_service.dart';
import 'package:cscrm/utils/delivery_stats.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  group('kassa harakatlari (CashMove)', () {
    CashMove m(CashMoveKind kind, {CashSource? source}) => CashMove(
          id: 'x',
          at: 0,
          kind: kind,
          amount: 1000,
          method: PayMethod.naqd,
          source: source,
          employeeId: 'e1',
        );

    test("to'lov olindi — faqat qo'ldagi pul o'sadi", () {
      final c = m(CashMoveKind.collect);
      expect(c.kassaDelta, 0);
      expect(c.handDelta, 1000);
    });

    test("kassaga qabul — qo'ldan kassaga o'tadi", () {
      final a = m(CashMoveKind.accept);
      expect(a.kassaDelta, 1000);
      expect(a.handDelta, -1000);
    });

    test("chiqim: kassadan yoki qo'ldagi puldan", () {
      expect(m(CashMoveKind.expense, source: CashSource.kassa).kassaDelta, -1000);
      expect(m(CashMoveKind.expense, source: CashSource.kassa).handDelta, 0);
      expect(m(CashMoveKind.expense, source: CashSource.hand).kassaDelta, 0);
      expect(m(CashMoveKind.expense, source: CashSource.hand).handDelta, -1000);
      expect(m(CashMoveKind.expenseBack, source: CashSource.hand).handDelta, 1000);
    });

    test('maosh kassadan chiqadi, bekor qilinsa qaytadi', () {
      expect(m(CashMoveKind.salary).kassaDelta, -1000);
      expect(m(CashMoveKind.salaryBack).kassaDelta, 1000);
      expect(m(CashMoveKind.salary).handDelta, 0);
    });

    test("noma'lum tur o'qilmaydi", () {
      expect(CashMove.fromMap('a', {'kind': 'hack', 'amount': 5}), isNull);
      expect(CashMove.fromMap('a', 'x'), isNull);
    });

    test("xulosa: kirim, chiqim va olingan pul alohida", () {
      final s = CashSummary.of([
        m(CashMoveKind.collect),
        m(CashMoveKind.accept),
        m(CashMoveKind.expense, source: CashSource.kassa),
        CashMove(
            id: 'k',
            at: 0,
            kind: CashMoveKind.income,
            amount: 5000,
            method: PayMethod.karta),
      ]);
      expect(s.inflow.naqd, 1000);
      expect(s.inflow.karta, 5000);
      expect(s.outflow.naqd, 1000);
      expect(s.collected.naqd, 1000);
      expect(s.net, 5000);
    });
  });

  group('kassa yozuvi (CashBatch)', () {
    test("bitta yo'lga tushgan o'zgarishlar jamlanadi", () {
      final b = CashBatch()
        ..move(
            key: 'k1',
            kind: CashMoveKind.expenseBack,
            amount: 50000,
            method: PayMethod.naqd,
            source: CashSource.kassa,
            byId: 'u1',
            byName: 'Boss')
        ..move(
            key: 'k2',
            kind: CashMoveKind.expense,
            amount: 70000,
            method: PayMethod.naqd,
            source: CashSource.kassa,
            byId: 'u1',
            byName: 'Boss');
      expect(b.deltas, {'cash_balance/kassa/naqd': -20000});
      expect(b.moves.keys, ['k1', 'k2']);
    });

    test("qo'ldagi puldan chiqim — kassaga tegmaydi", () {
      final b = CashBatch()
        ..move(
            key: 'k1',
            kind: CashMoveKind.expense,
            amount: 30000,
            method: PayMethod.karta,
            source: CashSource.hand,
            employeeId: 'e1',
            employeeName: 'Sardor',
            byId: 'e1',
            byName: 'Sardor');
      expect(b.deltas, {'cash_balance/hand/e1/karta': -30000});
      final update = b.toUpdate();
      expect(update['cash_balance/hand/e1/name'], 'Sardor');
      expect((update['cash_moves/k1'] as Map)['source'], 'hand');
    });

    test("qabul qilish: qo'ldan kassaga", () {
      final b = CashBatch()
        ..move(
            key: 'k1',
            kind: CashMoveKind.accept,
            amount: 400000,
            method: PayMethod.naqd,
            employeeId: 'e1',
            employeeName: 'Sardor',
            byId: 'u1',
            byName: 'Boss');
      expect(b.deltas, {
        'cash_balance/kassa/naqd': 400000,
        'cash_balance/hand/e1/naqd': -400000,
      });
    });

    test("nol yoki manfiy summa yozilmaydi", () {
      final b = CashBatch()
        ..move(
            key: 'k1',
            kind: CashMoveKind.income,
            amount: 0,
            method: PayMethod.naqd,
            byId: 'u1',
            byName: 'Boss')
        ..move(
            key: 'k2',
            kind: CashMoveKind.income,
            amount: -5,
            method: PayMethod.naqd,
            byId: 'u1',
            byName: 'Boss');
      expect(b.isEmpty, isTrue);
      expect(b.toUpdate(), isEmpty);
    });
  });

  group("to'lov usuli", () {
    test("to'lov yorlig'idan usul", () {
      expect(PayMethod.fromPaymentLabel(cashPaymentLabel), PayMethod.naqd);
      expect(PayMethod.fromPaymentLabel(cardPaymentLabel), PayMethod.karta);
      expect(PayMethod.fromPaymentLabel(null), PayMethod.naqd);
    });
  });

  group('qoldiq', () {
    test("kassa va qo'llar o'qiladi", () {
      final b = CashBalance.fromMap({
        'kassa': {'naqd': 100, 'karta': 50},
        'hand': {
          'e1': {'naqd': 30, 'karta': 0, 'name': 'Sardor'},
          'e2': {'naqd': 0.4},
        },
      });
      expect(b.kassa.total, 150);
      expect(b.handOf('e1').name, 'Sardor');
      expect(b.handOf('e1').hasMoney, isTrue);
      expect(b.handOf('e2').hasMoney, isFalse);
      expect(b.inHands.naqd, closeTo(30.4, 1e-9));
      expect(b.handOf('yoq').total, 0);
    });
  });

  group('chiqim turkumlari', () {
    test("'Boshqa' doim bor va oxirida", () {
      final list = ExpenseCategory.normalize(const [
        ExpenseCategory(id: 'b', name: 'B', sort: 2),
        ExpenseCategory(id: 'a', name: 'A', sort: 1),
      ]);
      expect(list.map((c) => c.id), ['a', 'b', ExpenseCategory.otherId]);
    });

    test("eski (turkumsiz) chiqim — 'Boshqa'", () {
      final e = Expense.fromMap('x', {'title': 'Non', 'amount': 5000});
      expect(e.categoryKey, ExpenseCategory.otherId);
      expect(e.source, isNull);
      expect(e.cash, isFalse);
    });
  });

  group('maosh qo\'shimchalari', () {
    test('bonus, mukofot va jarima jami hisoblanganga ta\'sir qiladi', () {
      final p = MonthPayroll(
        employeeId: 'e1',
        name: 'Ali',
        pay: const StaffPay(type: SalaryType.fixed, monthly: 1000000),
        work: WorkTally(),
        payments: const [
          PayrollPayment(
              id: 'p1',
              employeeId: 'e1',
              amount: 300000,
              kind: PaymentKind.advance,
              month: '2026-12',
              at: 0),
        ],
        adjustments: const [
          PayrollAdjustment(
              id: 'a1',
              employeeId: 'e1',
              amount: 100000,
              kind: AdjustmentKind.bonus,
              month: '2026-12',
              at: 0),
          PayrollAdjustment(
              id: 'a2',
              employeeId: 'e1',
              amount: 50000,
              kind: AdjustmentKind.fine,
              month: '2026-12',
              at: 0),
        ],
      );
      expect(p.accrued, 1050000);
      expect(p.advances, 300000);
      expect(p.remaining, 750000);
    });

    test('maosh hisobi 2026-yil dekabrdan boshlanadi', () {
      expect(isPayrollMonth(DateTime(2026, 11)), isFalse);
      expect(isPayrollMonth(DateTime(2026, 12, 31)), isTrue);
      expect(isPayrollMonth(DateTime(2027, 1)), isTrue);
    });

    test("kvitansiya kuni o'tgan oyda bo'lsa — bugun", () {
      expect(effectiveDay('20261128', '20261203'), '20261203');
      expect(effectiveDay('20261201', '20261203'), '20261201');
    });

    test('olib kelish va dispetcher ulushi', () {
      const rates = PayrollRates(
        pickupPct: 3,
        dispatcherMode: DispatcherMode.percent,
        dispatcherValue: 2,
      );
      expect(rates.pickupPay(200000), 6000);
      expect(rates.dispatchPay(200000), 4000);
      const fixed = PayrollRates(
          dispatcherMode: DispatcherMode.fixed, dispatcherValue: 5000);
      expect(fixed.dispatchPay(999999), 5000);
    });

    test("qadoqlanmaydigan xizmat — qadoqlash narxi 0", () {
      const r = ProductRate(pack: 1000, noPack: true);
      expect(r.packFor(null), 0);
      expect(r.toMap().containsKey('pack'), isFalse);
      expect(ProductRate.fromMap(r.toMap()).noPack, isTrue);
    });
  });
}
