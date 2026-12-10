import '../models/order.dart';
import 'date_utils.dart';
import 'service_tally.dart';

/// Hisobotdagi asosiy ko'rsatkichlar (KPI) — tanlangan davr bo'yicha.
///
/// Hammasi shu davrda MIJOZGA TOPSHIRILGAN buyurtmalardan hisoblanadi
/// (yangi buyurtmalar soni bundan mustasno — u yaratilgan sana bo'yicha).
class ReportKpis {
  const ReportKpis({
    required this.created,
    required this.delivered,
    required this.revenue,
    required this.averageCheck,
    required this.averageDays,
    required this.onTimeShare,
    required this.withDeadline,
    required this.rewashShare,
    required this.items,
    required this.debtShare,
    required this.discountShare,
  });

  /// Shu davrda yaratilgan buyurtmalar.
  final int created;

  /// Shu davrda topshirilgan buyurtmalar.
  final int delivered;

  /// Topshirilganlarning yakuniy narxi (skidkadan keyin).
  final double revenue;

  /// O'rtacha chek (yakuniy narx). Topshirilgan bo'lmasa — 0.
  final double averageCheck;

  /// Qabul qilingandan topshirilgunicha o'rtacha necha kun. Ma'lumot
  /// bo'lmasa — null.
  final double? averageDays;

  /// Muddatida topshirilganlar ulushi (0..1) — faqat muddati
  /// belgilanganlar orasida. Bunday buyurtma bo'lmasa — null.
  final double? onTimeShare;
  final int withDeadline;

  /// Qayta yuvishga qaytgan xizmatlar ulushi (0..1). Xizmat bo'lmasa — null.
  final double? rewashShare;
  final int items;

  /// Qarzga qolgan summa ulushi (yakuniy narxdan, 0..1).
  final double? debtShare;

  /// Skidka ulushi (asl narxdan, 0..1).
  final double? discountShare;
}

ReportKpis reportKpis(List<Order> orders, DateTime from, DateTime to) {
  final created =
      orders.where((o) => isWithinRange(o.createdAt, from, to)).length;
  final delivered = [
    for (final o in orders)
      if (o.deliveredAt != null && isWithinRange(o.deliveredAt!, from, to)) o,
  ];

  var gross = 0.0;
  var discount = 0.0;
  var debt = 0.0;
  var daysSum = 0.0;
  var daysN = 0;
  var withDeadline = 0;
  var onTime = 0;
  var items = 0;
  var rewashed = 0;
  for (final o in delivered) {
    gross += o.totalPrice;
    discount += o.discountAmount;
    debt += o.debtAmount;
    final at = o.deliveredAt!;
    // Olib kelinadigan buyurtma sexga kelgan paytdan sanaladi.
    final start = o.pickedUpAt ?? o.createdAt;
    if (start > 0 && at >= start) {
      daysSum += (at - start) / Duration.millisecondsPerDay;
      daysN++;
    }
    final deadline = o.deadline;
    if (deadline != null) {
      withDeadline++;
      final due = endOfDay(DateTime.fromMillisecondsSinceEpoch(deadline));
      if (at <= due.millisecondsSinceEpoch) onTime++;
    }
    for (final i in o.items) {
      items++;
      if (i.rewashReason != null) rewashed++;
    }
  }
  final revenue = gross - discount;
  return ReportKpis(
    created: created,
    delivered: delivered.length,
    revenue: revenue,
    averageCheck: delivered.isEmpty ? 0 : revenue / delivered.length,
    averageDays: daysN == 0 ? null : daysSum / daysN,
    onTimeShare: withDeadline == 0 ? null : onTime / withDeadline,
    withDeadline: withDeadline,
    rewashShare: items == 0 ? null : rewashed / items,
    items: items,
    debtShare: revenue <= 0 ? null : debt / revenue,
    discountShare: gross <= 0 ? null : discount / gross,
  );
}

/// Davrda topshirilgan buyurtmalardagi xizmatlar: eng ko'p tushum
/// keltirgani tepada. Summa — xizmatlarning narxi (buyurtma skidkasi
/// xizmatlarga bo'linmaydi).
List<ServiceRow> deliveredServiceRows(
    List<Order> orders, DateTime from, DateTime to) {
  final delivered = [
    for (final o in orders)
      if (o.deliveredAt != null && isWithinRange(o.deliveredAt!, from, to)) o,
  ];
  return serviceRows(tallyItems(delivered), names: itemNames(delivered));
}

/// "0,8 kun", "2,5 kun", "3 kun".
String formatDays(double days) {
  final rounded = (days * 10).round() / 10;
  final text = rounded == rounded.roundToDouble()
      ? rounded.toInt().toString()
      : rounded.toString().replaceAll('.', ',');
  return '$text kun';
}

/// "87%".
String formatShare(double share) => '${(share * 100).round()}%';
