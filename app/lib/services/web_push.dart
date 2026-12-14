import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';

import '../platform/web_push_bridge.dart';
import 'api_client.dart';

/// Veb-versiyadagi (work.cscrm.uz) bildirishnoma holati.
enum WebPushStatus {
  /// Brauzer yoki server qo'llab-quvvatlamaydi (masalan, iOS 16.4 dan eski).
  unsupported,

  /// iPhone: avval CSCRM'ni bosh ekranga qo'shish kerak.
  install,

  /// Yoqish mumkin.
  off,

  /// Yoqilgan — CSCRM xabarlari ekranga keladi.
  on,

  /// Brauzer yoki telefon sozlamasida taqiqlangan.
  denied,
}

/// Server bilan aloqa — sinovda soxtasi beriladi.
abstract class WebPushApi {
  Future<String?> serverKey();
  Future<void> save(String subscriptionJson);
  Future<void> remove(String endpoint);
}

class _HttpWebPushApi implements WebPushApi {
  const _HttpWebPushApi();

  @override
  Future<String?> serverKey() async {
    final r = await ApiClient.instance.get('/api/v1/license/web-push/key');
    return r['publicKey'] as String?;
  }

  @override
  Future<void> save(String subscriptionJson) async {
    await ApiClient.instance.post(
      '/api/v1/license/web-push',
      body: jsonDecode(subscriptionJson) as Map<String, dynamic>,
    );
  }

  @override
  Future<void> remove(String endpoint) async {
    await ApiClient.instance
        .post('/api/v1/license/web-push/remove', body: {'endpoint': endpoint});
  }
}

/// Veb-push (iPhone'dagi veb-ilova, 2026-12-14).
///
/// Android ilovadagi FCM bilan bir xil xabarlar (CSCRM yangiliklari va
/// eslatmalari) — faqat brauzerning o'z push xizmati orqali. Push
/// QO'SHIMCHA yo'l: ishlamasa ham xabar ilova ichida ko'rinadi.
class WebPushController extends ChangeNotifier {
  WebPushController({WebPushBridge? bridge, WebPushApi? api})
      : _bridge = bridge ?? WebPushBridge.platform(),
        _api = api ?? const _HttpWebPushApi();

  static final WebPushController instance = WebPushController();

  final WebPushBridge _bridge;
  final WebPushApi _api;

  WebPushStatus _status = WebPushStatus.unsupported;
  WebPushStatus get status => _status;

  bool _busy = false;
  bool get busy => _busy;

  /// Foydalanuvchiga ko'rsatiladigan xato (bo'lmasa — `null`).
  String? _error;
  String? get error => _error;

  String? _key;
  var _prepared = false;
  Future<void>? _refreshing;

  /// Shu seansda serverga yozilgan obuna — har ekran ochilishida bazaga
  /// qayta yozilmasin (Firebase yozuvlarini tejash).
  String? _saved;

  static const _preparing = 'Tayyorlanmoqda — bir soniyadan so\'ng qayta bosing.';

  /// Holatni aniqlaydi. Tizimga kirgach va sozlamalar ochilganda
  /// chaqiriladi; ruxsat berilgan bo'lsa obunani serverga QAYTA yuboradi
  /// (vakolat o'zgarsa, kimga qaysi xabar borishi yangilanadi).
  Future<void> refresh() => _refreshing ??= _refresh().whenComplete(() => _refreshing = null);

  Future<void> _refresh() async {
    final s = _bridge.status();
    if (s == 'install') return _set(WebPushStatus.install);
    if (s == 'unsupported') return _set(WebPushStatus.unsupported);
    // Taqiqlangan: service worker ham, kalit ham kerak emas — faqat yo'riqnoma.
    if (s == 'denied') return _set(WebPushStatus.denied);
    try {
      _key ??= await _api.serverKey();
      if (_key == null) return _set(WebPushStatus.unsupported);
      if (!_prepared) {
        await _bridge.prepare(_key!);
        _prepared = true;
        if (_error == _preparing) {
          _error = null;
          notifyListeners();
        }
      }
      if (s != 'granted') return _set(WebPushStatus.off);
      // Ruxsat bor: obuna yo'q bo'lsa (chiqib-kirgan, kalit yangilangan) —
      // so'rovsiz qayta obuna bo'ladi.
      final sub = await _bridge.current() ?? await _bridge.enable();
      if (sub != _saved) {
        await _api.save(sub);
        _saved = sub;
      }
      _set(WebPushStatus.on);
    } catch (e) {
      debugPrint('Veb-push holatini aniqlab bo\'lmadi: $e');
      _set(_bridge.status() == 'denied' ? WebPushStatus.denied : WebPushStatus.off);
    }
  }

  /// "Yoqish". FAQAT foydalanuvchi bosganda chaqiriladi: ruxsat so'rovi
  /// shu bosish ichida, birinchi qadam bo'lib ketadi (iPhone talabi).
  Future<void> enable() async {
    if (_busy) return;
    // Kutishsiz — bosish ichida.
    final pending = _prepared ? _bridge.enable() : null;
    _busy = true;
    _error = null;
    notifyListeners();
    try {
      if (pending == null) {
        // Hali tayyor emas (internet sekin) — tayyorlab, qayta bosish so'raladi.
        _error = _preparing;
        unawaited(refresh());
        return;
      }
      final sub = await pending;
      await _api.save(sub);
      _saved = sub;
      _status = WebPushStatus.on;
    } catch (e) {
      final m = '$e';
      if (m.contains('denied') || _bridge.status() == 'denied') {
        _status = WebPushStatus.denied;
      } else if (!m.contains('dismissed')) {
        // "dismissed" — foydalanuvchi oynani yopdi: xato emas.
        _error = 'Bildirishnomani yoqib bo\'lmadi. Internetni tekshirib, qayta urinib ko\'ring.';
      }
    } finally {
      _busy = false;
      notifyListeners();
    }
  }

  /// "O'chirish": bu qurilmaga endi xabar bormaydi.
  Future<void> disable() async {
    if (_busy) return;
    _busy = true;
    _error = null;
    notifyListeners();
    try {
      final endpoint = await _bridge.disable();
      _saved = null;
      if (endpoint != null) await _api.remove(endpoint);
      _status = WebPushStatus.off;
    } catch (e) {
      _error = 'O\'chirib bo\'lmadi. Internetni tekshirib, qayta urinib ko\'ring.';
    } finally {
      _busy = false;
      notifyListeners();
    }
  }

  /// Tizimdan chiqishda: shu brauzerda boshqa odam kirsa, oldingi
  /// biznesning xabarlari unga bormasin. Ruxsat saqlanadi — keyingi
  /// kirishda obuna o'zi tiklanadi.
  Future<void> signOut() async {
    _saved = null;
    try {
      final endpoint = await _bridge.disable();
      if (endpoint != null) await _api.remove(endpoint);
    } catch (e) {
      debugPrint('Veb-push obunasini o\'chirib bo\'lmadi: $e');
    }
    if (_status == WebPushStatus.on) _set(WebPushStatus.off);
  }

  void _set(WebPushStatus s) {
    if (_status == s) return;
    _status = s;
    notifyListeners();
  }
}
