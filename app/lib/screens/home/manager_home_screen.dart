import 'dart:async';

import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/app_user.dart';
import '../../models/cash.dart';
import '../../models/employee.dart';
import '../../models/order.dart';
import '../../models/order_status.dart';
import '../../models/payroll.dart';
import '../../models/product.dart';
import '../../services/cash_center.dart';
import '../../services/policy_service.dart';
import '../../services/staff_directory.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../ui/range_picker.dart';
import '../../ui/surfaces.dart';
import '../../utils/money.dart';
import '../../utils/order_sections.dart';
import '../../utils/service_tally.dart';
import '../../utils/wash_sort.dart';
import '../../widgets/hand_limit_note.dart';
import '../../widgets/notification_action.dart';
import '../../widgets/order_table.dart';
import '../../widgets/service_lines.dart';
import '../../widgets/warning_action.dart';
import '../cash/accept_cash.dart';
import '../cash/kassa_screen.dart';
import '../dashboard/order_list_screen.dart';
import '../search/order_search_screen.dart';
import 'app_menu.dart';
import 'home_sources.dart';

/// Boshqaruvchining bosh sahifasi ("Asosiy").
///
/// Tepada — o'zbekcha kalendar (kun, oraliq, oy yoki yil; odatda
/// "Bugun"). Pastda: kassa, savdo jarayoni (olingan va olib kelingan
/// buyurtmalar, xizmatlar bo'yicha), ish jarayoni (yuvildi, qadoqlandi,
/// tayyor, yetgazildi), yuvuvchilar, qadoqlovchilar va dastavchiklar —
/// ularning qo'lidagi pulni bir bosishda kassaga qabul qilish bilan.
///
/// Firebase'ni tejash: "Bugun" uchun buyurtmalar QAYTA so'ralmaydi —
/// qobiqdagi jonli ro'yxatdan olinadi; faqat kunlik ish hisobi (bitta
/// kichik tugun) o'qiladi. Boshqa davr tanlanganda — shu davr so'rovlari.
class ManagerHomeScreen extends StatefulWidget {
  const ManagerHomeScreen({
    super.key,
    required this.user,
    required this.sections,
    required this.operational,
    this.sources,
    this.now,
  });

  final AppUser user;
  final OrderSections sections;

  /// Faol va bugun topshirilgan buyurtmalar (qobiqdan).
  final List<Order> operational;
  final HomeSources? sources;

  /// Sinov uchun — "hozir".
  final DateTime? now;

  @override
  State<ManagerHomeScreen> createState() => _ManagerHomeScreenState();
}

class _ManagerHomeScreenState extends State<ManagerHomeScreen> {
  late final HomeSources _src = widget.sources ?? FirebaseHomeSources();
  late DateRange _range = DateRange.today(now: widget.now);

  StreamSubscription<Object?>? _createdSub;
  StreamSubscription<Object?>? _pickedSub;
  StreamSubscription<Object?>? _deliveredSub;
  StreamSubscription<Object?>? _teamSub;
  StreamSubscription<Object?>? _productsSub;

  List<Order>? _created;
  List<Order>? _picked;
  List<Order>? _delivered;
  Map<String, WorkTally>? _team;
  Object? _teamError;
  Object? _ordersError;
  Map<String, String> _productNames = const {};

  DateTime get _now => widget.now ?? DateTime.now();
  bool get _isToday => _range.isToday(now: _now);

  @override
  void initState() {
    super.initState();
    StaffDirectory.instance.ensure();
    _productsSub = _src.products().listen(
          (list) => setState(() => _productNames = {
                for (final Product p in list) p.id: p.name,
              }),
          onError: (Object _) {},
        );
    _load();
  }

  @override
  void dispose() {
    _cancel();
    _productsSub?.cancel();
    super.dispose();
  }

  void _cancel() {
    _createdSub?.cancel();
    _pickedSub?.cancel();
    _deliveredSub?.cancel();
    _teamSub?.cancel();
    _createdSub = _pickedSub = _deliveredSub = _teamSub = null;
  }

  void _load() {
    _cancel();
    _team = null;
    _teamError = null;
    _ordersError = null;
    _created = _picked = _delivered = null;
    _teamSub = _src.team(_range).listen(
          (t) => setState(() {
            _team = t;
            _teamError = null;
          }),
          onError: (Object e) => setState(() => _teamError = e),
        );
    if (_isToday) return;
    void onError(Object e) => setState(() => _ordersError = e);
    _createdSub = _src.created(_range).listen(
          (l) => setState(() => _created = l),
          onError: onError,
        );
    _pickedSub = _src.pickedUp(_range)?.listen(
          (l) => setState(() => _picked = l),
          onError: onError,
        );
    _deliveredSub = _src.delivered(_range).listen(
          (l) => setState(() => _delivered = l),
          onError: onError,
        );
  }

  void _setRange(DateRange r) {
    if (r == _range) return;
    setState(() => _range = r);
    _load();
  }

  bool _inRange(int? at) {
    if (at == null) return false;
    return at >= _range.from.millisecondsSinceEpoch &&
        at <= _range.to.millisecondsSinceEpoch;
  }

  /// Sexga kelgan buyurtma: olib kelingan (dastavchik qabul qilgan) yoki
  /// mijozning o'zi olib kelgan.
  bool _broughtIn(Order o) => o.deliveryType == DeliveryType.oziKeldi
      ? _inRange(o.createdAt)
      : _inRange(o.pickedUpAt);

  _Period? get _period {
    if (_isToday) {
      final ops = widget.operational;
      return _Period(
        created: [
          for (final o in ops)
            if (_inRange(o.createdAt)) o
        ],
        brought: [
          for (final o in ops)
            if (_broughtIn(o)) o
        ],
        delivered: [
          for (final o in ops)
            if (_inRange(o.deliveredAt)) o
        ],
      );
    }
    final created = _created;
    final delivered = _delivered;
    if (created == null || delivered == null) return null;
    final brought = <int, Order>{};
    // Indeks hali joylanmagan bo'lsa — davrda yaratilganlardan.
    for (final o in _picked ?? created) {
      if (_broughtIn(o)) brought[o.id] = o;
    }
    for (final o in created) {
      if (_broughtIn(o)) brought[o.id] = o;
    }
    return _Period(
      created: created,
      brought: brought.values.toList()
        ..sort((a, b) => (b.pickedUpAt ?? b.createdAt)
            .compareTo(a.pickedUpAt ?? a.createdAt)),
      delivered: delivered,
    );
  }

  void _openList(String title, List<Order> orders,
      {OrderRowTone Function(BuildContext)? tone}) {
    Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => OrderListScreen(
        title: title,
        orders: orders,
        user: widget.user,
        tone: tone,
      ),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final period = _period;
    final bottom = MediaQuery.paddingOf(context).bottom;

    return Scaffold(
      appBar: AppBar(
        toolbarHeight: 64,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('Asosiy', style: theme.textTheme.headlineSmall),
            if (widget.user.businessName.isNotEmpty)
              Text(
                widget.user.businessName,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodySmall,
              ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: t('Qidiruv'),
            icon: const Icon(Icons.search_rounded),
            onPressed: () => Navigator.of(context).push(MaterialPageRoute(
              builder: (_) => OrderSearchScreen(
                sections: widget.sections,
                user: widget.user,
              ),
            )),
          ),
          const WarningAction(),
          const NotificationAction(),
          AppMenuAction(user: widget.user),
          const SizedBox(width: 4),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: () async => _load(),
        child: ListView(
          padding: EdgeInsets.fromLTRB(Gap.page, 4, Gap.page, 28 + bottom),
          children: [
            RangeBar(value: _range, onChanged: _setRange, now: _now),
            const SizedBox(height: 12),
            _KassaCard(user: widget.user),
            const SizedBox(height: 18),
            if (_ordersError != null)
              _ErrorNote(onRetry: _load)
            else if (period == null)
              const _Loading()
            else ...[
              _SalesCard(
                period: period,
                names: {...itemNames(period.brought), ..._productNames},
                onCreated: () => _openList(
                    'Buyurtma olindi · ${_range.label(now: _now)}',
                    period.created),
                onBrought: () => _openList(
                  'Olib kelindi · ${_range.label(now: _now)}',
                  period.brought,
                  tone: OrderRowTone.success,
                ),
              ),
              const SizedBox(height: 18),
              _WorkCard(
                team: _team,
                teamError: _teamError,
                names: _productNames,
                sections: widget.sections,
                showCurrent: _isToday || _range.contains(_now),
                delivered: period.delivered,
                onOpen: _openList,
              ),
              const SizedBox(height: 18),
              _StaffCard(
                title: 'Yuvuvchilar',
                icon: Icons.local_laundry_service_rounded,
                tone: StageTone.washing,
                team: _team,
                pick: (w) => w.washN > 0 || w.rewashN > 0,
                amounts: (w) => w.wash.label(separator: _unitSeparator),
                pay: (w) => w.washNet,
                note: (w) => w.rewashN > 0
                    ? 'Qayta yuvishga qaytdi: ${w.rewashN} ta'
                    : null,
                empty: 'Bu davrda yuvilgan xizmat yo\'q',
              ),
              const SizedBox(height: 18),
              _StaffCard(
                title: 'Qadoqlovchilar',
                icon: Icons.inventory_2_rounded,
                tone: StageTone.packaging,
                team: _team,
                pick: (w) => w.packN > 0,
                amounts: (w) => w.pack.label(separator: _unitSeparator),
                pay: (w) => w.packPay,
                empty: 'Bu davrda qadoqlangan xizmat yo\'q',
              ),
              const SizedBox(height: 18),
              _CouriersSection(
                user: widget.user,
                period: period,
                team: _team,
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _Period {
  const _Period({
    required this.created,
    required this.brought,
    required this.delivered,
  });

  final List<Order> created;
  final List<Order> brought;
  final List<Order> delivered;
}

double _sumOf(Iterable<Order> orders) =>
    orders.fold(0.0, (a, o) => a + o.totalPrice);

// ---------------------------------------------------------------------------
// Kassa

class _KassaCard extends StatelessWidget {
  const _KassaCard({required this.user});

  final AppUser user;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ValueListenableBuilder<bool>(
      valueListenable: CashCenter.instance.ready,
      builder: (context, ready, _) => ValueListenableBuilder<CashBalance>(
        valueListenable: CashCenter.instance.balance,
        builder: (context, b, _) {
          final inHands = b.inHands;
          return AppCard(
            padding: const EdgeInsets.fromLTRB(16, 14, 12, 14),
            onTap: () => Navigator.of(context).push(MaterialPageRoute(
              builder: (_) => KassaScreen(user: user),
            )),
            child: Row(
              children: [
                const IconTile(
                  icon: Icons.account_balance_wallet_rounded,
                  tone: StageTone.success,
                  size: 48,
                  radius: 14,
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Kassa', style: theme.textTheme.bodyMedium),
                      FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.centerLeft,
                        child: Text(
                          ready ? formatSom(b.kassa.total) : 'Tez orada',
                          style: theme.textTheme.headlineSmall?.copyWith(
                            fontWeight: FontWeight.w800,
                            fontFeatures: AppFonts.tabular,
                          ),
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        !ready
                            ? 'Baza qoidalari yangilangach ishlaydi'
                            : 'Naqd\u00a0${formatMoney(b.kassa.naqd)} · '
                                'Karta\u00a0${formatMoney(b.kassa.karta)}',
                        maxLines: 2,
                        style: theme.textTheme.bodySmall
                            ?.copyWith(fontFeatures: AppFonts.tabular),
                      ),
                      if (ready && inHands.total.abs() >= 1)
                        Padding(
                          padding: const EdgeInsets.only(top: 4),
                          child: Text(
                            'Qo\'llarda: ${formatSom(inHands.total)}',
                            style: theme.textTheme.bodySmall?.copyWith(
                              color: StageTone.warning.ink(context),
                              fontWeight: FontWeight.w700,
                              fontFeatures: AppFonts.tabular,
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
                Icon(Icons.chevron_right_rounded,
                    color: context.colorTextTertiary),
              ],
            ),
          );
        },
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Savdo jarayoni

class _SalesCard extends StatelessWidget {
  const _SalesCard({
    required this.period,
    required this.names,
    required this.onCreated,
    required this.onBrought,
  });

  final _Period period;
  final Map<String, String> names;
  final VoidCallback onCreated;
  final VoidCallback onBrought;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tallies = tallyItems(period.brought);
    final rows = serviceRows(tallies, names: names);
    final total = talliesSum(tallies);
    return _Block(
      title: 'Savdo jarayoni',
      icon: Icons.storefront_rounded,
      tone: StageTone.brand,
      children: [
        IntrinsicHeight(
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Expanded(
                child: _StatTile(
                  label: 'Buyurtma olindi',
                  value: '${period.created.length}',
                  tone: StageTone.info,
                  icon: Icons.add_task_rounded,
                  onTap: onCreated,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _StatTile(
                  label: 'Olib kelindi',
                  value: '${period.brought.length}',
                  tone: StageTone.success,
                  icon: Icons.move_to_inbox_rounded,
                  onTap: onBrought,
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        Text(
          'Olib kelingan xizmatlar',
          style: theme.textTheme.labelLarge
              ?.copyWith(color: context.colorTextSecondary),
        ),
        const SizedBox(height: 4),
        ServiceLines(rows: rows, empty: 'Bu davrda olib kelingan xizmat yo\'q'),
        const Divider(height: 22),
        _TotalRow(label: 'Jami hisoblangan', value: total),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Ish jarayoni

class _WorkCard extends StatelessWidget {
  const _WorkCard({
    required this.team,
    required this.teamError,
    required this.names,
    required this.sections,
    required this.showCurrent,
    required this.delivered,
    required this.onOpen,
  });

  final Map<String, WorkTally>? team;
  final Object? teamError;
  final Map<String, String> names;
  final OrderSections sections;
  final bool showCurrent;
  final List<Order> delivered;
  final void Function(String title, List<Order> orders,
      {OrderRowTone Function(BuildContext)? tone}) onOpen;

  @override
  Widget build(BuildContext context) {
    final t = team;
    final all = WorkTally();
    for (final w in (t ?? const <String, WorkTally>{}).values) {
      all.addAll(w);
    }
    final queued = washQueued(sections.wash);
    final washing = washInProgress(sections.wash);
    final almost = sections.almostReady;
    final ready = sections.readyForDelivery;

    return _Block(
      title: 'Ish jarayoni',
      icon: Icons.precision_manufacturing_rounded,
      tone: StageTone.washing,
      children: [
        if (showCurrent) ...[
          _CountRow(
            label: 'Navbatda',
            count: queued.length,
            tone: StageTone.queued,
            trailing: washing.isEmpty ? null : 'yuvilmoqda: ${washing.length}',
            onTap: () => onOpen('Navbatda', queued),
          ),
          const SizedBox(height: 10),
        ],
        if (teamError != null)
          const _InlineNote(
            'Ish hisobi hozircha o\'qilmadi — tizim yangilangach ko\'rinadi.',
          )
        else if (t == null)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 10),
            child: LinearProgressIndicator(minHeight: 2),
          )
        else ...[
          _ProductBlock(
            title: 'Yuvildi',
            tone: StageTone.washing,
            count: all.washN,
            tallies: all.washBy,
            fallback: all.wash.label(separator: _unitSeparator),
            names: names,
          ),
          _ProductBlock(
            title: 'Qayta yuvildi',
            tone: StageTone.rewash,
            count: all.rewashN,
            tallies: all.rewashBy,
            fallback: '',
            names: names,
          ),
          _ProductBlock(
            title: 'Qadoqlandi',
            tone: StageTone.packaging,
            count: all.packN,
            tallies: all.packBy,
            fallback: all.pack.label(separator: _unitSeparator),
            names: names,
          ),
        ],
        const Divider(height: 22),
        if (showCurrent) ...[
          _MoneyRow(
            label: 'Deyarli tayyor',
            count: almost.length,
            sum: _sumOf(almost),
            tone: StageTone.almost,
            onTap: () => onOpen('Deyarli tayyor', almost),
          ),
          _MoneyRow(
            label: 'To\'liq tayyor',
            count: ready.length,
            sum: _sumOf(ready),
            tone: StageTone.ready,
            onTap: () => onOpen('To\'liq tayyor', ready),
          ),
          if (sections.warehouse.isNotEmpty)
            _MoneyRow(
              label: 'Omborda',
              count: sections.warehouse.length,
              sum: _sumOf(sections.warehouse),
              tone: StageTone.warehouse,
              onTap: () => onOpen('Omborda', sections.warehouse),
            ),
        ],
        _MoneyRow(
          label: 'Yetgazildi',
          count: delivered.length,
          sum: _sumOf(delivered),
          tone: StageTone.delivered,
          onTap: () => onOpen('Yetgazildi', delivered),
        ),
      ],
    );
  }
}

class _ProductBlock extends StatelessWidget {
  const _ProductBlock({
    required this.title,
    required this.tone,
    required this.count,
    required this.tallies,
    required this.fallback,
    required this.names,
  });

  final String title;
  final StageTone tone;
  final int count;
  final ProductTallies tallies;

  /// Xizmatlar bo'yicha yozuv bo'lmasa (eski yozuvlar) — umumiy hajm.
  final String fallback;
  final Map<String, String> names;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final rows = serviceRows(tallies, names: names);
    return Padding(
      padding: const EdgeInsets.only(bottom: 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Container(
                width: 8,
                height: 8,
                decoration:
                    BoxDecoration(color: tone.fill, shape: BoxShape.circle),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  title,
                  style: theme.textTheme.titleSmall
                      ?.copyWith(fontWeight: FontWeight.w700),
                ),
              ),
              Text(
                '$count ta',
                style: theme.textTheme.titleSmall?.copyWith(
                  color: count == 0
                      ? context.colorTextTertiary
                      : tone.ink(context),
                  fontFeatures: AppFonts.tabular,
                ),
              ),
            ],
          ),
          Padding(
            padding: const EdgeInsets.only(left: 16, top: 2),
            child: rows.isEmpty && fallback.isNotEmpty
                ? Text(fallback, style: theme.textTheme.bodyMedium)
                : ServiceLines(rows: rows, dense: true, empty: '—'),
          ),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Yuvuvchilar / Qadoqlovchilar

class _StaffCard extends StatelessWidget {
  const _StaffCard({
    required this.title,
    required this.icon,
    required this.tone,
    required this.team,
    required this.pick,
    required this.amounts,
    required this.pay,
    required this.empty,
    this.note,
  });

  final String title;
  final IconData icon;
  final StageTone tone;
  final Map<String, WorkTally>? team;
  final bool Function(WorkTally) pick;
  final String Function(WorkTally) amounts;
  final double Function(WorkTally) pay;
  final String? Function(WorkTally)? note;
  final String empty;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final entries = [
      for (final e in (team ?? const <String, WorkTally>{}).entries)
        if (pick(e.value)) e,
    ]..sort((a, b) => pay(b.value).compareTo(pay(a.value)));
    final dir = StaffDirectory.instance;
    final total = entries.fold<double>(0, (a, e) => a + pay(e.value));

    return _Block(
      title: title,
      icon: icon,
      tone: tone,
      trailing: entries.isEmpty
          ? null
          : Text(
              formatSom(total),
              style: theme.textTheme.bodySmall?.copyWith(
                color: StageTone.success.ink(context),
                fontWeight: FontWeight.w700,
                fontFeatures: AppFonts.tabular,
              ),
            ),
      children: [
        if (team == null)
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 10),
            child: LinearProgressIndicator(minHeight: 2),
          )
        else if (entries.isEmpty)
          _InlineNote(empty)
        else
          for (var i = 0; i < entries.length; i++) ...[
            if (i > 0) Divider(height: 18, color: context.colorBorder),
            _StaffRow(
              index: i + 1,
              name: dir.byId(entries[i].key)?.fullName ??
                  (entries[i].value.name.isEmpty
                      ? 'Xodim'
                      : entries[i].value.name),
              amounts: amounts(entries[i].value),
              pay: pay(entries[i].value),
              note: note?.call(entries[i].value),
              tone: tone,
            ),
          ],
      ],
    );
  }
}

class _StaffRow extends StatelessWidget {
  const _StaffRow({
    required this.index,
    required this.name,
    required this.amounts,
    required this.pay,
    required this.tone,
    this.note,
  });

  final int index;
  final String name;
  final String amounts;
  final double pay;
  final String? note;
  final StageTone tone;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Container(
          width: 28,
          height: 28,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: tone.soft(context),
            borderRadius: BorderRadius.circular(8),
          ),
          child: Text(
            '$index',
            style: theme.textTheme.labelLarge?.copyWith(
              color: tone.ink(context),
              fontWeight: FontWeight.w800,
            ),
          ),
        ),
        const SizedBox(width: 12),
        // Ism va ishbayi bir qatorda; hajmlar ostida TO'LIQ kenglikda —
        // tor ekranda ham ustun bo'lib siqilib qolmaydi.
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Text(
                      name,
                      maxLines: 2,
                      style: theme.textTheme.titleSmall
                          ?.copyWith(fontWeight: FontWeight.w700),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text('Ishbayi', style: theme.textTheme.labelSmall),
                      Text(
                        formatSom(pay),
                        style: theme.textTheme.bodyMedium?.copyWith(
                          color: StageTone.success.ink(context),
                          fontWeight: FontWeight.w700,
                          fontFeatures: AppFonts.tabular,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
              if (amounts.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Text(
                    amounts,
                    style: theme.textTheme.bodyMedium
                        ?.copyWith(fontFeatures: AppFonts.tabular),
                  ),
                ),
              if (note != null)
                Text(
                  note!,
                  style: theme.textTheme.bodySmall
                      ?.copyWith(color: StageTone.danger.ink(context)),
                ),
            ],
          ),
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Dastavchiklar

class _CouriersSection extends StatelessWidget {
  const _CouriersSection({
    required this.user,
    required this.period,
    required this.team,
  });

  final AppUser user;
  final _Period period;
  final Map<String, WorkTally>? team;

  @override
  Widget build(BuildContext context) {
    return ValueListenableBuilder<List<Employee>>(
      valueListenable: StaffDirectory.instance,
      builder: (context, _, __) => ValueListenableBuilder<CashBalance>(
        valueListenable: CashCenter.instance.balance,
        builder: (context, balance, _) {
          final dir = StaffDirectory.instance;
          final ids = <String>{
            for (final e in dir.couriers) e.id,
            for (final h in balance.hands.values)
              if (h.hasMoney) h.employeeId,
            for (final o in period.delivered)
              if ((o.delivered?.employeeId ?? '').isNotEmpty)
                o.delivered!.employeeId,
            for (final o in period.brought)
              if ((o.pickedUp?.employeeId ?? '').isNotEmpty)
                o.pickedUp!.employeeId,
          };
          final rows = <_CourierData>[];
          for (final id in ids) {
            final hand = balance.handOf(id);
            final delivered =
                period.delivered.where((o) => o.delivered?.employeeId == id);
            final brought =
                period.brought.where((o) => o.pickedUp?.employeeId == id);
            final isMe = id == user.id;
            final name = isMe
                ? 'Siz (boshqaruvchi)'
                : dir.byId(id)?.fullName ??
                    (hand.name.isNotEmpty
                        ? hand.name
                        : team?[id]?.name ?? 'Xodim');
            final data = _CourierData(
              id: id,
              name: name,
              shortName: isMe ? 'sizda' : '${_firstName(name)}da',
              hand: hand,
              delivered: delivered.length,
              deliveredSum: _sumOf(delivered),
              brought: brought.length,
            );
            // Faoliyati ham, puli ham yo'q dastavchik — ro'yxatni to'ldirmaydi.
            if (data.delivered == 0 && data.brought == 0 && !hand.hasMoney) {
              continue;
            }
            rows.add(data);
          }
          rows.sort((a, b) {
            final m = b.hand.total.compareTo(a.hand.total);
            return m != 0 ? m : b.delivered.compareTo(a.delivered);
          });

          return _Block(
            title: 'Dastavchiklar',
            icon: Icons.moped_rounded,
            tone: StageTone.pickup,
            children: [
              if (rows.isEmpty)
                const _InlineNote(
                    'Bu davrda yetkazish yo\'q va hech kimning qo\'lida pul yo\'q')
              else
                for (var i = 0; i < rows.length; i++) ...[
                  if (i > 0) Divider(height: 26, color: context.colorBorder),
                  _CourierTile(data: rows[i], user: user),
                ],
            ],
          );
        },
      ),
    );
  }

  static String _firstName(String full) {
    final parts = full.trim().split(RegExp(r'\s+'));
    return parts.isEmpty || parts.first.isEmpty ? 'Xodim' : parts.first;
  }
}

class _CourierData {
  const _CourierData({
    required this.id,
    required this.name,
    required this.shortName,
    required this.hand,
    required this.delivered,
    required this.deliveredSum,
    required this.brought,
  });

  final String id;
  final String name;

  /// "Sardorda" / "sizda".
  final String shortName;
  final HandBalance hand;
  final int delivered;
  final double deliveredSum;
  final int brought;
}

class _CourierTile extends StatelessWidget {
  const _CourierTile({required this.data, required this.user});

  final _CourierData data;
  final AppUser user;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final money = data.hand.money;
    final total = money.total;
    final positive = total >= 1;

    Widget money2(String label, double v, IconData icon) => Expanded(
          child: Container(
            padding: const EdgeInsets.fromLTRB(10, 8, 10, 8),
            decoration: BoxDecoration(
              color: context.colorSurfaceMuted,
              borderRadius: BorderRadius.circular(Radii.sm),
            ),
            child: Row(
              children: [
                Icon(icon, size: 18, color: context.colorTextSecondary),
                const SizedBox(width: 8),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(label, style: theme.textTheme.labelSmall),
                      FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.centerLeft,
                        child: Text(
                          formatSom(v),
                          style: theme.textTheme.titleSmall?.copyWith(
                            fontFeatures: AppFonts.tabular,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                data.name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.titleMedium
                    ?.copyWith(fontWeight: FontWeight.w700),
              ),
            ),
            TonePill(
              label: 'Yetgazdi ${data.delivered}',
              tone: StageTone.delivered,
              dense: true,
            ),
            if (data.brought > 0) ...[
              const SizedBox(width: 6),
              TonePill(
                label: 'Olib keldi ${data.brought}',
                tone: StageTone.pickup,
                dense: true,
              ),
            ],
          ],
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            money2('Qo\'lidagi naqd', money.naqd, Icons.payments_outlined),
            const SizedBox(width: 8),
            money2('Kartada', money.karta, Icons.credit_card_rounded),
          ],
        ),
        const SizedBox(height: 10),
        Text.rich(
          TextSpan(
            style: theme.textTheme.bodyLarge,
            children: [
              const TextSpan(text: 'Jami: '),
              TextSpan(
                text: formatSom(total),
                style: TextStyle(
                  fontWeight: FontWeight.w800,
                  color: positive ? StageTone.success.ink(context) : null,
                  fontFeatures: AppFonts.tabular,
                ),
              ),
              TextSpan(text: ' ${data.shortName}'),
            ],
          ),
        ),
        // "Ishxonam qoidalari": qo'ldagi pul chegarasi.
        if (PolicyCenter.instance.value.overHandLimit(total)) ...[
          const SizedBox(height: 8),
          HandLimitNote(limit: PolicyCenter.instance.value.handLimit),
        ],
        if (positive) ...[
          const SizedBox(height: 10),
          FilledButton.icon(
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(50),
              backgroundColor: StageTone.success.fill,
            ),
            onPressed: () => confirmAcceptCash(
              context,
              hand: data.hand,
              user: user,
              displayName: data.name,
            ),
            icon: const Icon(Icons.download_done_rounded),
            label: FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(acceptButtonLabel(total)),
            ),
          ),
        ],
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Umumiy bo'laklar

/// Hajmlar orasidagi ajratgich. Oldidagi bo'shliq bo'linmaydigan —
/// qator o'ralganda "|" yangi qator BOSHIGA tushmaydi, oxirida qoladi.
const _unitSeparator = '\u00a0\u00a0|  ';

class _Block extends StatelessWidget {
  const _Block({
    required this.title,
    required this.icon,
    required this.tone,
    required this.children,
    this.trailing,
  });

  final String title;
  final IconData icon;
  final StageTone tone;
  final List<Widget> children;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return AppCard(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 16),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              IconTile(icon: icon, tone: tone, size: 34, radius: 10),
              const SizedBox(width: 10),
              Expanded(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(
                    title,
                    maxLines: 1,
                    style: theme.textTheme.titleLarge,
                  ),
                ),
              ),
              if (trailing != null) ...[
                const SizedBox(width: 8),
                trailing!,
              ],
            ],
          ),
          const SizedBox(height: 14),
          ...children,
        ],
      ),
    );
  }
}

class _StatTile extends StatelessWidget {
  const _StatTile({
    required this.label,
    required this.value,
    required this.tone,
    required this.icon,
    this.onTap,
  });

  final String label;
  final String value;
  final StageTone tone;
  final IconData icon;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Material(
      color: tone.soft(context),
      borderRadius: BorderRadius.circular(Radii.md),
      child: InkWell(
        borderRadius: BorderRadius.circular(Radii.md),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 8, 10),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Padding(
                    padding: const EdgeInsets.only(top: 1),
                    child: Icon(icon, size: 16, color: tone.ink(context)),
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      label,
                      maxLines: 2,
                      style: theme.textTheme.labelMedium?.copyWith(
                        color: tone.ink(context),
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ],
              ),
              const Spacer(),
              const SizedBox(height: 4),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      value,
                      style: theme.textTheme.headlineMedium?.copyWith(
                        color: tone.ink(context),
                        fontWeight: FontWeight.w800,
                        fontFeatures: AppFonts.tabular,
                      ),
                    ),
                  ),
                  if (onTap != null)
                    Icon(Icons.chevron_right_rounded, color: tone.ink(context)),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _CountRow extends StatelessWidget {
  const _CountRow({
    required this.label,
    required this.count,
    required this.tone,
    this.trailing,
    this.onTap,
  });

  final String label;
  final int count;
  final StageTone tone;
  final String? trailing;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Material(
      color: tone.soft(context),
      borderRadius: BorderRadius.circular(Radii.md),
      child: InkWell(
        borderRadius: BorderRadius.circular(Radii.md),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 10, 8, 10),
          child: Row(
            children: [
              Text(
                label,
                style: theme.textTheme.titleSmall?.copyWith(
                  color: tone.ink(context),
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(width: 10),
              Text(
                '$count',
                style: theme.textTheme.titleLarge?.copyWith(
                  color: tone.ink(context),
                  fontWeight: FontWeight.w800,
                  fontFeatures: AppFonts.tabular,
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: trailing == null
                    ? const SizedBox.shrink()
                    : Text(
                        trailing!,
                        maxLines: 2,
                        textAlign: TextAlign.right,
                        style: theme.textTheme.bodySmall
                            ?.copyWith(color: tone.ink(context)),
                      ),
              ),
              if (onTap != null)
                Icon(Icons.chevron_right_rounded, color: tone.ink(context)),
            ],
          ),
        ),
      ),
    );
  }
}

class _MoneyRow extends StatelessWidget {
  const _MoneyRow({
    required this.label,
    required this.count,
    required this.sum,
    required this.tone,
    this.onTap,
  });

  final String label;
  final int count;
  final double sum;
  final StageTone tone;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final countText = Text(
      '$count ta',
      style: theme.textTheme.bodyLarge?.copyWith(
        fontWeight: FontWeight.w700,
        fontFeatures: AppFonts.tabular,
      ),
    );
    final sumText = Text(
      formatSom(sum),
      textAlign: TextAlign.right,
      style: theme.textTheme.bodySmall?.copyWith(
        color: StageTone.success.ink(context),
        fontWeight: FontWeight.w700,
        fontFeatures: AppFonts.tabular,
      ),
    );
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(Radii.sm),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        // Tor ekran yoki katta shriftda soni va summa ustma-ust turadi —
        // aks holda yorliq ("Yetgazildi") so'z o'rtasidan bo'linib ketardi.
        child: LayoutBuilder(builder: (context, c) {
          final scale = MediaQuery.textScalerOf(context).scale(1);
          final stacked = c.maxWidth / scale < 290;
          return Row(
            children: [
              Container(
                width: 10,
                height: 10,
                decoration:
                    BoxDecoration(color: tone.fill, shape: BoxShape.circle),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  label,
                  maxLines: 2,
                  style: theme.textTheme.bodyLarge
                      ?.copyWith(fontWeight: FontWeight.w600),
                ),
              ),
              const SizedBox(width: 8),
              if (stacked)
                Column(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [countText, sumText],
                )
              else ...[
                countText,
                const SizedBox(width: 12),
                ConstrainedBox(
                  constraints: const BoxConstraints(minWidth: 96),
                  child: sumText,
                ),
              ],
              if (onTap != null)
                Icon(Icons.chevron_right_rounded,
                    size: 20, color: context.colorTextTertiary),
            ],
          );
        }),
      ),
    );
  }
}

class _TotalRow extends StatelessWidget {
  const _TotalRow({required this.label, required this.value});

  final String label;
  final double value;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Row(
      children: [
        Expanded(
          child: Text(
            label,
            style: theme.textTheme.titleSmall
                ?.copyWith(fontWeight: FontWeight.w700),
          ),
        ),
        Text(
          formatSom(value),
          style: theme.textTheme.titleMedium?.copyWith(
            color: StageTone.success.ink(context),
            fontWeight: FontWeight.w800,
            fontFeatures: AppFonts.tabular,
          ),
        ),
      ],
    );
  }
}

class _InlineNote extends StatelessWidget {
  const _InlineNote(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Text(
          text,
          style: Theme.of(context)
              .textTheme
              .bodyMedium
              ?.copyWith(color: context.colorTextTertiary),
        ),
      );
}

class _Loading extends StatelessWidget {
  const _Loading();

  @override
  Widget build(BuildContext context) => const Padding(
        padding: EdgeInsets.symmetric(vertical: 48),
        child: Center(child: CircularProgressIndicator()),
      );
}

class _ErrorNote extends StatelessWidget {
  const _ErrorNote({required this.onRetry});

  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) => AppCard(
        child: Column(
          children: [
            Text(
              'Ma\'lumot yuklanmadi. Internetni tekshirib, qayta urinib '
              'ko\'ring.',
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodyLarge,
            ),
            const SizedBox(height: 10),
            OutlinedButton.icon(
              onPressed: onRetry,
              icon: const Icon(Icons.refresh_rounded),
              label: const Text('Qayta urinish'),
            ),
          ],
        ),
      );
}
