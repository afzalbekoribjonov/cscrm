import 'web_push_bridge.dart';

/// Brauzerdan tashqarida (Android ilova, sinovlar) — veb-push yo'q.
WebPushBridge createBridge() => const _NoBridge();

class _NoBridge implements WebPushBridge {
  const _NoBridge();

  @override
  String status() => 'unsupported';

  @override
  Future<void> prepare(String serverKey) async {}

  @override
  Future<String> enable() => Future.error(UnsupportedError('web-push'));

  @override
  Future<String?> current() async => null;

  @override
  Future<String?> disable() async => null;
}
