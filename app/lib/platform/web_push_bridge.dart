import 'web_push_stub.dart' if (dart.library.js_interop) 'web_push_web.dart'
    as impl;

/// Brauzerning bildirishnoma qismi (`web/push_bridge.js`).
///
/// Interfeys — sinovda soxtasi beriladi; ilovada [WebPushBridge.platform].
abstract class WebPushBridge {
  /// 'install' (iPhone: bosh ekranga qo'shilmagan) | 'unsupported' |
  /// 'default' | 'granted' | 'denied'.
  String status();

  /// Service worker va server kaliti — foydalanuvchi bosishidan OLDIN.
  Future<void> prepare(String serverKey);

  /// Ruxsat so'raydi va obuna bo'ladi. FAQAT foydalanuvchi bosganda va
  /// sinxron chaqirilishi shart (Safari talabi). Natija — obuna (JSON).
  Future<String> enable();

  /// Joriy obuna (JSON) yoki `null`.
  Future<String?> current();

  /// Obunani bekor qiladi; eski manzil yoki `null`.
  Future<String?> disable();

  static WebPushBridge platform() => impl.createBridge();
}
