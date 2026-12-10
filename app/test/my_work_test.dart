import 'package:cscrm/l10n/script.dart';
import 'package:cscrm/models/app_user.dart';
import 'package:cscrm/models/business_policies.dart';
import 'package:cscrm/models/order.dart';
import 'package:cscrm/models/order_item.dart';
import 'package:cscrm/models/payroll.dart';
import 'package:cscrm/models/product.dart';
import 'package:cscrm/models/staff_access.dart';
import 'package:cscrm/screens/activity/my_work_screen.dart';
import 'package:cscrm/services/payroll_center.dart';
import 'package:cscrm/services/policy_service.dart';
import 'package:cscrm/services/work_ledger.dart';
import 'package:cscrm/theme/app_theme.dart';
import 'package:cscrm/ui/range_picker.dart';
import 'package:cscrm/utils/money.dart';
import 'package:cscrm/utils/my_work_stats.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';

/// "Faoliyatim" (2026-12-10): buyurtmadagi ulush kvitansiyalari, olib
/// kelish ulushining narx aniqlanganda yozilishi va ko'rsatkich
/// ro'yxatlari.

const _rates = PayrollRates(
  courierPct: 5,
  pickupPct: 3,
  dispatcherMode: DispatcherMode.percent,
  dispatcherValue: 2,
);

final _now = DateTime(2026, 12, 10, 15, 30);
const _today = '20261210';
const _yesterday = '20261209';

int _at(int hour, [int minute = 0, int day = 10]) =>
    DateTime(2026, 12, day, hour, minute).millisecondsSinceEpoch;

Map<String, Object?> _share(String by, double sum, double pct,
        {String day = _today, int? at, String name = 'Xodim'}) =>
    {
      'by': by,
      'name': name,
      'day': day,
      'sum': sum,
      'pay': OrderShare.payOf(sum, pct),
      'pct': pct,
      if (at != null) 'at': at,
    };

Map<String, Object?> _credit(String by, double pay,
        {String day = _today, double qty = 6, double price = 72000}) =>
    {
      'by': by,
      'name': 'Jasur',
      'day': day,
      'pay': pay,
      if (qty > 0) 'unit': 'm2',
      if (qty > 0) 'qty': qty,
      'pid': 'p1',
      if (price > 0) 'price': price,
    };

Map<String, Object?> _item({
  double price = 0,
  String status = 'tayyor',
  Map<String, Object?>? wash,
  Map<String, Object?>? pack,
  Map<String, Object?>? rewashed,
  int? handedAt,
  String handedBy = '',
}) =>
    {
      'productId': 'p1',
      'productName': 'Gilam',
      'hajm': price > 0 ? '${price ~/ 12000} m²' : '',
      'price': price,
      'status': status,
      if (price > 0) 'unit': 'm2',
      if (price > 0) 'quantity': price / 12000,
      if (wash != null) 'washCredit': wash,
      if (pack != null) 'packCredit': pack,
      if (rewashed != null) 'rewashedCredit': rewashed,
      if (handedAt != null) 'handedAt': handedAt,
      if (handedBy.isNotEmpty) 'handedBy': handedBy,
    };

Order _order(
  int id, {
  String status = 'yuvishda',
  List<Map<String, Object?>> items = const [],
  String createdBy = 'e1',
  int? createdAt,
  String pickedUpBy = '',
  int? pickedUpAt,
  int? deliveredAt,
  Map<String, Object?>? pickupCredit,
  Map<String, Object?>? dispatchCredit,
  Map<String, Map<String, Object?>> deliverCredits = const {},
  Map<String, Object?>? createCredit,
}) =>
    Order.fromMap('$id', {
      'customerName': 'Mijoz $id',
      'status': status,
      'deliveryType': 'olib_kelish',
      'createdBy': createdBy,
      'createdAt': createdAt ?? _at(8, 0, 1),
      'items': {
        for (var i = 0; i < items.length; i++) '${i + 1}': items[i],
      },
      'totalPrice':
          items.fold<double>(0, (a, i) => a + (i['price'] as num).toDouble()),
      if (pickedUpBy.isNotEmpty) ...{
        'pickedUpBy': pickedUpBy,
        'pickedUpByName': 'Sardor',
        'pickedUpAt': pickedUpAt ?? _at(9),
      },
      if (deliveredAt != null) ...{
        'deliveredAt': deliveredAt,
        'deliveredBy': 'e3',
        'deliveredByName': 'Sardor',
      },
      if (pickupCredit != null) 'pickupCredit': pickupCredit,
      if (dispatchCredit != null) 'dispatchCredit': dispatchCredit,
      if (deliverCredits.isNotEmpty) 'deliverCredits': deliverCredits,
      if (createCredit != null) 'createCredit': createCredit,
    });

WorkLists _lists(List<Order> orders, String me, {DateTime? from, DateTime? to}) =>
    buildWorkLists(
      orders,
      me: me,
      from: from ?? DateTime(2026, 12, 10),
      to: to ?? DateTime(2026, 12, 10, 23, 59, 59, 999),
      rates: _rates,
    );

void main() {
  group('ulush kvitansiyasi (OrderShare)', () {
    test('kim va kun bo\'lmasa — o\'qilmaydi', () {
      expect(OrderShare.fromMap(null), isNull);
      expect(OrderShare.fromMap({'day': _today, 'sum': 1}), isNull);
      expect(OrderShare.fromMap({'by': 'e3', 'day': '2026'}), isNull);
    });

    test('foizdan ulush butun so\'mga yaxlitlanadi', () {
      expect(OrderShare.payOf(333333, 3), 10000);
      expect(OrderShare.payOf(0, 3), 0);
      expect(OrderShare.payOf(100000, 0), 0);
    });

    test('narx o\'zgarsa — o\'sha foiz bilan qayta hisoblanadi', () {
      final s = OrderShare.fromMap(_share('e3', 0, 3, at: 5))!;
      expect(s.pay, 0);
      final r = s.revised(250000);
      expect(r.by, 'e3');
      expect(r.day, _today);
      expect(r.pct, 3);
      expect(r.sum, 250000);
      expect(r.pay, 7500);
      expect(r.at, 5);
    });

    test('bazaga yozish — bo\'sh maydonlarsiz', () {
      const s = OrderShare(by: 'e3', name: '', day: _today, sum: 100, pay: 3);
      expect(s.toMap(), {'by': 'e3', 'day': _today, 'sum': 100.0, 'pay': 3.0});
    });

    test('buyurtma: olib kelish, dispetcher va topshirishlar (vaqt tartibida)',
        () {
      final o = _order(1, pickupCredit: _share('e3', 90000, 3),
          dispatchCredit: _share('e1', 90000, 2),
          deliverCredits: {
            'b': _share('e3', 40000, 5, at: 200),
            'a': _share('e3', 50000, 5, at: 100),
          });
      expect(o.pickupShare?.pay, 2700);
      expect(o.dispatchShare?.by, 'e1');
      expect(o.deliverShares.map((s) => s.sum), [50000, 40000]);
    });

    test('xizmat: qayta yuvishda qaytarilgan kvitansiya, kun va jarima', () {
      final item = OrderItem.fromMap('1', {
        'productName': 'Gilam',
        'status': 'qayta_yuvildi',
        'rewashedCredit': {
          ..._credit('e2', 9000, day: _yesterday),
          'rday': _today,
          'fine': 20000,
        },
      });
      expect(item.rewashedCredit?.pay, 9000);
      expect(item.rewashedCredit?.day, _yesterday);
      expect(item.rewashedDay, _today);
      expect(item.rewashedFine, 20000);
    });
  });

  group('olib kelish ulushi tuzatishi (LedgerBatch)', () {
    test('narx aniqlandi — farq o\'sha kunga, soni o\'zgarmaydi', () {
      const before =
          OrderShare(by: 'e3', name: 'Sardor', day: '20261205', sum: 0, pay: 0, pct: 3);
      final after = before.revised(300000);
      final b = LedgerBatch()..revisePickup(before, after, today: _today);
      // Eski qoidalarda bu maydonlar yo'q — umuman yozilmaydi.
      expect(b.increments(extended: false), isEmpty);
      expect(b.increments(), {
        'work_days/20261205/e3/pickupSum': 300000,
        'work_days/20261205/e3/pickupPay': 9000,
        'work_months/202612/e3/pickupSum': 300000,
        'work_months/202612/e3/pickupPay': 9000,
      });
    });

    test('o\'tgan (yopilgan) oy kvitansiyasi — farq BUGUNGA', () {
      const before = OrderShare(
          by: 'e3', name: 'Sardor', day: '20261128', sum: 100000, pay: 3000, pct: 3);
      final after = before.revised(150000);
      final inc = (LedgerBatch()..revisePickup(before, after, today: _today))
          .increments();
      expect(inc.keys.where((k) => k.contains('20261128') || k.contains('202611/')),
          isEmpty);
      expect(inc['work_days/$_today/e3/pickupSum'], 50000);
      expect(inc['work_days/$_today/e3/pickupPay'], 1500);
    });

    test('buyurtma o\'chirildi — ulush qaytariladi', () {
      const c = OrderShare(
          by: 'e3', name: 'Sardor', day: '20261205', sum: 200000, pay: 6000, pct: 3);
      expect((LedgerBatch()..unpickup(c, today: _today)).increments(), {
        'work_days/20261205/e3/pickupN': -1,
        'work_days/20261205/e3/pickupSum': -200000,
        'work_days/20261205/e3/pickupPay': -6000,
        'work_months/202612/e3/pickupN': -1,
        'work_months/202612/e3/pickupSum': -200000,
        'work_months/202612/e3/pickupPay': -6000,
      });
      // O'tgan oyniki: soni o'tgan oyda qoladi, summa bugungi kundan.
      const old = OrderShare(
          by: 'e3', name: 'Sardor', day: '20261128', sum: 200000, pay: 6000, pct: 3);
      final inc = (LedgerBatch()..unpickup(old, today: _today)).increments();
      expect(inc['work_days/$_today/e3/pickupN'], isNull);
      expect(inc['work_days/$_today/e3/pickupPay'], -6000);
    });
  });

  group('Faoliyatim ro\'yxatlari (buildWorkLists)', () {
    test('olib keldim: yozilgan, tez orada va qisman o\'lchangan', () {
      final l = _lists([
        _order(1,
            items: [_item(price: 200000)],
            pickedUpBy: 'e3',
            pickupCredit: _share('e3', 200000, 3)),
        _order(2,
            items: [_item()],
            pickedUpBy: 'e3',
            pickupCredit: _share('e3', 0, 3)),
        _order(3,
            items: [_item(price: 100000), _item()],
            pickedUpBy: 'e3',
            pickupCredit: _share('e3', 100000, 3)),
        // Boshqa xodim va boshqa kun — kirmaydi.
        _order(4, pickupCredit: _share('e9', 50000, 3)),
        _order(5, pickupCredit: _share('e3', 50000, 3, day: _yesterday)),
      ], 'e3');
      final byId = {for (final r in l.pickedUp) r.order.id: r};
      expect(byId.keys.toSet(), {1, 2, 3});
      expect(byId[1]!.state, ShareState.credited);
      expect(byId[1]!.share, 6000);
      expect(byId[1]!.pct, 3);
      expect(byId[2]!.state, ShareState.pending);
      expect(byId[3]!.partial, isTrue);
      final t = WorkRowTotals.of(l.pickedUp);
      expect(t.count, 3);
      expect(t.credited, 9000);
      expect(t.pending, 2);
    });

    test('eski tartib: olib kelingan, hali topshirilmagan — topshirilganda', () {
      final l = _lists([
        _order(6, items: [_item(price: 150000)], pickedUpBy: 'e3'),
        _order(7, items: [_item()], pickedUpBy: 'e3'),
        // Topshirilgan va kvitansiyasiz — ulush o'sha paytdagi tartibda.
        _order(8,
            status: 'yetgazildi',
            items: [_item(price: 90000)],
            pickedUpBy: 'e3',
            deliveredAt: _at(12)),
      ], 'e3');
      final byId = {for (final r in l.pickedUp) r.order.id: r};
      expect(byId.keys.toSet(), {6, 7});
      expect(byId[6]!.state, ShareState.onDelivery);
      expect(byId[6]!.share, 4500);
      expect(byId[7]!.state, ShareState.pending);
      expect(WorkRowTotals.of(l.pickedUp).expected, 4500);
      expect(WorkRowTotals.of(l.pickedUp).credited, 0);
    });

    test('yetgazdim: bir buyurtmadagi topshirishlar jamlanadi', () {
      final l = _lists([
        _order(9, status: 'yetgazildi', deliveredAt: _at(14), deliverCredits: {
          'k1': _share('e3', 100000, 5, at: _at(10)),
          'k2': _share('e3', 60000, 5, at: _at(14)),
          'k3': _share('e1', 70000, 5, at: _at(11)),
        }),
        _order(10, deliverCredits: {
          'k1': _share('e3', 80000, 5, day: _yesterday, at: _at(10, 0, 9)),
        }),
        // Kvitansiyasiz (eski) — xizmatdagi "kim topshirdi" belgisidan.
        _order(11, status: 'yetgazildi', deliveredAt: _at(16), items: [
          _item(price: 80000, handedAt: _at(16), handedBy: 'e3'),
          _item(price: 40000, handedAt: _at(16), handedBy: 'e3'),
        ]),
      ], 'e3');
      final byId = {for (final r in l.delivered) r.order.id: r};
      expect(byId.keys.toSet(), {9, 11});
      expect(byId[9]!.count, 2);
      expect(byId[9]!.sum, 160000);
      expect(byId[9]!.share, 8000);
      expect(byId[9]!.at, _at(14));
      expect(byId[11]!.approx, isTrue);
      expect(byId[11]!.share, 6000);
      // Yangi birinchi.
      expect(l.delivered.map((r) => r.order.id), [11, 9]);
    });

    test('qabul qildim va topshirildi (dispetcher)', () {
      final l = _lists([
        _order(12, createdBy: 'e3', createdAt: _at(9), items: [_item()]),
        _order(13,
            createdBy: 'e3', createdAt: _at(10), items: [_item(price: 300000)]),
        _order(14,
            status: 'yetgazildi',
            createdBy: 'e3',
            createdAt: _at(9, 0, 8),
            deliveredAt: _at(13),
            dispatchCredit: _share('e3', 500000, 2)),
        // 2026-12 dan oldingi "har buyurtmaga N so'm" — yaratilganda yozilgan.
        _order(15,
            createdBy: 'e3',
            createdAt: _at(11),
            items: [_item(price: 120000)],
            createCredit: {'by': 'e3', 'day': _today, 'pay': 3000, 'mode': 'fixed'}),
      ], 'e3');
      final created = {for (final r in l.created) r.order.id: r};
      expect(created.keys.toSet(), {12, 13, 15});
      expect(created[12]!.state, ShareState.pending);
      expect(created[13]!.state, ShareState.onDelivery);
      expect(created[13]!.share, 6000);
      expect(created[15]!.state, ShareState.credited);
      expect(created[15]!.share, 3000);
      expect(l.dispatched.single.order.id, 14);
      expect(l.dispatched.single.share, 10000);
    });

    test('yuvdim: o\'lchanmagani tez orada, qayta yuvish — asl kunida va '
        'ushlanma qaytarilgan kunida', () {
      final orders = [
        _order(16, items: [
          _item(price: 72000, wash: _credit('e2', 9000)),
          _item(wash: _credit('e2', 0, qty: 0, price: 0)),
          _item(
            price: 72000,
            status: 'qayta_yuvildi',
            rewashed: {
              ..._credit('e2', 9000, day: _yesterday),
              'rday': _today,
              'fine': 20000,
            },
          ),
          _item(price: 50000, pack: _credit('e2', 1000)),
        ]),
      ];
      final today = _lists(orders, 'e2');
      expect(today.washed.length, 2);
      expect(today.washed.where((r) => r.state == ShareState.pending).length, 1);
      expect(today.rewashed.single.deduction, isTrue);
      expect(today.rewashed.single.share, -9000);
      expect(today.rewashed.single.fine, 20000);
      expect(WorkRowTotals.of(today.rewashed).credited, -29000);
      expect(today.packed.single.share, 1000);

      // Ikki kun: asl yuvish ham ko'rinadi (qayta yuvish belgisi bilan).
      final both = _lists(orders, 'e2', from: DateTime(2026, 12, 9));
      expect(both.washed.length, 3);
      final original = both.washed.firstWhere((r) => r.rewash);
      expect(original.day, _yesterday);
      expect(original.share, 9000);
      expect(original.deduction, isFalse);
      // Kun bo'yicha tartib: bugungilar birinchi.
      expect(both.washed.last.day, _yesterday);
    });

    test("olib kelish foizi 0 — \"tez orada\" yo'q (ulush kelmaydi)", () {
      final l = _lists([
        _order(1,
            items: [_item()],
            pickedUpBy: 'e3',
            pickupCredit: _share('e3', 0, 0)),
      ], 'e3');
      expect(l.pickedUp.single.state, ShareState.credited);
      expect(WorkRowTotals.of(l.pickedUp).pending, 0);
    });

    test('bir buyurtma ikki marta kelsa — bir marta sanaladi', () {
      final o = _order(1, pickupCredit: _share('e3', 100000, 3));
      expect(_lists([o, o], 'e3').pickedUp.length, 1);
    });
  });

  group('Faoliyatim ekrani', () {
    setUpAll(() => initializeDateFormatting('uz'));
    tearDown(() {
      PolicyCenter.instance.value = BusinessPolicies.defaults;
      PayrollCenter.instance.debugSet(PayrollRates.empty, isReady: false);
    });

    final courier = AppUser(
      id: 'e3',
      name: 'Sardor',
      access: StaffAccess.fromKeys(const ['yetgazma']),
    );

    final orders = [
      _order(1,
          items: [_item(price: 200000)],
          pickedUpBy: 'e3',
          pickedUpAt: _at(9),
          pickupCredit: _share('e3', 200000, 3)),
      _order(2,
          items: [_item()],
          pickedUpBy: 'e3',
          pickedUpAt: _at(11),
          pickupCredit: _share('e3', 0, 3)),
      _order(3, status: 'yetgazildi', deliveredAt: _at(13), deliverCredits: {
        'k': _share('e3', 120000, 5, at: _at(13)),
      }),
    ];
    final work = WorkTally.fromMap({
      'pickupN': 2,
      'pickupSum': 200000,
      'pickupPay': 6000,
      'deliverN': 1,
      'deliverSum': 120000,
      'deliverPay': 6000,
    });

    Future<void> pump(WidgetTester tester) async {
      PayrollCenter.instance.debugSet(_rates, isReady: false);
      tester.view.physicalSize = const Size(390, 1400);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(MaterialApp(
        theme: AppTheme.light(),
        home: MyWorkScreen(
          user: courier,
          now: _now,
          sources: _Sources(tally: work, list: orders),
        ),
      ));
      await tester.pump();
    }

    testWidgets('dastavchik: Olib keldim, Yetgazdim va Jami ishbayi', (tester) async {
      await pump(tester);
      expect(find.text('Olib keldim'), findsOneWidget);
      expect(find.text('Yetgazdim'), findsOneWidget);
      expect(find.text('Jami ishbayi'), findsOneWidget);
      expect(find.text('2 ta'), findsOneWidget);
      expect(find.text(t('+${formatSom(6000)}')), findsNWidgets(2));
      expect(find.text(t(formatSom(12000))), findsWidgets);
      // Narxi aniqlanmagan buyurtma — "tez orada".
      expect(find.text(t('1 tasi tez orada')), findsOneWidget);
    });

    testWidgets('Olib keldim bosilsa — buyurtmalar va ulushlari', (tester) async {
      await pump(tester);
      await tester.tap(find.text('Olib keldim'));
      await tester.pumpAndSettle();
      expect(find.text(t(orders[0].code)), findsOneWidget);
      expect(find.text(t(orders[1].code)), findsOneWidget);
      expect(find.text(t('+${formatSom(6000)}')), findsOneWidget);
      expect(find.text('tez orada'), findsOneWidget);
      expect(find.textContaining(t('9:00')), findsOneWidget);
    });

    testWidgets('ishbayi ko\'rsatilmasa — faqat soni', (tester) async {
      PolicyCenter.instance.value =
          BusinessPolicies.defaults.copyWith(showPiecePay: false);
      await pump(tester);
      expect(find.text('Olib keldim'), findsOneWidget);
      expect(find.text('Jami ishbayi'), findsNothing);
      expect(find.textContaining('tez orada'), findsNothing);
      expect(find.text(t('+${formatSom(6000)}')), findsNothing);
    });
  });
}

class _Sources implements MyWorkSources {
  _Sources({required this.tally, required this.list});

  final WorkTally tally;
  final List<Order> list;

  @override
  Stream<WorkTally> work(String employeeId, DateRange range) =>
      Stream.value(tally);

  @override
  Stream<StaffPay?> staff(String employeeId) => Stream.value(null);

  @override
  Stream<PayrollSelf> self(String employeeId, String month) =>
      const Stream.empty();

  @override
  Stream<List<Product>> products() => Stream.value(const []);

  @override
  Stream<List<Order>> orders(DateRange range) => Stream.value(list);
}
