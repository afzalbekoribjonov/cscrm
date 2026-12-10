import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/cash.dart';
import '../../models/expense.dart';
import '../../services/cash_center.dart';
import '../../services/expense_service.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../ui/money_calendar.dart';
import '../../ui/sheets.dart';
import '../../ui/surfaces.dart';
import '../../utils/date_utils.dart';
import '../../utils/money.dart';
import '../../utils/month_groups.dart';
import '../../utils/uz_dates.dart';
import '../../widgets/stream_error_view.dart';
import '../expenses/expense_categories_sheet.dart';
import '../expenses/expense_form.dart';

/// Chiqimlar — KALENDAR ko'rinishida.
///
///  * Oylar tasmasi — har bir oyning jami chiqimi, bosilsa o'sha oy.
///  * Kalendar — har bir kun katagida o'sha kungi chiqim ("180 ming"),
///    ko'p sarf qilingan kun to'qroq rangda.
///  * Turkumlar bo'yicha taqsimot — bosilsa ro'yxatda faqat o'sha
///    turkum qoladi (eski, turkumsiz chiqimlar — "Boshqa").
///  * Pastda — tanlangan kunning (yoki butun oyning) yozuvlari.
///
/// Dastlab oxirgi 6 oy yuklanadi; eskiroq oyga o'tilganda oraliq
/// kengayadi (butun tarix bir yo'la yuklanmaydi).
class ExpensesScreen extends StatefulWidget {
  const ExpensesScreen({
    super.key,
    required this.currentUserId,
    required this.currentUserName,
    this.handAllowed = true,
    @visibleForTesting this.expensesOf,
    @visibleForTesting this.categoriesOf,
    @visibleForTesting this.now,
  });

  final String currentUserId;
  final String currentUserName;

  /// Xodim qo'lidagi pulidan chiqim qila oladi ("O'z pulidan chiqim").
  final bool handAllowed;

  /// Faqat sinov/rasm uchun — bazasiz namunaviy chiqimlar.
  final Stream<List<Expense>> Function(DateTime from, DateTime to)? expensesOf;
  final Stream<List<ExpenseCategory>> Function()? categoriesOf;
  final DateTime Function()? now;

  @override
  State<ExpensesScreen> createState() => _ExpensesScreenState();
}

class _ExpensesScreenState extends State<ExpensesScreen> {
  static const _window = 6;
  static const _maxMonths = 36;

  late final _service = ExpenseService();
  DateTime get _now => widget.now?.call() ?? DateTime.now();

  late DateTime _month = DateTime(_now.year, _now.month);
  DateTime? _selected;

  /// Tanlangan turkum (null — hammasi).
  String? _category;

  late final Stream<List<ExpenseCategory>> _categories =
      (widget.categoriesOf?.call() ?? _service.streamCategories())
          .asBroadcastStream();
  List<ExpenseCategory> _categoryList = ExpenseCategory.defaults;

  /// Yuklangan oraliqning boshi (oy).
  late DateTime _from = DateTime(_now.year, _now.month - (_window - 1));
  late Stream<List<Expense>> _stream = _build();

  DateTime get _oldest => DateTime(_now.year, _now.month - (_maxMonths - 1));

  Stream<List<Expense>> _build() {
    final to = endOfDay(_now);
    return widget.expensesOf?.call(_from, to) ??
        _service.streamExpensesBetween(_from, to);
  }

  @override
  void initState() {
    super.initState();
    _categories.listen(
      (v) {
        if (mounted) setState(() => _categoryList = v);
      },
      onError: (Object _) {},
    );
  }

  void _showMonth(DateTime m) {
    setState(() {
      _month = DateTime(m.year, m.month);
      _selected = null;
      if (_month.isBefore(_from)) {
        _from = _month;
        _stream = _build();
      }
    });
  }

  Future<void> _openForm({Expense? expense}) async {
    final saved = await showExpenseForm(
      context,
      userId: widget.currentUserId,
      userName: widget.currentUserName,
      expense: expense,
      service: _service,
      categories: _categories,
      handAllowed: widget.handAllowed,
    );
    if (saved == true && mounted) {
      showResult(context, expense == null ? 'Chiqim qo\'shildi' : 'Saqlandi');
    } else if (saved == false && mounted) {
      showResult(context, 'Chiqim o\'chirildi');
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final now = _now;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Chiqimlar'),
        actions: [
          // Turkumlarni faqat EGA boshqaradi (yangi qoidalar bilan).
          ValueListenableBuilder<bool>(
            valueListenable: CashCenter.instance.ready,
            builder: (context, ready, _) => ready && CashCenter.instance.isOwner
                ? IconButton(
                    tooltip: t('Turkumlar'),
                    icon: const Icon(Icons.category_outlined),
                    onPressed: () => showExpenseCategories(
                      context,
                      categories: _categoryList,
                      service: _service,
                    ),
                  )
                : const SizedBox.shrink(),
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton(
        tooltip: t('Chiqim qo\'shish'),
        onPressed: () => _openForm(),
        child: const Icon(Icons.add_rounded, size: 30),
      ),
      body: StreamBuilder<List<Expense>>(
        stream: _stream,
        builder: (context, snapshot) {
          if (snapshot.hasError) return StreamErrorView(error: snapshot.error!);
          if (!snapshot.hasData) {
            return const Center(child: CircularProgressIndicator());
          }
          final all = snapshot.data!;
          final groups = groupByMonth<Expense>(
            all,
            at: (e) => e.spentAt,
            amount: (e) => e.amount,
          );
          final monthTotals = <DateTime, double>{
            DateTime(now.year, now.month): 0,
            for (final g in groups) g.month: g.total,
          };
          final inMonth = groups
                  .where((g) =>
                      g.month.year == _month.year && g.month.month == _month.month)
                  .firstOrNull
                  ?.items ??
              const <Expense>[];
          final byDay = <int, double>{};
          final countByDay = <int, int>{};
          for (final e in inMonth) {
            final d = UzDates.fromMillis(e.spentAt).day;
            byDay[d] = (byDay[d] ?? 0) + e.amount;
            countByDay[d] = (countByDay[d] ?? 0) + 1;
          }
          final selected = _selected;
          final inScope = selected == null
              ? inMonth
              : inMonth
                  .where((e) => isSameDay(UzDates.fromMillis(e.spentAt), selected))
                  .toList();
          final known = {for (final c in _categoryList) c.id};
          String keyOf(Expense e) =>
              known.contains(e.categoryKey) ? e.categoryKey : ExpenseCategory.otherId;
          final category = _category;
          final shown = category == null
              ? inScope
              : inScope.where((e) => keyOf(e) == category).toList();
          final byCategory = <String, double>{};
          for (final e in inScope) {
            byCategory[keyOf(e)] = (byCategory[keyOf(e)] ?? 0) + e.amount;
          }
          final shownTotal = shown.fold<double>(0, (s, e) => s + e.amount);
          final todayTotal = all
              .where((e) => isSameDay(UzDates.fromMillis(e.spentAt), now))
              .fold<double>(0, (s, e) => s + e.amount);
          final monthTotal = monthTotals[_month] ?? 0;

          return ListView(
            padding: EdgeInsets.fromLTRB(Gap.page, 4, Gap.page,
                100 + MediaQuery.of(context).padding.bottom),
            children: [
              AppCard(
                padding: const EdgeInsets.all(16),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('${UzDates.monthYear(_month)} chiqimi',
                              style: theme.textTheme.bodySmall),
                          FittedBox(
                            fit: BoxFit.scaleDown,
                            alignment: Alignment.centerLeft,
                            child: Text(
                              formatSom(monthTotal),
                              style: theme.textTheme.headlineSmall?.copyWith(
                                color: StageTone.danger.ink(context),
                                fontFeatures: AppFonts.tabular,
                              ),
                            ),
                          ),
                          Text('${inMonth.length} ta chiqim',
                              style: theme.textTheme.bodySmall),
                        ],
                      ),
                    ),
                    Container(width: 1, height: 52, color: context.colorBorder),
                    const SizedBox(width: 16),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('Bugun', style: theme.textTheme.bodySmall),
                        Text(
                          formatSom(todayTotal),
                          style: theme.textTheme.titleMedium?.copyWith(
                            fontFeatures: AppFonts.tabular,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              MonthTotalsStrip(
                months: monthTotals,
                selected: _month,
                tone: StageTone.danger,
                onSelected: _showMonth,
              ),
              const SizedBox(height: 12),
              MoneyCalendar(
                month: _month,
                totals: byDay,
                counts: countByDay,
                tone: StageTone.danger,
                selected: selected,
                now: now,
                canGoBack: _month.isAfter(_oldest),
                onMonthChanged: _showMonth,
                onDaySelected: (d) => setState(() => _selected = d),
              ),
              if (byCategory.isNotEmpty) ...[
                const SizedBox(height: 18),
                SectionHeader(
                  title: 'Turkumlar bo\'yicha',
                  subtitle: selected == null
                      ? UzDates.monthYear(_month)
                      : UzDates.relativeDay(selected, now: now),
                ),
                _CategoryBreakdown(
                  categories: _categoryList,
                  totals: byCategory,
                  selected: category,
                  onSelected: (id) => setState(
                      () => _category = _category == id ? null : id),
                ),
              ],
              const SizedBox(height: 18),
              SectionHeader(
                title: [
                  selected == null
                      ? '${UzDates.monthYear(_month)} — barcha chiqimlar'
                      : '${UzDates.relativeDay(selected, now: now)}, '
                          '${UzDates.weekdays[selected.weekday - 1]}',
                  if (category != null)
                    _categoryList
                            .where((c) => c.id == category)
                            .firstOrNull
                            ?.name ??
                        'Boshqa',
                ].join(' · '),
                subtitle: shown.isEmpty
                    ? null
                    : '${shown.length} ta · ${formatSom(shownTotal)}',
                actionLabel: category != null
                    ? 'Hammasi'
                    : selected == null
                        ? null
                        : 'Butun oy',
                onAction: category != null
                    ? () => setState(() => _category = null)
                    : selected == null
                        ? null
                        : () => setState(() => _selected = null),
              ),
              if (shown.isEmpty)
                AppCard(
                  child: Row(
                    children: [
                      const IconTile(
                          icon: Icons.receipt_long_outlined,
                          tone: StageTone.neutral),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Text(
                          selected == null
                              ? 'Bu oyda chiqim yozilmagan. Har bir sarfni "+" '
                                  'tugmasi orqali yozing.'
                              : 'Bu kunda chiqim yo\'q.',
                          style: theme.textTheme.bodyMedium,
                        ),
                      ),
                    ],
                  ),
                )
              else
                AppCard(
                  padding: EdgeInsets.zero,
                  child: Column(
                    children: [
                      for (var i = 0; i < shown.length; i++) ...[
                        if (i > 0)
                          Divider(height: 1, indent: 14, color: context.colorBorder),
                        _ExpenseRow(
                          expense: shown[i],
                          category: _categoryList
                              .where((c) => c.id == keyOf(shown[i]))
                              .firstOrNull,
                          onTap: () => _openForm(expense: shown[i]),
                        ),
                      ],
                    ],
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}

class _ExpenseRow extends StatelessWidget {
  const _ExpenseRow({
    required this.expense,
    required this.category,
    required this.onTap,
  });

  final Expense expense;
  final ExpenseCategory? category;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final e = expense;
    final day = UzDates.fromMillis(e.spentAt);
    final c = category;
    final source = switch (e.source) {
      ExpenseSource.kassa =>
        'kassadan${e.method == PayMethod.karta ? ' (karta)' : ''}',
      ExpenseSource.hand =>
        '${e.employeeName.isEmpty ? 'xodim' : e.employeeName} qo\'lidan',
      ExpenseSource.personal => 'shaxsiy pulidan',
      null => null,
    };
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 10, 14, 10),
        child: Row(
          children: [
            IconTile(
              icon: c?.icon ?? Icons.more_horiz_rounded,
              tone: StageTone.danger,
              size: 38,
              radius: 11,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    e.title,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.titleSmall,
                  ),
                  const SizedBox(height: 2),
                  Text(
                    [
                      if (c != null && c.name != e.title) c.name,
                      UzDates.relativeDay(day),
                      if (e.createdByName.isNotEmpty)
                        e.createdByName == 'Admin'
                            ? 'Boshqaruvchi'
                            : e.createdByName,
                      if (source != null) source,
                      if (e.note.isNotEmpty) e.note,
                    ].join(' · '),
                    maxLines: 3,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.bodySmall,
                  ),
                ],
              ),
            ),
            const SizedBox(width: 10),
            Text(
              formatSom(e.amount),
              style: theme.textTheme.titleSmall?.copyWith(
                fontFeatures: AppFonts.tabular,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Turkumlar bo'yicha taqsimot: nomi, summasi va ulushi (bitta rangdagi
/// chiziq — miqdor). Bosilsa ro'yxatda faqat o'sha turkum qoladi.
class _CategoryBreakdown extends StatelessWidget {
  const _CategoryBreakdown({
    required this.categories,
    required this.totals,
    required this.selected,
    required this.onSelected,
  });

  final List<ExpenseCategory> categories;
  final Map<String, double> totals;
  final String? selected;
  final ValueChanged<String> onSelected;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final rows = [
      for (final c in categories)
        if ((totals[c.id] ?? 0) > 0) (category: c, sum: totals[c.id]!),
    ]..sort((a, b) => b.sum.compareTo(a.sum));
    final total = rows.fold<double>(0, (s, r) => s + r.sum);
    final max = rows.isEmpty ? 1.0 : rows.first.sum;
    const tone = StageTone.danger;
    return AppCard(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Column(
        children: [
          for (final r in rows)
            InkWell(
              onTap: () => onSelected(r.category.id),
              child: Container(
                color: selected == r.category.id ? tone.soft(context) : null,
                padding: const EdgeInsets.fromLTRB(14, 8, 14, 8),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Row(
                      children: [
                        Icon(r.category.icon,
                            size: 18, color: context.colorTextSecondary),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            r.category.name,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodyMedium?.copyWith(
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                        Text(
                          '${(r.sum / total * 100).round()}%',
                          style: theme.textTheme.bodySmall?.copyWith(
                            fontFeatures: AppFonts.tabular,
                          ),
                        ),
                        const SizedBox(width: 10),
                        Text(
                          formatSom(r.sum),
                          style: theme.textTheme.bodyMedium?.copyWith(
                            fontWeight: FontWeight.w700,
                            fontFeatures: AppFonts.tabular,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(4),
                      child: LinearProgressIndicator(
                        value: max <= 0 ? 0 : r.sum / max,
                        minHeight: 6,
                        color: tone.fill,
                        backgroundColor: context.colorSurfaceMuted,
                      ),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}
