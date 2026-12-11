import 'dart:js_interop';

/// Bosh ekrandan ochilganmi: `display-mode: standalone` (Android, kompyuter)
/// yoki `navigator.standalone` (iPhone Safari).
bool isStandalone() {
  try {
    return _matchMedia('(display-mode: standalone)').matches ||
        (_navigatorStandalone ?? false);
  } catch (_) {
    return false;
  }
}

@JS('window.matchMedia')
external _MediaQueryList _matchMedia(String query);

extension type _MediaQueryList(JSObject _) implements JSObject {
  external bool get matches;
}

@JS('navigator.standalone')
external bool? get _navigatorStandalone;
