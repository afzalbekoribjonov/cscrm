import 'dart:js_interop';

import 'web_push_bridge.dart';

/// `window.cscrmPush` — web/push_bridge.js.
@JS('cscrmPush')
external _PushJs? get _push;

extension type _PushJs(JSObject _) implements JSObject {
  external JSString status();
  external JSPromise<JSString> prepare(JSString key);
  external JSPromise<JSString> enable();
  external JSPromise<JSString?> current();
  external JSPromise<JSString?> disable();
}

WebPushBridge createBridge() => const _WebBridge();

class _WebBridge implements WebPushBridge {
  const _WebBridge();

  @override
  String status() {
    try {
      return _push?.status().toDart ?? 'unsupported';
    } catch (_) {
      return 'unsupported';
    }
  }

  @override
  Future<void> prepare(String serverKey) async {
    final js = _push;
    if (js == null) throw StateError('push_bridge.js yuklanmagan');
    await js.prepare(serverKey.toJS).toDart;
  }

  @override
  Future<String> enable() async {
    // `async` tanasi birinchi `await` gacha SINXRON bajariladi — ya'ni
    // JS chaqiruvi foydalanuvchi bosishi ichida qoladi (Safari talabi).
    final js = _push;
    if (js == null) throw StateError('push_bridge.js yuklanmagan');
    return (await js.enable().toDart).toDart;
  }

  @override
  Future<String?> current() async {
    final js = _push;
    if (js == null) return null;
    return (await js.current().toDart)?.toDart;
  }

  @override
  Future<String?> disable() async {
    final js = _push;
    if (js == null) return null;
    return (await js.disable().toDart)?.toDart;
  }
}
