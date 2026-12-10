import 'dart:async';

import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/app_user.dart';
import '../../models/order.dart';
import '../../models/staff_access.dart';
import '../../services/order_service.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../ui/range_picker.dart';
import '../../utils/money.dart';
import '../../widgets/order_table.dart';
import '../../widgets/stream_error_view.dart';

/// Buyurtmalar tarixi — kalendar bo'yicha (kun, oraliq, oy, yil) davrda
/// QABUL QILINGAN buyurtmalar jadvali: soni va summasi bilan.
///
/// Ilgari oxirgi 200 ta buyurtma yuklanib, ichidan filtrlanardi — eski
/// davrlar ko'rinmay qolardi. Endi faqat tanlangan davr so'raladi.
class OrdersAdminScreen extends StatefulWidget {
  const OrdersAdminScreen({
    super.key,
    required this.currentUserId,
    required this.currentUserName,
    this.source,
  });

  final String currentUserId;
  final String currentUserName;

  /// Sinov uchun — davr buyurtmalari manbai.
  final Stream<List<Order>> Function(DateRange range)? source;

  @override
  State<OrdersAdminScreen> createState() => _OrdersAdminScreenState();
}

class _OrdersAdminScreenState extends State<OrdersAdminScreen> {
  DateRange _range = DateRange.today();
  StreamSubscription<List<Order>>? _sub;
  List<Order>? _orders;
  Object? _error;

  late final _user = AppUser(
    id: widget.currentUserId,
    name: widget.currentUserName,
    access: const StaffAccess.admin(),
  );

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _sub?.cancel();
    super.dispose();
  }

  void _load() {
    _sub?.cancel();
    setState(() {
      _orders = null;
      _error = null;
    });
    final source = widget.source ??
        (DateRange r) =>
            OrderService().streamOrdersCreatedBetween(r.from, r.to);
    _sub = source(_range).listen(
      (list) => setState(() {
        _orders = list..sort((a, b) => b.createdAt.compareTo(a.createdAt));
        _error = null;
      }),
      onError: (Object e) => setState(() => _error = e),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final orders = _orders;
    final total = (orders ?? const <Order>[])
        .fold<double>(0, (a, o) => a + o.totalPrice);

    final header = Padding(
      padding: const EdgeInsets.fromLTRB(Gap.page, 4, Gap.page, 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          RangeBar(
            value: _range,
            onChanged: (r) {
              if (r == _range) return;
              _range = r;
              _load();
            },
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: _Stat(
                  label: 'Buyurtmalar',
                  value: orders == null ? '…' : '${orders.length} ta',
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _Stat(
                  label: 'Summasi',
                  value: orders == null ? '…' : formatSom(total),
                  tone: StageTone.success,
                ),
              ),
            ],
          ),
        ],
      ),
    );

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Buyurtmalar tarixi'),
            Text(
              _range.label(),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.bodySmall,
            ),
          ],
        ),
      ),
      body: _error != null
          ? StreamErrorView(error: _error!, onRetry: _load)
          : orders == null
              ? Column(
                  children: [
                    header,
                    const Expanded(
                      child: Center(child: CircularProgressIndicator()),
                    ),
                  ],
                )
              : OrderTable(
                  orders: orders,
                  user: _user,
                  columns: OrderColumn.withSum,
                  header: header,
                  emptyTitle: 'Bu davrda buyurtma yo\'q',
                  bottomPadding: 24 + MediaQuery.paddingOf(context).bottom,
                ),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat({required this.label, required this.value, this.tone});

  final String label;
  final String value;
  final StageTone? tone;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
      decoration: BoxDecoration(
        color: tone?.soft(context) ?? context.colorSurfaceMuted,
        borderRadius: BorderRadius.circular(Radii.md),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: theme.textTheme.labelMedium?.copyWith(
              color: tone?.ink(context) ?? context.colorTextSecondary,
            ),
          ),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(
              value,
              style: theme.textTheme.titleMedium?.copyWith(
                color: tone?.ink(context),
                fontWeight: FontWeight.w800,
                fontFeatures: AppFonts.tabular,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
