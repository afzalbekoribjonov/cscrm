import 'package:cscrm/models/item_status.dart';
import 'package:cscrm/models/measure_unit.dart';
import 'package:cscrm/models/order.dart';
import 'package:cscrm/models/order_item.dart';
import 'package:cscrm/models/order_status.dart';
import 'package:cscrm/utils/report_kpis.dart';
import 'package:flutter_test/flutter_test.dart';

int _at(int day, [int hour = 12]) =>
    DateTime(2026, 12, day, hour).millisecondsSinceEpoch;

OrderItem _item(
  String product,
  double price, {
  MeasureUnit unit = MeasureUnit.m2,
  double qty = 1,
  String? rewash,
}) =>
    OrderItem(
      key: '$product$price',
      itemId: 'x/$product$price',
      productId: product,
      productName: product == 'g' ? 'Gilam' : 'Parda',
      hajm: '$qty',
      price: price,
      createdBy: '',
      status: ItemStatus.tayyor,
      comments: const [],
      unit: unit,
      quantity: qty,
      rewashReason: rewash,
    );

Order _order(
  int id, {
  required int createdAt,
  int? deliveredAt,
  int? deadline,
  List<OrderItem> items = const [],
  double total = 0,
  double debt = 0,
  double discount = 0,
}) =>
    Order(
      id: id,
      customerName: 'M$id',
      customerPhone: '998901234567',
      address: '',
      deadline: deadline,
      deliveryType: DeliveryType.oziKeldi,
      status: deliveredAt == null ? OrderStatus.yuvishda : OrderStatus.yetgazildi,
      createdBy: '',
      createdByName: '',
      createdAt: createdAt,
      items: items,
      totalPrice: total,
      comments: const [],
      delivered: deliveredAt == null
          ? null
          : ActorStamp(at: deliveredAt, employeeId: 'c', name: 'C'),
      debtAmount: debt,
      discountAmount: discount,
    );

void main() {
  final from = DateTime(2026, 12, 10);
  final to = DateTime(2026, 12, 10, 23, 59, 59, 999);

  final orders = [
    // Muddatida, 2 kunda, skidkasiz.
    _order(1,
        createdAt: _at(8),
        deliveredAt: _at(10),
        deadline: _at(10, 0),
        items: [_item('g', 300000, qty: 30), _item('p', 100000, unit: MeasureUnit.kg, qty: 5)],
        total: 400000),
    // Kechikkan, qayta yuvilgan xizmati bor, 50 000 skidka, 100 000 qarz.
    _order(2,
        createdAt: _at(5),
        deliveredAt: _at(10),
        deadline: _at(9),
        items: [_item('g', 200000, qty: 20, rewash: 'dog\'')],
        total: 200000,
        discount: 50000,
        debt: 100000),
    // Bugun yaratilgan, hali topshirilmagan.
    _order(3, createdAt: _at(10, 9)),
    // Boshqa kunda topshirilgan — hisobga kirmaydi.
    _order(4,
        createdAt: _at(1),
        deliveredAt: _at(3),
        items: [_item('p', 999999)],
        total: 999999),
  ];

  test("ko'rsatkichlar faqat davrda topshirilganlardan", () {
    final k = reportKpis(orders, from, to);
    expect(k.created, 1);
    expect(k.delivered, 2);
    expect(k.revenue, 550000); // 400 000 + 200 000 − 50 000
    expect(k.averageCheck, 275000);
    expect(k.averageDays, closeTo(3.5, 0.001)); // (2 + 5) / 2
    expect(k.withDeadline, 2);
    expect(k.onTimeShare, 0.5);
    expect(k.items, 3);
    expect(k.rewashShare, closeTo(1 / 3, 0.0001));
    expect(k.debtShare, closeTo(100000 / 550000, 0.0001));
    expect(k.discountShare, closeTo(50000 / 600000, 0.0001));
  });

  test("bo'sh davr — ulushlar yo'q", () {
    final k = reportKpis(const [], from, to);
    expect(k.delivered, 0);
    expect(k.averageCheck, 0);
    expect(k.averageDays, isNull);
    expect(k.onTimeShare, isNull);
    expect(k.rewashShare, isNull);
    expect(k.debtShare, isNull);
  });

  test("xizmatlar reytingi: eng ko'p tushum tepada", () {
    final rows = deliveredServiceRows(orders, from, to);
    expect(rows.map((r) => r.name), ['Gilam', 'Parda']);
    expect(rows.first.sum, 500000);
    expect(rows.first.parts.single.$1, '50 m²');
    expect(rows.last.parts.single.$1, '5 kg');
  });

  test('formatlash', () {
    expect(formatDays(3), '3 kun');
    expect(formatDays(2.46), '2,5 kun');
    expect(formatShare(0.873), '87%');
  });
}
