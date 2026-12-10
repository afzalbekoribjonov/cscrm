import 'package:cscrm/l10n/script.dart';
import 'package:cscrm/models/app_user.dart';
import 'package:cscrm/models/item_status.dart';
import 'package:cscrm/models/measure_unit.dart';
import 'package:cscrm/models/order.dart';
import 'package:cscrm/models/order_item.dart';
import 'package:cscrm/models/order_status.dart';
import 'package:cscrm/models/staff_access.dart';
import 'package:cscrm/screens/orders/widgets/order_item_tile.dart';
import 'package:cscrm/screens/wash/wash_screen.dart';
import 'package:cscrm/theme/app_theme.dart';
import 'package:cscrm/utils/order_sections.dart';
import 'package:cscrm/utils/wash_sort.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

OrderItem _item(
  String key,
  ItemStatus status, {
  MeasureUnit? unit,
  double qty = 0,
}) =>
    OrderItem(
      key: key,
      itemId: 'x/$key',
      productId: 'p',
      productName: 'Gilam',
      hajm: unit == null ? '' : '$qty',
      price: unit == null ? 0 : qty * 10000,
      createdBy: '',
      status: status,
      comments: const [],
      unit: unit,
      quantity: qty,
    );

Order _order(
  int id,
  List<OrderItem> items, {
  int createdAt = 0,
  int? deadline,
  double total = 0,
}) =>
    Order(
      id: id,
      customerName: 'Mijoz $id',
      customerPhone: '998901234567',
      address: '',
      deadline: deadline,
      deliveryType: DeliveryType.oziKeldi,
      status: OrderStatus.yuvishda,
      createdBy: '',
      createdByName: '',
      createdAt: createdAt,
      items: items,
      totalPrice: total,
      comments: const [],
    );

/// Yuvish bo'limi (2026-12-09): Navbatda / Yuvilmoqda tablari, jadval,
/// saralash (topshirish kuni yoki yaratilgan sana), qator ranglari.
void main() {
  group('saralash', () {
    final a = _order(1, [_item('1', ItemStatus.navbatda)],
        createdAt: 300, deadline: 5000, total: 100);
    final b = _order(2, [_item('1', ItemStatus.qaytaYuvildi)],
        createdAt: 200, deadline: 9000, total: 300);
    final c = _order(3, [_item('1', ItemStatus.yuvilmoqda)],
        createdAt: 100, total: 200);
    final d = _order(4, [_item('1', ItemStatus.navbatda)],
        createdAt: 400, deadline: 1000, total: 50);

    test('topshirish kuni: qayta yuvish tepada, keyin muddat, muddatsiz oxirida', () {
      expect(sortWashOrders([a, b, c, d], WashSort.deadline).map((o) => o.id),
          [2, 4, 1, 3]);
    });

    test('sana: eng eskisi birinchi', () {
      expect(sortWashOrders([a, b, c, d], WashSort.date).map((o) => o.id),
          [3, 2, 1, 4]);
    });

    test("kiruvchi ro'yxat o'zgarmaydi", () {
      final list = [a, b, c, d];
      sortWashOrders(list, WashSort.date);
      expect(list.map((o) => o.id), [1, 2, 3, 4]);
    });
  });

  group('tablar', () {
    final mixed = _order(1, [
      _item('1', ItemStatus.navbatda),
      _item('2', ItemStatus.yuvilmoqda),
    ]);
    final queued = _order(2, [_item('1', ItemStatus.qaytaYuvildi)]);
    final washing = _order(3, [_item('1', ItemStatus.yuvilmoqda)]);
    final empty = _order(4, const []);

    test('Navbatda: kutilayotgan yoki xizmatsiz buyurtmalar', () {
      expect(washQueued([mixed, queued, washing, empty]).map((o) => o.id),
          [1, 2, 4]);
    });

    test('Yuvilmoqda: yuvilayotgan xizmati bor buyurtmalar', () {
      expect(washInProgress([mixed, queued, washing, empty]).map((o) => o.id),
          [1, 3]);
    });
  });

  group('muddat yaqinligi', () {
    final now = DateTime(2026, 12, 10, 15);
    int at(int days) =>
        DateTime(2026, 12, 10 + days, 12).millisecondsSinceEpoch;

    test('uzoq yoki muddatsiz — 0, yaqinlashgan sari kattalashadi', () {
      int u(int? days) => deadlineUrgency(
            _order(1, const [], deadline: days == null ? null : at(days)),
            now: now,
          );
      expect(u(null), 0);
      expect(u(5), 0);
      expect(u(4), 0);
      expect(u(3), 1);
      expect(u(2), 2);
      expect(u(1), 3);
      expect(u(0), 4);
      expect(u(-2), 4);
    });

    test("o'lchanmaganlar soni faqat yuvish bosqichida", () {
      expect(
        unmeasuredCount(_order(1, [
          _item('1', ItemStatus.navbatda),
          _item('2', ItemStatus.navbatda, unit: MeasureUnit.m2, qty: 3),
          _item('3', ItemStatus.qadoqlashda),
        ])),
        1,
      );
    });
  });

  test("jami hajm: faqat yuvish bosqichidagi o'lchanganlar", () {
    final v = washVolume([
      _order(1, [
        _item('1', ItemStatus.navbatda, unit: MeasureUnit.m2, qty: 6),
        _item('2', ItemStatus.yuvilmoqda, unit: MeasureUnit.m2, qty: 4.5),
        _item('3', ItemStatus.qadoqlashda, unit: MeasureUnit.m2, qty: 100),
        _item('4', ItemStatus.navbatda),
        _item('5', ItemStatus.qaytaYuvildi, unit: MeasureUnit.kichik, qty: 1),
      ]),
    ]);
    expect(v.of(MeasureUnit.m2), 10.5);
    expect(v.of(MeasureUnit.kichik), 1);
  });

  group('Yuvish sahifasi', () {
    final today = DateTime.now();
    int inDays(int d) =>
        DateTime(today.year, today.month, today.day + d, 12)
            .millisecondsSinceEpoch;
    final orders = [
      _order(20, [_item('1', ItemStatus.navbatda, unit: MeasureUnit.m2, qty: 4)],
          createdAt: 100, deadline: inDays(10)),
      _order(21, [_item('1', ItemStatus.navbatda, unit: MeasureUnit.m2, qty: 6)],
          createdAt: 200, deadline: inDays(1)),
      _order(22, [_item('1', ItemStatus.yuvilmoqda, unit: MeasureUnit.m2, qty: 2)],
          createdAt: 300),
    ];
    final sections = OrderSections.from(orders);
    const user = AppUser(id: 'e1', name: 'Ali', access: StaffAccess.admin());

    Future<void> pump(WidgetTester tester) async {
      tester.view.physicalSize = const Size(1080, 2200);
      tester.view.devicePixelRatio = 2.6;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(MaterialApp(
        theme: AppTheme.light(),
        home: WashScreen(sections: sections, user: user),
      ));
      await tester.pump();
    }

    double y(WidgetTester tester, int id) =>
        tester.getTopLeft(find.text('$id').first).dy;

    testWidgets("ikki tab, ko'rsatkichlar qatori yo'q", (tester) async {
      await pump(tester);
      expect(find.text('Navbatda'), findsWidgets);
      expect(find.text('Yuvilmoqda'), findsWidgets);
      // Eski tepadagi hajm/o'lchanmagan ko'rsatkichlari olib tashlangan.
      expect(find.text('m²'), findsNothing);
      expect(find.text('20'), findsWidgets);
      expect(find.text('21'), findsWidgets);
      expect(find.text('22'), findsNothing);
    });

    testWidgets('saralash: topshirish kuni yoki yaratilgan sana', (tester) async {
      await pump(tester);
      for (final s in WashSort.values) {
        expect(find.text(s.label), findsOneWidget);
      }
      // Standart — topshirish kuni yaqini birinchi.
      expect(y(tester, 21), lessThan(y(tester, 20)));
      await tester.tap(find.text(WashSort.date.label));
      await tester.pump();
      expect(y(tester, 20), lessThan(y(tester, 21)));
    });

    testWidgets('Yuvilmoqda tabi', (tester) async {
      await pump(tester);
      await tester.tap(find.text('Yuvilmoqda').first);
      await tester.pumpAndSettle();
      expect(find.text('22'), findsWidgets);
      expect(find.text('20'), findsNothing);
    });
  });

  group('xizmat kartasi', () {
    Future<void> pumpTile(WidgetTester tester, ItemStatus status) =>
        tester.pumpWidget(MaterialApp(
          theme: AppTheme.light(),
          home: Scaffold(
            body: OrderItemTile(
              item: _item('1', status),
              permissions: const ItemPermissions(
                wash: true,
                measure: false,
                measureBeforeWash: true,
                measureBeforePackaging: true,
              ),
              onWash: () {},
              onAdvance: (_) {},
              onRewash: () {},
              onMeasure: () {},
              onDelete: () {},
              onComments: () {},
            ),
          ),
        ));

    testWidgets("\"o'lchang\" degan doimiy yozuv yo'q", (tester) async {
      await pumpTile(tester, ItemStatus.navbatda);
      expect(find.textContaining('Yuvishdan oldin'), findsNothing);
      await pumpTile(tester, ItemStatus.yuvilmoqda);
      expect(find.textContaining(t('o\'tkazishdan oldin')), findsNothing);
    });

    testWidgets("o'lchanmagan xizmatda tugma bosilsa — tushuntirish", (tester) async {
      await pumpTile(tester, ItemStatus.navbatda);
      await tester.tap(find.text('Yuvish'));
      await tester.pump();
      expect(find.text(t('Bu xizmat avval o\'lchanishi kerak.')), findsOneWidget);
    });
  });
}
