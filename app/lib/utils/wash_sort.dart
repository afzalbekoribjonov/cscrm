import '../models/item_status.dart';
import '../models/order.dart';
import 'date_utils.dart';
import 'unit_amounts.dart';

/// "Yuvish" ro'yxatini saralash usullari (foydalanuvchi talabi,
/// 2026-12-09): eng yaqin topshirish kuni yoki yaratilgan sana.
enum WashSort {
  /// Topshirish kuni yaqinidan boshlab (muddatsizlar oxirida).
  /// Qayta yuvishga qaytganlar — har doim tepada: ular kechikkan ish.
  deadline('Topshirish kuni'),

  /// Eng eski buyurtmadan boshlab — navbat tartibi.
  date('Yaratilgan sana');

  const WashSort(this.label);

  final String label;
}

/// Buyurtmalarni tanlangan usulda saralaydi. Kiruvchi ro'yxat
/// O'ZGARMAYDI — bo'limlar boshqa ekranlar bilan umumiy.
List<Order> sortWashOrders(List<Order> orders, WashSort sort) {
  final list = [...orders];
  int byDate(Order a, Order b) {
    final c = a.createdAt.compareTo(b.createdAt);
    return c != 0 ? c : a.id.compareTo(b.id);
  }

  switch (sort) {
    case WashSort.deadline:
      int rank(Order o) =>
          o.items.any((i) => i.status == ItemStatus.qaytaYuvildi) ? 0 : 1;
      list.sort((a, b) {
        final r = rank(a).compareTo(rank(b));
        if (r != 0) return r;
        final da = a.deadline;
        final db = b.deadline;
        if (da != null && db != null && da != db) return da.compareTo(db);
        if (da != null && db == null) return -1;
        if (da == null && db != null) return 1;
        return byDate(a, b);
      });
    case WashSort.date:
      list.sort(byDate);
  }
  return list;
}

/// "Navbatda" tabi: yuvish kutilayotgan (navbatda yoki qayta yuvishga
/// qaytgan) xizmati bor yoki hali xizmat qo'shilmagan buyurtmalar.
List<Order> washQueued(List<Order> orders) => [
      for (final o in orders)
        if (o.items.isEmpty ||
            o.items.any((i) => !i.isHanded && i.status.awaitsWash))
          o,
    ];

/// "Yuvilmoqda" tabi: hozir yuvilayotgan xizmati bor buyurtmalar.
/// Bir buyurtma ikkala tabda ham bo'lishi mumkin (bir xizmati navbatda,
/// boshqasi yuvilmoqda).
List<Order> washInProgress(List<Order> orders) => [
      for (final o in orders)
        if (o.items.any(
            (i) => !i.isHanded && i.status == ItemStatus.yuvilmoqda))
          o,
    ];

/// Yuvish bosqichidagi o'lchanmagan xizmatlar soni.
int unmeasuredCount(Order o) => o.items
    .where((i) => !i.isHanded && i.status.isWashStage && !i.hasNumericMeasure)
    .length;

/// Topshirish kuniga necha kun qoldi (o'tgan bo'lsa manfiy). Muddatsiz
/// — null.
int? daysLeft(Order o, {DateTime? now}) {
  final d = o.deadline;
  if (d == null) return null;
  final today = startOfDay(now ?? DateTime.now());
  final due = startOfDay(DateTime.fromMillisecondsSinceEpoch(d));
  return due.difference(today).inDays;
}

/// Muddat yaqinligi: 0 — uzoq (yoki muddatsiz), 1 dan 4 gacha — qanchalik
/// yaqin bo'lsa shuncha katta (4 — bugun yoki o'tib ketgan).
int deadlineUrgency(Order o, {DateTime? now}) {
  final left = daysLeft(o, now: now);
  if (left == null || left > 3) return 0;
  if (left <= 0) return 4;
  return 4 - left;
}

/// Yuvish bosqichidagi (navbatda, yuvilmoqda, qayta yuvishda) O'LCHANGAN
/// xizmatlarning jami hajmi.
UnitAmounts washVolume(List<Order> orders) {
  final out = UnitAmounts();
  for (final o in orders) {
    for (final i in o.items) {
      if (!i.status.isWashStage || i.isHanded || !i.hasNumericMeasure) {
        continue;
      }
      out.add(i.unit, i.quantity);
    }
  }
  return out;
}
