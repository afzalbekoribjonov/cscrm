import 'dart:async';

import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/app_user.dart';
import '../../models/cash.dart';
import '../../models/order.dart';
import '../../models/payroll.dart';
import '../../models/product.dart';
import '../../models/staff_permission.dart';
import '../../models/work_section.dart';
import '../../services/cash_center.dart';
import '../../services/ledger_reader.dart';
import '../../services/order_service.dart';
import '../../services/payroll_center.dart';
import '../../services/payroll_service.dart';
import '../../services/policy_service.dart';
import '../../services/product_service.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../ui/range_picker.dart';
import '../../ui/sheets.dart';
import '../../ui/surfaces.dart';
import '../../utils/money.dart';
import '../../utils/my_work_stats.dart';
import '../../utils/service_tally.dart';
import '../../utils/uz_dates.dart';
import '../../widgets/hand_limit_note.dart';
import '../../widgets/notification_action.dart';
import '../../widgets/service_lines.dart';
import '../../widgets/warning_action.dart';
import '../expenses/expense_form.dart';
import '../home/app_menu.dart';
import 'my_work_list_screen.dart';

/// "Faoliyatim" uchun ma'lumot manbalari (sinovda — namunaviy).
abstract interface class MyWorkSources {
  Stream<WorkTally> work(String employeeId, DateRange range);
  Stream<StaffPay?> staff(String employeeId);
  Stream<PayrollSelf> self(String employeeId, String month);
  Stream<List<Product>> products();

  /// Ro'yxatlar uchun buyurtmalar: FAOL + davr boshidan beri topshirilgan
  /// (qarang: [OrderService.streamMyWork]).
  Stream<List<Order>> orders(DateRange range);
}

class FirebaseMyWorkSources implements MyWorkSources {
  FirebaseMyWorkSources();

  late final _ledger = LedgerReader();
  late final _payroll = PayrollService();
  late final _orders = OrderService();

  @override
  Stream<WorkTally> work(String employeeId, DateRange range) =>
      _ledger.streamMine(employeeId, range);

  @override
  Stream<StaffPay?> staff(String employeeId) =>
      _payroll.streamMyStaff(employeeId);

  @override
  Stream<PayrollSelf> self(String employeeId, String month) =>
      _payroll.streamMySelf(employeeId, month);

  @override
  Stream<List<Product>> products() => ProductService().streamProducts();

  @override
  Stream<List<Order>> orders(DateRange range) =>
      _orders.streamMyWork(range.from, range.to);
}

/// "Faoliyatim" — har bir xodimning birinchi (asosiy) sahifasi.
///
/// Tepada — kun nomi, sana va soat; kalendar (odatda "Bugun"). Pastda —
/// xodimning HAR BIR KASBI bo'yicha alohida karta: bosiladigan
/// ko'rsatkichlar ("Olib keldim", "Yetgazdim", "Yuvdim"...) va "Jami
/// ishbayi". Ko'rsatkich bosilsa — tanlangan davrdagi buyurtmalar va har
/// biridan qancha ulush tushgani ([MyWorkListScreen]). Bir necha kasbda
/// ishlovchida har kasb alohida, shu davrda ishi borlari birinchi.
///
/// Summalar — ish hisobidan (`work_days`, maosh shundan hisoblanadi);
/// soni va ro'yxatlar — buyurtmalarning o'zidagi kvitansiyalardan
/// ([buildWorkLists]).
class MyWorkScreen extends StatefulWidget {
  const MyWorkScreen({
    super.key,
    required this.user,
    this.sources,
    this.now,
  });

  final AppUser user;
  final MyWorkSources? sources;
  final DateTime? now;

  @override
  State<MyWorkScreen> createState() => _MyWorkScreenState();
}

class _MyWorkScreenState extends State<MyWorkScreen> {
  late final MyWorkSources _src = widget.sources ?? FirebaseMyWorkSources();
  late DateRange _range = DateRange.today(now: widget.now);

  StreamSubscription<WorkTally>? _workSub;
  StreamSubscription<WorkTally>? _monthSub;
  StreamSubscription<StaffPay?>? _staffSub;
  StreamSubscription<PayrollSelf>? _selfSub;
  StreamSubscription<List<Product>>? _productsSub;
  StreamSubscription<List<Order>>? _ordersSub;

  WorkTally? _work;
  WorkTally? _month;
  StaffPay? _staff;
  var _staffLoaded = false;
  PayrollSelf? _self;
  Object? _error;
  Map<String, String> _names = const {};

  List<Order>? _orders;
  Object? _ordersError;

  /// Ro'yxatlar — ochiq ro'yxat ekrani ham shundan jonli yangilanadi.
  final _lists = ValueNotifier<WorkLists?>(null);

  String get _me => widget.user.id;
  DateTime get _now => widget.now ?? DateTime.now();

  void _onPolicies() {
    if (mounted) setState(() {});
  }

  @override
  void initState() {
    super.initState();
    // "Ishbayini xodimga ko'rsatish" o'zgarsa ekran darhol yangilanadi.
    PolicyCenter.instance.addListener(_onPolicies);
    // Foizlar o'zgarsa — eski (kvitansiyasiz) yozuvlarning taxmini ham.
    PayrollCenter.instance.addListener(_rebuildLists);
    _staffSub = _src.staff(_me).listen(
          (s) => setState(() {
            _staff = s;
            _staffLoaded = true;
          }),
          onError: (Object _) => setState(() => _staffLoaded = true),
        );
    _productsSub = _src.products().listen(
          (list) =>
              setState(() => _names = {for (final p in list) p.id: p.name}),
          onError: (Object _) {},
        );
    final month = DateTime(_now.year, _now.month);
    if (isPayrollMonth(month)) {
      _monthSub = _src.work(_me, DateRange.month(month, now: _now)).listen(
            (w) => setState(() => _month = w),
            onError: (Object _) {},
          );
      _selfSub = _src.self(_me, monthKey(month)).listen(
            (s) => setState(() => _self = s),
            onError: (Object _) {},
          );
    }
    _load();
  }

  @override
  void dispose() {
    PolicyCenter.instance.removeListener(_onPolicies);
    PayrollCenter.instance.removeListener(_rebuildLists);
    _workSub?.cancel();
    _monthSub?.cancel();
    _staffSub?.cancel();
    _selfSub?.cancel();
    _productsSub?.cancel();
    _ordersSub?.cancel();
    _lists.dispose();
    super.dispose();
  }

  void _load() {
    _workSub?.cancel();
    _ordersSub?.cancel();
    setState(() {
      _work = null;
      _error = null;
      _orders = null;
      _ordersError = null;
    });
    _lists.value = null;
    _workSub = _src.work(_me, _range).listen(
          (w) => setState(() {
            _work = w;
            _error = null;
          }),
          onError: (Object e) => setState(() => _error = e),
        );
    _ordersSub = _src.orders(_range).listen(
      (list) {
        _orders = list;
        _ordersError = null;
        _rebuildLists();
      },
      onError: (Object e) => setState(() => _ordersError = e),
    );
  }

  void _rebuildLists() {
    final orders = _orders;
    if (orders == null || !mounted) return;
    _lists.value = buildWorkLists(
      orders,
      me: _me,
      from: _range.from,
      to: _range.to,
      rates: PayrollCenter.instance.value,
    );
    setState(() {});
  }

  Set<PieceKind> get _kinds {
    final s = _staff;
    if (s != null) return s.activePieces;
    // Maosh turi hali belgilanmagan — vakolatlar bo'yicha taxminiy.
    final a = widget.user.access;
    return {
      if (a.has(WorkSection.yuvish)) PieceKind.wash,
      if (a.has(WorkSection.qadoqlash)) PieceKind.pack,
      if (a.has(WorkSection.yetgazma) || a.has(WorkSection.ombor))
        PieceKind.courier,
      if (a.has(WorkSection.yangi)) PieceKind.dispatch,
    };
  }

  /// Shu ish uchun ulush ko'rsatiladimi: qoida yoqilgan va maosh turi
  /// shu ishni o'z ichiga oladi.
  bool _paid(PieceKind kind, {required bool showPay}) =>
      showPay && _kinds.contains(kind);

  void _openList(WorkListKind kind, {required bool showShares}) {
    Navigator.of(context).push(MaterialPageRoute<void>(
      builder: (_) => MyWorkListScreen(
        kind: kind,
        lists: _lists,
        range: _range,
        user: widget.user,
        showShares: showShares,
        now: widget.now,
      ),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final showPay = PolicyCenter.instance.value.showPiecePay;
    final theme = Theme.of(context);
    final access = widget.user.access;
    final work = _work;
    final lists = _lists.value;
    final bottom = MediaQuery.paddingOf(context).bottom;
    // Ish hisobi va ro'yxatlar BIRGA ko'rsatiladi — sonlar sakramasin.
    // Ro'yxat o'qilmasa (aloqa) — faqat ish hisobi bilan.
    final loading = (work == null && _error == null) ||
        (lists == null && _ordersError == null);

    return Scaffold(
      appBar: AppBar(
        toolbarHeight: 64,
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text('Faoliyatim', style: theme.textTheme.headlineSmall),
            if (widget.user.name.isNotEmpty)
              Text(
                widget.user.name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodySmall,
              ),
          ],
        ),
        actions: [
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
            _ClockHeader(now: widget.now),
            const SizedBox(height: 12),
            RangeBar(
              value: _range,
              now: widget.now,
              onChanged: (r) {
                if (r == _range) return;
                _range = r;
                _load();
              },
            ),
            const SizedBox(height: 16),
            if (access.has(WorkSection.yetgazma)) ...[
              _MyHandCard(user: widget.user),
              const SizedBox(height: 14),
            ],
            if (loading)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 40),
                child: Center(child: CircularProgressIndicator()),
              )
            else if (work == null && lists == null)
              const AppCard(
                child: Text(
                  'Ish hisobi hozircha o\'qilmadi. Internetni tekshiring '
                  'yoki birozdan keyin qayta oching.',
                ),
              )
            else ...[
              if (work == null)
                const Padding(
                  padding: EdgeInsets.only(bottom: 14),
                  child: _Notice(
                    'Ish hisobi o\'qilmadi — summalar keyinroq ko\'rinadi.',
                  ),
                ),
              if (lists == null)
                const Padding(
                  padding: EdgeInsets.only(bottom: 14),
                  child: _Notice(
                    'Buyurtmalar ro\'yxati o\'qilmadi — faqat jami sonlar '
                    'ko\'rsatilmoqda.',
                  ),
                ),
              ..._roleCards(work ?? WorkTally(), lists,
                  showPay: showPay && work != null),
              // "Ishxonam qoidalari": ishbayi xodimga ko'rsatilmasa —
              // faqat bajargan ishi, summalarsiz.
              if (showPay && work != null && _showEarned) ...[
                const SizedBox(height: 4),
                _EarnedCard(
                  work: work,
                  kinds: _kinds,
                  configured: _staff != null || !_staffLoaded,
                  range: _range,
                  now: _now,
                  pending: lists == null ||
                          !_paid(PieceKind.courier, showPay: showPay)
                      ? 0
                      : WorkRowTotals.of(lists.pickedUp).pending,
                ),
              ],
            ],
            if (showPay && _month != null && _self != null) ...[
              const SizedBox(height: 14),
              _MonthCard(
                month: DateTime(_now.year, _now.month),
                work: _month!,
                self: _self!,
                staff: _staff,
                kinds: _kinds,
              ),
            ],
          ],
        ),
      ),
    );
  }

  /// Faqat qat'iy oylikdagi xodimda (ishbayisiz) davr ishbayi kartasi
  /// keraksiz — oylik "maosh" kartasida.
  bool get _showEarned => _staff == null || _kinds.isNotEmpty;

  List<Widget> _roleCards(WorkTally w, WorkLists? l, {required bool showPay}) {
    final access = widget.user.access;
    final roles = <_Role>[];

    // --- Buyurtma qabul qilish (dispetcher) ---
    if (access.has(WorkSection.yangi)) {
      final pay = _paid(PieceKind.dispatch, showPay: showPay);
      final created = l == null ? null : WorkRowTotals.of(l.created);
      final dispatched = l == null ? null : WorkRowTotals.of(l.dispatched);
      final waiting = l == null
          ? 0
          : l.created.where((r) => r.state != ShareState.credited).length;
      roles.add(_Role(
        kind: PieceKind.dispatch,
        title: 'Buyurtma qabul qilish',
        icon: Icons.support_agent_rounded,
        tone: StageTone.info,
        tiles: [
          _Tile(
            label: 'Qabul qildim',
            count: created?.count ?? w.createN,
            money: pay && w.createPay > 0 ? _plus(w.createPay) : null,
            notes: [
              if (waiting > 0)
                pay && (created?.expected ?? 0) > 0
                    ? _Note(
                        _expected(created!.expected),
                        StageTone.info,
                        Icons.hourglass_bottom_rounded,
                      )
                    : _Note(
                        '$waiting tasi topshirilishi kutilmoqda',
                        StageTone.info,
                        Icons.hourglass_bottom_rounded,
                      ),
            ],
            list: WorkListKind.created,
          ),
          _Tile(
            label: 'Topshirildi',
            count: dispatched?.count ?? w.dispatchN,
            money: pay ? _plus(w.dispatchPay) : null,
            list: WorkListKind.dispatched,
          ),
        ],
        total: pay ? w.dispatcherPay : null,
        unpaid: _unpaid(PieceKind.dispatch, showPay: showPay),
      ));
    }

    // --- Yetkazish (dastavchik): olib keldim / yetgazdim ---
    if (access.has(WorkSection.yetgazma) || access.has(WorkSection.ombor)) {
      final pay = _paid(PieceKind.courier, showPay: showPay);
      // Olib kelish ulushi umuman belgilanmagan bo'lsa — faqat soni.
      final pickupPay = pay &&
          (PayrollCenter.instance.value.pickupPct > 0 || w.pickupPay != 0);
      final picked = l == null ? null : WorkRowTotals.of(l.pickedUp);
      final delivered = l == null ? null : WorkRowTotals.of(l.delivered);
      final pickedCount = picked?.count ?? w.pickupN;
      final pending = pickupPay ? picked?.pending ?? 0 : 0;
      // Hammasining narxi hali aniqlanmagan — summa o'rnida "tez orada".
      final allPending = pending > 0 && w.pickupPay == 0;
      final expected = picked?.expected ?? 0;
      roles.add(_Role(
        kind: PieceKind.courier,
        title: 'Yetkazish',
        icon: Icons.moped_rounded,
        tone: StageTone.pickup,
        tiles: [
          if (access.has(WorkSection.yetgazma) || pickedCount > 0)
            _Tile(
              label: 'Olib keldim',
              count: pickedCount,
              money: !pickupPay
                  ? null
                  : allPending
                      ? 'tez orada'
                      : _plus(w.pickupPay),
              moneyTone: allPending ? StageTone.warning : StageTone.success,
              notes: [
                if (pending > 0 && !allPending)
                  _Note('$pending tasi tez orada', StageTone.warning,
                      Icons.schedule_rounded),
                if (pickupPay && expected > 0)
                  _Note(_expected(expected), StageTone.info,
                      Icons.hourglass_bottom_rounded),
              ],
              list: WorkListKind.pickedUp,
            ),
          _Tile(
            label: 'Yetgazdim',
            count: delivered?.count ?? w.deliverN,
            money: pay ? _plus(w.deliverPay) : null,
            list: WorkListKind.delivered,
          ),
        ],
        total: pay ? w.courierPay : null,
        totalNote: pending > 0
            ? '$pending ta buyurtmaning narxi aniqlangach ulushi qo\'shiladi'
            : null,
        unpaid: _unpaid(PieceKind.courier, showPay: showPay),
      ));
    }

    // --- Yuvish ---
    if (access.has(WorkSection.yuvish)) {
      final pay = _paid(PieceKind.wash, showPay: showPay);
      final washed = l == null ? null : WorkRowTotals.of(l.washed);
      final pending = washed?.pending ?? 0;
      roles.add(_Role(
        kind: PieceKind.wash,
        title: 'Yuvish',
        icon: Icons.local_laundry_service_rounded,
        tone: StageTone.washing,
        tiles: [
          _Tile(
            label: 'Yuvdim',
            count: washed?.count ?? w.washN,
            money: pay ? _plus(w.washPay) : null,
            notes: [
              if (pay && pending > 0)
                _Note('$pending tasi tez orada', StageTone.warning,
                    Icons.schedule_rounded),
            ],
            list: WorkListKind.washed,
          ),
          if (w.rewashN > 0 ||
              w.rewashFine > 0 ||
              (l?.rewashed.isNotEmpty ?? false))
            _Tile(
              label: 'Qayta yuvish',
              count: l?.rewashed.length ?? w.rewashN,
              money:
                  pay && w.rewashPay > 0 ? '−${formatSom(w.rewashPay)}' : null,
              moneyTone: StageTone.danger,
              notes: [
                // Jarima (qoida bo'yicha) — ishbayi yashirilsa ham ko'rinadi.
                if (w.rewashFine > 0)
                  _Note('Jarima −${formatSom(w.rewashFine)}', StageTone.danger,
                      Icons.gavel_rounded),
              ],
              list: WorkListKind.rewash,
            ),
        ],
        services: serviceRows(w.washBy, names: _names, value: piecePaySum),
        fallback: w.wash.label(separator: '  |  '),
        total: pay ? w.washNet : null,
        unpaid: _unpaid(PieceKind.wash, showPay: showPay),
      ));
    }

    // --- Qadoqlash ---
    if (access.has(WorkSection.qadoqlash)) {
      final pay = _paid(PieceKind.pack, showPay: showPay);
      roles.add(_Role(
        kind: PieceKind.pack,
        title: 'Qadoqlash',
        icon: Icons.inventory_2_rounded,
        tone: StageTone.packaging,
        tiles: [
          _Tile(
            label: 'Qadoqladim',
            count: l == null ? w.packN : WorkRowTotals.of(l.packed).count,
            money: pay ? _plus(w.packPay) : null,
            list: WorkListKind.packed,
          ),
        ],
        services: serviceRows(w.packBy, names: _names, value: piecePaySum),
        fallback: w.pack.label(separator: '  |  '),
        total: pay ? w.packPay : null,
        unpaid: _unpaid(PieceKind.pack, showPay: showPay),
      ));
    }

    if (roles.isEmpty) {
      return const [
        AppCard(
          child: Text(
            'Sizga hali birorta bo\'lim biriktirilmagan. Boshqaruvchiga '
            'murojaat qiling.',
          ),
        ),
        SizedBox(height: 14),
      ];
    }

    // Bir necha kasbda: shu davrda ishi borlari birinchi (tartib saqlanadi).
    final ordered = [
      ...roles.where((r) => r.active),
      ...roles.where((r) => !r.active),
    ];
    return [
      for (final r in ordered) ...[
        _RoleCard(
          role: r,
          showSums: showPay,
          onOpen: l == null
              ? null
              : (kind) => _openList(
                    kind,
                    showShares: _paid(r.kind, showPay: showPay),
                  ),
        ),
        const SizedBox(height: 14),
      ],
    ];
  }

  /// Ishbayi ko'rsatiladi, lekin maosh turi bu ishni o'z ichiga olmaydi.
  bool _unpaid(PieceKind kind, {required bool showPay}) =>
      showPay && _staff != null && !_kinds.contains(kind);
}

/// "≈ 3 600 so'm kutilmoqda" — tor plitkada so'z o'rtasidan bo'linmaydi:
/// "≈ 3 600" birga, "so'm" undan keyin oddiy probel bilan.
String _expected(double v) => '≈\u00a0${formatMoney(v)} so\'m kutilmoqda';

/// Manfiy summa haqiqiy minus belgisi bilan: "−20 000 so'm".
String _money(double v) => v < 0 ? '−${formatSom(-v)}' : formatSom(v);

String _plus(double v) => v < 0 ? '−${formatSom(-v)}' : '+${formatSom(v)}';

// ---------------------------------------------------------------------------

class _Note {
  const _Note(this.text, this.tone, [this.icon]);
  final String text;
  final StageTone tone;
  final IconData? icon;
}

/// Bosiladigan ko'rsatkich: nomi, soni, ulushi va izohlar.
class _Tile {
  const _Tile({
    required this.label,
    required this.count,
    required this.list,
    this.money,
    this.moneyTone = StageTone.success,
    this.notes = const [],
  });

  final String label;
  final int count;
  final WorkListKind list;

  /// "+24 000 so'm", "tez orada" yoki null (ulush ko'rsatilmaydi).
  final String? money;
  final StageTone moneyTone;
  final List<_Note> notes;
}

/// Bitta kasb kartasi ma'lumoti.
class _Role {
  _Role({
    required this.kind,
    required this.title,
    required this.icon,
    required this.tone,
    required this.tiles,
    this.services = const [],
    this.fallback = '',
    this.total,
    this.totalNote,
    this.unpaid = false,
  });

  final PieceKind kind;
  final String title;
  final IconData icon;
  final StageTone tone;
  final List<_Tile> tiles;
  final List<ServiceRow> services;
  final String fallback;

  /// "Jami ishbayi" — null bo'lsa ko'rsatilmaydi.
  final double? total;
  final String? totalNote;

  /// Maosh turi bu ishni o'z ichiga olmaydi (ishbayi hisoblanmaydi).
  final bool unpaid;

  bool get active => tiles.any((t) => t.count > 0) || (total ?? 0) != 0;
}

class _RoleCard extends StatelessWidget {
  const _RoleCard({
    required this.role,
    required this.showSums,
    required this.onOpen,
  });

  final _Role role;

  /// Xizmatlar bo'yicha summalar ko'rsatiladimi.
  final bool showSums;

  /// Ko'rsatkich bosilganda (ro'yxat hali o'qilmagan bo'lsa — null).
  final void Function(WorkListKind kind)? onOpen;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final tiles = role.tiles;
    final rows = <Widget>[];
    for (var i = 0; i < tiles.length; i += 2) {
      final a = tiles[i];
      final b = i + 1 < tiles.length ? tiles[i + 1] : null;
      if (rows.isNotEmpty) rows.add(const SizedBox(height: 10));
      rows.add(IntrinsicHeight(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Expanded(child: _tile(a)),
            if (b != null) ...[
              const SizedBox(width: 10),
              Expanded(child: _tile(b)),
            ],
          ],
        ),
      ));
    }
    final total = role.total;
    return AppCard(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              IconTile(icon: role.icon, tone: role.tone, size: 36, radius: 10),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  role.title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.titleMedium,
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          ...rows,
          if (role.services.isNotEmpty) ...[
            const SizedBox(height: 10),
            ServiceLines(rows: role.services, dense: true, showSums: showSums),
          ] else if (role.fallback.isNotEmpty) ...[
            const SizedBox(height: 10),
            Text(role.fallback, style: theme.textTheme.bodyMedium),
          ],
          if (total != null) ...[
            const Divider(height: 22),
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Jami ishbayi',
                    style: theme.textTheme.titleSmall,
                  ),
                ),
                Text(
                  _money(total),
                  style: theme.textTheme.titleMedium?.copyWith(
                    color: total < 0
                        ? StageTone.danger.ink(context)
                        : StageTone.success.ink(context),
                    fontWeight: FontWeight.w800,
                    fontFeatures: AppFonts.tabular,
                  ),
                ),
              ],
            ),
            if (role.totalNote != null)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Text(
                  role.totalNote!,
                  style: theme.textTheme.bodySmall
                      ?.copyWith(color: StageTone.warning.ink(context)),
                ),
              ),
          ] else if (role.unpaid) ...[
            const SizedBox(height: 10),
            Text(
              'Bu ish uchun ishbayi belgilanmagan',
              style: theme.textTheme.bodySmall
                  ?.copyWith(color: context.colorTextSecondary),
            ),
          ],
        ],
      ),
    );
  }

  Widget _tile(_Tile t) => _StatTile(
        tile: t,
        onTap: onOpen == null ? null : () => onOpen!(t.list),
      );
}

class _StatTile extends StatelessWidget {
  const _StatTile({required this.tile, this.onTap});

  final _Tile tile;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final secondary = context.colorTextSecondary;
    return Material(
      color: context.colorSurfaceMuted,
      borderRadius: BorderRadius.circular(Radii.md),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 8, 12),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                tile.label,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.labelLarge?.copyWith(color: secondary),
              ),
              const SizedBox(height: 2),
              Row(
                children: [
                  Expanded(
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: Alignment.centerLeft,
                      child: Text(
                        '${tile.count} ta',
                        style: theme.textTheme.headlineSmall?.copyWith(
                          fontWeight: FontWeight.w800,
                          fontFeatures: AppFonts.tabular,
                        ),
                      ),
                    ),
                  ),
                  if (onTap != null)
                    Icon(Icons.chevron_right_rounded,
                        size: 22, color: secondary),
                ],
              ),
              if (tile.money != null)
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(
                    tile.money!,
                    style: theme.textTheme.titleSmall?.copyWith(
                      // Nol — kulrang (ish bor, ulush yo'q).
                      color: tile.money == _plus(0)
                          ? secondary
                          : tile.moneyTone.ink(context),
                      fontWeight: FontWeight.w700,
                      fontFeatures: AppFonts.tabular,
                    ),
                  ),
                ),
              for (final n in tile.notes)
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      if (n.icon != null) ...[
                        Padding(
                          padding: const EdgeInsets.only(top: 1),
                          child: Icon(n.icon,
                              size: 14, color: n.tone.ink(context)),
                        ),
                        const SizedBox(width: 4),
                      ],
                      Expanded(
                        child: Text(
                          n.text,
                          style: theme.textTheme.labelSmall?.copyWith(
                            color: n.tone == StageTone.neutral
                                ? secondary
                                : n.tone.ink(context),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Kichik ogohlantirish satri (ma'lumotning bir qismi o'qilmadi).
class _Notice extends StatelessWidget {
  const _Notice(this.text);

  final String text;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
      decoration: BoxDecoration(
        color: StageTone.warning.soft(context),
        borderRadius: BorderRadius.circular(Radii.sm),
      ),
      child: Row(
        children: [
          Icon(Icons.cloud_off_rounded,
              size: 18, color: StageTone.warning.ink(context)),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              text,
              style: theme.textTheme.bodySmall
                  ?.copyWith(color: StageTone.warning.ink(context)),
            ),
          ),
        ],
      ),
    );
  }
}

/// Tanlangan davrda hisoblangan ish haqi (ishbayi) — bir necha kasbda
/// ishlovchida kasblar bo'yicha taqsimoti bilan.
class _EarnedCard extends StatelessWidget {
  const _EarnedCard({
    required this.work,
    required this.kinds,
    required this.configured,
    required this.range,
    required this.now,
    this.pending = 0,
  });

  final WorkTally work;
  final Set<PieceKind> kinds;
  final bool configured;
  final DateRange range;
  final DateTime now;

  /// Narxi hali aniqlanmagan olib kelishlar soni.
  final int pending;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final ink = StageTone.success.ink(context);
    // Qayta yuvish jarimasi ham ayiriladi ("Ishxonam qoidalari").
    final total = work.piecePay(kinds) - work.rewashFine;
    final parts = <(String, double)>[
      if (kinds.contains(PieceKind.dispatch) && work.dispatcherPay != 0)
        ('Qabul qilish', work.dispatcherPay),
      if (kinds.contains(PieceKind.courier) && work.courierPay != 0)
        ('Yetkazish', work.courierPay),
      if (kinds.contains(PieceKind.wash) && work.washNet != 0)
        ('Yuvish', work.washNet),
      if (kinds.contains(PieceKind.pack) && work.packPay != 0)
        ('Qadoqlash', work.packPay),
      if (work.rewashFine > 0) ('Qayta yuvish jarimasi', -work.rewashFine),
    ];
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
      decoration: BoxDecoration(
        color: StageTone.success.soft(context),
        borderRadius: BorderRadius.circular(Radii.lg),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          LayoutBuilder(builder: (context, c) {
            final title = Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Hisoblangan ish haqi',
                  style: theme.textTheme.titleSmall?.copyWith(
                    color: ink,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                Text(
                  configured
                      ? range.label(now: now)
                      : '${range.label(now: now)} · maosh turi hali belgilanmagan',
                  style: theme.textTheme.bodySmall?.copyWith(color: ink),
                ),
              ],
            );
            final amount = Text(
              _money(total),
              style: theme.textTheme.headlineSmall?.copyWith(
                color: ink,
                fontWeight: FontWeight.w800,
                fontFeatures: AppFonts.tabular,
              ),
            );
            // Tor ekranda (yoki katta shriftda) — summa sarlavha ostida.
            if (c.maxWidth < 300) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  title,
                  const SizedBox(height: 4),
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: Alignment.centerLeft,
                    child: amount,
                  ),
                ],
              );
            }
            return Row(
              children: [
                Expanded(child: title),
                const SizedBox(width: 8),
                Flexible(
                  child: Align(
                    alignment: Alignment.centerRight,
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: Alignment.centerRight,
                      child: amount,
                    ),
                  ),
                ),
              ],
            );
          }),
          // Bir necha kasb (yoki jarima) bo'lsa — nimadan yig'ilgani.
          if (parts.length >= 2) ...[
            const SizedBox(height: 8),
            for (final p in parts)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 2),
                child: Row(
                  children: [
                    Expanded(
                      child: Text(
                        p.$1,
                        style: theme.textTheme.bodySmall?.copyWith(color: ink),
                      ),
                    ),
                    Text(
                      _money(p.$2),
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: p.$2 < 0 ? StageTone.danger.ink(context) : ink,
                        fontWeight: FontWeight.w700,
                        fontFeatures: AppFonts.tabular,
                      ),
                    ),
                  ],
                ),
              ),
          ],
          if (pending > 0)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Row(
                children: [
                  Icon(Icons.schedule_rounded,
                      size: 14, color: StageTone.warning.ink(context)),
                  const SizedBox(width: 4),
                  Expanded(
                    child: Text(
                      'Yana $pending ta buyurtma ulushi — tez orada',
                      style: theme.textTheme.bodySmall
                          ?.copyWith(color: StageTone.warning.ink(context)),
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------

/// Kun nomi, sana va jonli soat.
class _ClockHeader extends StatefulWidget {
  const _ClockHeader({this.now});

  final DateTime? now;

  @override
  State<_ClockHeader> createState() => _ClockHeaderState();
}

class _ClockHeaderState extends State<_ClockHeader> {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    if (widget.now == null) {
      _timer = Timer.periodic(const Duration(seconds: 20), (_) {
        if (mounted) setState(() {});
      });
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final now = widget.now ?? DateTime.now();
    return Container(
      padding: const EdgeInsets.fromLTRB(18, 14, 18, 14),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(Radii.lg),
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [AppColors.primaryDark, AppColors.brand],
        ),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  UzDates.weekdays[now.weekday - 1],
                  style: theme.textTheme.titleLarge?.copyWith(
                    color: Colors.white,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 2),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(
                    '${UzDates.dayMonth(now)}, ${now.year}-yil',
                    style: theme.textTheme.bodyLarge
                        ?.copyWith(color: Colors.white.withValues(alpha: 0.88)),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 12),
          Text(
            UzDates.time(now),
            style: theme.textTheme.displaySmall?.copyWith(
              color: Colors.white,
              fontWeight: FontWeight.w800,
              fontFeatures: AppFonts.tabular,
            ),
          ),
        ],
      ),
    );
  }
}

/// Dastavchik qo'lidagi pul (kassaga hali topshirilmagan).
class _MyHandCard extends StatelessWidget {
  const _MyHandCard({required this.user});

  final AppUser user;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ValueListenableBuilder<bool>(
      valueListenable: CashCenter.instance.ready,
      builder: (context, ready, _) {
        if (!ready) return const SizedBox.shrink();
        return ValueListenableBuilder<HandBalance?>(
          valueListenable: CashCenter.instance.myHand,
          builder: (context, hand, _) {
            final m = hand?.money ?? CashPair.zero;
            return AppCard(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      const IconTile(
                        icon: Icons.account_balance_wallet_rounded,
                        tone: StageTone.success,
                        size: 36,
                        radius: 10,
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Text('Qo\'limdagi pul',
                            style: theme.textTheme.titleMedium),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: _Mini(label: 'Naqd', value: formatSom(m.naqd)),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child:
                            _Mini(label: 'Kartada', value: formatSom(m.karta)),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Text.rich(
                    TextSpan(
                      style: theme.textTheme.bodyLarge,
                      children: [
                        const TextSpan(text: 'Jami: '),
                        TextSpan(
                          text: formatSom(m.total),
                          style: TextStyle(
                            fontWeight: FontWeight.w800,
                            color: StageTone.success.ink(context),
                            fontFeatures: AppFonts.tabular,
                          ),
                        ),
                        const TextSpan(text: ' sizda'),
                      ],
                    ),
                  ),
                  if (m.total >= 1)
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text(
                        'Boshqaruvchi qabul qilgach kassaga o\'tadi.',
                        style: theme.textTheme.bodySmall,
                      ),
                    ),
                  // "Ishxonam qoidalari": qo'ldagi pul chegarasi.
                  if (PolicyCenter.instance.value.overHandLimit(m.total)) ...[
                    const SizedBox(height: 10),
                    HandLimitNote(
                      limit: PolicyCenter.instance.value.handLimit,
                      self: true,
                    ),
                  ],
                  // Yo'l xarajati (yoqilg'i va h.k.) — qo'ldagi naqd yoki
                  // karta pulidan, yoki shaxsiy pulidan. Faqat "O'z pulidan
                  // chiqim" vakolati bilan (2026-12-10).
                  if (user.access.can(StaffPermission.handExpense)) ...[
                    const SizedBox(height: 10),
                    OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                          minimumSize: const Size.fromHeight(46)),
                      onPressed: () async {
                        final saved = await showExpenseForm(
                          context,
                          userId: user.id,
                          userName: user.name,
                        );
                        if (saved == true && context.mounted) {
                          showResult(context, 'Chiqim yozildi');
                        }
                      },
                      icon: const Icon(Icons.remove_circle_outline_rounded),
                      label: const Text('Chiqim qilish'),
                    ),
                  ],
                ],
              ),
            );
          },
        );
      },
    );
  }
}

class _Mini extends StatelessWidget {
  const _Mini({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 8, 12, 8),
      decoration: BoxDecoration(
        color: context.colorSurfaceMuted,
        borderRadius: BorderRadius.circular(Radii.sm),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(label, style: theme.textTheme.labelSmall),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(
              value,
              style: theme.textTheme.titleSmall
                  ?.copyWith(fontFeatures: AppFonts.tabular),
            ),
          ),
        ],
      ),
    );
  }
}

/// Joriy oy: hisoblangan, avans, bonus/jarima, berilgan va qolgan.
class _MonthCard extends StatelessWidget {
  const _MonthCard({
    required this.month,
    required this.work,
    required this.self,
    required this.staff,
    required this.kinds,
  });

  final DateTime month;
  final WorkTally work;
  final PayrollSelf self;
  final StaffPay? staff;
  final Set<PieceKind> kinds;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final fixed = staff?.fixedMonthly ?? 0;
    final piece = work.piecePay(kinds);
    final accrued = fixed + piece + self.adjustments - work.rewashFine;
    final remaining = accrued - self.paid;

    Widget row(String label, double v,
            {StageTone? tone, bool strong = false}) =>
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  label,
                  style: (strong
                          ? theme.textTheme.titleSmall
                          : theme.textTheme.bodyMedium)
                      ?.copyWith(color: tone?.ink(context)),
                ),
              ),
              Text(
                formatSom(v),
                style: (strong
                        ? theme.textTheme.titleMedium
                        : theme.textTheme.bodyMedium)
                    ?.copyWith(
                  color: tone?.ink(context),
                  fontWeight: strong ? FontWeight.w800 : FontWeight.w600,
                  fontFeatures: AppFonts.tabular,
                ),
              ),
            ],
          ),
        );

    return AppCard(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  '${UzDates.monthYear(month)} — maosh',
                  style: theme.textTheme.titleMedium,
                ),
              ),
              if (self.closed)
                const TonePill(
                  label: 'Oy yopilgan',
                  tone: StageTone.success,
                  icon: Icons.verified_rounded,
                  dense: true,
                ),
            ],
          ),
          const SizedBox(height: 8),
          if (fixed > 0) row('Oylik maosh', fixed),
          row('Ishbayi (oy boshidan)', piece),
          if (self.bonus > 0) row('Bonus', self.bonus, tone: StageTone.success),
          if (self.reward > 0)
            row('Mukofot', self.reward, tone: StageTone.success),
          if (self.fine > 0) row('Jarima', -self.fine, tone: StageTone.danger),
          if (work.rewashFine > 0)
            row('Qayta yuvish jarimasi', -work.rewashFine,
                tone: StageTone.danger),
          const Divider(height: 16),
          row('Hisoblangan', accrued, strong: true),
          if (self.advance > 0)
            row('Avans olingan', -self.advance, tone: StageTone.warning),
          if (self.salary > 0) row('Oylik berilgan', -self.salary),
          row(
            'Qolgan',
            remaining,
            strong: true,
            tone: remaining >= 0 ? StageTone.success : StageTone.danger,
          ),
        ],
      ),
    );
  }
}
