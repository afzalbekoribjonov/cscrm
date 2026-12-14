import 'package:cscrm/models/payroll.dart';
import 'package:cscrm/utils/payroll_math.dart';
import 'package:flutter_test/flutter_test.dart';

/// "Oylik hisob" kartasi qatorlari: yig'indisi DOIM "Jami hisoblangan"ga
/// teng bo'lishi kerak — aks holda xodim kartadagi raqamlarni qo'shib,
/// jamini noto'g'ri deb o'ylaydi.
void main() {
  WorkTally tally({bool rewashFine = true}) => WorkTally.fromMap({
        'wash': {'m2': 124.5, 'kichik': 4},
        'washN': 10,
        'washPay': 186750,
        'packN': 3,
        'packPay': 6000,
        'deliverN': 2,
        'deliverSum': 400000,
        'deliverPay': 20000,
        'pickupN': 3,
        'pickupSum': 600000,
        'pickupPay': 18000,
        'createN': 5,
        'createPay': 15000,
        'dispatchN': 1,
        'dispatchPay': 4000,
        'rewashN': 1,
        'rewashPay': 9000,
        if (rewashFine) 'rewashFine': 10000,
      });

  PayrollAdjustment adj(AdjustmentKind kind, double amount) =>
      PayrollAdjustment(
          id: kind.name,
          employeeId: 'e1',
          amount: amount,
          kind: kind,
          month: '2026-12',
          at: 1);

  double sum(List<AccountEntry> lines) =>
      lines.fold(0.0, (s, l) => s + l.signed);

  test("barcha ish turlari, bonus va jarimalar — yig'indi = jami", () {
    final row = MonthPayroll(
      employeeId: 'e1',
      name: 'Ali',
      pay: const StaffPay(
          type: SalaryType.mixed, monthly: 2000000, pieces: {...PieceKind.values}),
      work: tally(),
      payments: const [],
      adjustments: [
        adj(AdjustmentKind.bonus, 50000),
        adj(AdjustmentKind.reward, 30000),
        adj(AdjustmentKind.fine, 20000),
      ],
    );
    final lines = accountLines(row);
    expect(sum(lines), row.accrued);
    expect(lines.map((l) => l.label), [
      'Qat\'iy oylik',
      'Yuvish',
      'Qayta yuvish ushlanmasi',
      'Qadoqlash',
      'Yetkazish',
      'Olib kelish',
      'Dispetcherlik',
      'Bonus',
      'Mukofot',
      'Jarima',
      'Qayta yuvish jarimasi',
    ]);
  });

  test('dastavchik: olib kelish ulushi alohida qator', () {
    final row = MonthPayroll(
      employeeId: 'e1',
      name: 'Jasur',
      pay: const StaffPay(
          type: SalaryType.piece, monthly: 0, pieces: {PieceKind.courier}),
      work: tally(rewashFine: false),
      payments: const [],
    );
    final lines = accountLines(row);
    expect(lines.map((l) => l.label), ['Yetkazish', 'Olib kelish']);
    expect(lines[1].amount, 18000);
    expect(lines[1].caption, startsWith('3 ta buyurtma · '));
    expect(sum(lines), row.accrued);
    expect(row.accrued, 20000 + 18000);
  });

  test("qat'iy oylik: ishbayi qatorlari yo'q", () {
    final row = MonthPayroll(
      employeeId: 'e1',
      name: '',
      pay: const StaffPay(
          type: SalaryType.fixed, monthly: 3000000, pieces: {PieceKind.wash}),
      work: tally(rewashFine: false),
      payments: const [],
    );
    final lines = accountLines(row);
    expect(lines.map((l) => l.label), ['Qat\'iy oylik']);
    expect(sum(lines), row.accrued);
  });

  test("maosh turi yo'q: faqat qo'lda yozilganlar", () {
    final row = MonthPayroll(
      employeeId: 'e1',
      name: '',
      pay: null,
      work: tally(rewashFine: false),
      payments: const [],
      adjustments: [adj(AdjustmentKind.bonus, 50000)],
    );
    expect(accountLines(row).map((l) => l.label), ['Bonus']);
    expect(sum(accountLines(row)), row.accrued);
  });
}
