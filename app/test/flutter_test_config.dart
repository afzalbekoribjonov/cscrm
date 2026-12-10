import 'dart:async';

import 'package:cscrm/l10n/script.dart';
import 'package:cscrm/services/app_version.dart';

/// Testlardan OLDIN bir marta ishga tushadi (Flutter buni o'zi topadi).
///
/// Ilova matni ekranda to'g'ri tipografiya bilan chiziladi ("Bo‘lim",
/// "ma’lumot"). Sinovlarda ham aynan shu holat — lotin yozuvi — standart.
Future<void> testExecutable(FutureOr<void> Function() testMain) async {
  ScriptController.instance.value = UzScript.latin;
  // Versiya plagini sinov muhitida javob bermaydi (so'rov osilib qolardi) —
  // build "noma'lum": so'rovlar `x-app-build` sarlavhasisiz ketadi.
  AppVersion.debugSet();
  await testMain();
}
