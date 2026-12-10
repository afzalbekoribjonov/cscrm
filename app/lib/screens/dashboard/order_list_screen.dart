import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/app_user.dart';
import '../../models/order.dart';
import '../../utils/money.dart';
import '../../widgets/order_table.dart';

/// Buyurtmalar ro'yxati sahifasi (jadval) — bosh sahifadagi
/// ko'rsatkichlardan ochiladi ("Buyurtma olindi", "Olib kelindi",
/// "Yetgazildi" ...).
///
/// [tone] berilsa — barcha qatorlar shu rangda (masalan "Olib kelindi"
/// — yashil fon, matn ranglari unga moslangan).
class OrderListScreen extends StatelessWidget {
  const OrderListScreen({
    super.key,
    required this.title,
    required this.orders,
    required this.user,
    this.tone,
    this.columns = OrderColumn.withSum,
    this.emptyTitle = 'Ro\'yxat bo\'sh',
  });

  final String title;
  final List<Order> orders;
  final AppUser user;
  final OrderRowTone Function(BuildContext context)? tone;
  final List<OrderColumn> columns;
  final String emptyTitle;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final total = orders.fold<double>(0, (a, o) => a + o.totalPrice);
    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(title, maxLines: 1, overflow: TextOverflow.ellipsis),
            Text(
              total > 0
                  ? '${orders.length} ta buyurtma · ${formatSom(total)}'
                  : '${orders.length} ta buyurtma',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.bodySmall,
            ),
          ],
        ),
      ),
      body: OrderTable(
        orders: orders,
        user: user,
        columns: columns,
        emptyTitle: emptyTitle,
        rowTone: tone == null ? null : (ctx, _) => tone!(ctx),
        bottomPadding: 24 + MediaQuery.paddingOf(context).bottom,
      ),
    );
  }
}
