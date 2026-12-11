import 'package:cscrm/l10n/script.dart';
import 'package:cscrm/models/access_preset.dart';
import 'package:cscrm/models/employee.dart';
import 'package:cscrm/models/payroll.dart';
import 'package:cscrm/models/staff_permission.dart';
import 'package:cscrm/models/work_section.dart';
import 'package:cscrm/screens/admin/employee_access_screen.dart';
import 'package:cscrm/screens/admin/employee_form_screen.dart';
import 'package:cscrm/screens/admin/widgets/access_editor.dart';
import 'package:cscrm/services/employee_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Xodim yaratish va vakolat berish (2026-12-11): familiya yo'q, maosh
/// ixtiyoriy, vakolatlar ekranda tanlanib BITTA so'rov bilan saqlanadi.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<void> open(WidgetTester tester, Widget screen,
      {Size size = const Size(1080, 2340), double ratio = 3}) async {
    tester.view.physicalSize = size;
    tester.view.devicePixelRatio = ratio;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(home: screen));
    await tester.pumpAndSettle();
  }

  /// Ekran asosiy sahifadan ochiladi — saqlangach o'zi yopilishi uchun.
  Future<void> openPushed(WidgetTester tester, Widget screen) async {
    await open(
      tester,
      Builder(
        builder: (context) => Scaffold(
          body: Center(
            child: TextButton(
              onPressed: () => Navigator.of(context)
                  .push(MaterialPageRoute(builder: (_) => screen)),
              child: const Text('ochish'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('ochish'));
    await tester.pumpAndSettle();
  }

  Finder formField(String label) => find
      .ancestor(
          of: find.textContaining(t(label)), matching: find.byType(TextField))
      .first;

  Future<void> tapVisible(WidgetTester tester, Finder f) async {
    await tester.ensureVisible(f);
    await tester.pumpAndSettle();
    await tester.tap(f);
    await tester.pumpAndSettle();
  }

  Future<void> fillInfo(WidgetTester tester) async {
    await tester.enterText(formField('Ism'), 'Jasur');
    await tester.enterText(formField('Telefon raqami'), '90 123 45 67');
    await tester.enterText(formField('PIN-kod'), '48217395');
    // Kursor maydoni o'zini ko'rinadigan joyga keyingi kadrda oladi.
    await tester.pumpAndSettle();
  }

  final submit = find.text(t('Xodimni qo\'shish'));

  group('Yangi xodim', () {
    testWidgets('familiya so\'ralmaydi', (tester) async {
      await open(tester, EmployeeFormScreen(service: _FakeEmployees()));
      expect(find.textContaining(t('Familiya')), findsNothing);
      expect(formField('Ism'), findsOneWidget);
    });

    testWidgets('vakolat va maosh tanlanadi — server bilan BITTA so\'rov',
        (tester) async {
      final service = _FakeEmployees();
      await open(tester, EmployeeFormScreen(service: service));
      await fillInfo(tester);

      // Andoza + qo'shimcha vakolat: hech biri serverga bormaydi.
      await tapVisible(tester, find.byKey(const ValueKey('preset-washer')));
      await tapVisible(tester, find.text(t(StaffPermission.viewPhone.label)));
      expect(service.calls, isEmpty);

      // Ishbayi — ish turi bo'limdan o'zi tanlanadi (Yuvish → yuvish).
      await tapVisible(tester, find.byKey(const ValueKey('pay-piece')));

      await tester.tap(submit);
      await tester.pumpAndSettle();

      expect(service.calls, ['create']);
      final c = service.lastCreate!;
      expect(c.name, 'Jasur');
      expect(c.pin, '48217395');
      expect(c.sections, {WorkSection.yuvish});
      expect(c.permissions, {
        StaffPermission.measure,
        StaffPermission.comment,
        StaffPermission.viewPhone,
      });
      expect(c.pay!.type, SalaryType.piece);
      expect(c.pay!.pieces, {PieceKind.wash});

      // Kirish ma'lumotlari ko'rsatiladi — egasi xodimga aytadi.
      expect(find.text(t('Xodim qo\'shildi')), findsOneWidget);
      expect(find.text('4821 7395'), findsOneWidget);
    });

    testWidgets('maosh "Keyinroq" — maosh yuborilmaydi', (tester) async {
      final service = _FakeEmployees();
      await open(tester, EmployeeFormScreen(service: service));
      await fillInfo(tester);
      await tester.tap(submit);
      await tester.pumpAndSettle();
      expect(service.calls, ['create']);
      expect(service.lastCreate!.pay, isNull);
      expect(service.lastCreate!.sections, isEmpty);
    });

    testWidgets('qat\'iy oylik summasiz yuborilmaydi', (tester) async {
      final service = _FakeEmployees();
      await open(tester, EmployeeFormScreen(service: service));
      await fillInfo(tester);
      await tapVisible(tester, find.byKey(const ValueKey('pay-fixed')));
      await tester.tap(submit);
      await tester.pumpAndSettle();
      expect(find.text(t('Oylik summani kiriting')), findsOneWidget);
      expect(service.calls, isEmpty);
    });

    testWidgets('band raqam — xato telefon maydoni ostida', (tester) async {
      final service = _FakeEmployees()
        ..error = EmployeeServiceException(
          'Bu telefon raqamli xodim allaqachon mavjud.',
          code: 'phone_taken',
        );
      await open(tester, EmployeeFormScreen(service: service));
      await fillInfo(tester);
      await tester.tap(submit);
      await tester.pumpAndSettle();
      final phone = tester.widget<TextField>(formField('Telefon raqami'));
      expect(phone.decoration!.errorText, contains(t('allaqachon mavjud')));
    });

    testWidgets('to\'ldirilgan formadan chiqishda so\'raladi', (tester) async {
      await openPushed(tester, EmployeeFormScreen(service: _FakeEmployees()));
      await tester.enterText(formField('Ism'), 'Jasur');
      await tester.pageBack();
      await tester.pumpAndSettle();
      expect(find.text(t('Saqlamasdan chiqasizmi?')), findsOneWidget);
      await tester.tap(find.text(t('Chiqish')));
      await tester.pumpAndSettle();
      expect(find.byType(EmployeeFormScreen), findsNothing);
    });
  });

  group('Vakolatlarni o\'zgartirish', () {
    final employee = Employee(
      id: 'e1',
      firstName: 'Jasur',
      phone: '998901234567',
      active: true,
      createdAt: 0,
      createdBy: 'owner',
      sections: const {WorkSection.yuvish},
      permissions: const {StaffPermission.measure},
    );

    testWidgets('belgilar bosilganda yozilmaydi; "Saqlash" — bitta yozuv',
        (tester) async {
      final service = _FakeEmployees();
      await openPushed(
          tester, EmployeeAccessScreen(employee: employee, service: service));

      FilledButton save() => tester.widget<FilledButton>(
          find.widgetWithText(FilledButton, t('Saqlash')));
      expect(save().onPressed, isNull, reason: 'o\'zgarish yo\'q');

      await tapVisible(tester, find.text(t(WorkSection.qadoqlash.label)));
      await tapVisible(tester, find.text(t(StaffPermission.rewash.label)));
      await tapVisible(tester, find.text(t(StaffPermission.measure.label)));
      expect(service.calls, isEmpty);
      expect(find.textContaining(t('3 ta o\'zgarish')), findsOneWidget);

      await tester.tap(find.widgetWithText(FilledButton, t('Saqlash')));
      await tester.pumpAndSettle();
      expect(service.calls, ['access']);
      expect(
          service.lastAccess!.$1, {WorkSection.yuvish, WorkSection.qadoqlash});
      expect(service.lastAccess!.$2, {StaffPermission.rewash});
      expect(find.byType(EmployeeAccessScreen), findsNothing);
    });

    testWidgets('"Bekor qilish" tanlovni qaytaradi', (tester) async {
      final service = _FakeEmployees();
      await openPushed(
          tester, EmployeeAccessScreen(employee: employee, service: service));
      await tapVisible(tester, find.text(t(WorkSection.ombor.label)));
      await tester.tap(find.text(t('Bekor qilish')));
      await tester.pumpAndSettle();
      expect(find.text(t('O\'zgarish yo\'q')), findsOneWidget);
      expect(service.calls, isEmpty);
    });
  });

  group('Vakolat tanlash vidjeti', () {
    Widget editor({double width = 400}) => MaterialApp(
          home: Scaffold(
            body: SingleChildScrollView(
              child: Center(
                child: SizedBox(
                  width: width,
                  child: AccessEditor(
                    sections: const {WorkSection.yuvish},
                    permissions: StaffPermission.values.toSet(),
                    onChanged: (_, __) {},
                  ),
                ),
              ),
            ),
          ),
        );

    testWidgets('tor ekran va katta shriftda matn sig\'adi', (tester) async {
      tester.view.physicalSize = const Size(320, 3000);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      tester.platformDispatcher.textScaleFactorTestValue = 1.4;
      addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
      await tester.pumpWidget(editor(width: 320));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      // Izohlar qisqartirilmaydi.
      final hint =
          tester.widget<Text>(find.text(t(StaffPermission.handExpense.hint)));
      expect(hint.maxLines, isNull);
      expect(hint.overflow, isNot(TextOverflow.ellipsis));
    });

    testWidgets('keng ekranda guruhlar ikki ustunda', (tester) async {
      tester.view.physicalSize = const Size(1200, 2400);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(editor(width: 900));
      await tester.pumpAndSettle();
      final sections = tester.getTopLeft(find.text(t('Bo\'limlar')));
      final orders = tester.getTopLeft(find.text(t('Buyurtmalar')));
      expect((sections.dy - orders.dy).abs(), lessThan(4));
      expect(orders.dx, greaterThan(sections.dx + 300));
    });
  });

  group('Modellar', () {
    test('har bir vakolat bitta guruhda', () {
      final all = [for (final g in PermissionGroup.values) ...g.members];
      expect(all.toSet(), StaffPermission.values.toSet());
      expect(all.length, StaffPermission.values.length);
    });

    test('andozalar: kalitlar takrorlanmaydi, "Menejer" — hammasi', () {
      expect(AccessPreset.all.map((p) => p.key).toSet().length,
          AccessPreset.all.length);
      expect(
        AccessPreset.manager.matches(
            WorkSection.values.toSet(), StaffPermission.values.toSet()),
        isTrue,
      );
      expect(
        AccessPreset.washer
            .matches({WorkSection.yuvish}, {StaffPermission.measure}),
        isFalse,
      );
    });

    test('bo\'limga mos ishbayi turlari', () {
      expect(defaultPiecesFor({WorkSection.yuvish, WorkSection.yangi}),
          {PieceKind.wash, PieceKind.dispatch});
      expect(defaultPiecesFor({WorkSection.ombor}), isEmpty);
    });

    test('familiya: eski yozuvda ko\'rsatiladi, yangisida yozilmaydi', () {
      final old = Employee.fromMap('e1', {
        'firstName': 'Ali',
        'lastName': 'Valiyev',
        'phone': '998901234567',
      });
      expect(old.fullName, 'Ali Valiyev');
      final fresh = Employee.fromMap('e2', {'firstName': 'Jasur'});
      expect(fresh.fullName, 'Jasur');
      expect(fresh.toMap().containsKey('lastName'), isFalse);
    });

    test('vakolatlar bitta yozuvda: berilgani true, olingani o\'chiriladi', () {
      final u = EmployeeService.accessUpdate(
        {WorkSection.yuvish},
        {StaffPermission.kassa},
      );
      expect(u['sections/yuvish'], isTrue);
      expect(u.containsKey('sections/qadoqlash'), isTrue);
      expect(u['sections/qadoqlash'], isNull);
      expect(u['permissions/kassa'], isTrue);
      expect(u['permissions/discount'], isNull);
      expect(
          u.length, WorkSection.values.length + StaffPermission.values.length);
    });

    test('serverga maosh: tur bo\'yicha keraksizi yuborilmaydi', () {
      expect(
        EmployeeService.payBody(const StaffPay(
            type: SalaryType.fixed,
            monthly: 3000000,
            pieces: {PieceKind.wash})),
        {'type': 'fixed', 'monthly': 3000000.0, 'pieces': <String>[]},
      );
      expect(
        EmployeeService.payBody(const StaffPay(
            type: SalaryType.piece, monthly: 500, pieces: {PieceKind.pack})),
        {
          'type': 'piece',
          'monthly': 0,
          'pieces': ['pack']
        },
      );
    });
  });
}

class _Create {
  _Create(this.name, this.pin, this.sections, this.permissions, this.pay);
  final String name;
  final String pin;
  final Set<WorkSection> sections;
  final Set<StaffPermission> permissions;
  final StaffPay? pay;
}

class _FakeEmployees extends Fake implements EmployeeService {
  final calls = <String>[];
  _Create? lastCreate;
  (Set<WorkSection>, Set<StaffPermission>)? lastAccess;
  EmployeeServiceException? error;

  @override
  Future<CreatedEmployee> createEmployee({
    required String name,
    required String phone,
    required String pin,
    Set<WorkSection> sections = const {},
    Set<StaffPermission> permissions = const {},
    StaffPay? pay,
  }) async {
    if (error != null) throw error!;
    calls.add('create');
    lastCreate = _Create(name, pin, {...sections}, {...permissions}, pay);
    return CreatedEmployee(id: 'new', paySaved: pay != null);
  }

  @override
  Future<bool> setAccess(
    String id, {
    required Set<WorkSection> sections,
    required Set<StaffPermission> permissions,
  }) async {
    calls.add('access');
    lastAccess = ({...sections}, {...permissions});
    return true;
  }
}
