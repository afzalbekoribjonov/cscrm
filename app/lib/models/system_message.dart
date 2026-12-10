/// CSCRM'dan kelgan xabar.
///
/// Buyurtma hodisalaridan ([AppNotification]) BUTUNLAY boshqa narsa:
/// u sexdagi ishga tegishli, bu esa bizdan — yangilik, eslatma yoki
/// taklif. Shu sabab ikkalasi bildirishnoma ekranida alohida bo'limda
/// turadi: aralashtirilsa, muhim e'lon o'nlab "buyurtma yetkazildi"
/// yozuvlari orasida ko'milib ketardi.
class SystemMessage {
  const SystemMessage({
    required this.id,
    required this.title,
    required this.body,
    required this.kind,
    required this.createdAt,
    this.expiresAt,
    this.style = 'normal',
    this.action,
  });

  final String id;
  final String title;
  final String body;

  /// `yangilik` · `eslatma` · `taklif`
  final String kind;

  final int createdAt;
  final int? expiresAt;

  /// `normal` — oddiy karta; `promo` — rangli banner, ilova ochilganda
  /// bir marta oynada ham chiqadi.
  final String style;

  /// Xabardagi tugma ("Videoni ko'rish", "Yuklab olish", "Batafsil").
  final MessageAction? action;

  bool get isPromo => style == 'promo';

  String get kindLabel {
    switch (kind) {
      case 'eslatma':
        return 'Eslatma';
      case 'taklif':
        return 'Taklif';
      default:
        return 'Yangilik';
    }
  }

  factory SystemMessage.fromJson(Map<String, dynamic> json) => SystemMessage(
        id: json['id'] as String? ?? '',
        title: json['title'] as String? ?? '',
        body: json['body'] as String? ?? '',
        kind: json['kind'] as String? ?? 'yangilik',
        createdAt: (json['createdAt'] as num?)?.toInt() ?? 0,
        expiresAt: (json['expiresAt'] as num?)?.toInt(),
        style: json['style'] == 'promo' ? 'promo' : 'normal',
        action: MessageAction.fromJson(json['action']),
      );
}

/// Havola faqat `https://` bo'lsa qabul qilinadi.
///
/// Server ham tekshiradi; bu — ikkinchi qavat: ilova hech qachon
/// `intent://`, `tel:` yoki boshqa sxemani "tugma" sifatida ochmaydi.
String? _httpsUrl(Object? value) {
  if (value is! String) return null;
  final uri = Uri.tryParse(value.trim());
  if (uri == null || uri.scheme != 'https' || uri.host.isEmpty) return null;
  return uri.toString();
}

/// Xabardagi tugma. Video va yangi versiya — Telegram botga havola.
class MessageAction {
  const MessageAction({
    required this.type,
    required this.label,
    required this.url,
  });

  /// `video` · `release` · `link`
  final String type;
  final String label;
  final String url;

  static MessageAction? fromJson(Object? json) {
    if (json is! Map) return null;
    final url = _httpsUrl(json['url']);
    if (url == null) return null;
    final type = json['type'];
    final label = json['label'];
    return MessageAction(
      type: type is String ? type : 'link',
      label: label is String && label.trim().isNotEmpty
          ? label.trim()
          : 'Batafsil',
      url: url,
    );
  }
}

/// Ilovadan foydalanish bo'yicha video. Telegram botda saqlanadi —
/// [url] botni ochadi va "Start" bosilganda video keladi.
class GuideVideo {
  const GuideVideo({
    required this.id,
    required this.title,
    required this.url,
    required this.publishedAt,
    this.duration,
  });

  final String id;
  final String title;
  final String url;
  final int publishedAt;

  /// Soniya.
  final int? duration;

  /// "2:34" yoki "1:02:05"; noma'lum bo'lsa — `null`.
  String? get durationLabel {
    final d = duration;
    if (d == null || d <= 0) return null;
    final h = d ~/ 3600;
    final m = (d % 3600) ~/ 60;
    final s = (d % 60).toString().padLeft(2, '0');
    return h > 0 ? '$h:${m.toString().padLeft(2, '0')}:$s' : '$m:$s';
  }

  static GuideVideo? fromJson(Object? json) {
    if (json is! Map) return null;
    final id = json['id'];
    final url = _httpsUrl(json['url']);
    if (id is! String || id.isEmpty || url == null) return null;
    return GuideVideo(
      id: id,
      title: json['title'] as String? ?? '',
      url: url,
      publishedAt: (json['publishedAt'] as num?)?.toInt() ?? 0,
      duration: (json['duration'] as num?)?.toInt(),
    );
  }
}

/// Ilovaning yangi versiyasi. Server uni faqat ESKI ilovaga yuboradi
/// (ilova o'z build raqamini `x-app-build` sarlavhasida aytadi).
class AppRelease {
  const AppRelease({
    required this.id,
    required this.version,
    required this.build,
    required this.notes,
    required this.url,
    required this.publishedAt,
  });

  final String id;
  final String version;
  final int build;
  final String notes;

  /// Telegram botdagi APK havolasi.
  final String url;
  final int publishedAt;

  static AppRelease? fromJson(Object? json) {
    if (json is! Map) return null;
    final id = json['id'];
    final url = _httpsUrl(json['url']);
    if (id is! String || id.isEmpty || url == null) return null;
    return AppRelease(
      id: id,
      version: json['version'] as String? ?? '',
      build: (json['build'] as num?)?.toInt() ?? 0,
      notes: json['notes'] as String? ?? '',
      url: url,
      publishedAt: (json['publishedAt'] as num?)?.toInt() ?? 0,
    );
  }
}
