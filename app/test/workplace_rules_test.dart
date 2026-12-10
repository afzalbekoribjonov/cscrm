import 'package:cscrm/models/business_policies.dart';
import 'package:cscrm/models/order.dart';
import 'package:cscrm/models/order_history_entry.dart';
import 'package:cscrm/models/payroll.dart';
import 'package:cscrm/models/staff_access.dart';
import 'package:cscrm/models/staff_permission.dart';
import 'package:cscrm/services/work_ledger.dart';
import 'package:cscrm/utils/customer_stats.dart';
import 'package:cscrm/utils/delivery_stats.dart';
import 'package:cscrm/utils/income_stats.dart';
import 'package:flutter_test/flutter_test.dart';

/// "Ishxonam qoidalari" va yangi vakolatlar (2026-12-10).
void main() {
  group('yangi qoidalar (BusinessPolicies)', () {
    test('standart qiymatlar avvalgi xatti-harakatni saqlaydi', () {
      final p = BusinessPolicies.fromMap(null);
      expect(p.prepaymentEnabled, isFalse);
      expect(p.handLimitEnabled, isFalse);
      expect(p.showPiecePay, isTrue);
      expect(p.rewashFineEnabled, isFalse);
      expect(p.rewashFineAmount, 0);
      expect(p.overHandLimit(1e12), isFalse);
    });

    test("standartdagi yangi kalitlar bazaga YOZILMAYDI (eski qoidalar rad etmasin)", () {
      final map = BusinessPolicies.defaults.toMap();
      for (final key in [
        'prepaymentEnabled',
        'handLimitEnabled',
        'handLimit',
        'showPiecePay',
        'rewashFineEnabled',
        'rewashFine',
      ]) {
        expect(map.containsKey(key), isFalse, reason: key);
      }
      // Eski kalitlar avvalgidek doim yoziladi.
      expect(map['warehouseDays'], 15);
    });

    test("o'zgartirilgan qiymatlar saqlanadi va qayta o'qiladi", () {
      final p = BusinessPolicies.defaults.copyWith(
        prepaymentEnabled: true,
        handLimitEnabled: true,
        handLimit: 500000,
        showPiecePay: false,
        rewashFineEnabled: true,
        rewashFine: 15000,
      );
      final map = p.toMap();
      expect(map['prepaymentEnabled'], isTrue);
      expect(map['handLimit'], 500000);
      expect(map['showPiecePay'], isFalse);
      expect(map['rewashFine'], 15000);
      expect(BusinessPolicies.fromMap(map), p);
    });

    test('chegara: naqd + karta chegaradan OSHSA', () {
      final p = BusinessPolicies.defaults
          .copyWith(handLimitEnabled: true, handLimit: 1000000);
      expect(p.overHandLimit(1000000), isFalse);
      expect(p.overHandLimit(1000001), isTrue);
    });

    test("summalar chegaralanadi, noto'g'ri tur — standart", () {
      final p = BusinessPolicies.fromMap({
        'handLimit': -5,
        'rewashFine': 1e15,
        'showPiecePay': 'yo\'q',
      });
      expect(p.handLimit, BusinessPolicies.handLimitRange.min);
      expect(p.rewashFine, BusinessPolicies.rewashFineRange.max);
      expect(p.showPiecePay, isTrue);
    });

    test('jarima faqat yoqilganda', () {
      final off = BusinessPolicies.defaults.copyWith(rewashFine: 30000);
      expect(off.rewashFineAmount, 0);
      expect(off.copyWith(rewashFineEnabled: true).rewashFineAmount, 30000);
    });
  });

  group('yangi vakolatlar', () {
    test('kalitlar bazadagi nomlar bilan mos', () {
      expect(StaffPermission.fromKey('kassa'), StaffPermission.kassa);
      expect(StaffPermission.fromKey('assign_courier'),
          StaffPermission.assignCourier);
      expect(StaffPermission.fromKey('hand_expense'),
          StaffPermission.handExpense);
      expect(StaffPermission.fromKey('customers'), StaffPermission.customers);
    });

    test("boshqaruvchida hammasi bor, xodimda — faqat berilgani", () {
      const admin = StaffAccess.admin();
      final staff = StaffAccess.fromKeys(const ['yangi'],
          permissionKeys: const ['assign_courier']);
      expect(admin.can(StaffPermission.kassa), isTrue);
      expect(staff.can(StaffPermission.assignCourier), isTrue);
      expect(staff.can(StaffPermission.kassa), isFalse);
      expect(staff.can(StaffPermission.handExpense), isFalse);
    });
  });

  group('qayta yuvish jarimasi', () {
    test("faqat yangi qoidalar bilan (kengaytirilgan) va oylik nusxaga ham", () {
      final b = LedgerBatch()..fine('20261210', 'e1', 'Ali', 20000);
      expect(b.increments(extended: false), isEmpty);
      expect(b.increments(), {
        'work_days/20261210/e1/rewashFine': 20000,
        'work_months/202612/e1/rewashFine': 20000,
      });
      expect(b.names()['work_days/20261210/e1/name'], 'Ali');
    });

    test("nol jarima yozilmaydi", () {
      expect((LedgerBatch()..fine('20261210', 'e1', 'Ali', 0)).isEmpty, isTrue);
    });

    test("ish hisobidan o'qiladi va jamlanadi", () {
      final a = WorkTally.fromMap({'rewashN': 1, 'rewashFine': 20000});
      final b = WorkTally.fromMap({'rewashN': 2, 'rewashFine': 40000});
      a.addAll(b);
      expect(a.rewashFine, 60000);
    });

    test("oylik hisobdan ayiriladi (maosh turidan qat'i nazar)", () {
      final work = WorkTally.fromMap({
        'washPay': 100000,
        'rewashPay': 10000,
        'rewashFine': 20000,
      });
      final r = MonthPayroll(
        employeeId: 'e1',
        name: 'Ali',
        pay: StaffPay.fromMap({'type': 'fixed', 'monthly': 3000000}),
        work: work,
        payments: const [],
      );
      expect(r.rewashFine, 20000);
      expect(r.accrued, 3000000 - 20000);
    });

    test('ogohlantirishda jarima summasi', () {
      const w = WarningDraft(
        employeeId: 'e1',
        orderId: 5,
        itemKey: '1',
        productName: 'Gilam',
        reason: "Dog'",
        byId: 'e3',
        byName: 'Sardor',
        deduction: 1500,
        fine: 20000,
      );
      expect(w.toMap()['fine'], 20000);
      expect(
          const WarningDraft(
            employeeId: 'e1',
            orderId: 5,
            itemKey: '1',
            productName: 'Gilam',
            reason: '',
            byId: 'e3',
            byName: 'Sardor',
          ).toMap().containsKey('fine'),
          isFalse);
    });
  });

  group("oldindan to'lov tushumi", () {
    final day = DateTime(2026, 12, 10);
    int ms(DateTime d) => d.millisecondsSinceEpoch;

    OrderHistoryEntry prepaid(DateTime at, double amount, String method) =>
        OrderHistoryEntry.fromMap('k', {
          'orderId': 1,
          'type': 'prepayment',
          'at': ms(at),
          'amount': amount,
          'method': method,
          'byEmployeeId': 'e1',
          'byName': 'Ali',
        });

    test("o'z kunida, o'z usuli bilan sanaladi; topshirishdagi summa bilan ikki marta emas", () {
      final delivered = Order.fromMap('1', {
        'id': 1,
        'customerName': 'Mijoz',
        'status': 'yetgazildi',
        'createdAt': ms(day) - 86400000,
        'createdBy': 'x',
        'deliveredAt': ms(day.add(const Duration(hours: 15))),
        'paymentMethod': cardPaymentLabel,
        'paymentAmount': 250000,
        'deliveryPaidAmount': 200000,
        'prepaidAmount': 50000,
      });
      final income = incomeForRange(
        [delivered],
        [prepaid(day.add(const Duration(hours: 9)), 50000, cashPaymentLabel)],
        day,
        DateTime(day.year, day.month, day.day, 23, 59, 59),
      );
      expect(income.cash, 50000);
      expect(income.card, 200000);
      expect(income.total, 250000);
      expect(income.debtPayments, 0);
    });
  });

  group('mijozlar bazasi', () {
    Order o(
      int id,
      String name,
      String phone, {
      int createdAt = 0,
      double total = 0,
      double debt = 0,
      String address = '',
    }) =>
        Order.fromMap('$id', {
          'id': id,
          'customerName': name,
          'customerPhone': phone,
          'address': address,
          'status': 'yuvishda',
          'createdAt': createdAt,
          'createdBy': 'x',
          'totalPrice': total,
          if (debt > 0) 'debtAmount': debt,
        });

    test("telefon bo'yicha birlashtiriladi (+998 / bo'shliqlar farq qilmaydi)", () {
      expect(customerKey('+998 90 123 45 67', 'A'), '901234567');
      expect(customerKey('998901234567', 'B'), '901234567');
      expect(customerKey('', ' Ali '), 'ism:ali');
      expect(customerKey('', ''), '');
    });

    test('soni, jami summa, qarz va oxirgi buyurtma', () {
      final list = summarizeCustomers([
        o(1, 'Ali', '998901234567', createdAt: 100, total: 200000),
        o(2, 'Ali Valiyev', '+998 90 123 45 67',
            createdAt: 300, total: 150000, address: 'Chilonzor'),
        o(3, 'Vali', '998907654321', createdAt: 200, total: 50000),
      ], debtors: [
        // Davrdan tashqaridagi qarz — mijoz ro'yxatdan tushmaydi.
        o(9, 'Ali', '998901234567', createdAt: 10, total: 80000, debt: 30000),
        // Takror (davrda ham bor) — bir marta sanaladi.
        o(3, 'Vali', '998907654321', createdAt: 200, total: 50000),
      ]);
      final ali = list.firstWhere((c) => c.key == '901234567');
      expect(ali.orderCount, 3);
      expect(ali.total, 430000);
      expect(ali.debt, 30000);
      expect(ali.lastOrderId, 2);
      expect(ali.name, 'Ali Valiyev');
      expect(ali.address, 'Chilonzor');
      expect(ali.orders.map((x) => x.id), [2, 1, 9]);
      expect(ali.isRegular, isTrue);
      final vali = list.firstWhere((c) => c.key == '907654321');
      expect(vali.orderCount, 1);
      expect(vali.isRegular, isFalse);
    });

    test('saralash va qidiruv', () {
      final list = summarizeCustomers([
        o(1, 'Ali', '998901111111', createdAt: 100, total: 900000),
        o(2, 'Vali', '998902222222', createdAt: 300, total: 10000),
        o(3, 'Vali', '998902222222', createdAt: 200, total: 10000),
        o(4, 'Soli', '998903333333', createdAt: 50, debt: 5000),
      ]);
      expect(sortCustomers(list, CustomerSort.recent).map((c) => c.name),
          ['Vali', 'Ali', 'Soli']);
      expect(sortCustomers(list, CustomerSort.orders).first.name, 'Vali');
      expect(sortCustomers(list, CustomerSort.total).first.name, 'Ali');
      expect(sortCustomers(list, CustomerSort.debt).first.name, 'Soli');
      expect(searchCustomers(list, 'val').map((c) => c.name), ['Vali']);
      expect(searchCustomers(list, '33 33').map((c) => c.name), ['Soli']);
      expect(searchCustomers(list, '').length, 3);
    });
  });
}
