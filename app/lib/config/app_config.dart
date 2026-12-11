/// Build vaqtida beriladigan sozlamalar.
///
/// Firebase qiymatlari [DefaultFirebaseOptions] da, bu yerda esa qolgan
/// hammasi. Barchasi `--dart-define-from-file=env/dev.json` orqali keladi.
class AppConfig {
  const AppConfig._();

  /// CSCRM API manzili (Render'da turadi).
  static const apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'http://10.0.2.2:8080',
  );

  /// Litsenziya javobining Ed25519 imzosini tekshiradigan OCHIQ kalit
  /// (32 bayt, base64url).
  ///
  /// Ochiq kalit sir emas: u bilan faqat tekshirish mumkin, imzo yasab
  /// bo'lmaydi. Shuning uchun u veb-versiyada (brauzerda hamma ko'radi) ham
  /// xavfsiz. Maxfiy juftini faqat server biladi
  /// (`LICENSE_ED25519_PRIVATE_KEY`, `npm run license-keys`).
  static const licensePublicKey = String.fromEnvironment('LICENSE_PUBLIC_KEY');

  /// ESKI usul — HMAC kaliti (2026-12 gacha chiqqan APK'lar uchun).
  ///
  /// U ilova ichida turishi shart edi, ya'ni APK'dan chiqarib olinishi
  /// mumkin edi. Yangi yig'ishlarda berilmaydi: [licensePublicKey]
  /// bo'lsa, bu kalit umuman ishlatilmaydi.
  static const licenseSigningKey = String.fromEnvironment(
    'LICENSE_SIGNING_SECRET',
  );

  /// Server javobini kutish muddati.
  static const requestTimeout = Duration(seconds: 20);

  /// API manzili berilganmi.
  static bool get hasApi => apiBaseUrl.isNotEmpty;
}
