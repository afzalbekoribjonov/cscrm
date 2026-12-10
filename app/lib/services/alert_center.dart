import 'dart:async';

import 'package:firebase_database/firebase_database.dart';
import 'package:flutter/foundation.dart';

import '../models/order.dart';
import '../utils/firebase_map.dart';
import '../utils/offline_write.dart';
import 'sound_service.dart';
import 'tenant_scope.dart';

/// "Mijoz qo'ng'iroq qildi" xabari — dispetcher yuboradi, xodim oladi.
class CallAlert {
  const CallAlert({
    required this.id,
    required this.at,
    required this.orderId,
    required this.byName,
    this.customerName = '',
    this.note = '',
    this.seenAt,
  });

  static CallAlert? fromMap(String id, Object? raw) {
    if (raw is! Map || raw['type'] != 'call') return null;
    final orderId = (raw['orderId'] as num?)?.toInt();
    if (orderId == null) return null;
    return CallAlert(
      id: id,
      at: (raw['at'] as num?)?.toInt() ?? 0,
      orderId: orderId,
      byName: raw['byName'] as String? ?? '',
      customerName: raw['customerName'] as String? ?? '',
      note: raw['note'] as String? ?? '',
      seenAt: (raw['seenAt'] as num?)?.toInt(),
    );
  }

  final String id;
  final int at;
  final int orderId;
  final String byName;
  final String customerName;
  final String note;
  final int? seenAt;

  bool get isSeen => seenAt != null;
}

String _clip(String s, int max) {
  final t = s.trim();
  return t.length <= max ? t : t.substring(0, max);
}

/// Mijoz qo'ng'irog'ini xodimlarga yuborish.
class AlertService {
  AlertService({TenantScope? scope}) : _scope = scope ?? TenantScope.current;

  final TenantScope _scope;

  /// Har bir qabul qiluvchiga yozuv + buyurtmada "oxirgi qo'ng'iroq" —
  /// hammasi BITTA yozuvda. Server push YO'Q: xabar ilova ochiq
  /// bo'lganda keladi (Firebase sarfi — bir necha kichik yozuv).
  Future<void> sendCall({
    required Order order,
    required Iterable<String> recipientIds,
    required String byId,
    required String byName,
    String note = '',
  }) async {
    final ids = {
      for (final id in recipientIds)
        if (id.isNotEmpty && !id.contains(RegExp(r'[.#$\[\]/]'))) id,
    };
    final cleanNote = _clip(note, 300);
    final update = <String, Object?>{
      'orders/${order.id}/lastCall': {
        'at': ServerValue.timestamp,
        'byName': _clip(byName, 120),
        if (cleanNote.isNotEmpty) 'note': cleanNote,
      },
    };
    for (final id in ids) {
      final key = _scope.ref('alerts/$id').push().key!;
      update['alerts/$id/$key'] = {
        'at': ServerValue.timestamp,
        'type': 'call',
        'orderId': order.id,
        'customerName': _clip(order.customerName, 120),
        if (cleanNote.isNotEmpty) 'note': cleanNote,
        'byId': _clip(byId, 128),
        'byName': _clip(byName.isEmpty ? 'Dispetcher' : byName, 120),
      };
    }
    await awaitOrQueue(_scope.root.update(update));
  }
}

/// Joriy foydalanuvchining qo'ng'iroq xabarlari (oxirgi 20 tasi) — jonli.
class AlertCenter extends ValueNotifier<List<CallAlert>> {
  AlertCenter._() : super(const []);

  static final AlertCenter instance = AlertCenter._();

  StreamSubscription<Object?>? _sub;
  String? _actorId;
  var _loaded = false;

  /// Ko'rilmaganlar — eng yangisi birinchi.
  List<CallAlert> get unseen => value.where((a) => !a.isSeen).toList();

  void start(String actorId) {
    final scope = TenantScope.maybeCurrent;
    if (scope == null || actorId.isEmpty) return;
    if (_actorId == actorId && _sub != null) return;
    _sub?.cancel();
    _actorId = actorId;
    _loaded = false;
    _sub = scope
        .ref('alerts/$actorId')
        .orderByChild('at')
        .limitToLast(20)
        .onValue
        .listen(
      (event) {
        final raw = asFirebaseMap(event.snapshot.value);
        final list = <CallAlert>[
          for (final e in raw.entries)
            if (CallAlert.fromMap(e.key, e.value) != null)
              CallAlert.fromMap(e.key, e.value)!,
        ]..sort((a, b) => b.at.compareTo(a.at));
        final before = unseen.length;
        value = list;
        if (_loaded && unseen.length > before) {
          SoundService.instance.playNotification();
        }
        _loaded = true;
      },
      onError: (Object e) {
        // Qoidalar hali joylanmagan bo'lsa — xabar yo'q, xolos.
        debugPrint('Qo\'ng\'iroq xabarlari o\'qilmadi: $e');
        value = const [];
      },
    );
  }

  /// "Ko'rdim" — xabar belgilanadi (ro'yxatdan yo'qoladi).
  void acknowledge(CallAlert alert) {
    final scope = TenantScope.maybeCurrent;
    final id = _actorId;
    if (scope == null || id == null) return;
    // Darhol ekrandan olib tashlaymiz — tarmoq kutilmaydi.
    value = [
      for (final a in value)
        if (a.id == alert.id)
          CallAlert(
            id: a.id,
            at: a.at,
            orderId: a.orderId,
            byName: a.byName,
            customerName: a.customerName,
            note: a.note,
            seenAt: DateTime.now().millisecondsSinceEpoch,
          )
        else
          a,
    ];
    unawaited(scope
        .ref('alerts/$id/${alert.id}')
        .remove()
        .catchError((Object e) {
      debugPrint('Xabar o\'chirilmadi: $e');
    }));
  }

  Future<void> stop() async {
    await _sub?.cancel();
    _sub = null;
    _actorId = null;
    _loaded = false;
    value = const [];
  }

  @visibleForTesting
  void debugSet(List<CallAlert> alerts) => value = alerts;
}
