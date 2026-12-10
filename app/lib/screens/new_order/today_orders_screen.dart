import 'dart:async';

import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/app_user.dart';
import '../../models/order.dart';
import '../../models/business_policies.dart';
import '../../models/pending_order.dart';
import '../../models/work_section.dart';
import '../../services/order_service.dart';
import '../../services/order_sync_service.dart';
import '../../services/pending_order_store.dart';
import '../../services/policy_service.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../ui/surfaces.dart';
import '../../utils/money.dart';
import '../../utils/order_search.dart';
import '../../utils/order_sections.dart';
import '../../utils/phone.dart';
import '../../utils/uz_dates.dart';
import '../../widgets/call_alert_sheet.dart';
import '../../widgets/order_table.dart';
import '../../widgets/stage_visuals.dart';
import '../orders/order_detail_screen.dart';
import '../home/section_scaffold.dart';
import 'new_order_screen.dart';

/// "Yangi" bo'limi — DISPETCHER PANELI (2026-12-09).
///
///  * Tepada — TEZ QIDIRUV: mijoz qo'ng'iroq qilganda telefonining bir
///    necha raqami yoki ismi yoziladi, buyurtmasi darhol chiqadi
///    (faol buyurtmalar qurilmada — internetsiz ham). To'liq raqamda
///    topshirilgan eski buyurtmalari ham bazadan topiladi.
///  * Topilgan buyurtmada — "Xodimlarga xabar": mijoz qo'ng'iroq
///    qilganini mas'ul xodimlarga bir bosishda yetkazadi.
///  * Pastda — qisqa holat (olib kelish, biriktirilmaganlar, sexda,
///    tayyor) va bugun qabul qilingan buyurtmalar jadvali.
///
/// Yangi buyurtma — pastki o'ng burchakdagi "+" tugmasi orqali.
class TodayOrdersScreen extends StatefulWidget {
  const TodayOrdersScreen({
    super.key,
    required this.sections,
    required this.user,
    required this.todaysOrders,
  });

  final OrderSections sections;
  final AppUser user;
  final List<Order> todaysOrders;

  @override
  State<TodayOrdersScreen> createState() => _TodayOrdersScreenState();
}

class _TodayOrdersScreenState extends State<TodayOrdersScreen> {
  final _query = TextEditingController();
  final _focus = FocusNode();
  Timer? _debounce;
  List<Order> _remote = const [];
  var _remoteBusy = false;
  String _remoteFor = '';

  @override
  void dispose() {
    _debounce?.cancel();
    _query.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _onQuery(String _) {
    setState(() {});
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 450), _searchRemote);
  }

  /// To'liq telefon raqami — mijozning eski (topshirilgan) buyurtmalari
  /// ham bazadan (indeks bo'yicha, faqat shu mijoz).
  Future<void> _searchRemote() async {
    final q = _query.text.trim();
    final digits = digitsOnly(q);
    if (!isDigitQuery(q) || digits.length < 9 || q == _remoteFor) return;
    _remoteFor = q;
    setState(() => _remoteBusy = true);
    try {
      final found = await OrderService().ordersOfCustomer(
        digits,
        indexReady: PolicyCenter.instance.serverReady.value,
      );
      if (!mounted || _remoteFor != q) return;
      final local = {for (final o in widget.sections.all) o.id};
      setState(() => _remote = [
            for (final o in found)
              if (!local.contains(o.id)) o,
          ]);
    } catch (_) {
      if (mounted) setState(() => _remote = const []);
    } finally {
      if (mounted) setState(() => _remoteBusy = false);
    }
  }

  void _clear() {
    _query.clear();
    _focus.unfocus();
    setState(() {
      _remote = const [];
      _remoteFor = '';
    });
  }

  List<Order> _results(String q) {
    final pool = {
      for (final o in widget.sections.all) o.id: o,
      for (final o in widget.todaysOrders) o.id: o,
      for (final o in _remote) o.id: o,
    }.values;
    final list = [
      for (final o in pool)
        if (orderMatchesQuery(o, q, minPhoneDigits: 3)) o,
    ]..sort((a, b) {
        // Faollari tepada, ichida — eng yangisi.
        final ra = a.status.isClosed ? 1 : 0;
        final rb = b.status.isClosed ? 1 : 0;
        if (ra != rb) return ra.compareTo(rb);
        return b.createdAt.compareTo(a.createdAt);
      });
    return list.length > 30 ? list.sublist(0, 30) : list;
  }

  @override
  Widget build(BuildContext context) {
    final orders = [...widget.todaysOrders]
      ..sort((a, b) => b.createdAt.compareTo(a.createdAt));
    final q = _query.text.trim();

    return ValueListenableBuilder<List<PendingOrder>>(
      valueListenable: PendingOrderStore.instance.orders,
      builder: (context, pending, _) {
        final total = orders.length + pending.length;
        return SectionScaffold(
          user: widget.user,
          section: WorkSection.yangi,
          sections: widget.sections,
          title: 'Yangi buyurtmalar',
          subtitle:
              total == 0 ? 'Bugun hali buyurtma yo\'q' : 'Bugun: $total ta',
          floatingActionButton: q.isNotEmpty
              ? null
              : FloatingActionButton.extended(
                  heroTag: 'new-order',
                  onPressed: () => Navigator.of(context).push(
                    MaterialPageRoute(
                      builder: (_) => NewOrderScreen(
                        user: widget.user,
                        sections: widget.sections,
                      ),
                    ),
                  ),
                  icon: const Icon(Icons.add_rounded, size: 26),
                  label: const Text('Yangi buyurtma'),
                ),
          body: Column(
            children: [
              _QuickSearch(
                controller: _query,
                focusNode: _focus,
                busy: _remoteBusy,
                onChanged: _onQuery,
                onClear: _clear,
              ),
              Expanded(
                child: q.isNotEmpty
                    ? _SearchResults(
                        orders: _results(q),
                        user: widget.user,
                        sections: widget.sections,
                        query: q,
                      )
                    : OrderTable(
                        orders: orders,
                        user: widget.user,
                        section: WorkSection.yangi,
                        columns: OrderColumn.withSum,
                        bottomPadding: 96,
                        header: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            _DispatchStats(sections: widget.sections),
                            if (pending.isNotEmpty)
                              Padding(
                                padding: const EdgeInsets.fromLTRB(
                                    Gap.page, 0, Gap.page, 10),
                                child: Column(
                                  children: [
                                    _PendingHeader(count: pending.length),
                                    for (final p in pending.reversed) ...[
                                      const SizedBox(height: 8),
                                      _PendingCard(order: p),
                                    ],
                                  ],
                                ),
                              ),
                          ],
                        ),
                        emptyIcon: Icons.receipt_long_outlined,
                        emptyTitle: 'Bugun hali buyurtma qabul qilinmagan',
                        emptyMessage: 'Yangi buyurtma qo\'shish uchun pastdagi '
                            '"Yangi buyurtma" tugmasini bosing.',
                      ),
              ),
            ],
          ),
        );
      },
    );
  }
}

/// Tezkor qidiruv maydoni — mijoz qo'ng'iroq qilganda.
class _QuickSearch extends StatelessWidget {
  const _QuickSearch({
    required this.controller,
    required this.focusNode,
    required this.busy,
    required this.onChanged,
    required this.onClear,
  });

  final TextEditingController controller;
  final FocusNode focusNode;
  final bool busy;
  final ValueChanged<String> onChanged;
  final VoidCallback onClear;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(Gap.page, 10, Gap.page, 8),
      child: TextField(
        controller: controller,
        focusNode: focusNode,
        onChanged: onChanged,
        textInputAction: TextInputAction.search,
        style: Theme.of(context).textTheme.bodyLarge,
        decoration: InputDecoration(
          hintText: t('Mijoz telefoni, ismi yoki № — tez qidirish'),
          prefixIcon: const Icon(Icons.phone_in_talk_rounded),
          suffixIcon: busy
              ? const Padding(
                  padding: EdgeInsets.all(14),
                  child: SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  ),
                )
              : controller.text.isEmpty
                  ? null
                  : IconButton(
                      tooltip: t('Tozalash'),
                      icon: const Icon(Icons.close_rounded),
                      onPressed: onClear,
                    ),
        ),
      ),
    );
  }
}

/// Dispetcher uchun qisqa holat.
class _DispatchStats extends StatelessWidget {
  const _DispatchStats({required this.sections});

  final OrderSections sections;

  @override
  Widget build(BuildContext context) {
    final unassigned = sections.pickup.where((o) => !o.hasCourier).length;
    final workshop = sections.inWork.length -
        sections.pickup.length -
        sections.readyForDelivery.length -
        sections.almostReady.length;
    final ready = sections.readyForDelivery.length + sections.almostReady.length;
    return SizedBox(
      height: 78,
      child: ListView(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.fromLTRB(Gap.page, 2, Gap.page, 10),
        children: [
          _StatTile(
            icon: Icons.moped_rounded,
            tone: StageTone.pickup,
            label: 'Olib kelish',
            value: '${sections.pickup.length} ta',
          ),
          _StatTile(
            icon: Icons.person_off_outlined,
            tone: unassigned > 0 ? StageTone.danger : StageTone.neutral,
            label: 'Biriktirilmagan',
            value: '$unassigned ta',
          ),
          _StatTile(
            icon: Icons.local_laundry_service_rounded,
            tone: StageTone.washing,
            label: 'Sexda',
            value: '${workshop < 0 ? 0 : workshop} ta',
          ),
          _StatTile(
            icon: Icons.check_circle_rounded,
            tone: StageTone.ready,
            label: 'Topshirishga',
            value: '$ready ta',
          ),
        ],
      ),
    );
  }
}

class _StatTile extends StatelessWidget {
  const _StatTile({
    required this.icon,
    required this.tone,
    required this.label,
    required this.value,
  });

  final IconData icon;
  final StageTone tone;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    // Kenglik matnga qarab — qator gorizontal suriladi, shuning uchun
    // "Biriktirilmagan" kabi uzun yorliq kesilmaydi.
    return Container(
      constraints: const BoxConstraints(minWidth: 116),
      margin: const EdgeInsets.only(right: 8),
      padding: const EdgeInsets.fromLTRB(12, 8, 14, 8),
      decoration: BoxDecoration(
        color: context.colorSurface,
        borderRadius: BorderRadius.circular(Radii.md),
        border: Border.all(color: context.colorBorder),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 20, color: tone.ink(context)),
          const SizedBox(width: 8),
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Text(
                label,
                maxLines: 1,
                style: theme.textTheme.labelMedium
                    ?.copyWith(color: context.colorTextSecondary),
              ),
              Text(
                value,
                maxLines: 1,
                style: theme.textTheme.titleMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                  fontFeatures: AppFonts.tabular,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Qidiruv natijalari — har bir buyurtmada tezkor amallar.
class _SearchResults extends StatelessWidget {
  const _SearchResults({
    required this.orders,
    required this.user,
    required this.sections,
    required this.query,
  });

  final List<Order> orders;
  final AppUser user;
  final OrderSections sections;
  final String query;

  @override
  Widget build(BuildContext context) {
    if (orders.isEmpty) {
      return EmptyState(
        icon: Icons.manage_search_rounded,
        title: 'Buyurtma topilmadi',
        message: isDigitQuery(query) && digitsOnly(query).length < 9
            ? 'Topshirilgan eski buyurtmalarni ham topish uchun to\'liq '
                'telefon raqamini kiriting.'
            : 'Ism, telefon yoki buyurtma raqamini tekshiring.',
      );
    }
    return ListView.separated(
      padding: EdgeInsets.fromLTRB(
          Gap.page, 4, Gap.page, 24 + MediaQuery.paddingOf(context).bottom),
      itemCount: orders.length,
      separatorBuilder: (_, __) => const SizedBox(height: 10),
      itemBuilder: (context, i) => _DispatchCard(
        order: orders[i],
        user: user,
        policies: sections.policies,
      ),
    );
  }
}

class _DispatchCard extends StatelessWidget {
  const _DispatchCard({
    required this.order,
    required this.user,
    required this.policies,
  });

  final Order order;
  final AppUser user;
  final BusinessPolicies policies;

  void _open(BuildContext context) =>
      Navigator.of(context).push(MaterialPageRoute(
        builder: (_) => OrderDetailScreen(
          orderId: order.id,
          user: user,
          section: WorkSection.yangi,
        ),
      ));

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final now = DateTime.now();
    final place = placeOf(order, policies, now);
    final status = orderStatusVisual(order, place);
    final deadline = deadlineBadge(order, now: now);
    final courier = courierLabel(order, place);
    final call = order.lastCall;

    return AppCard(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
      onTap: () => _open(context),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Text(
                '${order.id}',
                style: theme.textTheme.headlineSmall?.copyWith(
                  color: context.colorPrimaryInk,
                  fontFeatures: AppFonts.tabular,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      order.customerName.isEmpty
                          ? 'Mijoz'
                          : order.customerName,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.titleMedium,
                    ),
                    Text(
                      order.address.isEmpty
                          ? 'Manzil kiritilmagan'
                          : order.address,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodySmall,
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              TonePill(
                label: status.label,
                tone: status.tone,
                icon: status.icon,
                dense: true,
              ),
            ],
          ),
          const SizedBox(height: 10),
          Wrap(
            spacing: 14,
            runSpacing: 6,
            children: [
              _Info(
                icon: Icons.event_rounded,
                text: deadline?.label ?? 'Muddat yo\'q',
                color: deadline == null || deadline.tone == StageTone.neutral
                    ? null
                    : deadline.tone.ink(context),
              ),
              _Info(icon: Icons.moped_rounded, text: courier.label),
              _Info(
                icon: Icons.receipt_long_rounded,
                text: servicesSummary(order),
              ),
              if (order.totalPrice > 0)
                _Info(
                  icon: Icons.payments_outlined,
                  text: formatSom(order.totalPrice),
                ),
            ],
          ),
          if (call != null) ...[
            const SizedBox(height: 8),
            Text(
              'Oxirgi qo\'ng\'iroq: ${UzDates.dateTime(UzDates.fromMillis(call.at))}'
              '${call.note.isEmpty ? '' : ' — ${call.note}'}',
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.bodySmall
                  ?.copyWith(color: StageTone.danger.ink(context)),
            ),
          ],
          if (!order.status.isClosed) ...[
            const SizedBox(height: 12),
            Row(
              children: [
                Expanded(
                  child: FilledButton.tonalIcon(
                    onPressed: () =>
                        showCallAlertSheet(context, order: order, user: user),
                    icon: const Icon(Icons.campaign_rounded, size: 20),
                    label: const Text('Xodimlarga xabar'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () => _open(context),
                    icon: const Icon(Icons.open_in_new_rounded, size: 20),
                    label: const Text('Ochish'),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _Info extends StatelessWidget {
  const _Info({required this.icon, required this.text, this.color});

  final IconData icon;
  final String text;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final c = color ?? context.colorTextSecondary;
    return ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 260),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 15, color: c),
          const SizedBox(width: 5),
          Flexible(
            child: Text(
              text,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: Theme.of(context).textTheme.bodySmall?.copyWith(
                    color: c,
                    fontWeight: color == null ? null : FontWeight.w600,
                  ),
            ),
          ),
        ],
      ),
    );
  }
}

class _PendingHeader extends StatelessWidget {
  const _PendingHeader({required this.count});

  final int count;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<SyncState>(
      valueListenable: OrderSyncService.instance.state,
      builder: (context, state, _) {
        final offline = state == SyncState.offline;
        final tone = offline ? StageTone.warning : StageTone.info;
        return Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: tone.soft(context),
            borderRadius: BorderRadius.circular(14),
          ),
          child: Row(
            children: [
              Icon(offline ? Icons.cloud_off_rounded : Icons.cloud_upload_outlined,
                  color: tone.ink(context)),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  offline
                      ? '$count ta buyurtma internet tiklanishini kutmoqda'
                      : '$count ta buyurtma yuborilmoqda…',
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                        color: tone.ink(context),
                        fontWeight: FontWeight.w600,
                      ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}

class _PendingCard extends StatelessWidget {
  const _PendingCard({required this.order});

  final PendingOrder order;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return AppCard(
      padding: const EdgeInsets.all(14),
      child: Row(
        children: [
          const IconTile(icon: Icons.schedule_send_rounded, tone: StageTone.info),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(order.customerName, style: theme.textTheme.titleSmall),
                const SizedBox(height: 2),
                Text(
                  '${order.items.length} ta xizmat · '
                  '${UzDates.time(UzDates.fromMillis(order.createdAt))}',
                  style: theme.textTheme.bodySmall?.copyWith(
                    fontFeatures: AppFonts.tabular,
                  ),
                ),
              ],
            ),
          ),
          const TonePill(
            label: 'Raqam kutilmoqda',
            tone: StageTone.info,
            dense: true,
          ),
        ],
      ),
    );
  }
}
