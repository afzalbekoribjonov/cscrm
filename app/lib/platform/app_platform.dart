import 'package:flutter/foundation.dart';

import 'web_env_stub.dart' if (dart.library.js_interop) 'web_env_web.dart'
    as web_env;

/// Ilova qayerda ishlayapti.
///
/// Bitta kod — Android ilovasi va work.cscrm.uz veb-versiyasi (iPhone
/// uchun). Farqlar shu yerda yig'ilgan, ekranlar to'g'ridan-to'g'ri
/// `kIsWeb` ni tekshirmasin.
class AppPlatform {
  const AppPlatform._();

  /// Brauzerda (work.cscrm.uz).
  static const isWeb = kIsWeb;

  /// Serverga `x-app-platform` sarlavhasida: veb-versiyaga APK haqidagi
  /// "yangi versiya" xabari yuborilmaydi — u har ochilganda eng yangisi.
  static String get name {
    if (kIsWeb) return 'web';
    return defaultTargetPlatform == TargetPlatform.iOS ? 'ios' : 'android';
  }

  /// iPhone yoki iPad brauzerida ochilgan.
  static bool get isIosWeb =>
      kIsWeb && defaultTargetPlatform == TargetPlatform.iOS;

  /// Bosh ekranga qo'shilgan holda (ilova kabi, manzil qatorisiz) ochilgan.
  static bool get isStandaloneWeb => kIsWeb && web_env.isStandalone();

  /// Telefonga xos imkoniyatlar: push-bildirishnoma, barmoq izi, APK
  /// yangilanishi. Veb-versiyada yo'q (push — keyingi bosqich).
  static const hasNativeFeatures = !kIsWeb;
}
