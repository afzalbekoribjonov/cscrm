import 'package:flutter/foundation.dart';
import 'package:package_info_plus/package_info_plus.dart';

/// Ilovaning o'z versiyasi.
///
/// Build raqami (pubspec'dagi `+N`) har so'rovga `x-app-build` sarlavhasi
/// bo'lib qo'shiladi: server "yangi versiya chiqdi" kartasini va
/// bildirishnomasini faqat ESKI ilovalarga yuboradi. Raqamni
/// `tool/build_apk.sh` har yig'ishda o'zi oshiradi.
class AppVersion {
  AppVersion._();

  static int? _build;
  static String? _version;
  static var _ready = false;
  static Future<void>? _loading;

  /// Build raqami; aniqlanmasa — `null` (server uni eski ilova deb oladi).
  static Future<int?> build() async {
    if (!_ready) await (_loading ??= _load());
    return _build;
  }

  /// "1.1.0" ko'rinishida; aniqlanmasa — `null`.
  static Future<String?> version() async {
    if (!_ready) await (_loading ??= _load());
    return _version;
  }

  static Future<void> _load() async {
    try {
      final info = await PackageInfo.fromPlatform();
      final build = int.tryParse(info.buildNumber);
      _build = build != null && build > 0 ? build : null;
      _version = info.version.isEmpty ? null : info.version;
    } catch (e) {
      debugPrint('Ilova versiyasini aniqlab bo\'lmadi: $e');
    } finally {
      _ready = true;
    }
  }

  /// Sinov uchun: plaginga murojaat qilmasdan qiymat beradi.
  @visibleForTesting
  static void debugSet({int? build, String? version}) {
    _build = build;
    _version = version;
    _ready = true;
  }
}
