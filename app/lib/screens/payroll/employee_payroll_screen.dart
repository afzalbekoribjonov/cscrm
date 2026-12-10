import 'dart:async';

import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/app_user.dart';
import '../../models/cash.dart';
import '../../models/employee.dart';
import '../../models/payroll.dart';
import '../../models/work_section.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../ui/sheets.dart';
import '../../ui/surfaces.dart';
import '../../utils/date_utils.dart';
import '../../utils/money.dart';
import '../../utils/payroll_math.dart';
import '../../utils/uz_dates.dart';
import '../../services/cash_center.dart';
import '../../services/payroll_service.dart';
import 'payroll_sources.dart';
import 'payroll_widgets.dart';

/// Bitta xodimning maoshi: turi, oylik hisob-kitob, to'lovlar va kunlar
/// bo'yicha ish.
class EmployeePayrollScreen extends StatefulWidget {
  const EmployeePayrollScreen({
    super.key,
    required this.employee,
    required this.user,
    required this.initialMonth,
    this.sources,
    this.now,
  });

  final Employee employee;
  final AppUser user;
  final DateTime initialMonth;
  final PayrollSources? sources;
  final DateTime Function()? now;

  @override
  State<EmployeePayrollScreen> createState() => _EmployeePayrollScreenState();
}

class _EmployeePayrollScreenState extends State<EmployeePayrollScreen> {
  late final PayrollSources _src = widget.sources ?? FirebasePayrollSources();
  DateTime get _now => widget.now?.call() ?? DateTime.now();
  late DateTime _month = widget.initialMonth;

  final _subs = <StreamSubscription<Object?>>[];
  final _monthSubs = <StreamSubscription<Object?>>[];

  Map<String, StaffPay>? _staff;
  Map<String, Map<String, MonthClose>> _closes = const {};
  Map<String, Map<String, WorkTally>>? _days;
  List<PayrollPayment>? _payments;
  List<PayrollAdjustment> _adjustments = const [];
  Object? _error;

  String get _id => widget.employee.id;
  String get _name => widget.employee.fullName;
  String get _monthKey => monthKey(_month);

  /// Yangi amallar (bonus, jarima, oyni yopish, kassadan to'lov) yangi
  /// baza qoidalari joylangach ishlaydi.
  bool get _erp => CashCenter.instance.ready.value;

  void _onReady() {
    if (mounted) setState(() {});
  }

  @override
  void initState() {
    super.initState();
    CashCenter.instance.ready.addListener(_onReady);
    _subs
      ..add(_src.staff().listen(
            (v) => setState(() => _staff = v),
            onError: (Object e) => setState(() => _error = e),
          ))
      ..add(_src.closes().listen(
            (v) => setState(() => _closes = v),
            onError: (Object _) {},
          ));
    _listenMonth();
  }

  @override
  void dispose() {
    CashCenter.instance.ready.removeListener(_onReady);
    for (final s in [..._subs, ..._monthSubs]) {
      s.cancel();
    }
    super.dispose();
  }

  void _listenMonth() {
    for (final s in _monthSubs) {
      s.cancel();
    }
    _monthSubs.clear();
    _days = null;
    _payments = null;
    _adjustments = const [];
    _monthSubs
      ..add(_src
          .workDays(startOfMonth(_month), endOfMonth(_month))
          .listen((v) => setState(() => _days = v),
              onError: (Object e) => setState(() => _error = e)))
      ..add(_src.payments(_monthKey).listen(
          (v) => setState(() => _payments = v),
          onError: (Object e) => setState(() => _error = e)))
      ..add(_src.adjustments(_monthKey).listen(
          (v) => setState(() => _adjustments = v),
          onError: (Object _) {}));
  }

  void _setMonth(DateTime m) {
    setState(() => _month = m);
    _listenMonth();
  }

  /// Xodim kalendaridagi yashil oylar — uning maoshi yopilgan oylar.
  Set<String> get _greenMonths => {
        for (final m in _closes.entries)
          if (m.value.containsKey(_id)) m.key,
      };

  /// Yangi sozlamada ish turlari xodimning BO'LIMLARIGA qarab tanlanadi.
  StaffPay _defaultPay() {
    final s = widget.employee.sections;
    return StaffPay(
      type: SalaryType.piece,
      pieces: {
        if (s.contains(WorkSection.yuvish)) PieceKind.wash,
        if (s.contains(WorkSection.qadoqlash)) PieceKind.pack,
        if (s.contains(WorkSection.yetgazma)) PieceKind.courier,
        if (s.contains(WorkSection.yangi)) PieceKind.dispatch,
      },
    );
  }

  Future<void> _editPay(StaffPay? current) async {
    final saved = await showAppSheet<bool>(
      context,
      (_) => _StaffPaySheet(
        initial: current ?? _defaultPay(),
        onSave: (pay) => _src.saveStaff(_id, pay),
      ),
    );
    if (saved == true && mounted) showResult(context, 'Maosh turi saqlandi');
  }

  Future<void> _pay(PaymentKind kind, double suggested) async {
    final saved = await showAppSheet<bool>(
      context,
      (_) => _PaymentSheet(
        title: kind == PaymentKind.advance ? 'Avans berish' : 'Oylik to\'lash',
        month: _month,
        suggested: suggested,
        withMethod: _erp,
        onSave: (amount, note, method) => _src.addPayment(
          employeeId: _id,
          employeeName: _name,
          amount: amount,
          kind: kind,
          month: _monthKey,
          note: note,
          byId: widget.user.id,
          byName: widget.user.historyName,
          method: method,
        ),
      ),
    );
    if (saved == true && mounted) {
      showResult(context,
          kind == PaymentKind.advance ? 'Avans yozildi' : 'Oylik to\'lovi yozildi');
    }
  }

  Future<void> _adjust(AdjustmentKind kind) async {
    final saved = await showAppSheet<bool>(
      context,
      (_) => _PaymentSheet(
        title: kind.label,
        month: _month,
        suggested: 0,
        withMethod: false,
        hint: kind == AdjustmentKind.fine
            ? 'Hisoblangan maoshdan ayiriladi'
            : 'Hisoblangan maoshga qo\'shiladi',
        noteRequired: true,
        onSave: (amount, note, _) => _src.addAdjustment(
          employeeId: _id,
          amount: amount,
          kind: kind,
          month: _monthKey,
          note: note,
          byName: widget.user.historyName,
        ),
      ),
    );
    if (saved == true && mounted) showResult(context, '${kind.label} yozildi');
  }

  Future<void> _deletePayment(PayrollPayment p) async {
    final ok = await confirmAction(
      context,
      title: '${p.kind.label}ni o\'chirish',
      message: '${formatSom(p.amount)} — ${UzDates.date(UzDates.fromMillis(p.at))}. '
          '${p.method != null ? 'Pul kassaga qaytariladi. ' : ''}'
          'Bu yozuv hisobdan olib tashlanadi.',
      confirmLabel: 'O\'chirish',
      destructive: true,
    );
    if (!ok || !mounted) return;
    await _guarded(() => _src.deletePayment(
          p,
          employeeName: _name,
          byId: widget.user.id,
          byName: widget.user.historyName,
        ));
  }

  Future<void> _deleteAdjustment(PayrollAdjustment a) async {
    final ok = await confirmAction(
      context,
      title: '${a.kind.label}ni o\'chirish',
      message: '${formatSom(a.amount)}${a.note.isEmpty ? '' : ' — ${a.note}'}',
      confirmLabel: 'O\'chirish',
      destructive: true,
    );
    if (!ok || !mounted) return;
    await _guarded(() => _src.deleteAdjustment(a));
  }

  Future<void> _closeMonth(MonthPayroll row) async {
    final method = await showAppSheet<PayMethod>(
      context,
      (_) => _CloseMonthSheet(row: row, month: _month),
    );
    if (method == null || !mounted) return;
    await _guarded(
      () => _src.closeMonth(
        employeeId: _id,
        employeeName: _name,
        month: _monthKey,
        accrued: row.accrued,
        paidBefore: row.paid,
        method: method,
        byId: widget.user.id,
        byName: widget.user.historyName,
      ),
      done: '${UzDates.monthYear(_month)} yopildi',
    );
  }

  Future<void> _reopen() async {
    final ok = await confirmAction(
      context,
      title: 'Oyni qayta ochish',
      message: 'Oy yopilmagan holatga qaytadi. Berilgan to\'lovlar o\'z '
          'joyida qoladi.',
      confirmLabel: 'Qayta ochish',
    );
    if (!ok || !mounted) return;
    await _guarded(() => _src.reopenMonth(_id, _monthKey),
        done: 'Oy qayta ochildi');
  }

  Future<void> _guarded(Future<void> Function() action, {String? done}) async {
    try {
      await action();
      if (done != null && mounted) showResult(context, done);
    } on PayrollException catch (e) {
      if (mounted) showResult(context, e.message, error: true);
    } catch (_) {
      if (mounted) {
        showResult(context, 'Saqlab bo\'lmadi. Qayta urinib ko\'ring.',
            error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final name = _name;
    final appBar = AppBar(
      title: Text(name.isEmpty ? 'Xodim' : name,
          maxLines: 1, overflow: TextOverflow.ellipsis),
    );
    final error = _error;
    if (error != null) {
      return Scaffold(appBar: appBar, body: PayrollUnavailable(error: error));
    }
    final staff = _staff;
    final days = _days;
    final payments = _payments;
    if (staff == null || days == null || payments == null) {
      return Scaffold(
        appBar: appBar,
        body: const Center(child: CircularProgressIndicator()),
      );
    }

    final pay = staff[_id];
    final work = tallyByEmployee(days)[_id] ?? WorkTally();
    final mine = payments.where((p) => p.employeeId == _id).toList();
    final adjustments =
        _adjustments.where((a) => a.employeeId == _id).toList();
    final close = _closes[_monthKey]?[_id];
    final row = MonthPayroll(
      employeeId: _id,
      name: name,
      pay: pay,
      work: work,
      payments: mine,
      adjustments: adjustments,
      close: close,
    );
    final dayRows = [
      for (final d in days.entries)
        if (d.value[_id] != null && !d.value[_id]!.isEmpty)
          (day: dayFromKey(d.key), work: d.value[_id]!),
    ]..sort((a, b) =>
        (b.day ?? DateTime(0)).compareTo(a.day ?? DateTime(0)));
    final now = _now;
    final isCurrent = _month.year == now.year && _month.month == now.month;
    final todayDay = isCurrent ? days[dayKey(now)] : null;
    final today = todayDay == null ? null : todayDay[_id];
    final bottom = MediaQuery.of(context).padding.bottom;
    final theme = Theme.of(context);
    final canAct = pay != null && !row.closed;
    final erp = _erp && isPayrollMonth(_month);

    return Scaffold(
      appBar: appBar,
      body: ListView(
        padding: EdgeInsets.fromLTRB(Gap.page, 4, Gap.page, 32 + bottom),
        children: [
          _PayTypeCard(pay: pay, onEdit: () => _editPay(pay)),
          const SizedBox(height: 12),
          MonthSwitcher(
            month: _month,
            onChanged: _setMonth,
            now: now,
            greenMonths: _greenMonths,
          ),
          if (isCurrent) ...[
            const SizedBox(height: 12),
            _TodayCard(
              work: today,
              earned: today == null
                  ? 0
                  : pay == null
                      ? today.allPiecePay
                      : today.piecePay(pay.activePieces),
            ),
          ],
          const SizedBox(height: 12),
          _AccountCard(row: row),
          if (row.closed) ...[
            const SizedBox(height: 10),
            _ClosedBanner(close: row.close!, onReopen: _reopen),
          ],
          if (canAct) ...[
            const SizedBox(height: 12),
            _ActionGrid(
              actions: [
                _Act('Avans', Icons.add_card_rounded, StageTone.warning,
                    () => _pay(PaymentKind.advance, 0)),
                if (erp) ...[
                  _Act('Bonus', Icons.card_giftcard_rounded, StageTone.success,
                      () => _adjust(AdjustmentKind.bonus)),
                  _Act('Mukofot', Icons.emoji_events_rounded, StageTone.brand,
                      () => _adjust(AdjustmentKind.reward)),
                  _Act('Jarima', Icons.gavel_rounded, StageTone.danger,
                      () => _adjust(AdjustmentKind.fine)),
                ],
              ],
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(
                        minimumSize: const Size.fromHeight(50)),
                    onPressed: () => _pay(PaymentKind.salary,
                        row.remaining > 0 ? row.remaining : 0),
                    icon: const Icon(Icons.payments_rounded),
                    label: const Text('Oylik to\'lash'),
                  ),
                ),
                if (erp) ...[
                  const SizedBox(width: 10),
                  Expanded(
                    child: FilledButton.icon(
                      style: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(50),
                        backgroundColor: StageTone.success.fill,
                      ),
                      onPressed: () => _closeMonth(row),
                      icon: const Icon(Icons.verified_rounded),
                      label: const Text('Oyni yopish'),
                    ),
                  ),
                ],
              ],
            ),
          ],
          if (adjustments.isNotEmpty) ...[
            const SizedBox(height: 22),
            SectionHeader(
              title: 'Bonus, mukofot, jarima',
              subtitle: '${adjustments.length} ta yozuv',
            ),
            AppCard(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Column(
                children: [
                  for (var i = 0; i < adjustments.length; i++) ...[
                    if (i > 0)
                      Divider(height: 1, indent: 62, color: context.colorBorder),
                    _AdjustmentRow(
                      adjustment: adjustments[i],
                      onDelete: row.closed
                          ? null
                          : () => _deleteAdjustment(adjustments[i]),
                    ),
                  ],
                ],
              ),
            ),
          ],
          const SizedBox(height: 22),
          SectionHeader(
            title: 'To\'lovlar',
            subtitle: mine.isEmpty
                ? 'Bu oyda hali to\'lov yo\'q'
                : '${mine.length} ta · jami ${formatSom(row.paid)}',
          ),
          if (mine.isNotEmpty)
            AppCard(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Column(
                children: [
                  for (var i = 0; i < mine.length; i++) ...[
                    if (i > 0)
                      Divider(height: 1, indent: 62, color: context.colorBorder),
                    _PaymentRow(
                      payment: mine[i],
                      onDelete: row.closed ? null : () => _deletePayment(mine[i]),
                    ),
                  ],
                ],
              ),
            ),
          const SizedBox(height: 22),
          SectionHeader(
            title: 'Kunlar bo\'yicha',
            subtitle: dayRows.isEmpty
                ? 'Bu oyda ish yozilmagan'
                : '${dayRows.length} kun ishladi',
          ),
          if (dayRows.isNotEmpty)
            AppCard(
              padding: const EdgeInsets.symmetric(vertical: 4),
              child: Column(
                children: [
                  for (var i = 0; i < dayRows.length; i++) ...[
                    if (i > 0) Divider(height: 1, color: context.colorBorder),
                    _DayRow(
                      day: dayRows[i].day,
                      work: dayRows[i].work,
                      earned: pay == null
                          ? dayRows[i].work.allPiecePay
                          : dayRows[i].work.piecePay(pay.activePieces),
                    ),
                  ],
                ],
              ),
            ),
          if (pay == null && dayRows.isNotEmpty)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(
                'Maosh turi belgilanmagan — summalar barcha ish turlari '
                'bo\'yicha taxminiy ko\'rsatilgan.',
                style: theme.textTheme.bodySmall,
              ),
            ),
        ],
      ),
    );
  }
}

/// Bugungi faoliyat (joriy oyda).
class _TodayCard extends StatelessWidget {
  const _TodayCard({required this.work, required this.earned});

  final WorkTally? work;
  final double earned;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final w = work;
    final lines = w == null ? const <({String label, String value})>[] : workLines(w);
    return AppCard(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const LiveDot(),
              const SizedBox(width: 8),
              Expanded(
                child: Text('Bugungi faoliyati',
                    style: theme.textTheme.titleSmall),
              ),
              Text(
                formatSom(earned),
                style: theme.textTheme.titleSmall?.copyWith(
                  color: earned > 0 ? StageTone.success.ink(context) : null,
                  fontFeatures: AppFonts.tabular,
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          if (lines.isEmpty)
            Text('Bugun hali ish yozilmagan.',
                style: theme.textTheme.bodyMedium
                    ?.copyWith(color: context.colorTextTertiary))
          else
            for (final l in lines)
              Text.rich(
                TextSpan(children: [
                  TextSpan(text: '${l.label}: ', style: theme.textTheme.bodyMedium),
                  TextSpan(
                    text: l.value,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                      fontFeatures: AppFonts.tabular,
                    ),
                  ),
                ]),
              ),
        ],
      ),
    );
  }
}

class _Act {
  const _Act(this.label, this.icon, this.tone, this.onTap);
  final String label;
  final IconData icon;
  final StageTone tone;
  final VoidCallback onTap;
}

/// Avans, Bonus, Mukofot, Jarima — bir qatorda.
class _ActionGrid extends StatelessWidget {
  const _ActionGrid({required this.actions});

  final List<_Act> actions;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Row(
      children: [
        for (var i = 0; i < actions.length; i++) ...[
          if (i > 0) const SizedBox(width: 8),
          Expanded(
            child: Material(
              color: actions[i].tone.soft(context),
              borderRadius: BorderRadius.circular(Radii.md),
              child: InkWell(
                borderRadius: BorderRadius.circular(Radii.md),
                onTap: actions[i].onTap,
                child: Padding(
                  padding: const EdgeInsets.symmetric(vertical: 10),
                  child: Column(
                    children: [
                      Icon(actions[i].icon, color: actions[i].tone.ink(context)),
                      const SizedBox(height: 4),
                      FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Text(
                          actions[i].label,
                          maxLines: 1,
                          style: theme.textTheme.labelLarge?.copyWith(
                            color: actions[i].tone.ink(context),
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ],
      ],
    );
  }
}

class _ClosedBanner extends StatelessWidget {
  const _ClosedBanner({required this.close, required this.onReopen});

  final MonthClose close;
  final VoidCallback onReopen;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    const tone = StageTone.success;
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 10, 6, 10),
      decoration: BoxDecoration(
        color: tone.soft(context),
        borderRadius: BorderRadius.circular(Radii.md),
      ),
      child: Row(
        children: [
          Icon(Icons.verified_rounded, color: tone.ink(context)),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Oy yopilgan — maosh to\'liq berilgan',
                  style: theme.textTheme.titleSmall
                      ?.copyWith(color: tone.ink(context)),
                ),
                Text(
                  '${UzDates.dateTime(UzDates.fromMillis(close.at))}'
                  '${close.byName.isEmpty ? '' : ' · ${close.byName}'}',
                  style: theme.textTheme.bodySmall
                      ?.copyWith(color: tone.ink(context)),
                ),
              ],
            ),
          ),
          TextButton(onPressed: onReopen, child: const Text('Qayta ochish')),
        ],
      ),
    );
  }
}

class _AdjustmentRow extends StatelessWidget {
  const _AdjustmentRow({required this.adjustment, required this.onDelete});

  final PayrollAdjustment adjustment;
  final VoidCallback? onDelete;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final a = adjustment;
    final fine = a.kind == AdjustmentKind.fine;
    final tone = fine ? StageTone.danger : StageTone.success;
    return Padding(
      padding: const EdgeInsets.fromLTRB(14, 8, 4, 8),
      child: Row(
        children: [
          IconTile(
            icon: switch (a.kind) {
              AdjustmentKind.bonus => Icons.card_giftcard_rounded,
              AdjustmentKind.reward => Icons.emoji_events_rounded,
              AdjustmentKind.fine => Icons.gavel_rounded,
            },
            tone: tone,
            size: 36,
            radius: 10,
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${fine ? '−' : '+'}${formatSom(a.amount)}',
                  style: theme.textTheme.titleSmall?.copyWith(
                    color: tone.ink(context),
                    fontFeatures: AppFonts.tabular,
                  ),
                ),
                Text(
                  [
                    a.kind.label,
                    UzDates.date(UzDates.fromMillis(a.at)),
                    if (a.note.isNotEmpty) a.note,
                  ].join(' · '),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodySmall,
                ),
              ],
            ),
          ),
          if (onDelete != null)
            IconButton(
              tooltip: t('O\'chirish'),
              onPressed: onDelete,
              icon: Icon(Icons.delete_outline_rounded,
                  color: context.colorTextTertiary),
            ),
        ],
      ),
    );
  }
}

/// Oyni yopish: qolgan oylik qaysi turda (naqd/karta) beriladi.
class _CloseMonthSheet extends StatefulWidget {
  const _CloseMonthSheet({required this.row, required this.month});

  final MonthPayroll row;
  final DateTime month;

  @override
  State<_CloseMonthSheet> createState() => _CloseMonthSheetState();
}

class _CloseMonthSheetState extends State<_CloseMonthSheet> {
  var _method = PayMethod.naqd;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final r = widget.row;
    final remaining = r.remaining;
    return SheetFrame(
      title: 'Oyni yopish',
      subtitle: '${UzDates.monthYear(widget.month)} · ${r.name}',
      actions: FilledButton.icon(
        style: FilledButton.styleFrom(
          minimumSize: const Size.fromHeight(52),
          backgroundColor: StageTone.success.fill,
        ),
        onPressed: () => Navigator.of(context).pop(_method),
        icon: const Icon(Icons.verified_rounded),
        label: Text(remaining > 0
            ? '${formatSom(remaining)} berib, yopish'
            : 'Oyni yopish'),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AmountLine(label: 'Jami hisoblangan', amount: r.accrued, strong: true),
          if (r.advances > 0)
            AmountLine(label: 'Avans', amount: r.advances, negative: true),
          if (r.salaryPaid > 0)
            AmountLine(
                label: 'Berilgan oylik', amount: r.salaryPaid, negative: true),
          const Divider(height: 18),
          AmountLine(
            label: remaining >= 0 ? 'Beriladi (qolgan)' : 'Ortiqcha berilgan',
            amount: remaining.abs(),
            strong: true,
          ),
          if (remaining > 0) ...[
            const SizedBox(height: 14),
            Text('Qanday beriladi', style: theme.textTheme.titleSmall),
            const SizedBox(height: 8),
            SegmentedButton<PayMethod>(
              segments: const [
                ButtonSegment(
                  value: PayMethod.naqd,
                  icon: Icon(Icons.payments_outlined),
                  label: Text('Naqd'),
                ),
                ButtonSegment(
                  value: PayMethod.karta,
                  icon: Icon(Icons.credit_card_rounded),
                  label: Text('Karta'),
                ),
              ],
              selected: {_method},
              onSelectionChanged: (s) => setState(() => _method = s.first),
            ),
            const SizedBox(height: 8),
            Text(
              'Pul kassadan chiqim bo\'lib yoziladi.',
              style: theme.textTheme.bodySmall,
            ),
          ],
          const SizedBox(height: 10),
          Text(
            'Yopilgan oy kalendarda yashil bo\'ladi. Undan keyingi '
            'tuzatishlar joriy oyga yoziladi.',
            style: theme.textTheme.bodySmall,
          ),
        ],
      ),
    );
  }
}

class _PayTypeCard extends StatelessWidget {
  const _PayTypeCard({required this.pay, required this.onEdit});

  final StaffPay? pay;
  final VoidCallback onEdit;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final p = pay;
    if (p == null) {
      return AppCard(
        onTap: onEdit,
        borderColor: StageTone.warning.fill.withValues(alpha: 0.5),
        child: Row(
          children: [
            const IconTile(icon: Icons.badge_outlined, tone: StageTone.warning),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Maosh turi belgilanmagan',
                      style: theme.textTheme.titleSmall),
                  const SizedBox(height: 2),
                  Text('Ishbayi, qat\'iy oylik yoki ikkalasi — tanlang',
                      style: theme.textTheme.bodySmall),
                ],
              ),
            ),
            FilledButton(onPressed: onEdit, child: const Text('Belgilash')),
          ],
        ),
      );
    }
    final pieces = p.activePieces;
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const IconTile(icon: Icons.badge_rounded, tone: StageTone.brand),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Maosh turi', style: theme.textTheme.bodySmall),
                    Text(p.type.label, style: theme.textTheme.titleMedium),
                  ],
                ),
              ),
              TextButton.icon(
                onPressed: onEdit,
                icon: const Icon(Icons.edit_outlined, size: 18),
                label: const Text('O\'zgartirish'),
              ),
            ],
          ),
          if (p.type.hasFixed) ...[
            const SizedBox(height: 10),
            InfoRow(label: 'Oylik', value: formatSom(p.monthly)),
          ],
          if (p.type.hasPiece) ...[
            const SizedBox(height: 10),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                if (pieces.isEmpty)
                  const TonePill(
                    label: 'Ish turi tanlanmagan',
                    tone: StageTone.warning,
                    dense: true,
                  ),
                for (final k in PieceKind.values)
                  if (pieces.contains(k))
                    TonePill(
                      label: k.label,
                      icon: k.icon,
                      tone: StageTone.success,
                      dense: true,
                    ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _AccountCard extends StatelessWidget {
  const _AccountCard({required this.row});

  final MonthPayroll row;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final r = row;
    final p = r.pay;
    final w = r.work;
    final kinds = p?.activePieces ?? const <PieceKind>{};
    final remaining = r.remaining;

    return AppCard(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Oylik hisob', style: theme.textTheme.titleSmall),
          const SizedBox(height: 4),
          if (p == null)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Text(
                'Maosh turi belgilangach hisob shu yerda chiqadi.',
                style: theme.textTheme.bodyMedium
                    ?.copyWith(color: context.colorTextSecondary),
              ),
            )
          else ...[
            if (p.type.hasFixed)
              AmountLine(label: 'Qat\'iy oylik', amount: p.monthly),
            if (kinds.contains(PieceKind.wash))
              AmountLine(
                label: 'Yuvish',
                caption: w.wash.label(
                    empty: w.washN > 0 ? '${w.washN} ta xizmat' : 'Ish yo\'q'),
                amount: w.washPay,
              ),
            if (kinds.contains(PieceKind.wash) && w.rewashN > 0)
              AmountLine(
                label: 'Qayta yuvish ushlanmasi',
                caption: '${w.rewashN} ta xizmat qaytdi',
                amount: w.rewashPay,
                negative: true,
              ),
            if (kinds.contains(PieceKind.pack))
              AmountLine(
                label: 'Qadoqlash',
                caption: w.pack.label(
                    empty: w.packN > 0 ? '${w.packN} ta xizmat' : 'Ish yo\'q'),
                amount: w.packPay,
              ),
            if (kinds.contains(PieceKind.courier))
              AmountLine(
                label: 'Yetkazish',
                caption: w.deliverN > 0
                    ? '${w.deliverN} marta · ${formatSom(w.deliverSum)}'
                    : 'Ish yo\'q',
                amount: w.deliverPay,
              ),
            if (kinds.contains(PieceKind.dispatch))
              AmountLine(
                label: 'Dispetcherlik',
                caption: w.createN > 0
                    ? '${w.createN} ta buyurtma qabul qildi'
                    : 'Ish yo\'q',
                amount: w.createPay + w.dispatchPay,
              ),
            if (r.bonus > 0) AmountLine(label: 'Bonus', amount: r.bonus),
            if (r.reward > 0) AmountLine(label: 'Mukofot', amount: r.reward),
            if (r.fine > 0)
              AmountLine(label: 'Jarima', amount: r.fine, negative: true),
            if (r.rewashFine > 0)
              AmountLine(
                label: 'Qayta yuvish jarimasi',
                caption: '${r.work.rewashN} ta qaytgan xizmat',
                amount: r.rewashFine,
                negative: true,
              ),
            Divider(height: 18, color: context.colorBorder),
            AmountLine(label: 'Jami hisoblangan', amount: r.accrued, strong: true),
            if (r.advances > 0)
              AmountLine(label: 'Avans', amount: r.advances, negative: true),
            if (r.salaryPaid > 0)
              AmountLine(
                  label: 'Oylik berilgan', amount: r.salaryPaid, negative: true),
            Container(
              margin: const EdgeInsets.only(top: 6),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              decoration: BoxDecoration(
                color: (remaining < 0 ? StageTone.danger : StageTone.success)
                    .soft(context),
                borderRadius: BorderRadius.circular(Radii.sm),
              ),
              child: AmountLine(
                label: remaining < 0 ? 'Ortiqcha berilgan' : 'Qoldiq (beriladi)',
                amount: remaining.abs(),
                strong: true,
                color: (remaining < 0 ? StageTone.danger : StageTone.success)
                    .ink(context),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _PaymentRow extends StatelessWidget {
  const _PaymentRow({required this.payment, required this.onDelete});

  final PayrollPayment payment;
  final VoidCallback? onDelete;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final p = payment;
    final advance = p.kind == PaymentKind.advance;
    return Padding(
      padding: const EdgeInsets.fromLTRB(14, 8, 4, 8),
      child: Row(
        children: [
          IconTile(
            icon: advance ? Icons.add_card_rounded : Icons.payments_rounded,
            tone: advance ? StageTone.warning : StageTone.success,
            size: 36,
            radius: 10,
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  formatSom(p.amount),
                  style: theme.textTheme.titleSmall
                      ?.copyWith(fontFeatures: AppFonts.tabular),
                ),
                Text(
                  [
                    p.kind.label,
                    UzDates.dateTime(UzDates.fromMillis(p.at)),
                    if (p.method == PayMethod.karta.key) 'karta'
                    else if (p.method == PayMethod.naqd.key) 'naqd',
                    if (p.note.isNotEmpty && p.note != p.kind.label) p.note,
                  ].join(' · '),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodySmall,
                ),
              ],
            ),
          ),
          if (onDelete != null)
            IconButton(
              tooltip: t('O\'chirish'),
              onPressed: onDelete,
              icon: Icon(Icons.delete_outline_rounded,
                  color: context.colorTextTertiary),
            ),
        ],
      ),
    );
  }
}

class _DayRow extends StatelessWidget {
  const _DayRow({required this.day, required this.work, required this.earned});

  final DateTime? day;
  final WorkTally work;
  final double earned;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final d = day;
    return Padding(
      padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  d == null
                      ? '—'
                      : '${UzDates.relativeDay(d)}, ${UzDates.weekdays[d.weekday - 1]}',
                  style: theme.textTheme.titleSmall,
                ),
              ),
              Text(
                formatSom(earned),
                style: theme.textTheme.titleSmall?.copyWith(
                  color: earned > 0 ? StageTone.success.ink(context) : null,
                  fontFeatures: AppFonts.tabular,
                ),
              ),
            ],
          ),
          const SizedBox(height: 3),
          for (final l in workLines(work))
            Text.rich(
              TextSpan(children: [
                TextSpan(text: '${l.label}: ', style: theme.textTheme.bodySmall),
                TextSpan(
                  text: l.value,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: context.colorTextPrimary,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ]),
            ),
        ],
      ),
    );
  }
}

/// Maosh turini belgilash oynasi.
class _StaffPaySheet extends StatefulWidget {
  const _StaffPaySheet({required this.initial, required this.onSave});

  final StaffPay initial;
  final Future<void> Function(StaffPay pay) onSave;

  @override
  State<_StaffPaySheet> createState() => _StaffPaySheetState();
}

class _StaffPaySheetState extends State<_StaffPaySheet> {
  late SalaryType _type = widget.initial.type;
  late final _monthly = TextEditingController(
    text: widget.initial.monthly > 0 ? formatMoney(widget.initial.monthly) : '',
  );
  late final Set<PieceKind> _pieces = {...widget.initial.pieces};
  var _saving = false;
  String? _error;

  @override
  void dispose() {
    _monthly.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final monthly = parseMoney(_monthly.text);
    if (_type.hasFixed && monthly <= 0) {
      setState(() => _error = 'Oylik summani kiriting');
      return;
    }
    if (_type.hasPiece && _pieces.isEmpty) {
      setState(() => _error = 'Kamida bitta ish turini tanlang');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await widget.onSave(StaffPay(
        type: _type,
        monthly: _type.hasFixed ? monthly : 0,
        pieces: _pieces,
      ));
      if (mounted) Navigator.of(context).pop(true);
    } on PayrollException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'Saqlab bo\'lmadi. Qayta urinib ko\'ring.');
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SheetFrame(
      title: 'Maosh turi',
      subtitle: 'Hisob kalendar oyi bo\'yicha yuritiladi',
      actions: FilledButton(
        style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)),
        onPressed: _saving ? null : _save,
        child: _saving
            ? const SizedBox(
                width: 20,
                height: 20,
                child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
              )
            : const Text('Saqlash'),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final type in SalaryType.values) ...[
            _TypeOption(
              type: type,
              selected: _type == type,
              onTap: () => setState(() {
                _type = type;
                _error = null;
              }),
            ),
            const SizedBox(height: 8),
          ],
          if (_type.hasFixed) ...[
            const SizedBox(height: 8),
            MoneyField(controller: _monthly, label: 'Oylik summa'),
          ],
          if (_type.hasPiece) ...[
            const SizedBox(height: 16),
            Text('Ishbayi qaysi ishlar uchun',
                style: theme.textTheme.titleSmall),
            const SizedBox(height: 4),
            Text(
              'Narxlar "Maosh sozlamasi"da belgilanadi.',
              style: theme.textTheme.bodySmall,
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final k in PieceKind.values)
                  FilterChip(
                    avatar: Icon(k.icon, size: 18),
                    label: Text(k.label),
                    selected: _pieces.contains(k),
                    onSelected: (on) => setState(() {
                      on ? _pieces.add(k) : _pieces.remove(k);
                      _error = null;
                    }),
                  ),
              ],
            ),
          ],
          if (_error != null) ...[
            const SizedBox(height: 12),
            Text(
              _error!,
              style: theme.textTheme.bodyMedium
                  ?.copyWith(color: StageTone.danger.ink(context)),
            ),
          ],
        ],
      ),
    );
  }
}

class _TypeOption extends StatelessWidget {
  const _TypeOption({
    required this.type,
    required this.selected,
    required this.onTap,
  });

  final SalaryType type;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final color = theme.colorScheme.primary;
    return AppCard(
      onTap: onTap,
      padding: const EdgeInsets.fromLTRB(12, 12, 12, 12),
      borderColor: selected ? color : null,
      color: selected ? context.colorPrimarySoft : null,
      child: Row(
        children: [
          Icon(
            selected
                ? Icons.radio_button_checked_rounded
                : Icons.radio_button_off_rounded,
            color: selected ? color : context.colorTextTertiary,
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(type.label, style: theme.textTheme.titleSmall),
                Text(type.hint, style: theme.textTheme.bodySmall),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Avans, oylik, bonus, mukofot yoki jarima kiritish oynasi.
class _PaymentSheet extends StatefulWidget {
  const _PaymentSheet({
    required this.title,
    required this.month,
    required this.suggested,
    required this.onSave,
    this.withMethod = false,
    this.hint,
    this.noteRequired = false,
  });

  final String title;
  final DateTime month;
  final double suggested;

  /// Pul kassadan chiqadimi — naqd/karta tanlovi ko'rsatiladi.
  final bool withMethod;
  final String? hint;
  final bool noteRequired;
  final Future<void> Function(double amount, String note, PayMethod method)
      onSave;

  @override
  State<_PaymentSheet> createState() => _PaymentSheetState();
}

class _PaymentSheetState extends State<_PaymentSheet> {
  late final _amount = TextEditingController(
    text: widget.suggested > 0 ? formatMoney(widget.suggested) : '',
  );
  final _note = TextEditingController();
  var _method = PayMethod.naqd;
  var _saving = false;
  String? _error;

  @override
  void dispose() {
    _amount.dispose();
    _note.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final amount = parseMoney(_amount.text);
    if (amount <= 0) {
      setState(() => _error = 'Summani kiriting');
      return;
    }
    if (widget.noteRequired && _note.text.trim().isEmpty) {
      setState(() => _error = 'Sababini yozing');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      await widget.onSave(amount, _note.text.trim(), _method);
      if (mounted) Navigator.of(context).pop(true);
    } on PayrollException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'Saqlab bo\'lmadi. Qayta urinib ko\'ring.');
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SheetFrame(
      title: widget.title,
      subtitle: widget.hint == null
          ? '${UzDates.monthYear(widget.month)} hisobidan'
          : '${UzDates.monthYear(widget.month)} · ${widget.hint}',
      actions: FilledButton(
        style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)),
        onPressed: _saving ? null : _save,
        child: _saving
            ? const SizedBox(
                width: 20,
                height: 20,
                child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
              )
            : const Text('Saqlash'),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          MoneyField(controller: _amount, label: 'Summa', autofocus: true),
          if (widget.withMethod) ...[
            const SizedBox(height: 12),
            SegmentedButton<PayMethod>(
              segments: const [
                ButtonSegment(
                  value: PayMethod.naqd,
                  icon: Icon(Icons.payments_outlined),
                  label: Text('Naqd'),
                ),
                ButtonSegment(
                  value: PayMethod.karta,
                  icon: Icon(Icons.credit_card_rounded),
                  label: Text('Karta'),
                ),
              ],
              selected: {_method},
              onSelectionChanged: (s) => setState(() => _method = s.first),
            ),
            const SizedBox(height: 6),
            Text('Pul kassadan chiqim bo\'lib yoziladi.',
                style: theme.textTheme.bodySmall),
          ],
          const SizedBox(height: 12),
          TextField(
            controller: _note,
            maxLength: 120,
            textCapitalization: TextCapitalization.sentences,
            decoration: InputDecoration(
              labelText:
                  t(widget.noteRequired ? 'Sababi' : 'Izoh (ixtiyoriy)'),
              counterText: '',
            ),
          ),
          if (_error != null) ...[
            const SizedBox(height: 10),
            Text(
              _error!,
              style: theme.textTheme.bodyMedium
                  ?.copyWith(color: StageTone.danger.ink(context)),
            ),
          ],
        ],
      ),
    );
  }
}
