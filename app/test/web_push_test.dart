import 'package:cscrm/platform/web_push_bridge.dart';
import 'package:cscrm/services/web_push.dart';
import 'package:flutter_test/flutter_test.dart';

/// Brauzer o'rnida: ruxsat holati va obuna.
class FakeBridge implements WebPushBridge {
  FakeBridge(this.permission);

  String permission;
  String? subscription;
  String? preparedKey;
  var enableCalls = 0;

  /// Foydalanuvchi so'rov oynasida nima tanlaydi.
  String answer = 'granted';

  @override
  String status() => permission;

  @override
  Future<void> prepare(String serverKey) async => preparedKey = serverKey;

  @override
  Future<String> enable() {
    enableCalls++;
    if (permission != 'granted') {
      permission = answer == 'granted' ? 'granted' : permission;
      if (answer == 'denied') {
        permission = 'denied';
        return Future.error(Exception('denied'));
      }
      if (answer == 'dismissed') return Future.error(Exception('dismissed'));
    }
    subscription = '{"endpoint":"https://web.push.apple.com/x","keys":{"p256dh":"P","auth":"A"}}';
    return Future.value(subscription);
  }

  @override
  Future<String?> current() async => subscription;

  @override
  Future<String?> disable() async {
    if (subscription == null) return null;
    subscription = null;
    return 'https://web.push.apple.com/x';
  }
}

class FakeApi implements WebPushApi {
  String? key = 'SERVER_KEY';
  final saved = <String>[];
  final removed = <String>[];
  var fail = false;

  @override
  Future<String?> serverKey() async => key;

  @override
  Future<void> save(String subscriptionJson) async {
    if (fail) throw Exception('tarmoq');
    saved.add(subscriptionJson);
  }

  @override
  Future<void> remove(String endpoint) async => removed.add(endpoint);
}

void main() {
  test("iPhone, bosh ekranga qo'shilmagan — o'rnatish yo'riqnomasi", () async {
    final c = WebPushController(bridge: FakeBridge('install'), api: FakeApi());
    await c.refresh();
    expect(c.status, WebPushStatus.install);
  });

  test("server kaliti yo'q — mavjud emas (yoqish tugmasi chiqmaydi)", () async {
    final c = WebPushController(bridge: FakeBridge('default'), api: FakeApi()..key = null);
    await c.refresh();
    expect(c.status, WebPushStatus.unsupported);
  });

  test("ruxsat so'ralmagan — o'chirilgan, service worker oldindan tayyor", () async {
    final b = FakeBridge('default');
    final c = WebPushController(bridge: b, api: FakeApi());
    await c.refresh();
    expect(c.status, WebPushStatus.off);
    expect(b.preparedKey, 'SERVER_KEY');
    expect(b.enableCalls, 0, reason: "ruxsat faqat foydalanuvchi bosganda so'raladi");
  });

  test('yoqish: ruxsat → obuna serverga yuboriladi', () async {
    final b = FakeBridge('default');
    final api = FakeApi();
    final c = WebPushController(bridge: b, api: api);
    await c.refresh();
    await c.enable();
    expect(c.status, WebPushStatus.on);
    expect(api.saved, hasLength(1));
    expect(c.error, isNull);
  });

  test("rad etildi — sozlamadan yoqish yo'riqnomasi", () async {
    final b = FakeBridge('default')..answer = 'denied';
    final c = WebPushController(bridge: b, api: FakeApi());
    await c.refresh();
    await c.enable();
    expect(c.status, WebPushStatus.denied);
  });

  test("oyna yopildi — xato emas, holat o'zgarmaydi", () async {
    final b = FakeBridge('default')..answer = 'dismissed';
    final c = WebPushController(bridge: b, api: FakeApi());
    await c.refresh();
    await c.enable();
    expect(c.status, WebPushStatus.off);
    expect(c.error, isNull);
  });

  test("server yozolmadi — tushunarli xato, holat 'yoqilgan' emas", () async {
    final b = FakeBridge('default');
    final c = WebPushController(bridge: b, api: FakeApi()..fail = true);
    await c.refresh();
    await c.enable();
    expect(c.status, WebPushStatus.off);
    expect(c.error, isNotNull);
  });

  test('ruxsat bor — har ochilishda obuna serverga qayta yuboriladi', () async {
    final b = FakeBridge('granted')..subscription = '{"endpoint":"e"}';
    final api = FakeApi();
    final c = WebPushController(bridge: b, api: api);
    await c.refresh();
    expect(c.status, WebPushStatus.on);
    expect(api.saved, ['{"endpoint":"e"}']);
    expect(b.enableCalls, 0);
  });

  test("chiqish: obuna o'chiriladi; qayta kirganda so'rovsiz tiklanadi", () async {
    final b = FakeBridge('granted')..subscription = '{"endpoint":"e"}';
    final api = FakeApi();
    final c = WebPushController(bridge: b, api: api);
    await c.refresh();
    await c.signOut();
    expect(api.removed, ['https://web.push.apple.com/x']);
    expect(c.status, WebPushStatus.off);
    await c.refresh();
    expect(c.status, WebPushStatus.on);
    expect(api.saved, hasLength(2));
  });

  test("bir seansda bir xil obuna bazaga qayta yozilmaydi", () async {
    final b = FakeBridge('granted')..subscription = '{"endpoint":"e"}';
    final api = FakeApi();
    final c = WebPushController(bridge: b, api: api);
    await c.refresh();
    await c.refresh();
    await c.refresh();
    expect(api.saved, hasLength(1));
  });

  test("taqiqlangan — service worker o'rnatilmaydi, server so'ralmaydi", () async {
    final b = FakeBridge('denied');
    final c = WebPushController(bridge: b, api: FakeApi());
    await c.refresh();
    expect(c.status, WebPushStatus.denied);
    expect(b.preparedKey, isNull);
  });

  test("tayyor bo'lmasdan bosildi — tushuntirish, tayyor bo'lgach yo'qoladi", () async {
    final b = FakeBridge('default');
    final c = WebPushController(bridge: b, api: FakeApi());
    await c.enable();
    expect(c.error, isNotNull);
    expect(b.enableCalls, 0);
    await c.refresh();
    expect(c.error, isNull);
    await c.enable();
    expect(c.status, WebPushStatus.on);
  });

  test("o'chirish tugmasi: serverdan ham o'chiriladi", () async {
    final b = FakeBridge('granted')..subscription = '{"endpoint":"e"}';
    final api = FakeApi();
    final c = WebPushController(bridge: b, api: api);
    await c.refresh();
    await c.disable();
    expect(c.status, WebPushStatus.off);
    expect(api.removed, hasLength(1));
  });
}
