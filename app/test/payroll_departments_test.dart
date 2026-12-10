import 'package:cscrm/models/employee.dart';
import 'package:cscrm/models/payroll.dart';
import 'package:cscrm/models/work_section.dart';
import 'package:cscrm/screens/payroll/payroll_widgets.dart';
import 'package:flutter_test/flutter_test.dart';

/// Maosh ro'yxatidagi bo'limlar: xodim asosan qaysi ishdan ishlab topsa —
/// o'sha bo'limda chiqadi. "Buyurtma qabul qilish" vakolati ko'pchilikka
/// qo'shimcha beriladi, shuning uchun u o'zi xodimni dispetcher qilmaydi.
void main() {
  Employee employee(String id, Set<WorkSection> sections) => Employee(
        id: id,
        firstName: id,
        lastName: '',
        phone: '',
        active: true,
        createdAt: 0,
        createdBy: 'owner',
        sections: sections,
      );

  MonthPayroll row(
    String id, {
    Set<PieceKind> pieces = const {},
    double wash = 0,
    double pack = 0,
    double deliverPay = 0,
    double createPay = 0,
    bool configured = true,
  }) =>
      MonthPayroll(
        employeeId: id,
        name: id,
        pay: configured
            ? StaffPay(type: SalaryType.piece, pieces: pieces)
            : null,
        work: WorkTally.fromMap({
          'washPay': wash,
          'packPay': pack,
          'deliverPay': deliverPay,
          'createPay': createPay,
        }),
        payments: const [],
      );

  List<String> titles(List<PayrollDepartment> groups) => [
        for (final g in groups)
          '${g.title}: ${g.rows.map((r) => r.employeeId).join(',')}'
      ];

  test('buyurtma qabul qila oladigan yuvuvchi — Yuvuvchilarda', () {
    final groups = payrollDepartments(
      [
        row('jasur',
            pieces: {PieceKind.wash, PieceKind.dispatch},
            wash: 180000,
            createPay: 6000),
        row('sardor',
            pieces: {PieceKind.courier, PieceKind.dispatch},
            deliverPay: 90000,
            createPay: 6000),
        row('malika',
            pieces: {PieceKind.pack, PieceKind.dispatch},
            pack: 50000,
            createPay: 99000),
      ],
      [
        employee('jasur', {WorkSection.yangi, WorkSection.yuvish}),
        employee('sardor',
            {WorkSection.yangi, WorkSection.yetgazma, WorkSection.ombor}),
        employee('malika', {WorkSection.yangi, WorkSection.qadoqlash}),
      ],
    );
    // Malika dispetcherlikdan ko'proq topgan.
    expect(titles(groups), [
      'Dispetcherlar: malika',
      'Yuvuvchilar: jasur',
      'Dastavchiklar: sardor',
    ]);
    // Boshqa vakolatlari belgi bo'lib ko'rinadi.
    final washers = groups.firstWhere((g) => g.title == 'Yuvuvchilar');
    expect(washers.roles['jasur'], [WorkSection.yangi.shortLabel]);
  });

  test("hali ishlamagan — maoshidagi ish turi, sozlanmagan — vakolati", () {
    final groups = payrollDepartments(
      [
        row('yangi1', pieces: {PieceKind.pack}),
        row('yangi2', configured: false),
        row('yangi3', configured: false),
      ],
      [
        employee('yangi1', {WorkSection.yangi, WorkSection.qadoqlash}),
        employee('yangi2', {WorkSection.yangi, WorkSection.yetgazma}),
        employee('yangi3', const {}),
      ],
    );
    expect(titles(groups), [
      'Qadoqlovchilar: yangi1',
      'Dastavchiklar: yangi2',
      'Boshqalar: yangi3',
    ]);
  });
}
