import 'dart:async';

import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/app_user.dart';
import '../../models/cash.dart';
import '../../services/cash_center.dart';
import '../../services/cash_service.dart';
import '../../services/policy_service.dart';
import '../../services/staff_directory.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../ui/range_picker.dart';
import '../../ui/sheets.dart';
import '../../ui/surfaces.dart';
import '../../utils/money.dart';
import '../../utils/uz_dates.dart';
import '../payroll/payroll_widgets.dart' show MoneyField;
import 'accept_cash.dart';

/// Ishxona kassasi.
///
///  * Tepada — kassadagi pul (naqd va karta alohida + jami) va xodimlar
///    qo'lidagi, hali qabul qilinmagan pul.
///  * Kalendar bo'yicha (odatda "Bugun") — kirim, chiqim va har bir
///    harakat: kim, qachon, nima uchun.
///  * Qo'lda kirim yoki chiqim qo'shish.
///
/// Qoldiq yig'ilib boradi: chiqimlar, maosh va qo'lda kiritilgan
/// harakatlar uni o'zgartiradi.
class KassaScreen extends StatefulWidget {
  const KassaScreen({super.key, required this.user, this.moves, this.now});

  final AppUser user;

  /// Sinov uchun — harakatlar manbai.
  final Stream<List<CashMove>> Function(DateRange range)? moves;
  final DateTime? now;

  @override
  State<KassaScreen> createState() => _KassaScreenState();
}

class _KassaScreenState extends State<KassaScreen> {
  late DateRange _range = DateRange.today(now: widget.now);
  StreamSubscription<List<CashMove>>? _sub;
  List<CashMove>? _moves;
  Object? _error;

  @override
  void initState() {
    super.initState();
    StaffDirectory.instance.ensure();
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
      _moves = null;
      _error = null;
    });
    final source = widget.moves ??
        (DateRange r) => CashService().streamMoves(r.from, r.to);
    _sub = source(_range).listen(
      (list) => setState(() {
        _moves = list..sort((a, b) => b.at.compareTo(a.at));
        _error = null;
      }),
      onError: (Object e) => setState(() => _error = e),
    );
  }

  Future<void> _manual({required bool income}) async {
    final result = await showAppSheet<_ManualResult>(
      context,
      (_) => _ManualSheet(income: income),
    );
    if (result == null || !mounted) return;
    try {
      await CashService().manual(
        income: income,
        amount: result.amount,
        method: result.method,
        note: result.note,
        byId: widget.user.id,
        byName: widget.user.historyName,
      );
      if (mounted) {
        showResult(
          context,
          income
              ? '${formatSom(result.amount)} kassaga kirim qilindi'
              : '${formatSom(result.amount)} kassadan chiqim qilindi',
        );
      }
    } catch (_) {
      if (mounted) {
        showResult(context, 'Saqlanmadi. Qayta urinib ko\'ring.', error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final bottom = MediaQuery.paddingOf(context).bottom;
    final cash = CashCenter.instance;
    // Ega — 2026-12 qoidalari bilan; kassir (`kassa` vakolati) — 2026-12-10
    // qoidalari bilan (kassani o'qishga ruxsat). Qo'lda kirim/chiqim faqat
    // EGADA — kassir pulni faqat qabul qiladi.
    return ListenableBuilder(
      listenable: Listenable.merge([cash.ready, cash.cashierReady]),
      builder: (context, _) {
        final owner = cash.isOwner;
        final ready = owner ? cash.ready.value : cash.cashierReady.value;
        return Scaffold(
        appBar: AppBar(title: const Text('Kassa')),
        bottomNavigationBar: ready && owner
            ? Container(
                padding:
                    EdgeInsets.fromLTRB(Gap.page, 10, Gap.page, 12 + bottom),
                decoration: BoxDecoration(
                  color: context.colorSurface,
                  border: Border(top: BorderSide(color: context.colorBorder)),
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size(0, 52),
                          foregroundColor: StageTone.danger.ink(context),
                        ),
                        onPressed: () => _manual(income: false),
                        icon: const Icon(Icons.remove_circle_outline_rounded),
                        label: const Text('Chiqim'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: FilledButton.icon(
                        style: FilledButton.styleFrom(
                          minimumSize: const Size(0, 52),
                          backgroundColor: StageTone.success.fill,
                        ),
                        onPressed: () => _manual(income: true),
                        icon: const Icon(Icons.add_circle_outline_rounded),
                        label: const Text('Kirim'),
                      ),
                    ),
                  ],
                ),
              )
            : null,
        body: !ready
            ? const EmptyState(
                icon: Icons.account_balance_wallet_outlined,
                title: 'Kassa tez orada ishlaydi',
                message: 'Kassa hisobi baza qoidalari yangilangach '
                    'ishlay boshlaydi. Shundan keyingi barcha to\'lovlar '
                    'shu yerda yig\'iladi.',
              )
            : ListView(
                padding: EdgeInsets.fromLTRB(Gap.page, 4, Gap.page, 24),
                children: [
                  const _BalanceHero(),
                  const SizedBox(height: 12),
                  _HandsCard(user: widget.user),
                  const SizedBox(height: 18),
                  RangeBar(
                    value: _range,
                    now: widget.now,
                    onChanged: (r) {
                      if (r == _range) return;
                      _range = r;
                      _load();
                    },
                  ),
                  const SizedBox(height: 12),
                  if (_error != null)
                    AppCard(
                      child: Text(
                        'Harakatlar yuklanmadi. Internetni tekshiring.',
                        style: Theme.of(context).textTheme.bodyLarge,
                      ),
                    )
                  else if (_moves == null)
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 40),
                      child: Center(child: CircularProgressIndicator()),
                    )
                  else ...[
                    _PeriodSummary(summary: CashSummary.of(_moves!)),
                    const SizedBox(height: 18),
                    SectionHeader(
                      title: 'Harakatlar',
                      subtitle:
                          _moves!.isEmpty ? null : '${_moves!.length} ta yozuv',
                    ),
                    if (_moves!.isEmpty)
                      const AppCard(
                        child: Text('Bu davrda kassada harakat bo\'lmagan.'),
                      )
                    else
                      _MovesList(moves: _moves!),
                  ],
                ],
              ),
        );
      },
    );
  }
}

// ---------------------------------------------------------------------------

class _BalanceHero extends StatelessWidget {
  const _BalanceHero();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ValueListenableBuilder<CashBalance>(
      valueListenable: CashCenter.instance.balance,
      builder: (context, b, _) {
        final k = b.kassa;
        return Container(
          padding: const EdgeInsets.fromLTRB(18, 16, 18, 16),
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(Radii.lg),
            gradient: const LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [Color(0xFF0E7A3B), Color(0xFF16A34A)],
            ),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Kassadagi pul',
                style: theme.textTheme.bodyMedium
                    ?.copyWith(color: Colors.white.withValues(alpha: 0.85)),
              ),
              const SizedBox(height: 2),
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Text(
                  formatSom(k.total),
                  style: theme.textTheme.displaySmall?.copyWith(
                    color: Colors.white,
                    fontWeight: FontWeight.w800,
                    fontFeatures: AppFonts.tabular,
                  ),
                ),
              ),
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: _HeroPart(
                        label: 'Naqd',
                        value: k.naqd,
                        icon: Icons.payments_outlined),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _HeroPart(
                        label: 'Karta',
                        value: k.karta,
                        icon: Icons.credit_card_rounded),
                  ),
                ],
              ),
            ],
          ),
        );
      },
    );
  }
}

class _HeroPart extends StatelessWidget {
  const _HeroPart(
      {required this.label, required this.value, required this.icon});

  final String label;
  final double value;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.fromLTRB(10, 8, 10, 8),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.14),
        borderRadius: BorderRadius.circular(Radii.sm),
      ),
      child: Row(
        children: [
          Icon(icon, size: 18, color: Colors.white),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  style: theme.textTheme.labelSmall
                      ?.copyWith(color: Colors.white.withValues(alpha: 0.85)),
                ),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(
                    formatSom(value),
                    style: theme.textTheme.titleSmall?.copyWith(
                      color: Colors.white,
                      fontWeight: FontWeight.w700,
                      fontFeatures: AppFonts.tabular,
                    ),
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

/// Xodimlar qo'lidagi (hali qabul qilinmagan) pul.
class _HandsCard extends StatelessWidget {
  const _HandsCard({required this.user});

  final AppUser user;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ValueListenableBuilder<CashBalance>(
      valueListenable: CashCenter.instance.balance,
      builder: (context, b, _) {
        final hands = [
          for (final h in b.hands.values)
            if (h.hasMoney) h,
        ]..sort((a, b) => b.total.compareTo(a.total));
        if (hands.isEmpty) {
          return AppCard(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
            child: Row(
              children: [
                const IconTile(
                    icon: Icons.verified_rounded, tone: StageTone.success),
                const SizedBox(width: 12),
                Expanded(
                  child: Text(
                    'Hamma pul kassada — xodimlar qo\'lida qabul '
                    'qilinmagan pul yo\'q.',
                    style: theme.textTheme.bodyMedium,
                  ),
                ),
              ],
            ),
          );
        }
        final total = hands.fold<double>(0, (a, h) => a + h.total);
        return AppCard(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 8),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text('Qo\'llarda (qabul qilinmagan)',
                        style: theme.textTheme.titleSmall),
                  ),
                  Text(
                    formatSom(total),
                    style: theme.textTheme.titleSmall?.copyWith(
                      color: StageTone.warning.ink(context),
                      fontWeight: FontWeight.w800,
                      fontFeatures: AppFonts.tabular,
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              for (var i = 0; i < hands.length; i++) ...[
                if (i > 0) Divider(height: 14, color: context.colorBorder),
                _HandRow(
                  hand: hands[i],
                  name: hands[i].employeeId == user.id
                      ? (user.isManager ? 'Siz (boshqaruvchi)' : 'Siz')
                      : StaffDirectory.instance
                              .byId(hands[i].employeeId)
                              ?.fullName ??
                          (hands[i].name.isEmpty ? 'Xodim' : hands[i].name),
                  user: user,
                ),
              ],
            ],
          ),
        );
      },
    );
  }
}

class _HandRow extends StatelessWidget {
  const _HandRow({required this.hand, required this.name, required this.user});

  final HandBalance hand;
  final String name;
  final AppUser user;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final m = hand.money;
    // Ism va summa tepada, naqd/karta ostida, tugma eng pastda to'liq
    // kenglikda — tor ekranda ham hech narsa kesilmaydi.
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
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
                  style: theme.textTheme.bodyLarge
                      ?.copyWith(fontWeight: FontWeight.w600),
                ),
              ),
              const SizedBox(width: 8),
              Text(
                formatSom(m.total),
                style: theme.textTheme.bodyLarge?.copyWith(
                  color: m.total >= 1 ? null : StageTone.danger.ink(context),
                  fontWeight: FontWeight.w700,
                  fontFeatures: AppFonts.tabular,
                ),
              ),
            ],
          ),
          Text(
            'Naqd\u00a0${formatMoney(m.naqd)} · '
            'Karta\u00a0${formatMoney(m.karta)}',
            style: theme.textTheme.bodySmall
                ?.copyWith(fontFeatures: AppFonts.tabular),
          ),
          // "Ishxonam qoidalari": qo'ldagi pul chegarasi.
          if (PolicyCenter.instance.value.overHandLimit(m.total)) ...[
            const SizedBox(height: 6),
            Align(
              alignment: Alignment.centerLeft,
              child: TonePill(
                label: 'Chegaradan oshdi '
                    '(${formatSom(PolicyCenter.instance.value.handLimit.toDouble())})',
                tone: StageTone.danger,
                icon: Icons.warning_amber_rounded,
                dense: true,
              ),
            ),
          ],
          if (m.total >= 1) ...[
            const SizedBox(height: 8),
            FilledButton.tonalIcon(
              style: FilledButton.styleFrom(
                visualDensity: VisualDensity.compact,
              ),
              onPressed: () => confirmAcceptCash(
                context,
                hand: hand,
                user: user,
                displayName: name,
              ),
              icon: const Icon(Icons.download_done_rounded, size: 18),
              label: const Text('Kassaga qabul qilish'),
            ),
          ],
        ],
      ),
    );
  }
}

class _PeriodSummary extends StatelessWidget {
  const _PeriodSummary({required this.summary});

  final CashSummary summary;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    Widget cell(String label, CashPair v, StageTone tone, String sign) =>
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
                  style: theme.textTheme.labelMedium?.copyWith(
                    color: tone.ink(context),
                    fontWeight: FontWeight.w700,
                  ),
                ),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(
                    '$sign${formatSom(v.total)}',
                    style: theme.textTheme.titleMedium?.copyWith(
                      color: tone.ink(context),
                      fontWeight: FontWeight.w800,
                      fontFeatures: AppFonts.tabular,
                    ),
                  ),
                ),
                // Ikki qator — ikkala katak bir xil balandlikda turadi.
                Text(
                  'naqd\u00a0${formatMoney(v.naqd)}\n'
                  'karta\u00a0${formatMoney(v.karta)}',
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: tone.ink(context),
                    fontFeatures: AppFonts.tabular,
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
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            cell('Kirim', summary.inflow, StageTone.success, '+'),
            const SizedBox(width: 10),
            cell('Chiqim', summary.outflow, StageTone.danger, '−'),
          ],
        ),
        if (summary.collected.total >= 1) ...[
          const SizedBox(height: 8),
          Text(
            'Shu davrda xodimlar mijozlardan ${formatSom(summary.collected.total)} '
            'oldi (qabul qilingani kirimda).',
            style: theme.textTheme.bodySmall,
          ),
        ],
      ],
    );
  }
}

class _MovesList extends StatelessWidget {
  const _MovesList({required this.moves});

  final List<CashMove> moves;

  @override
  Widget build(BuildContext context) {
    // Kunlar bo'yicha guruh.
    final groups = <String, List<CashMove>>{};
    for (final m in moves) {
      final d = UzDates.fromMillis(m.at);
      groups.putIfAbsent(UzDates.date(d), () => []).add(m);
    }
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final g in groups.entries) ...[
          Padding(
            padding: const EdgeInsets.fromLTRB(4, 8, 4, 6),
            child: Text(
              g.key,
              style: theme.textTheme.labelLarge
                  ?.copyWith(color: context.colorTextSecondary),
            ),
          ),
          AppCard(
            padding: EdgeInsets.zero,
            child: Column(
              children: [
                for (var i = 0; i < g.value.length; i++) ...[
                  if (i > 0) Divider(height: 1, color: context.colorBorder),
                  _MoveTile(move: g.value[i]),
                ],
              ],
            ),
          ),
        ],
      ],
    );
  }
}

class _MoveTile extends StatelessWidget {
  const _MoveTile({required this.move});

  final CashMove move;

  (IconData, StageTone) get _look => switch (move.kind) {
        CashMoveKind.collect => (Icons.payments_rounded, StageTone.info),
        CashMoveKind.accept => (Icons.download_done_rounded, StageTone.success),
        CashMoveKind.income => (Icons.add_circle_rounded, StageTone.success),
        CashMoveKind.withdraw => (Icons.outbound_rounded, StageTone.warning),
        CashMoveKind.expense => (Icons.receipt_long_rounded, StageTone.danger),
        CashMoveKind.expenseBack => (Icons.undo_rounded, StageTone.neutral),
        CashMoveKind.salary => (Icons.badge_rounded, StageTone.packaging),
        CashMoveKind.salaryBack => (Icons.undo_rounded, StageTone.neutral),
      };

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (icon, tone) = _look;
    final kassa = move.kassaDelta;
    final hand = move.handDelta;
    // Kassaga ta'sir qilmagan (faqat qo'ldagi) harakat — kulrang.
    final delta = kassa != 0 ? kassa : hand;
    final positive = delta > 0;
    final subtitle = [
      if (move.employeeName.isNotEmpty) move.employeeName,
      if (move.category.isNotEmpty) move.category,
      if (move.orderId != null) '№${move.orderId}',
      move.method.label,
      if (kassa == 0 && hand != 0) 'qo\'lda',
    ].join(' · ');
    return Padding(
      padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          IconTile(icon: icon, tone: tone, size: 38, radius: 11),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  move.note.isNotEmpty && move.kind != CashMoveKind.collect
                      ? '${move.kind.label}: ${move.note}'
                      : move.kind.label,
                  maxLines: 3,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodyLarge
                      ?.copyWith(fontWeight: FontWeight.w600),
                ),
                Text(
                  subtitle,
                  maxLines: 3,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodySmall,
                ),
                Text(
                  '${UzDates.time(UzDates.fromMillis(move.at))}'
                  '${move.byName.isEmpty ? '' : ' · ${move.byName}'}',
                  style: theme.textTheme.labelSmall
                      ?.copyWith(color: context.colorTextTertiary),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Text(
            '${positive ? '+' : '−'}${formatMoney(delta.abs())}',
            style: theme.textTheme.titleSmall?.copyWith(
              color: kassa == 0
                  ? context.colorTextSecondary
                  : positive
                      ? StageTone.success.ink(context)
                      : StageTone.danger.ink(context),
              fontWeight: FontWeight.w800,
              fontFeatures: AppFonts.tabular,
            ),
          ),
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Qo'lda kirim / chiqim

class _ManualResult {
  const _ManualResult(this.amount, this.method, this.note);
  final double amount;
  final PayMethod method;
  final String note;
}

class _ManualSheet extends StatefulWidget {
  const _ManualSheet({required this.income});

  final bool income;

  @override
  State<_ManualSheet> createState() => _ManualSheetState();
}

class _ManualSheetState extends State<_ManualSheet> {
  final _amount = TextEditingController();
  final _note = TextEditingController();
  var _method = PayMethod.naqd;
  String? _error;

  @override
  void dispose() {
    _amount.dispose();
    _note.dispose();
    super.dispose();
  }

  void _submit() {
    final amount = parseMoney(_amount.text);
    if (amount <= 0) {
      setState(() => _error = 'Summani kiriting');
      return;
    }
    if (_note.text.trim().isEmpty) {
      setState(() => _error = 'Izoh yozing — nima uchun?');
      return;
    }
    Navigator.of(context)
        .pop(_ManualResult(amount, _method, _note.text.trim()));
  }

  @override
  Widget build(BuildContext context) {
    final income = widget.income;
    return SheetFrame(
      title: income ? 'Kassaga kirim' : 'Kassadan chiqim',
      subtitle: income
          ? 'Masalan: egasi kassaga pul qo\'ydi'
          : 'Masalan: egasi pul oldi (xarajat emas — xarajat '
              '"Chiqimlar"da yoziladi)',
      actions: FilledButton(
        style: FilledButton.styleFrom(
          minimumSize: const Size.fromHeight(52),
          backgroundColor:
              income ? StageTone.success.fill : StageTone.danger.fill,
        ),
        onPressed: _submit,
        child: Text(income ? 'Kirim qilish' : 'Chiqim qilish'),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          MoneyField(controller: _amount, label: 'Summa', autofocus: true),
          const SizedBox(height: 14),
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
          const SizedBox(height: 14),
          TextField(
            controller: _note,
            maxLength: 200,
            textCapitalization: TextCapitalization.sentences,
            decoration: InputDecoration(
              labelText: t('Izoh'),
              hintText: t(income ? 'Kimdan, nima uchun' : 'Kimga, nima uchun'),
            ),
          ),
          if (_error != null)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Text(
                _error!,
                style: TextStyle(color: StageTone.danger.ink(context)),
              ),
            ),
        ],
      ),
    );
  }
}
