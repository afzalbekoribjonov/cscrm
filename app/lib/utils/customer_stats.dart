import '../models/order.dart';
import 'phone.dart';

/// "Mijozlar bazasi" (2026-12-10): bitta mijozning xulosasi.
///
/// Alohida mijozlar tuguni YO'Q — ro'yxat buyurtmalardan hisoblanadi
/// (bitta o'qish, ekran ochilganda). Shunda eski buyurtmalar ham
/// o'z-o'zidan hisobga kiradi va hech narsa ikki joyda saqlanmaydi.
class CustomerSummary {
  CustomerSummary(this.key);

  /// Mijoz kaliti: telefonning oxirgi 9 raqami (bo'lmasa — ism).
  final String key;

  var name = '';
  var phone = '';
  var address = '';

  /// Buyurtmalar soni va jami summasi.
  var orderCount = 0;
  var total = 0.0;

  /// Hozirgi qarzi (topshirilgan, to'lanmagan qism).
  var debt = 0.0;

  /// Oxirgi buyurtma.
  var lastAt = 0;
  var lastOrderId = 0;

  /// Mijozning buyurtmalari — eng yangisi birinchi.
  final orders = <Order>[];

  /// Ikki va undan ko'p buyurtma bergan.
  bool get isRegular => orderCount >= 2;
}

/// Mijozni aniqlaydigan kalit: telefon raqami (+998 / 8 / bo'shliqlardan
/// qat'i nazar oxirgi 9 raqam). Telefonsiz buyurtma — ism bo'yicha.
String customerKey(String phone, String name) {
  final d = digitsOnly(phone);
  if (d.length >= 9) return d.substring(d.length - 9);
  if (d.isNotEmpty) return d;
  final n = name.trim().toLowerCase();
  return n.isEmpty ? '' : 'ism:$n';
}

/// Buyurtmalar → mijozlar.
///
/// [orders] — tanlangan davrdagi buyurtmalar. [debtors] — qarzi bor
/// buyurtmalar (davrdan qat'i nazar): qarzdor mijoz ro'yxatdan hech
/// qachon tushib qolmaydi. Bir buyurtma ikkala ro'yxatda bo'lsa bir
/// marta sanaladi.
List<CustomerSummary> summarizeCustomers(
  Iterable<Order> orders, {
  Iterable<Order> debtors = const [],
}) {
  final byKey = <String, CustomerSummary>{};
  final seen = <int>{};

  void add(Order o) {
    if (!seen.add(o.id)) return;
    final key = customerKey(o.customerPhone, o.customerName);
    if (key.isEmpty) return;
    final c = byKey.putIfAbsent(key, () => CustomerSummary(key));
    c.orderCount++;
    if (o.totalPrice > 0) c.total += o.totalPrice;
    if (o.debtAmount > 0) c.debt += o.debtAmount;
    c.orders.add(o);
    // Ism, telefon va manzil — ENG YANGI buyurtmadan (bo'sh bo'lmasa).
    final newest = o.createdAt >= c.lastAt;
    if (newest) {
      c.lastAt = o.createdAt;
      c.lastOrderId = o.id;
    }
    if (o.customerName.trim().isNotEmpty && (newest || c.name.isEmpty)) {
      c.name = o.customerName.trim();
    }
    if (o.customerPhone.trim().isNotEmpty && (newest || c.phone.isEmpty)) {
      c.phone = o.customerPhone.trim();
    }
    if (o.address.trim().isNotEmpty && (newest || c.address.isEmpty)) {
      c.address = o.address.trim();
    }
  }

  for (final o in orders) {
    add(o);
  }
  for (final o in debtors) {
    add(o);
  }
  for (final c in byKey.values) {
    c.orders.sort((a, b) => b.createdAt.compareTo(a.createdAt));
  }
  return byKey.values.toList();
}

enum CustomerSort {
  recent('Oxirgi buyurtma'),
  orders('Buyurtmalar soni'),
  total('Jami summa'),
  debt('Qarz');

  const CustomerSort(this.label);
  final String label;
}

/// Saralash (barqaror: teng bo'lsa — oxirgi buyurtma bo'yicha).
List<CustomerSummary> sortCustomers(
    List<CustomerSummary> list, CustomerSort sort) {
  int byRecent(CustomerSummary a, CustomerSummary b) =>
      b.lastAt.compareTo(a.lastAt);
  final out = [...list];
  out.sort((a, b) {
    final c = switch (sort) {
      CustomerSort.recent => 0,
      CustomerSort.orders => b.orderCount.compareTo(a.orderCount),
      CustomerSort.total => b.total.compareTo(a.total),
      CustomerSort.debt => b.debt.compareTo(a.debt),
    };
    return c != 0 ? c : byRecent(a, b);
  });
  return out;
}

/// Qidiruv: ism yoki telefon raqami (raqamlar bo'yicha) bo'yicha.
List<CustomerSummary> searchCustomers(
    List<CustomerSummary> list, String query) {
  final q = query.trim().toLowerCase();
  if (q.isEmpty) return list;
  final digits = digitsOnly(q);
  return [
    for (final c in list)
      if (c.name.toLowerCase().contains(q) ||
          (digits.length >= 2 && digitsOnly(c.phone).contains(digits)))
        c,
  ];
}
