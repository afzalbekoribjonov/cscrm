// Ekran rasmlari uchun NAMUNAVIY ma'lumot — bazaga ulanmaydi.
//
// Har bir bosqichdagi buyurtma bor: olib kelish, navbatda, yuvilmoqda,
// qadoqlashda, deyarli tayyor (bo'lib topshirilgani bilan), tayyor,
// omborda va bugun topshirilgan.

import 'package:cscrm/models/calculation_method.dart';
import 'package:cscrm/models/cash.dart';
import 'package:cscrm/models/employee.dart';
import 'package:cscrm/models/license_status.dart';
import 'package:cscrm/models/expense.dart';
import 'package:cscrm/models/item_status.dart';
import 'package:cscrm/models/measure_unit.dart';
import 'package:cscrm/models/order.dart';
import 'package:cscrm/models/order_history_entry.dart';
import 'package:cscrm/models/order_item.dart';
import 'package:cscrm/models/order_status.dart';
import 'package:cscrm/models/payroll.dart';
import 'package:cscrm/models/product.dart';
import 'package:cscrm/models/work_section.dart';
import 'package:cscrm/screens/activity/my_work_screen.dart';
import 'package:cscrm/screens/admin/income_activity_screen.dart';
import 'package:cscrm/screens/customers/customers_screen.dart';
import 'package:cscrm/screens/dashboard/dashboard_sources.dart';
import 'package:cscrm/screens/home/home_sources.dart';
import 'package:cscrm/screens/payroll/payroll_sources.dart';
import 'package:cscrm/ui/range_picker.dart';
import 'package:cscrm/utils/date_utils.dart';
import 'package:cscrm/services/license_service.dart';

final sampleNow = DateTime.now();
int _ago({int days = 0, int hours = 0, int minutes = 0}) => sampleNow
    .subtract(Duration(days: days, hours: hours, minutes: minutes))
    .millisecondsSinceEpoch;
int _ahead(int days) => DateTime(sampleNow.year, sampleNow.month, sampleNow.day)
    .add(Duration(days: days))
    .millisecondsSinceEpoch;

OrderItem _item(
  int order,
  int n,
  String name,
  ItemStatus status, {
  double m2 = 0,
  int? handedAt,
  int? washStartedAt,
  String? rewash,
}) {
  final measured = m2 > 0;
  return OrderItem(
    key: '$n',
    itemId: '$order/$n',
    productId: 'p$n',
    productName: name,
    hajm: measured ? '${m2.toStringAsFixed(m2 % 1 == 0 ? 0 : 1)} m²' : '',
    price: measured ? m2 * 12000 : 0,
    createdBy: 'e1',
    status: status,
    comments: const [],
    unit: measured ? MeasureUnit.m2 : null,
    quantity: m2,
    handedAt: handedAt,
    handedByName: handedAt == null ? '' : 'Sardor',
    washStartedAt: washStartedAt,
    rewashReason: rewash,
  );
}

Order _order(
  int id,
  String name,
  String address,
  OrderStatus status,
  List<OrderItem> items, {
  int? deadline,
  int? readyAt,
  int? deliveredAt,
  double prepaid = 0,
  int? createdAt,
  bool gps = false,
}) {
  final total = items.fold<double>(0, (s, i) => s + i.price);
  return Order(
    id: id,
    customerName: name,
    customerPhone: '99890${(1234567 + id * 7919) % 10000000}'.padRight(12, '0'),
    address: address,
    deadline: deadline,
    deliveryType: DeliveryType.olibKelish,
    status: status,
    createdBy: 'e1',
    createdByName: 'Malika',
    createdAt: createdAt ?? _ago(days: 2, hours: id % 7),
    items: items,
    totalPrice: total,
    comments: const [],
    ready: readyAt == null
        ? null
        : ActorStamp(at: readyAt, employeeId: 'e2', name: 'Jasur'),
    delivered: deliveredAt == null
        ? null
        : ActorStamp(at: deliveredAt, employeeId: 'e3', name: 'Sardor'),
    paymentMethod: deliveredAt == null ? null : 'Naqd pul',
    paymentAmount: deliveredAt == null ? null : total,
    deliveryPaidAmount: deliveredAt == null ? null : total,
    prepaidAmount: prepaid,
    pickupLat: gps ? 40.38 : null,
    pickupLng: gps ? 71.78 : null,
  );
}

final sampleOrders = <Order>[
  _order(1281, 'Nodira opa', 'Beshariq, Ishonch ko\'chasi 12', OrderStatus.olibKelish,
      [_item(1281, 1, 'Gilam', ItemStatus.navbatda)],
      deadline: _ahead(3), createdAt: _ago(hours: 2)),
  _order(1282, 'Sardor Aliyev', 'Chilonzor 9-kvartal, 14-uy', OrderStatus.yuvishda, [
    _item(1282, 1, 'Gilam', ItemStatus.navbatda, m2: 6),
    _item(1282, 2, 'Palos', ItemStatus.navbatda),
    _item(1282, 3, 'Adyol', ItemStatus.yuvilmoqda, m2: 3.5, washStartedAt: _ago(minutes: 42)),
  ], deadline: _ahead(1), createdAt: _ago(hours: 5)),
  _order(1283, 'Malika Karimova', 'Yunusobod 4-mavze', OrderStatus.yuvishda, [
    _item(1283, 1, 'Gilam', ItemStatus.tayyor, m2: 8),
    _item(1283, 2, 'Gilam', ItemStatus.tayyor, m2: 6, handedAt: _ago(hours: 20)),
    _item(1283, 3, 'Ko\'rpa', ItemStatus.qadoqlashda, m2: 2.4),
    _item(1283, 4, 'Parda', ItemStatus.yuvilmoqda, washStartedAt: _ago(hours: 1, minutes: 10)),
  ], deadline: _ahead(0), prepaid: 72000, gps: true),
  _order(1284, 'Otabek', 'Farg\'ona, Mustaqillik 5', OrderStatus.yuvishda, [
    _item(1284, 1, 'Gilam', ItemStatus.qaytaYuvildi, m2: 12, rewash: 'Dog\' ketmagan'),
    _item(1284, 2, 'Gilam', ItemStatus.qadoqlashda, m2: 9),
  ], deadline: _ahead(-2)),
  _order(1285, 'Dilnoza', 'Marg\'ilon, Bozor yonida', OrderStatus.yetgazishgaTayyor, [
    _item(1285, 1, 'Gilam', ItemStatus.tayyor, m2: 10),
    _item(1285, 2, 'Palos', ItemStatus.tayyor, m2: 4),
  ], deadline: _ahead(2), readyAt: _ago(days: 1), gps: true),
  _order(1286, 'Shahnoza', 'Qo\'qon, Navoiy 8', OrderStatus.yetgazishgaTayyor, [
    _item(1286, 1, 'Gilam', ItemStatus.tayyor, m2: 15),
  ], readyAt: _ago(days: 19)),
  _order(1270, 'Jamshid', 'Toshloq', OrderStatus.yetgazildi, [
    _item(1270, 1, 'Gilam', ItemStatus.tayyor, m2: 7, handedAt: _ago(hours: 3)),
  ], deliveredAt: _ago(hours: 3)),
];

final sampleEmployees = [
  for (final (id, first, last) in const [
    ('e1', 'Malika', 'Yusupova'),
    ('e2', 'Jasur', 'Toshmatov'),
    ('e3', 'Sardor', 'Aliyev'),
  ])
    Employee(
      id: id,
      firstName: first,
      lastName: last,
      phone: '99890000000$id',
      active: true,
      createdAt: 0,
      createdBy: 'owner',
      sections: WorkSection.values.toSet(),
    ),
];

OrderHistoryEntry _h(String key, int order, String type, String by, String name,
        int at,
        {String? from, String? to, double? q, double? amount, String? method}) =>
    OrderHistoryEntry(
      key: key,
      orderId: order,
      type: type,
      byEmployeeId: by,
      byName: name,
      at: at,
      fromStatus: from,
      toStatus: to,
      itemProductName: 'Gilam',
      itemKey: '1',
      quantity: q,
      unit: q == null ? null : MeasureUnit.m2,
      amount: amount,
      method: method,
    );

final sampleHistory = <OrderHistoryEntry>[
  for (var i = 0; i < 6; i++)
    _h('w$i', 1283, 'item_status_changed', 'e2', 'Jasur Toshmatov',
        _ago(hours: i + 1),
        from: 'yuvilmoqda', to: 'qadoqlashda', q: 6.0 + i),
  for (var i = 0; i < 4; i++)
    _h('p$i', 1285, 'item_status_changed', 'e1', 'Malika Yusupova',
        _ago(hours: i, minutes: 30),
        from: 'qadoqlashda', to: 'tayyor', q: 5.0 + i),
  _h('c1', 1282, 'order_created', 'e1', 'Malika Yusupova', _ago(hours: 5)),
  _h('c2', 1281, 'order_created', 'e1', 'Malika Yusupova', _ago(hours: 2)),
  _h('u1', 1283, 'status_changed', 'e3', 'Sardor Aliyev', _ago(hours: 4),
      from: 'olib_kelish', to: 'yuvishda'),
  _h('pd', 1283, 'partial_delivery', 'e3', 'Sardor Aliyev', _ago(hours: 2),
      amount: 72000, method: 'Karta'),
];

final sampleExpenses = <Expense>[
  Expense(
    id: 'x1',
    title: 'Kimyo vositalari',
    amount: 180000,
    spentAt: _ago(hours: 3),
    note: '',
    createdBy: 'owner',
    createdByName: 'Boshqaruvchi',
    createdAt: _ago(hours: 3),
  ),
];

class SampleDashboardSources implements DashboardSources {
  @override
  Stream<List<OrderHistoryEntry>> history(DateTime from, DateTime to) =>
      Stream.value(sampleHistory);

  @override
  Stream<List<Order>> delivered(DateTime from, DateTime to) => Stream.value(
      sampleOrders.where((o) => o.status == OrderStatus.yetgazildi).toList());

  @override
  Stream<List<Expense>> expenses(DateTime from, DateTime to) =>
      Stream.value(sampleExpenses);

  @override
  Stream<List<Order>> debtors() => Stream.value(const []);

  @override
  Stream<List<Employee>> employees() => Stream.value(sampleEmployees);

  @override
  Stream<Map<String, WorkTally>> workDay(DateTime day) =>
      Stream.value(sampleWorkDays[dayKey(day)] ?? const {});

  @override
  Stream<Map<String, StaffPay>> payrollStaff() => Stream.value(samplePayrollStaff);
}

// ---------------------------------------------------------------------------
// Maosh.

WorkTally _tally(
  String name, {
  Map<String, double> wash = const {},
  int washN = 0,
  double washPay = 0,
  Map<String, double> pack = const {},
  int packN = 0,
  double packPay = 0,
  int deliverN = 0,
  double deliverSum = 0,
  int createN = 0,
  double createPay = 0,
  int rewashN = 0,
  double rewashPay = 0,
  double rewashFine = 0,
  Map<String, Object?> wp = const {},
  Map<String, Object?> pp = const {},
  int pickupN = 0,
  double pickupSum = 0,
}) =>
    WorkTally.fromMap({
      'wp': wp,
      'pp': pp,
      'pickupN': pickupN,
      'pickupSum': pickupSum,
      'pickupPay': pickupSum * 0.03,
      'name': name,
      'wash': wash,
      'washN': washN,
      'washPay': washPay,
      'pack': pack,
      'packN': packN,
      'packPay': packPay,
      'deliverN': deliverN,
      'deliverSum': deliverSum,
      'deliverPay': deliverSum * 0.05,
      'createN': createN,
      'createPay': createPay,
      'rewashN': rewashN,
      'rewashPay': rewashPay,
      if (rewashFine > 0) 'rewashFine': rewashFine,
    });

/// Joriy oyning bir necha kuni.
final sampleWorkDays = <String, Map<String, WorkTally>>{
  for (var i = 0; i < 6; i++)
    if (sampleNow.subtract(Duration(days: i)).month == sampleNow.month)
      dayKey(sampleNow.subtract(Duration(days: i))): {
        'e2': _tally('Jasur Toshmatov',
            wash: {'m2': 124.5 - i * 7, 'metr': 41, 'kg': 5, 'kichik': 4, 'katta': 5},
            washN: 18 - i,
            washPay: 186750 - i * 9000,
            rewashN: i == 0 ? 1 : 0,
            rewashPay: i == 0 ? 9000 : 0,
            rewashFine: i == 0 ? 20000 : 0,
            wp: {
              'p1': {'m2': {'n': 12 - i, 'q': 124.5 - i * 7, 's': (124.5 - i * 7) * 12000, 'p': (124.5 - i * 7) * 1500}},
              'p4': {'metr': {'n': 3, 'q': 41, 's': 41 * 15000, 'p': 41 * 800}},
              'p3': {
                'kichik': {'n': 4, 'q': 4, 's': 4 * 35000, 'p': 4 * 5000},
                'katta': {'n': 5, 'q': 5, 's': 5 * 55000, 'p': 5 * 9000},
              },
            }),
        'e1': _tally('Malika Yusupova',
            pack: {'m2': 96 - i * 4.0, 'dona': 6, 'kichik': 2},
            packN: 14 - i,
            packPay: 52000 - i * 2000,
            createN: 8 - i,
            createPay: (8 - i) * 3000,
            pp: {
              'p1': {'m2': {'n': 10 - i, 'q': 96 - i * 4.0, 's': (96 - i * 4.0) * 12000, 'p': (96 - i * 4.0) * 500}},
              'p5': {'dona': {'n': 6, 'q': 6, 's': 6 * 20000, 'p': 6 * 300}},
              'p3': {'kichik': {'n': 2, 'q': 2, 's': 2 * 35000, 'p': 2 * 1000}},
            }),
        'e3': _tally('Sardor Aliyev',
            deliverN: 5 + i,
            deliverSum: 1250000 + i * 80000.0,
            createN: 2,
            createPay: 6000,
            pickupN: 4,
            pickupSum: 980000),
      },
};

final samplePayrollStaff = <String, StaffPay>{
  'e2': const StaffPay(type: SalaryType.piece, pieces: {PieceKind.wash}),
  'e1': const StaffPay(
      type: SalaryType.mixed,
      monthly: 2000000,
      pieces: {PieceKind.pack, PieceKind.dispatch}),
  'e3': const StaffPay(
      type: SalaryType.mixed,
      monthly: 1500000,
      pieces: {PieceKind.courier, PieceKind.dispatch}),
};

const samplePayrollRates = PayrollRates(
  products: {
    'p1': ProductRate(wash: 1500, pack: 500),
    'p2': ProductRate(wash: 1200, pack: 400),
    'p3': ProductRate(washSmall: 5000, washLarge: 9000, packSmall: 1000, packLarge: 2000),
  },
  courierPct: 5,
  dispatcherMode: DispatcherMode.fixed,
  dispatcherValue: 3000,
);

final samplePayments = <PayrollPayment>[
  PayrollPayment(
    id: 'pp1',
    employeeId: 'e1',
    amount: 500000,
    kind: PaymentKind.advance,
    month: monthKey(sampleNow),
    at: _ago(days: 3),
    note: 'Avans',
  ),
  PayrollPayment(
    id: 'pp2',
    employeeId: 'e2',
    amount: 300000,
    kind: PaymentKind.advance,
    month: monthKey(sampleNow),
    at: _ago(days: 1),
  ),
];

class SamplePayrollSources implements PayrollSources {
  SamplePayrollSources({this.rates0 = samplePayrollRates});

  final PayrollRates rates0;

  @override
  Stream<PayrollRates> rates() => Stream.value(rates0);

  @override
  Stream<Map<String, StaffPay>> staff() => Stream.value(samplePayrollStaff);

  @override
  Stream<Map<String, Map<String, WorkTally>>> workDays(DateTime from, DateTime to) =>
      Stream.value(sampleWorkDays);

  @override
  Stream<Map<String, WorkTally>> workMonth(DateTime month) {
    final out = <String, WorkTally>{};
    for (final day in sampleWorkDays.values) {
      for (final e in day.entries) {
        (out[e.key] ??= WorkTally()).addAll(e.value);
      }
    }
    return Stream.value(out);
  }

  @override
  Stream<List<PayrollPayment>> payments(String month) =>
      Stream.value(samplePayments.where((p) => p.month == month).toList());

  @override
  Stream<List<PayrollAdjustment>> adjustments(String month) =>
      Stream.value(sampleAdjustments.where((a) => a.month == month).toList());

  @override
  Stream<Map<String, Map<String, MonthClose>>> closes() =>
      Stream.value(sampleCloses);

  @override
  Stream<List<Employee>> employees() => Stream.value(sampleEmployees);

  @override
  Stream<List<Product>> products() => Stream.value(sampleProducts);

  @override
  Future<void> saveRates(PayrollRates rates) async {}

  @override
  Future<void> saveStaff(String employeeId, StaffPay pay) async {}

  @override
  Future<void> addPayment({
    required String employeeId,
    String employeeName = '',
    required double amount,
    required PaymentKind kind,
    required String month,
    String note = '',
    String byId = '',
    String byName = '',
    PayMethod method = PayMethod.naqd,
  }) async {}

  @override
  Future<void> deletePayment(
    PayrollPayment payment, {
    String employeeName = '',
    String byId = '',
    String byName = '',
  }) async {}

  @override
  Future<void> addAdjustment({
    required String employeeId,
    required double amount,
    required AdjustmentKind kind,
    required String month,
    String note = '',
    String byName = '',
  }) async {}

  @override
  Future<void> deleteAdjustment(PayrollAdjustment adjustment) async {}

  @override
  Future<void> closeMonth({
    required String employeeId,
    required String employeeName,
    required String month,
    required double accrued,
    required double paidBefore,
    required PayMethod method,
    required String byId,
    required String byName,
  }) async {}

  @override
  Future<void> reopenMonth(String employeeId, String month) async {}
}

final sampleAdjustments = <PayrollAdjustment>[
  PayrollAdjustment(
    id: 'a1',
    employeeId: 'e2',
    amount: 100000,
    kind: AdjustmentKind.bonus,
    month: monthKey(sampleNow),
    at: sampleNow.subtract(const Duration(days: 2)).millisecondsSinceEpoch,
    note: "Ko'p gilam yuvdi",
    byName: 'Boshqaruvchi',
  ),
  PayrollAdjustment(
    id: 'a2',
    employeeId: 'e3',
    amount: 30000,
    kind: AdjustmentKind.fine,
    month: monthKey(sampleNow),
    at: sampleNow.subtract(const Duration(days: 1)).millisecondsSinceEpoch,
    note: 'Kechikdi',
    byName: 'Boshqaruvchi',
  ),
];

/// O'tgan oy hammaga yopilgan — kalendarda yashil.
final sampleCloses = <String, Map<String, MonthClose>>{
  monthKey(DateTime(sampleNow.year, sampleNow.month - 1)): {
    for (final id in samplePayrollStaff.keys)
      id: MonthClose(
        at: DateTime(sampleNow.year, sampleNow.month, 1, 10)
            .millisecondsSinceEpoch,
        accrued: 3000000,
        paid: 3000000,
        byName: 'Boshqaruvchi',
      ),
  },
};

// ---------------------------------------------------------------------------
// Boshqaruv sahifalari uchun.

final sampleExpensesMonths = <Expense>[
  for (var i = 0; i < 6; i++)
    Expense(
      id: 'm$i',
      title: ['Kimyo vositalari', 'Elektr', 'Ijara', 'Yoqilg\'i', 'Suv', 'Ish haqi'][i],
      amount: [180000.0, 95000.0, 1500000.0, 120000.0, 40000.0, 2400000.0][i],
      spentAt: _ago(days: i * 9),
      note: i == 2 ? 'Noyabr oyi uchun' : '',
      createdBy: i == 3 ? 'e3' : 'owner',
      createdByName: i == 3 ? 'Sardor Aliyev' : 'Boshqaruvchi',
      createdAt: _ago(days: i * 9),
      // Oxirgisi — turkumlar joriy etilishidan oldingi yozuv ("Boshqa").
      categoryId: ['kimyo', 'kommunal', 'ijara', 'yoqilgi', 'kommunal', ''][i],
      categoryName: [
        'Kimyoviy vositalar',
        "Kommunal to'lovlar",
        'Ijara',
        "Yoqilg'i",
        "Kommunal to'lovlar",
        '',
      ][i],
      source: i == 5
          ? null
          : i == 3
              ? ExpenseSource.hand
              : ExpenseSource.kassa,
      method: i == 5 ? null : (i.isEven ? PayMethod.naqd : PayMethod.karta),
      employeeId: i == 3 ? 'e3' : '',
      employeeName: i == 3 ? 'Sardor Aliyev' : '',
      cash: i != 5,
    ),
];

Order _debtor(int id, String name, int daysAgo, double total, double debt) => Order(
      id: id,
      customerName: name,
      customerPhone: '99893${(5551200 + id) % 10000000}',
      address: '',
      deadline: null,
      deliveryType: DeliveryType.oziKeldi,
      status: OrderStatus.yetgazildi,
      createdBy: 'e1',
      createdByName: 'Malika',
      createdAt: _ago(days: daysAgo + 3),
      items: const [],
      totalPrice: total,
      comments: const [],
      delivered: ActorStamp(at: _ago(days: daysAgo), employeeId: 'e3', name: 'Sardor'),
      paymentMethod: 'Naqd pul',
      paymentAmount: total - debt,
      debtAmount: debt,
    );

final sampleDebtors = <Order>[
  _debtor(1201, 'Bahodir', 2, 240000, 90000),
  _debtor(1188, 'Gulnora', 6, 180000, 180000),
  _debtor(1102, 'Rustam aka', 34, 420000, 120000),
  _debtor(1090, 'Zarina', 40, 96000, 46000),
];

// ---------------------------------------------------------------------------
// Ishxonam qoidalari va vakolatlar (2026-12-10).

/// Olib kelishda oldindan to'lagan buyurtma.
final samplePrepaidPickup = _order(
    1281, 'Nodira opa', 'Beshariq, Ishonch ko\'chasi 12', OrderStatus.olibKelish,
    [_item(1281, 1, 'Gilam', ItemStatus.navbatda)],
    deadline: _ahead(3), createdAt: _ago(hours: 2), prepaid: 50000);

/// Doimiy mijozning avvalgi (topshirilgan) buyurtmasi.
Order _repeat(Order o, int id, int daysAgo, double total) => Order(
      id: id,
      customerName: o.customerName,
      customerPhone: o.customerPhone,
      address: o.address,
      deadline: null,
      deliveryType: o.deliveryType,
      status: OrderStatus.yetgazildi,
      createdBy: 'e1',
      createdByName: 'Malika',
      createdAt: _ago(days: daysAgo),
      items: const [],
      totalPrice: total,
      comments: const [],
      delivered: ActorStamp(
          at: _ago(days: daysAgo - 1), employeeId: 'e3', name: 'Sardor'),
      paymentMethod: 'Naqd pul',
      paymentAmount: total,
      deliveryPaidAmount: total,
    );

/// Mijozlar bazasi uchun.
class SampleCustomerSource implements CustomerSource {
  @override
  Future<List<Order>> createdSince(DateTime from) async => [
        ...sampleOrders,
        _repeat(sampleOrders[1], 1190, 12, 186000),
        _repeat(sampleOrders[1], 1105, 40, 240000),
        _repeat(sampleOrders[2], 1150, 20, 310000),
        _repeat(sampleDebtors[0], 1120, 30, 150000),
      ];

  @override
  Future<List<Order>> debtors() async => sampleDebtors;
}

final sampleProducts = <Product>[
  const Product(id: 'p1', name: 'Gilam', method: CalculationMethod.m2, price: 12000, priceSmall: 0, priceLarge: 0, createdAt: 0),
  const Product(id: 'p2', name: 'Palos', method: CalculationMethod.m2, price: 10000, priceSmall: 0, priceLarge: 0, createdAt: 0),
  const Product(id: 'p3', name: 'Ko\'rpa', method: CalculationMethod.kichikKatta, price: 0, priceSmall: 35000, priceLarge: 55000, createdAt: 0),
  const Product(id: 'p4', name: 'Parda', method: CalculationMethod.metr, price: 15000, priceSmall: 0, priceLarge: 0, createdAt: 0),
  const Product(id: 'p5', name: 'Yostiq', method: CalculationMethod.dona, price: 20000, priceSmall: 0, priceLarge: 0, createdAt: 0),
];

class SampleLicenseService extends LicenseService {
  @override
  Future<({List<SubscriptionPlan> plans, PaymentInfo payment})> fetchPlans() async => (
        plans: const [
          SubscriptionPlan(id: 'm1', name: '1 oylik', price: 199000, description: '', kind: 'subscription', months: 1, highlight: false),
          SubscriptionPlan(id: 'm3', name: '3 oylik', price: 537000, description: '', kind: 'subscription', months: 3, highlight: true),
          SubscriptionPlan(id: 'y1', name: '1 yillik', price: 1790000, description: '', kind: 'subscription', months: 12, highlight: false),
        ],
        payment: const PaymentInfo(
          cards: [],
          cardHolder: '',
          phone: '998901234567',
          email: '',
          telegram: 'cscrm_uz',
          note: '',
          configured: true,
        ),
      );

  @override
  Future<PaymentRequest?> fetchPaymentRequest() async => null;
}

LicenseStatus sampleLicense({Duration left = const Duration(hours: 5, minutes: 20)}) =>
    LicenseStatus(
      tenantId: 't1',
      state: LicenseState.expiring,
      planId: 'm1',
      kind: 'subscription',
      expiresAt: sampleNow.add(left).millisecondsSinceEpoch,
      daysLeft: 1,
      checkedAt: sampleNow.millisecondsSinceEpoch,
      ttlSeconds: 21600,
      message: '',
      blocked: false,
    );

/// Hisobot sahifasi uchun.
class SampleReportSources implements ReportSources {
  @override
  Stream<({List<Order> orders, List<OrderHistoryEntry> history})> report(
          DateTime from, DateTime to) =>
      Stream.value((orders: sampleOrders, history: sampleHistory));

  @override
  Stream<List<Expense>> expenses(DateTime from, DateTime to) =>
      Stream.value(sampleExpenses);

  @override
  Stream<List<Employee>> employees() => Stream.value(sampleEmployees);

  @override
  Stream<Map<String, StaffPay>> payrollStaff() => Stream.value(samplePayrollStaff);

  @override
  Stream<Map<String, Map<String, WorkTally>>> workDays(DateTime from, DateTime to) =>
      Stream.value(sampleWorkDays);
}

// ---------------------------------------------------------------------------
// Bosh sahifa, Faoliyatim va Kassa (2026-12-09).

Map<String, WorkTally> _sumDays(bool Function(DateTime day) keep) {
  final out = <String, WorkTally>{};
  for (final d in sampleWorkDays.entries) {
    final day = dayFromKey(d.key);
    if (day == null || !keep(day)) continue;
    for (final e in d.value.entries) {
      (out[e.key] ??= WorkTally(name: e.value.name)).addAll(e.value);
    }
  }
  return out;
}

bool _inRange(int? at, DateRange r) =>
    at != null && isWithinRange(at, r.from, r.to);

class SampleHomeSources implements HomeSources {
  @override
  Stream<List<Order>> created(DateRange range) => Stream.value(
      [for (final o in sampleOrders) if (_inRange(o.createdAt, range)) o]);

  @override
  Stream<List<Order>>? pickedUp(DateRange range) => Stream.value([
        for (final o in sampleOrders)
          if (_inRange(o.pickedUpAt ?? o.createdAt, range)) o
      ]);

  @override
  Stream<List<Order>> delivered(DateRange range) => Stream.value(
      [for (final o in sampleOrders) if (_inRange(o.deliveredAt, range)) o]);

  @override
  Stream<Map<String, WorkTally>> team(DateRange range) => Stream.value(
      _sumDays((d) => !d.isBefore(startOfDay(range.from)) && !d.isAfter(range.to)));

  @override
  Stream<List<Product>> products() => Stream.value(sampleProducts);
}

class SampleMyWorkSources implements MyWorkSources {
  @override
  Stream<WorkTally> work(String employeeId, DateRange range) => Stream.value(
      _sumDays((d) => !d.isBefore(startOfDay(range.from)) && !d.isAfter(range.to))[
              employeeId] ??
          WorkTally());

  @override
  Stream<StaffPay?> staff(String employeeId) =>
      Stream.value(samplePayrollStaff[employeeId]);

  @override
  Stream<PayrollSelf> self(String employeeId, String month) =>
      Stream.value(const PayrollSelf(advance: 300000, bonus: 100000));

  @override
  Stream<List<Product>> products() => Stream.value(sampleProducts);
}

final sampleCashBalance = CashBalance(
  kassa: const CashPair(naqd: 4250000, karta: 1870000),
  hands: {
    'e3': const HandBalance(
        employeeId: 'e3',
        name: 'Sardor Aliyev',
        money: CashPair(naqd: 1250000, karta: 340000)),
  },
);

final sampleCashMoves = <CashMove>[
  CashMove(
    id: 'm1',
    at: _ago(minutes: 25),
    kind: CashMoveKind.accept,
    amount: 980000,
    method: PayMethod.naqd,
    source: CashSource.kassa,
    employeeId: 'e3',
    employeeName: 'Sardor Aliyev',
    byName: 'Boshqaruvchi',
  ),
  CashMove(
    id: 'm2',
    at: _ago(hours: 2),
    kind: CashMoveKind.expense,
    amount: 180000,
    method: PayMethod.naqd,
    source: CashSource.kassa,
    category: 'Kimyoviy vositalar',
    byName: 'Boshqaruvchi',
    note: 'Shampun 20 litr',
  ),
  CashMove(
    id: 'm3',
    at: _ago(hours: 4),
    kind: CashMoveKind.salary,
    amount: 300000,
    method: PayMethod.karta,
    source: CashSource.kassa,
    employeeId: 'e2',
    employeeName: 'Jasur Toshmatov',
    byName: 'Boshqaruvchi',
    note: 'Avans',
  ),
  CashMove(
    id: 'm4',
    at: _ago(hours: 6),
    kind: CashMoveKind.income,
    amount: 500000,
    method: PayMethod.naqd,
    source: CashSource.kassa,
    byName: 'Boshqaruvchi',
    note: 'Eski qarz qaytdi',
  ),
];
