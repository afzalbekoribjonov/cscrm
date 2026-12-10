import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/app_user.dart';
import '../../models/order.dart';
import '../../models/work_section.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../utils/money.dart';
import '../../utils/order_sections.dart';
import '../../widgets/order_table.dart';
import '../home/section_scaffold.dart';

/// "Omborxona" — tayyor bo'lganidan keyin belgilangan kundan (standart
/// 15) ortiq olib ketilmagan buyurtmalar.
///
/// Tepada — qisqa xulosa (nechta, qancha pul kutib turibdi, eng uzog'i
/// necha kun), pastda — jadval: eng uzoq kutayotgan tepada.
class WarehouseScreen extends StatelessWidget {
  const WarehouseScreen({
    super.key,
    required this.sections,
    required this.user,
  });

  final OrderSections sections;
  final AppUser user;

  @override
  Widget build(BuildContext context) {
    final orders = [...sections.warehouse]
      ..sort((a, b) => (a.readyAt ?? 0).compareTo(b.readyAt ?? 0));
    final days = sections.policies.warehouseDays;

    return SectionScaffold(
      user: user,
      section: WorkSection.ombor,
      sections: sections,
      title: 'Omborxona',
      subtitle: orders.isEmpty
          ? 'Omborda buyurtma yo\'q'
          : '${orders.length} ta buyurtma mijozini kutmoqda',
      body: OrderTable(
        orders: orders,
        user: user,
        section: WorkSection.ombor,
        columns: const [
          OrderColumn.waiting,
          OrderColumn.sum,
          OrderColumn.phone,
          OrderColumn.address,
          OrderColumn.services,
          OrderColumn.courier,
        ],
        header: orders.isEmpty
            ? null
            : _WarehouseSummary(orders: orders, thresholdDays: days),
        emptyIcon: Icons.warehouse_outlined,
        emptyTitle: 'Omborda buyurtma yo\'q',
        emptyMessage: 'Tayyor bo\'lganidan $days kun o\'tib olib ketilmagan '
            'buyurtmalar shu yerga tushadi.',
      ),
    );
  }
}

class _WarehouseSummary extends StatelessWidget {
  const _WarehouseSummary({required this.orders, required this.thresholdDays});

  final List<Order> orders;
  final int thresholdDays;

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final total = orders.fold<double>(0, (s, o) => s + o.remainingDue);
    final oldest = orders
        .map((o) => o.readyAt)
        .whereType<int>()
        .fold<int?>(null, (m, v) => m == null || v < m ? v : m);
    final oldestDays = oldest == null
        ? 0
        : now.difference(DateTime.fromMillisecondsSinceEpoch(oldest)).inDays;
    final tone = StageTone.warehouse;
    final theme = Theme.of(context);

    Widget stat(String label, String value) => Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.labelMedium
                    ?.copyWith(color: tone.ink(context)),
              ),
              const SizedBox(height: 2),
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Text(
                  value,
                  maxLines: 1,
                  style: theme.textTheme.titleLarge?.copyWith(
                    color: tone.ink(context),
                    fontFeatures: AppFonts.tabular,
                  ),
                ),
              ),
            ],
          ),
        );

    return Container(
      margin: const EdgeInsets.fromLTRB(Gap.page, 12, Gap.page, 12),
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
      decoration: BoxDecoration(
        color: tone.soft(context),
        borderRadius: BorderRadius.circular(Radii.md),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          // Ustunlar orasida bo'shliq — qiymatlar bir-biriga yopishmasin.
          Row(
            children: [
              stat('Omborda', '${orders.length} ta'),
              const SizedBox(width: 12),
              stat('Olinadigan pul', formatSom(total)),
              const SizedBox(width: 12),
              stat('Eng uzog\'i', '$oldestDays kun'),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Icon(Icons.info_outline_rounded,
                  size: 16, color: tone.ink(context)),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  'Tayyor bo\'lganiga $thresholdDays kundan ko\'p bo\'lgan, '
                  'mijoz olib ketmagan buyurtmalar. Buyurtmani ochib '
                  '"Yo\'lga chiqish" yoki "Topshirish"ni bosing.',
                  style: theme.textTheme.bodySmall
                      ?.copyWith(color: tone.ink(context)),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Buyurtma necha kundan beri omborda.
int daysInWarehouse(Order order, int thresholdDays, DateTime now) {
  final ready = order.readyAt;
  if (ready == null) return 0;
  final since = DateTime.fromMillisecondsSinceEpoch(ready)
      .add(Duration(days: thresholdDays));
  final d = now.difference(since).inDays;
  return d < 0 ? 0 : d;
}
