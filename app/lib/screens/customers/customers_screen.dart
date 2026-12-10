import 'dart:async';

import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/app_user.dart';
import '../../models/order.dart';
import '../../models/staff_permission.dart';
import '../../services/order_service.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../ui/surfaces.dart';
import '../../utils/customer_stats.dart';
import '../../utils/money.dart';
import '../../utils/uz_dates.dart';
import '../../widgets/phone_link.dart';
import '../dashboard/order_list_screen.dart';

/// Mijozlar ro'yxati uchun ma'lumot manbai (sinovda — bazasiz).
abstract interface class CustomerSource {
  /// [from] dan beri yaratilgan buyurtmalar (BIR marta o'qiladi).
  Future<List<Order>> createdSince(DateTime from);

  /// Qarzi bor buyurtmalar (davrdan qat'i nazar).
  Future<List<Order>> debtors();
}

class FirebaseCustomerSource implements CustomerSource {
  late final _orders = OrderService();

  @override
  Future<List<Order>> createdSince(DateTime from) => _orders
      .streamOrdersCreatedBetween(from, DateTime.now().add(const Duration(days: 1)))
      .first
      .timeout(const Duration(seconds: 40));

  @override
  Future<List<Order>> debtors() =>
      _orders.streamDebtors().first.timeout(const Duration(seconds: 40));
}

/// "Mijozlar bazasi" (2026-12-10): har bir mijozning buyurtmalari soni,
/// jami summasi, qarzi va oxirgi buyurtmasi.
///
/// Firebase'ni tejash: alohida mijozlar tuguni yo'q va jonli kuzatuv
/// ham yo'q — ekran ochilganda tanlangan davr buyurtmalari BIR marta
/// o'qiladi va ilova ochiq turgan vaqtda 10 daqiqa xotirada saqlanadi.
/// Qarzdorlar (kichik, indeksli so'rov) davrdan qat'i nazar qo'shiladi.
class CustomersScreen extends StatefulWidget {
  const CustomersScreen({
    super.key,
    required this.user,
    this.source,
    this.now,
  });

  final AppUser user;
  final CustomerSource? source;
  final DateTime? now;

  /// Davrlar (oy) — "1 yil" eng og'iri, shuning uchun standart 3 oy.
  static const periods = [1, 3, 6, 12];

  @override
  State<CustomersScreen> createState() => _CustomersScreenState();
}

class _CachedCustomers {
  _CachedCustomers(this.at, this.list);
  final DateTime at;
  final List<CustomerSummary> list;
}

class _CustomersScreenState extends State<CustomersScreen> {
  static final _cache = <int, _CachedCustomers>{};
  static const _cacheFor = Duration(minutes: 10);

  late final CustomerSource _source =
      widget.source ?? FirebaseCustomerSource();
  final _query = TextEditingController();

  var _months = 3;
  var _sort = CustomerSort.recent;
  List<CustomerSummary>? _all;
  Object? _error;
  var _loadId = 0;

  DateTime get _now => widget.now ?? DateTime.now();

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _query.dispose();
    super.dispose();
  }

  Future<void> _load({bool force = false}) async {
    final id = ++_loadId;
    final cached = _cache[_months];
    if (!force &&
        widget.source == null &&
        cached != null &&
        DateTime.now().difference(cached.at) < _cacheFor) {
      setState(() {
        _all = cached.list;
        _error = null;
      });
      return;
    }
    setState(() {
      _all = null;
      _error = null;
    });
    try {
      final now = _now;
      final from = DateTime(now.year, now.month - _months, now.day);
      final results = await Future.wait([
        _source.createdSince(from),
        _source.debtors(),
      ]);
      final list = summarizeCustomers(results[0], debtors: results[1]);
      if (widget.source == null) {
        _cache[_months] = _CachedCustomers(DateTime.now(), list);
      }
      if (!mounted || id != _loadId) return;
      setState(() => _all = list);
    } catch (e) {
      if (!mounted || id != _loadId) return;
      setState(() => _error = e);
    }
  }

  void _openCustomer(CustomerSummary c) {
    Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => OrderListScreen(
        title: c.name.isEmpty ? 'Mijoz' : c.name,
        orders: c.orders,
        user: widget.user,
      ),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final all = _all;
    final visible = all == null
        ? const <CustomerSummary>[]
        : sortCustomers(searchCustomers(all, _query.text), _sort);
    final canSeePhone = widget.user.access.can(StaffPermission.viewPhone);
    final bottom = MediaQuery.paddingOf(context).bottom;

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('Mijozlar'),
            if (all != null)
              Text(
                '${all.length} ta mijoz · oxirgi $_months oy',
                style: theme.textTheme.bodySmall,
              ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: t('Yangilash'),
            onPressed: () => _load(force: true),
            icon: const Icon(Icons.refresh_rounded),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () => _load(force: true),
        child: ListView(
          padding: EdgeInsets.fromLTRB(Gap.page, 4, Gap.page, 28 + bottom),
          children: [
            TextField(
              controller: _query,
              onChanged: (_) => setState(() {}),
              textInputAction: TextInputAction.search,
              decoration: InputDecoration(
                hintText: t('Ism yoki telefon raqami'),
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: _query.text.isEmpty
                    ? null
                    : IconButton(
                        tooltip: t('Tozalash'),
                        icon: const Icon(Icons.close_rounded),
                        onPressed: () => setState(_query.clear),
                      ),
              ),
            ),
            const SizedBox(height: 12),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final m in CustomersScreen.periods)
                  ChoiceChip(
                    label: Text(m == 12 ? '1 yil' : '$m oy'),
                    selected: _months == m,
                    onSelected: (_) {
                      if (_months == m) return;
                      setState(() => _months = m);
                      _load();
                    },
                  ),
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Icon(Icons.sort_rounded,
                    size: 18, color: context.colorTextSecondary),
                const SizedBox(width: 6),
                Expanded(
                  child: SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: [
                        for (final s in CustomerSort.values) ...[
                          ChoiceChip(
                            label: Text(s.label),
                            selected: _sort == s,
                            visualDensity: VisualDensity.compact,
                            onSelected: (_) => setState(() => _sort = s),
                          ),
                          const SizedBox(width: 6),
                        ],
                      ],
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 14),
            if (_error != null)
              AppCard(
                child: Text(
                  'Mijozlar yuklanmadi. Internetni tekshirib, qayta '
                  'urinib ko\'ring.',
                  style: theme.textTheme.bodyLarge,
                ),
              )
            else if (all == null)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 48),
                child: Center(child: CircularProgressIndicator()),
              )
            else ...[
              _Summary(list: all),
              const SizedBox(height: 14),
              if (visible.isEmpty)
                EmptyState(
                  icon: Icons.person_search_outlined,
                  title: all.isEmpty ? 'Mijoz yo\'q' : 'Topilmadi',
                  message: all.isEmpty
                      ? 'Tanlangan davrda buyurtma bo\'lmagan.'
                      : 'Boshqa ism yoki raqam bilan qidirib ko\'ring.',
                )
              else
                for (final c in visible) ...[
                  _CustomerCard(
                    customer: c,
                    canSeePhone: canSeePhone,
                    onTap: () => _openCustomer(c),
                  ),
                  const SizedBox(height: 10),
                ],
            ],
          ],
        ),
      ),
    );
  }
}

class _Summary extends StatelessWidget {
  const _Summary({required this.list});

  final List<CustomerSummary> list;

  @override
  Widget build(BuildContext context) {
    final regular = list.where((c) => c.isRegular).length;
    final debtors = list.where((c) => c.debt > 0).length;
    final debt = list.fold<double>(0, (s, c) => s + c.debt);
    Widget cell(String label, String value, StageTone tone, {String? note}) =>
        Expanded(
          child: Container(
            padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
            decoration: BoxDecoration(
              color: tone.soft(context),
              borderRadius: BorderRadius.circular(Radii.md),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context)
                      .textTheme
                      .bodySmall
                      ?.copyWith(color: tone.ink(context)),
                ),
                const SizedBox(height: 2),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(
                    value,
                    maxLines: 1,
                    style: Theme.of(context).textTheme.titleMedium?.copyWith(
                          color: tone.ink(context),
                          fontWeight: FontWeight.w800,
                          fontFeatures: AppFonts.tabular,
                        ),
                  ),
                ),
                if (note != null)
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: Text(
                      note,
                      maxLines: 1,
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            color: tone.ink(context),
                            fontWeight: FontWeight.w700,
                            fontFeatures: AppFonts.tabular,
                          ),
                    ),
                  ),
              ],
            ),
          ),
        );
    // Kataklar bir xil balandlikda — qarz summasi uchinchi qatorda.
    return IntrinsicHeight(
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          cell('Mijozlar', '${list.length}', StageTone.info),
          const SizedBox(width: 8),
          cell('Doimiy', '$regular', StageTone.success),
          const SizedBox(width: 8),
          cell('Qarzdor', '$debtors', StageTone.danger,
              note: debtors == 0 ? null : formatSom(debt)),
        ],
      ),
    );
  }
}

class _CustomerCard extends StatelessWidget {
  const _CustomerCard({
    required this.customer,
    required this.canSeePhone,
    required this.onTap,
  });

  final CustomerSummary customer;
  final bool canSeePhone;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final c = customer;
    final last = c.lastAt > 0
        ? 'Oxirgi: ${UzDates.date(UzDates.fromMillis(c.lastAt))} · №${c.lastOrderId}'
        : 'Oxirgi: №${c.lastOrderId}';
    return AppCard(
      padding: EdgeInsets.zero,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(Radii.lg),
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Text(
                      c.name.isEmpty ? 'Ismsiz mijoz' : c.name,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.titleSmall,
                    ),
                  ),
                  if (c.isRegular) ...[
                    const SizedBox(width: 8),
                    const TonePill(
                      label: 'Doimiy',
                      tone: StageTone.success,
                      icon: Icons.star_rounded,
                      dense: true,
                    ),
                  ],
                ],
              ),
              if (c.phone.isNotEmpty) ...[
                const SizedBox(height: 2),
                PhoneLink(
                  phone: c.phone,
                  masked: !canSeePhone,
                  compact: true,
                  iconSize: 13,
                ),
              ],
              if (c.address.isNotEmpty)
                Text(
                  c.address,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodySmall,
                ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 6,
                crossAxisAlignment: WrapCrossAlignment.center,
                children: [
                  TonePill(
                    label: '${c.orderCount} ta buyurtma',
                    tone: StageTone.info,
                    icon: Icons.receipt_long_outlined,
                    dense: true,
                  ),
                  if (c.total > 0)
                    TonePill(
                      label: formatSom(c.total),
                      tone: StageTone.neutral,
                      icon: Icons.payments_outlined,
                      dense: true,
                    ),
                  if (c.debt > 0)
                    TonePill(
                      label: 'Qarz ${formatSom(c.debt)}',
                      tone: StageTone.danger,
                      icon: Icons.request_quote_outlined,
                      dense: true,
                    ),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                last,
                style: theme.textTheme.bodySmall
                    ?.copyWith(fontFeatures: AppFonts.tabular),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
