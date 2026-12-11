import 'package:cscrm/l10n/script.dart';
import 'package:cscrm/models/employee.dart';
import 'package:cscrm/models/staff_permission.dart';
import 'package:cscrm/models/work_section.dart';
import 'package:cscrm/screens/admin/employee_form_screen.dart';
import 'package:cscrm/screens/lock/app_lock_screen.dart';
import 'package:cscrm/screens/settings/change_account_pin_screen.dart';
import 'package:cscrm/screens/settings/set_app_pin_screen.dart';
import 'package:cscrm/services/api_client.dart';
import 'package:cscrm/services/app_lock_service.dart';
import 'package:cscrm/services/employee_service.dart';
import 'package:cscrm/services/pin_status_center.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// PIN kiritiladigan ekranlar — endi telefonning o'z raqamli klaviaturasi.
void main() {
  setUp(() => SharedPreferences.setMockInitialValues({}));

  Future<void> open(WidgetTester tester, Widget screen) async {
    tester.view.physicalSize = const Size(1080, 2340);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(home: screen));
    await tester.pumpAndSettle();
  }

  Finder field(String label) =>
      find.widgetWithText(TextField, t(label)).first;

  // Majburiy maydon yorlig'i "Ism *" ko'rinishida (`requiredLabel`).
  Finder formField(String label) => find
      .ancestor(of: find.textContaining(t(label)), matching: find.byType(TextField))
      .first;

  group('PIN-kodni o\'zgartirish (hisob)', () {
    testWidgets('yangi PIN 8 raqamdan kam yoki oson bo\'lsa — serverga '
        'yuborilmaydi', (tester) async {
      final api = _FakeApi();
      await open(tester, ChangeAccountPinScreen(client: api));

      await tester.enterText(field('Joriy PIN-kod'), '4821');
      await tester.enterText(field('Yangi PIN-kod'), '1234567');
      await tester.enterText(field('Yangi PIN-kodni takrorlang'), '1234567');
      await tester.tap(find.text(t('Saqlash')));
      await tester.pumpAndSettle();
      expect(find.textContaining(t('Kamida 8 ta raqam')), findsOneWidget);

      await tester.enterText(field('Yangi PIN-kod'), '12345678');
      await tester.enterText(field('Yangi PIN-kodni takrorlang'), '12345678');
      await tester.tap(find.text(t('Saqlash')));
      await tester.pumpAndSettle();
      expect(find.textContaining(t('Juda oson PIN')), findsOneWidget);

      await tester.enterText(field('Yangi PIN-kodni takrorlang'), '48213906');
      await tester.enterText(field('Yangi PIN-kod'), '48213907');
      await tester.tap(find.text(t('Saqlash')));
      await tester.pumpAndSettle();
      expect(find.text(t('PIN-kodlar mos kelmadi')), findsOneWidget);

      expect(api.posts, isEmpty);
    });

    testWidgets('to\'g\'ri PIN — server tekshiradi; joriy xato bo\'lsa '
        'o\'sha maydonda xabar', (tester) async {
      final api = _FakeApi()
        ..error = ApiException('Joriy PIN noto\'g\'ri.', code: 'wrong_pin');
      await open(tester, ChangeAccountPinScreen(client: api));

      await tester.enterText(field('Joriy PIN-kod'), '4821');
      await tester.enterText(field('Yangi PIN-kod'), '48213907');
      await tester.enterText(field('Yangi PIN-kodni takrorlang'), '48213907');
      await tester.tap(find.text(t('Saqlash')));
      await tester.pumpAndSettle();

      expect(api.posts.single.$1, '/api/v1/employees/me/pin');
      expect(api.posts.single.$2, {'currentPin': '4821', 'newPin': '48213907'});
      expect(find.text(t('Joriy PIN noto\'g\'ri.')), findsOneWidget);
      expect(tester.widget<TextField>(field('Joriy PIN-kod')).controller!.text,
          isEmpty);
    });
  });

  group('Ilova qulfi', () {
    testWidgets('PIN o\'rnatish: takrorlash mos kelishi shart', (tester) async {
      final lock = AppLockService.instance;
      await open(tester, SetAppPinScreen(service: lock));

      await tester.enterText(field('Yangi PIN-kod'), '4821');
      await tester.enterText(field('PIN-kodni takrorlang'), '4822');
      await tester.tap(find.text(t('Saqlash')));
      await tester.pumpAndSettle();
      expect(find.text(t('PIN-kodlar mos kelmadi')), findsOneWidget);
      expect(await lock.isEnabled(), isFalse);

      await tester.enterText(field('PIN-kodni takrorlang'), '4821');
      await tester.tap(find.text(t('Saqlash')));
      await tester.pumpAndSettle();
      expect(await lock.verify('4821'), isTrue);
    });

    testWidgets('qulf: xato PIN rad etiladi, to\'g\'risi ochadi',
        (tester) async {
      final lock = AppLockService.instance;
      await lock.setPin('4821');
      var unlocked = false;
      await open(
          tester, AppLockScreen(service: lock, onUnlocked: () => unlocked = true));

      final pin = tester.widget<TextField>(find.byType(TextField));
      expect(pin.keyboardType, TextInputType.number);
      expect(pin.obscureText, isTrue);

      await tester.enterText(find.byType(TextField), '4822');
      await tester.tap(find.text(t('Ochish')));
      await tester.pumpAndSettle();
      expect(unlocked, isFalse);
      expect(find.text(t('PIN xato')), findsOneWidget);

      await tester.enterText(find.byType(TextField), '4821');
      await tester.tap(find.text(t('Ochish')));
      // Ochilgach qulf ekranini ota-vidjet olib tashlaydi; bu yerda u qoladi
      // va aylanib turgan belgi "tinchimaydi" — shuning uchun pumpAndSettle emas.
      await tester.pump();
      await tester.pump();
      expect(unlocked, isTrue);
    });
  });

  group('Xodim formasi', () {
    testWidgets('yangi xodim: PIN 8–12 raqam, oson emas', (tester) async {
      final service = _FakeEmployees();
      await open(tester, EmployeeFormScreen(service: service));

      await tester.enterText(formField('Ism'), 'Ali');
      await tester.enterText(formField('Familiya'), 'Valiyev');
      await tester.enterText(formField('Telefon raqami'), '+998 90 123 45 67');
      await tester.enterText(formField('PIN-kod'), '4821');
      await tester.ensureVisible(find.text(t('Qo\'shish')));
      await tester.tap(find.text(t('Qo\'shish')));
      await tester.pumpAndSettle();
      expect(find.textContaining(t('Kamida 8 ta raqam')), findsOneWidget);

      await tester.enterText(formField('PIN-kod'), '11111111');
      await tester.tap(find.text(t('Qo\'shish')));
      await tester.pumpAndSettle();
      expect(find.textContaining(t('Juda oson PIN')), findsOneWidget);
      expect(service.created, isEmpty);
    });

    testWidgets('"Yaratish" tasodifiy kuchli PIN tuzadi va ko\'rsatadi',
        (tester) async {
      final service = _FakeEmployees();
      await open(tester, EmployeeFormScreen(service: service));

      await tester.tap(find.text(t('Yaratish')));
      await tester.pump();
      final pin = tester.widget<TextField>(formField('PIN-kod'));
      expect(pin.controller!.text, matches(RegExp(r'^\d{8}$')));
      expect(pin.obscureText, isFalse, reason: 'egasi xodimga aytishi kerak');

      await tester.enterText(formField('Ism'), 'Ali');
      await tester.enterText(formField('Familiya'), 'Valiyev');
      await tester.enterText(formField('Telefon raqami'), '+998 90 123 45 67');
      await tester.ensureVisible(find.text(t('Qo\'shish')));
      await tester.tap(find.text(t('Qo\'shish')));
      await tester.pumpAndSettle();
      expect(service.created.single, pin.controller!.text);
    });

    testWidgets('tahrirlash: eski PIN eslatmasi va bo\'sh PIN — o\'zgarmaydi',
        (tester) async {
      PinStatusCenter.instance.debugSet({'e1'});
      addTearDown(PinStatusCenter.instance.clear);
      final service = _FakeEmployees();
      await open(
        tester,
        EmployeeFormScreen(
          service: service,
          employee: Employee(
            id: 'e1',
            firstName: 'Ali',
            lastName: 'Valiyev',
            phone: '+998901234567',
            active: true,
            createdAt: 0,
            createdBy: 'owner',
          ),
        ),
      );
      expect(find.textContaining(t('eski talabda')), findsOneWidget);

      await tester.ensureVisible(find.text(t('Saqlash')));
      await tester.tap(find.text(t('Saqlash')));
      await tester.pumpAndSettle();
      expect(service.pinsSet, isEmpty);
      expect(service.updated, ['e1']);
    });
  });
}

class _FakeApi extends Fake implements ApiClient {
  final posts = <(String, Map<String, Object?>)>[];
  Object? error;

  @override
  Future<Map<String, dynamic>> post(
    String path, {
    Map<String, Object?> body = const {},
    bool withAuth = true,
  }) async {
    posts.add((path, body));
    if (error != null) throw error!;
    return {'ok': true};
  }
}

class _FakeEmployees extends Fake implements EmployeeService {
  final created = <String>[];
  final pinsSet = <String>[];
  final updated = <String>[];

  @override
  Future<String> createEmployee({
    required String firstName,
    required String lastName,
    required String phone,
    required String pin,
    List<WorkSection> sections = const [],
    List<StaffPermission> permissions = const [],
  }) async {
    created.add(pin);
    return 'new';
  }

  @override
  Future<void> updateEmployee({
    required String id,
    required String firstName,
    required String lastName,
  }) async {
    updated.add(id);
  }

  @override
  Future<void> setPin({required String id, required String pin}) async {
    pinsSet.add(pin);
  }
}
