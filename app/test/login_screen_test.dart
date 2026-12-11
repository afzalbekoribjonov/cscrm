import 'dart:async';

import 'package:cscrm/l10n/script.dart';
import 'package:cscrm/screens/auth/login_screen.dart';
import 'package:cscrm/services/auth_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Kirish oynasi: telefon klaviaturasi bilan PIN, xato xabari, server
/// uyg'onayotgani haqidagi yozuv, oxirgi rol va raqamni eslab qolish.
///
/// Muvaffaqiyatli kirish bu yerda sinalmaydi — u Firebase'ga ulangan
/// asosiy ekranni ochadi.
void main() {
  late _FakeBackend backend;

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    backend = _FakeBackend();
  });

  Future<void> open(WidgetTester tester) async {
    tester.view.physicalSize = const Size(1080, 2340);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(home: LoginScreen(service: backend)));
    await tester.pumpAndSettle();
  }

  Finder field(String label) =>
      find.widgetWithText(TextField, t(label)).first;

  FilledButton submit(WidgetTester tester) =>
      tester.widget<FilledButton>(find.widgetWithText(FilledButton, t('Kirish')));

  testWidgets('PIN maydoniga faqat raqam yoziladi va u yashirin', (tester) async {
    await open(tester);
    await tester.enterText(field('PIN-kod'), '12ab34');
    await tester.pump();

    final pin = tester.widget<TextField>(field('PIN-kod'));
    expect(pin.controller!.text, '1234');
    expect(pin.obscureText, isTrue);
    expect(pin.keyboardType, TextInputType.number);
    expect(pin.enableIMEPersonalizedLearning, isFalse);
  });

  testWidgets('telefon va PIN to\'liq bo\'lmaguncha tugma o\'chiq',
      (tester) async {
    await open(tester);
    expect(submit(tester).onPressed, isNull);

    await tester.enterText(field('Telefon raqami'), '901234567');
    await tester.pump();
    expect(submit(tester).onPressed, isNull);

    await tester.enterText(field('PIN-kod'), '482');
    await tester.pump();
    expect(submit(tester).onPressed, isNull, reason: '3 raqam yetmaydi');

    // Eski 4 xonali PIN bilan kirish ishlayveradi.
    await tester.enterText(field('PIN-kod'), '4821');
    await tester.pump();
    expect(submit(tester).onPressed, isNotNull);
  });

  testWidgets('telefon raqami chiroyli formatlanadi', (tester) async {
    await open(tester);
    await tester.enterText(field('Telefon raqami'), '+998901234567');
    await tester.pump();
    expect(tester.widget<TextField>(field('Telefon raqami')).controller!.text,
        '90 123 45 67');
  });

  testWidgets('xato PIN: xabar chiqadi, PIN tozalanadi', (tester) async {
    backend.employeeError = AuthFailure('PIN-kod noto\'g\'ri.');
    await open(tester);

    await tester.enterText(field('Telefon raqami'), '901234567');
    await tester.enterText(field('PIN-kod'), '48213907');
    await tester.pump();
    await tester.tap(find.widgetWithText(FilledButton, t('Kirish')));
    await tester.pumpAndSettle();

    expect(backend.employeeCalls.single, ('+998901234567', '48213907'));
    expect(find.text(t('PIN-kod noto\'g\'ri.')), findsOneWidget);
    expect(tester.widget<TextField>(field('PIN-kod')).controller!.text, isEmpty);
  });

  testWidgets('server sekin javob bersa — "ishga tushmoqda" yozuvi',
      (tester) async {
    final pending = Completer<SignInResult>();
    backend.employeePending = pending;
    await open(tester);

    await tester.enterText(field('Telefon raqami'), '901234567');
    await tester.enterText(field('PIN-kod'), '48213907');
    await tester.pump();
    await tester.tap(find.widgetWithText(FilledButton, t('Kirish')));
    await tester.pump();

    final note = find.textContaining(t('Server ishga tushmoqda'));
    expect(note, findsNothing);
    await tester.pump(const Duration(seconds: 5));
    expect(note, findsOneWidget);

    pending.completeError(AuthFailure('Ulanib bo\'lmadi.'));
    await tester.pumpAndSettle();
    expect(note, findsNothing);
    expect(find.text(t('Ulanib bo\'lmadi.')), findsOneWidget);
  });

  testWidgets('boshqaruvchi: login va parol bilan', (tester) async {
    backend.ownerError = AuthFailure('Login yoki parol noto\'g\'ri.');
    await open(tester);

    await tester.tap(find.text(t('Boshqaruvchi')));
    await tester.pumpAndSettle();
    expect(field('Login'), findsOneWidget);

    await tester.enterText(field('Login'), 'egasi');
    await tester.enterText(field('Parol'), 'maxfiy-parol');
    await tester.pump();
    await tester.tap(find.widgetWithText(FilledButton, t('Kirish')));
    await tester.pumpAndSettle();

    expect(backend.ownerCalls.single, ('egasi', 'maxfiy-parol'));
    expect(find.text(t('Login yoki parol noto\'g\'ri.')), findsOneWidget);
    expect(tester.widget<TextField>(field('Parol')).controller!.text, isEmpty);
  });

  testWidgets('oxirgi rol va xodim raqami eslab qolinadi', (tester) async {
    SharedPreferences.setMockInitialValues({
      'login_last_role': 0,
      'login_last_phone': '901234567',
    });
    await open(tester);
    expect(tester.widget<TextField>(field('Telefon raqami')).controller!.text,
        '90 123 45 67');

    SharedPreferences.setMockInitialValues({'login_last_role': 1});
    await tester.pumpWidget(const SizedBox());
    await open(tester);
    expect(field('Parol'), findsOneWidget);
  });

  testWidgets('iPhone veb: "Bosh ekranga qo\'shish" maslahati, yopilsa '
      'qaytib chiqmaydi', (tester) async {
    tester.view.physicalSize = const Size(1080, 2340);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
        home: LoginScreen(service: backend, forceInstallHint: true)));
    await tester.pumpAndSettle();
    expect(find.text(t('Ilova kabi ishlating')), findsOneWidget);

    await tester.tap(find.byTooltip(t('Yopish')));
    await tester.pumpAndSettle();
    expect(find.text(t('Ilova kabi ishlating')), findsNothing);
    final prefs = await SharedPreferences.getInstance();
    expect(prefs.getBool('login_install_hint_closed'), isTrue);
  });

  testWidgets('Android ilovada maslahat chiqmaydi', (tester) async {
    await open(tester);
    expect(find.text(t('Ilova kabi ishlating')), findsNothing);
  });

  testWidgets('namuna biznes nomi ko\'rinmaydi', (tester) async {
    await open(tester);
    expect(find.textContaining('Nihol'), findsNothing);
    expect(find.textContaining('nihol'), findsNothing);
  });
}

class _FakeBackend implements SignInBackend {
  final employeeCalls = <(String, String)>[];
  final ownerCalls = <(String, String)>[];
  Object? employeeError;
  Object? ownerError;
  Completer<SignInResult>? employeePending;

  @override
  Future<SignInResult> employeeSignIn({
    required String phone,
    required String pin,
    String? tenantId,
  }) async {
    employeeCalls.add((phone, pin));
    if (employeePending != null) return employeePending!.future;
    throw employeeError ?? AuthFailure('sinov');
  }

  @override
  Future<SignInResult> ownerSignIn({
    required String login,
    required String password,
  }) async {
    ownerCalls.add((login, password));
    throw ownerError ?? AuthFailure('sinov');
  }
}
