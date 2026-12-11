import 'package:flutter/foundation.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../models/system_message.dart';
import '../platform/app_platform.dart';
import 'api_client.dart';

/// CSCRM'dan kelgan xabarlar, qo'llanma videolari va yangi versiya —
/// qo'ng'iroq (🔔) ortidagi hamma narsa.
///
/// "O'qildi" belgisi QURILMADA saqlanadi, serverda emas. Server tomonda
/// saqlansa, har bir xabar uchun har bir foydalanuvchidan yozuv kerak
/// bo'lardi — foydasi esa deyarli yo'q, chunki bu shaxsiy qulaylik.
///
/// Kim nimani ko'rishi (bo'lim, boshqaruvchi) SERVERDA hal qilinadi —
/// ilova faqat kelganini ko'rsatadi.
class MessageCenter extends ChangeNotifier {
  MessageCenter._();

  static final MessageCenter instance = MessageCenter._();

  static const _kSeen = 'seen_message_ids';
  static const _kPromoShown = 'promo_shown_ids';

  /// Saqlanadigan "ko'rildi" belgilari chegarasi — ro'yxat cheksiz
  /// o'smasin (eskilari tushib qoladi).
  static const _seenLimit = 500;

  List<SystemMessage> _messages = const [];
  List<GuideVideo> _guides = const [];
  AppRelease? _release;
  Set<String> _seen = {};
  Set<String> _promoShown = {};
  var _loaded = false;

  /// Eng yangisi birinchi.
  List<SystemMessage> get messages => _messages;

  /// Ilovadan foydalanish bo'yicha videolar (eng yangisi birinchi).
  List<GuideVideo> get guides => _guides;

  /// Yangi versiya — faqat ilova eskirgan bo'lsa.
  AppRelease? get release => _release;

  static String guideKey(GuideVideo g) => 'g:${g.id}';
  static String releaseKey(AppRelease r) => 'r:${r.id}';

  /// Qo'ng'iroq ustidagi raqam: o'qilmagan xabarlar, yangi videolar va
  /// yangi versiya.
  ///
  /// Video e'lon qilinganda odatda xabar ham keladi ("Videoni ko'rish"
  /// tugmasi bilan) — o'sha video ikki marta sanalmaydi.
  int get unreadCount {
    final unseen = _messages.where((m) => !_seen.contains(m.id)).toList();
    final announced = {
      for (final m in unseen)
        if (m.action != null) m.action!.url,
    };
    var count = unseen.length;
    count += _guides
        .where((g) =>
            !_seen.contains(guideKey(g)) && !announced.contains(g.url))
        .length;
    final release = _release;
    if (release != null && !_seen.contains(releaseKey(release))) count++;
    return count;
  }

  bool isUnread(SystemMessage m) => !_seen.contains(m.id);
  bool isGuideUnread(GuideVideo g) => !_seen.contains(guideKey(g));
  bool isReleaseUnread(AppRelease r) => !_seen.contains(releaseKey(r));

  /// Hozir ko'rinib turgan hamma narsaning "ko'rildi" kalitlari.
  Set<String> get unreadKeys => {
        for (final m in _messages)
          if (isUnread(m)) m.id,
        for (final g in _guides)
          if (isGuideUnread(g)) guideKey(g),
        if (_release != null && isReleaseUnread(_release!))
          releaseKey(_release!),
      };

  /// Serverdan xabarlarni oladi.
  ///
  /// Xatolik JIM yutiladi: xabarlar qo'shimcha ma'lumot, ular
  /// kelmagani uchun ish ekranlari buzilmasligi kerak.
  Future<void> refresh({ApiClient? api}) async {
    try {
      final response =
          await (api ?? ApiClient.instance).get('/api/v1/license/messages');
      await _loadSeen();
      if (!apply(response)) return;
      notifyListeners();
    } catch (e) {
      debugPrint('Xabarlarni olib bo\'lmadi: $e');
    }
  }

  /// Server javobini o'qiydi. Noto'g'ri shakl — `false`, holat o'zgarmaydi.
  @visibleForTesting
  bool apply(Map<String, dynamic> response) {
    final raw = response['messages'];
    if (raw is! List) return false;

    _messages = [
      for (final m in raw)
        if (m is Map) SystemMessage.fromJson(Map<String, dynamic>.from(m)),
    ]..sort((a, b) => b.createdAt.compareTo(a.createdAt));

    // Eski server bu maydonlarni yubormaydi — bo'sh deb olinadi.
    final guides = response['guides'];
    _guides = guides is List
        ? ([
            for (final g in guides) GuideVideo.fromJson(g),
          ].whereType<GuideVideo>().toList()
          ..sort((a, b) => b.publishedAt.compareTo(a.publishedAt)))
        : const [];
    // Veb-versiya APK o'rnatmaydi — u har ochilganda eng yangisi. Server
    // ham yubormaydi (`x-app-platform: web`); bu ikkinchi himoya.
    _release = AppPlatform.hasNativeFeatures
        ? AppRelease.fromJson(response['release'])
        : null;
    return true;
  }

  Future<void> _loadSeen() async {
    if (_loaded) return;
    final prefs = await SharedPreferences.getInstance();
    _seen = (prefs.getStringList(_kSeen) ?? const []).toSet();
    _promoShown = (prefs.getStringList(_kPromoShown) ?? const []).toSet();
    _loaded = true;
  }

  Future<void> _saveSeen() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setStringList(_kSeen, _seen.toList());
  }

  /// Berilgan kalitlarni (avval) qo'shib, chegaradan oshganini tashlaydi.
  Set<String> _withFirst(Iterable<String> keys, Set<String> old, int limit) =>
      {...keys, ...old}.take(limit).toSet();

  /// Hammasi ko'rilgan deb belgilaydi.
  ///
  /// Hozirgilari ro'yxat BOSHIGA yoziladi, eskilari chegaragacha
  /// saqlanadi: bot vaqtincha javob bermay videolar kelmay qolsa ham,
  /// keyin ular "yangi" bo'lib qaytmaydi. Chegara esa ro'yxatni cheksiz
  /// o'sishdan saqlaydi.
  Future<void> markAllSeen() async {
    await _loadSeen();
    final keys = {
      for (final m in _messages) m.id,
      for (final g in _guides) guideKey(g),
      if (_release != null) releaseKey(_release!),
    };
    if (_seen.containsAll(keys)) return;

    _seen = _withFirst(keys, _seen, _seenLimit);
    await _saveSeen();
    notifyListeners();
  }

  /// Ilova ochilganda bir marta oynada ko'rsatiladigan reklama: eng
  /// yangisi, hali oynada chiqmagan va o'qilmagan.
  SystemMessage? get pendingPromo {
    for (final m in _messages) {
      if (m.isPromo && !_promoShown.contains(m.id) && isUnread(m)) return m;
    }
    return null;
  }

  /// Reklama oynada ko'rsatildi — endi chiqmaydi va o'qilgan hisoblanadi.
  Future<void> markPromoShown(SystemMessage m) async {
    await _loadSeen();
    _promoShown = _withFirst([m.id], _promoShown, 100);
    _seen = _withFirst([m.id], _seen, _seenLimit);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setStringList(_kPromoShown, _promoShown.toList());
    await _saveSeen();
    notifyListeners();
  }

  /// Chiqishda chaqiriladi.
  void clear() {
    _messages = const [];
    _guides = const [];
    _release = null;
    notifyListeners();
  }

  /// Sinov va ekran rasmlari uchun: holatni to'g'ridan-to'g'ri o'rnatadi.
  @visibleForTesting
  void debugSet({
    List<SystemMessage> messages = const [],
    List<GuideVideo> guides = const [],
    AppRelease? release,
    Set<String> seen = const {},
    Set<String> promoShown = const {},
  }) {
    _messages = messages;
    _guides = guides;
    _release = release;
    _seen = {...seen};
    _promoShown = {...promoShown};
    _loaded = true;
    notifyListeners();
  }

  /// Sinovlar orasida: qurilmadagi belgilar qayta o'qilsin.
  @visibleForTesting
  void debugReset() {
    _messages = const [];
    _guides = const [];
    _release = null;
    _seen = {};
    _promoShown = {};
    _loaded = false;
  }
}
