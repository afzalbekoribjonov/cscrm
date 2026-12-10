import 'dart:async';

import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/app_user.dart';
import '../../models/cash.dart';
import '../../models/payroll.dart';
import '../../models/product.dart';
import '../../models/staff_permission.dart';
import '../../models/work_section.dart';
import '../../services/cash_center.dart';
import '../../services/ledger_reader.dart';
import '../../services/payroll_service.dart';
import '../../services/policy_service.dart';
import '../../services/product_service.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../ui/range_picker.dart';
import '../../ui/sheets.dart';
import '../../ui/surfaces.dart';
import '../../utils/money.dart';
import '../../utils/service_tally.dart';
import '../../utils/uz_dates.dart';
import '../../widgets/hand_limit_note.dart';
import '../../widgets/notification_action.dart';
import '../../widgets/service_lines.dart';
import '../../widgets/warning_action.dart';
import '../expenses/expense_form.dart';
import '../home/app_menu.dart';

/// "Faoliyatim" uchun ma'lumot manbalari (sinovda — namunaviy).
abstract interface class MyWorkSources {
  Stream<WorkTally> work(String employeeId, DateRange range);
  Stream<StaffPay?> staff(String employeeId);
  Stream<PayrollSelf> self(String employeeId, String month);
  Stream<List<Product>> products();
}

class FirebaseMyWorkSources implements MyWorkSources {
  FirebaseMyWorkSources();

  late final _ledger = LedgerReader();
  late final _payroll = PayrollService();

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
}

/// "Faoliyatim" — har bir xodimning birinchi (asosiy) sahifasi.
///
/// Tepada — kun nomi, sana va soat; kalendar (odatda "Bugun"). Pastda —
/// xodim vakolatli bo'limlar bo'yicha bajargan ishi va uning ostida
/// hisoblangan ish haqi. Bir odam bir necha ish qilsa — hammasi
/// alohida-alohida ko'rinadi.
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

  WorkTally? _work;
  WorkTally? _month;
  StaffPay? _staff;
  var _staffLoaded = false;
  PayrollSelf? _self;
  Object? _error;
  Map<String, String> _names = const {};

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
    _staffSub = _src.staff(_me).listen(
          (s) => setState(() {
            _staff = s;
            _staffLoaded = true;
          }),
          onError: (Object _) => setState(() => _staffLoaded = true),
        );
    _productsSub = _src.products().listen(
          (list) => setState(() => _names = {for (final p in list) p.id: p.name}),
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
    _workSub?.cancel();
    _monthSub?.cancel();
    _staffSub?.cancel();
    _selfSub?.cancel();
    _productsSub?.cancel();
    super.dispose();
  }

  void _load() {
    _workSub?.cancel();
    setState(() {
      _work = null;
      _error = null;
    });
    _workSub = _src.work(_me, _range).listen(
          (w) => setState(() {
            _work = w;
            _error = null;
          }),
          onError: (Object e) => setState(() => _error = e),
        );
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

  @override
  Widget build(BuildContext context) {
    final showPay = PolicyCenter.instance.value.showPiecePay;
    final theme = Theme.of(context);
    final access = widget.user.access;
    final work = _work;
    final bottom = MediaQuery.paddingOf(context).bottom;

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
            if (_error != null)
              const AppCard(
                child: Text(
                  'Ish hisobi hozircha o\'qilmadi. Internetni tekshiring '
                  'yoki birozdan keyin qayta oching.',
                ),
              )
            else if (work == null)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 40),
                child: Center(child: CircularProgressIndicator()),
              )
            else ...[
              ..._workCards(work, showPay: showPay),
              // "Ishxonam qoidalari": ishbayi xodimga ko'rsatilmasa —
              // faqat bajargan ishi, summalarsiz.
              if (showPay) ...[
                const SizedBox(height: 4),
                _EarnedCard(
                  work: work,
                  kinds: _kinds,
                  configured: _staff != null || !_staffLoaded,
                  range: _range,
                  now: _now,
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

  List<Widget> _workCards(WorkTally w, {required bool showPay}) {
    final access = widget.user.access;
    final cards = <Widget>[];
    void add(Widget card) {
      cards
        ..add(card)
        ..add(const SizedBox(height: 14));
    }

    if (access.has(WorkSection.yangi)) {
      add(_WorkCard(
        title: 'Buyurtma qabul qilish',
        icon: Icons.support_agent_rounded,
        tone: StageTone.info,
        showPay: showPay,
        pay: w.dispatcherPay,
        lines: [
          _Line('Qabul qilgan buyurtmalarim', '${w.createN} ta'),
          if (w.dispatchN > 0)
            _Line('Shulardan topshirilgani', '${w.dispatchN} ta'),
        ],
      ));
    }
    if (access.has(WorkSection.yuvish)) {
      add(_WorkCard(
        title: 'Yuvish',
        icon: Icons.local_laundry_service_rounded,
        tone: StageTone.washing,
        showPay: showPay,
        pay: w.washNet,
        lines: [
          _Line('Yuvdim', '${w.washN} ta'),
          if (w.rewashN > 0)
            _Line('Qayta yuvishga qaytdi', '${w.rewashN} ta',
                tone: StageTone.danger),
          // Jarima (qoida bo'yicha) — ishbayi yashirilsa ham ko'rinadi.
          if (w.rewashFine > 0)
            _Line('Qayta yuvish jarimasi', '−${formatSom(w.rewashFine)}',
                tone: StageTone.danger),
        ],
        services: serviceRows(w.washBy, names: _names, value: piecePaySum),
        fallback: w.wash.label(separator: '  |  '),
      ));
    }
    if (access.has(WorkSection.qadoqlash)) {
      add(_WorkCard(
        title: 'Qadoqlash',
        icon: Icons.inventory_2_rounded,
        tone: StageTone.packaging,
        showPay: showPay,
        pay: w.packPay,
        lines: [_Line('Qadoqladim', '${w.packN} ta')],
        services: serviceRows(w.packBy, names: _names, value: piecePaySum),
        fallback: w.pack.label(separator: '  |  '),
      ));
    }
    if (access.has(WorkSection.yetgazma) || access.has(WorkSection.ombor)) {
      add(_WorkCard(
        title: 'Yetkazish',
        icon: Icons.moped_rounded,
        tone: StageTone.pickup,
        showPay: showPay,
        pay: w.courierPay,
        lines: [
          _Line('Topshirdim', '${w.deliverN} marta'),
          if (w.deliverSum > 0) _Line('Topshirilgan summa', formatSom(w.deliverSum)),
          if (w.pickupN > 0)
            _Line('Olib kelganlarim topshirildi', '${w.pickupN} ta'),
        ],
      ));
    }
    if (cards.isEmpty) {
      add(const AppCard(
        child: Text(
          'Sizga hali birorta bo\'lim biriktirilmagan. Boshqaruvchiga '
          'murojaat qiling.',
        ),
      ));
    }
    return cards;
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
                Text(
                  '${UzDates.dayMonth(now)}, ${now.year}-yil',
                  style: theme.textTheme.bodyLarge
                      ?.copyWith(color: Colors.white.withValues(alpha: 0.88)),
                ),
              ],
            ),
          ),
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
                        child: _Mini(
                            label: 'Naqd', value: formatSom(m.naqd)),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: _Mini(
                            label: 'Kartada', value: formatSom(m.karta)),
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

class _Line {
  const _Line(this.label, this.value, {this.tone});
  final String label;
  final String value;
  final StageTone? tone;
}

class _WorkCard extends StatelessWidget {
  const _WorkCard({
    required this.title,
    required this.icon,
    required this.tone,
    required this.pay,
    required this.lines,
    this.showPay = true,
    this.services = const [],
    this.fallback = '',
  });

  final String title;
  final IconData icon;
  final StageTone tone;
  final double pay;

  /// Ishbayi summalari ko'rsatiladimi ("Ishxonam qoidalari").
  final bool showPay;
  final List<_Line> lines;
  final List<ServiceRow> services;
  final String fallback;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return AppCard(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              IconTile(icon: icon, tone: tone, size: 36, radius: 10),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.titleMedium,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          for (final l in lines)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 3),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      l.label,
                      style: theme.textTheme.bodyLarge?.copyWith(
                        color: l.tone?.ink(context),
                      ),
                    ),
                  ),
                  Text(
                    l.value,
                    style: theme.textTheme.bodyLarge?.copyWith(
                      fontWeight: FontWeight.w700,
                      color: l.tone?.ink(context),
                      fontFeatures: AppFonts.tabular,
                    ),
                  ),
                ],
              ),
            ),
          if (services.isNotEmpty) ...[
            const SizedBox(height: 6),
            ServiceLines(rows: services, dense: true, showSums: showPay),
          ] else if (fallback.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(fallback, style: theme.textTheme.bodyMedium),
          ],
          if (showPay) ...[
          const Divider(height: 20),
          Row(
            children: [
              Expanded(
                child: Text(
                  'Ishbayi',
                  style: theme.textTheme.bodyMedium
                      ?.copyWith(color: context.colorTextSecondary),
                ),
              ),
              Text(
                formatSom(pay),
                style: theme.textTheme.titleMedium?.copyWith(
                  color: StageTone.success.ink(context),
                  fontWeight: FontWeight.w800,
                  fontFeatures: AppFonts.tabular,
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

/// Tanlangan davrda hisoblangan ish haqi (ishbayi).
class _EarnedCard extends StatelessWidget {
  const _EarnedCard({
    required this.work,
    required this.kinds,
    required this.configured,
    required this.range,
    required this.now,
  });

  final WorkTally work;
  final Set<PieceKind> kinds;
  final bool configured;
  final DateRange range;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    // Qayta yuvish jarimasi ham ayiriladi ("Ishxonam qoidalari").
    final total = work.piecePay(kinds) - work.rewashFine;
    return Container(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
      decoration: BoxDecoration(
        color: StageTone.success.soft(context),
        borderRadius: BorderRadius.circular(Radii.lg),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Hisoblangan ish haqi',
                  style: theme.textTheme.titleSmall?.copyWith(
                    color: StageTone.success.ink(context),
                    fontWeight: FontWeight.w700,
                  ),
                ),
                Text(
                  configured
                      ? range.label(now: now)
                      : '${range.label(now: now)} · maosh turi hali belgilanmagan',
                  style: theme.textTheme.bodySmall
                      ?.copyWith(color: StageTone.success.ink(context)),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Flexible(
            child: FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerRight,
              child: Text(
                formatSom(total),
                style: theme.textTheme.headlineSmall?.copyWith(
                  color: StageTone.success.ink(context),
                  fontWeight: FontWeight.w800,
                  fontFeatures: AppFonts.tabular,
                ),
              ),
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

    Widget row(String label, double v, {StageTone? tone, bool strong = false}) =>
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
