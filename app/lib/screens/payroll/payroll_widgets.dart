import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/employee.dart';
import '../../models/payroll.dart';
import '../../models/work_section.dart';
import '../../services/payroll_service.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../ui/sheets.dart';
import '../../ui/surfaces.dart';
import '../../utils/money.dart';
import '../../utils/uz_dates.dart';
import '../../widgets/stream_error_view.dart';

/// Maosh ma'lumoti o'qilmadi. Baza qoidalari hali yangilanmagan bo'lsa —
/// texnik xato emas, oddiy tushuntirish.
class PayrollUnavailable extends StatelessWidget {
  const PayrollUnavailable({super.key, required this.error, this.onRetry});

  final Object error;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final e = error;
    if (e is PayrollException && e.unavailable) {
      return const EmptyState(
        icon: Icons.hourglass_top_rounded,
        tone: StageTone.info,
        title: 'Maosh bo\'limi tez orada ishlaydi',
        message: 'Tizim yangilanmoqda. Birozdan keyin qayta oching.',
      );
    }
    return StreamErrorView(error: e, onRetry: onRetry);
  }
}

/// Kichik izoh qatori (ikonka + matn).
class InfoNote extends StatelessWidget {
  const InfoNote({
    super.key,
    required this.icon,
    required this.text,
    this.tone = StageTone.info,
  });

  final IconData icon;
  final String text;
  final StageTone tone;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
      decoration: BoxDecoration(
        color: tone.soft(context),
        borderRadius: BorderRadius.circular(Radii.md),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 18, color: tone.ink(context)),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              text,
              style: Theme.of(context)
                  .textTheme
                  .bodySmall
                  ?.copyWith(color: tone.ink(context), height: 1.35),
            ),
          ),
        ],
      ),
    );
  }
}

/// Pul kiritish maydoni: "1 500" + "so'm".
class MoneyField extends StatelessWidget {
  const MoneyField({
    super.key,
    required this.controller,
    required this.label,
    this.onChanged,
    this.autofocus = false,
  });

  final TextEditingController controller;
  final String label;
  final VoidCallback? onChanged;
  final bool autofocus;

  @override
  Widget build(BuildContext context) {
    return TextField(
      controller: controller,
      autofocus: autofocus,
      onChanged: (_) => onChanged?.call(),
      keyboardType: TextInputType.number,
      inputFormatters: const [MoneyInputFormatter(maxDigits: 10)],
      style: const TextStyle(
        fontWeight: FontWeight.w700,
        fontFeatures: AppFonts.tabular,
      ),
      decoration: InputDecoration(
        isDense: true,
        labelText: t(label),
        hintText: '0',
        suffixText: t('so\'m'),
      ),
    );
  }
}

/// ‹ Noyabr 2026 › — oy tanlagich. Kelajak oyga o'tib bo'lmaydi.
///
/// O'rtasi bosilsa — yil bo'yicha oylar kalendari ochiladi. [greenMonths]
/// ("2026-12" ko'rinishidagi kalitlar) — maoshi to'liq berilib YOPILGAN
/// oylar: kalendarda yashil (foydalanuvchi talabi, 2026-12-09).
class MonthSwitcher extends StatelessWidget {
  const MonthSwitcher({
    super.key,
    required this.month,
    required this.onChanged,
    this.now,
    this.greenMonths = const {},
  });

  final DateTime month;
  final ValueChanged<DateTime> onChanged;
  final DateTime? now;
  final Set<String> greenMonths;

  @override
  Widget build(BuildContext context) {
    final today = now ?? DateTime.now();
    final canNext = DateTime(month.year, month.month)
        .isBefore(DateTime(today.year, today.month));
    final theme = Theme.of(context);
    final closed = greenMonths.contains(monthKey(month));
    final isCurrent = month.year == today.year && month.month == today.month;
    return AppCard(
      padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
      color: closed ? StageTone.success.soft(context) : null,
      child: Row(
        children: [
          IconButton(
            tooltip: t('Oldingi oy'),
            onPressed: () => onChanged(DateTime(month.year, month.month - 1)),
            icon: const Icon(Icons.chevron_left_rounded),
          ),
          Expanded(
            child: InkWell(
              borderRadius: BorderRadius.circular(Radii.sm),
              onTap: () async {
                final picked = await showMonthGrid(
                  context,
                  selected: month,
                  now: today,
                  greenMonths: greenMonths,
                );
                if (picked != null) onChanged(picked);
              },
              child: Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Column(
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        Flexible(
                          child: Text(
                            UzDates.monthYear(month),
                            textAlign: TextAlign.center,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.titleMedium?.copyWith(
                              color: closed
                                  ? StageTone.success.ink(context)
                                  : null,
                            ),
                          ),
                        ),
                        const SizedBox(width: 4),
                        Icon(Icons.expand_more_rounded,
                            size: 18, color: context.colorTextTertiary),
                      ],
                    ),
                    if (closed || isCurrent)
                      Text(
                        closed ? 'Oy yopilgan — maosh berilgan' : 'Joriy oy',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: closed ? StageTone.success.ink(context) : null,
                          fontWeight: closed ? FontWeight.w700 : null,
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
          IconButton(
            tooltip: t('Keyingi oy'),
            onPressed: canNext
                ? () => onChanged(DateTime(month.year, month.month + 1))
                : null,
            icon: const Icon(Icons.chevron_right_rounded),
          ),
        ],
      ),
    );
  }
}

/// Yil bo'yicha oylar kalendari: yopilgan oylar yashil, kelajak oylar
/// tanlanmaydi.
Future<DateTime?> showMonthGrid(
  BuildContext context, {
  required DateTime selected,
  DateTime? now,
  Set<String> greenMonths = const {},
}) =>
    showAppSheet<DateTime>(
      context,
      (_) => _MonthGrid(
        selected: selected,
        now: now ?? DateTime.now(),
        greenMonths: greenMonths,
      ),
    );

class _MonthGrid extends StatefulWidget {
  const _MonthGrid({
    required this.selected,
    required this.now,
    required this.greenMonths,
  });

  final DateTime selected;
  final DateTime now;
  final Set<String> greenMonths;

  @override
  State<_MonthGrid> createState() => _MonthGridState();
}

class _MonthGridState extends State<_MonthGrid> {
  late int _year = widget.selected.year;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final now = widget.now;
    return SheetFrame(
      title: 'Oyni tanlang',
      subtitle: 'Yashil — maoshi berilib yopilgan oylar',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              IconButton(
                tooltip: t('Oldingi yil'),
                onPressed: () => setState(() => _year--),
                icon: const Icon(Icons.chevron_left_rounded),
              ),
              Expanded(
                child: Text(
                  '$_year-yil',
                  textAlign: TextAlign.center,
                  style: theme.textTheme.titleMedium,
                ),
              ),
              IconButton(
                tooltip: t('Keyingi yil'),
                onPressed:
                    _year < now.year ? () => setState(() => _year++) : null,
                icon: const Icon(Icons.chevron_right_rounded),
              ),
            ],
          ),
          const SizedBox(height: 8),
          for (var r = 0; r < 4; r++)
            Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: Row(
                children: [
                  for (var c = 0; c < 3; c++) ...[
                    if (c > 0) const SizedBox(width: 8),
                    Expanded(child: _cell(context, r * 3 + c + 1)),
                  ],
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _cell(BuildContext context, int m) {
    final theme = Theme.of(context);
    final month = DateTime(_year, m);
    final future = month.isAfter(DateTime(widget.now.year, widget.now.month));
    final green = widget.greenMonths.contains(monthKey(month));
    final selected =
        widget.selected.year == _year && widget.selected.month == m;
    final current = widget.now.year == _year && widget.now.month == m;
    final tone = StageTone.success;
    return Material(
      color: green
          ? tone.fill
          : selected
              ? context.colorPrimarySoft
              : context.colorSurfaceMuted,
      borderRadius: BorderRadius.circular(Radii.md),
      child: InkWell(
        borderRadius: BorderRadius.circular(Radii.md),
        onTap: future ? null : () => Navigator.of(context).pop(month),
        child: Container(
          height: 56,
          alignment: Alignment.center,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(Radii.md),
            border: selected || current
                ? Border.all(
                    color: green ? Colors.white : AppColors.primary,
                    width: selected ? 2 : 1.2,
                  )
                : null,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                UzDates.monthName(m),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodyMedium?.copyWith(
                  fontWeight: FontWeight.w700,
                  color: green
                      ? Colors.white
                      : future
                          ? context.colorTextTertiary.withValues(alpha: 0.5)
                          : null,
                ),
              ),
              if (green)
                const Icon(Icons.check_circle_rounded,
                    size: 14, color: Colors.white),
            ],
          ),
        ),
      ),
    );
  }
}

/// Maosh turi belgisi.
class SalaryTypePill extends StatelessWidget {
  const SalaryTypePill({super.key, required this.pay});

  final StaffPay? pay;

  @override
  Widget build(BuildContext context) {
    final p = pay;
    if (p == null) {
      return const TonePill(
          label: 'Sozlanmagan', tone: StageTone.warning, dense: true);
    }
    final tone = switch (p.type) {
      SalaryType.piece => StageTone.washing,
      SalaryType.fixed => StageTone.packaging,
      SalaryType.mixed => StageTone.brand,
    };
    return TonePill(label: p.type.label, tone: tone, dense: true);
  }
}

/// Hisob qatori: chapda nom (va izoh), o'ngda summa. Summa hech qachon
/// kesilmaydi — nom ikki qatorga tushadi.
class AmountLine extends StatelessWidget {
  const AmountLine({
    super.key,
    required this.label,
    required this.amount,
    this.caption,
    this.negative = false,
    this.strong = false,
    this.color,
  });

  final String label;
  final String? caption;
  final double amount;

  /// Ayiriladigan summa ("−9 000 so'm").
  final bool negative;
  final bool strong;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final text =
        negative && amount > 0 ? '−${formatSom(amount)}' : formatSom(amount);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  style: strong
                      ? theme.textTheme.titleSmall
                      : theme.textTheme.bodyMedium,
                ),
                if (caption != null && caption!.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 1),
                    child: Text(caption!, style: theme.textTheme.bodySmall),
                  ),
              ],
            ),
          ),
          const SizedBox(width: 12),
          Text(
            text,
            maxLines: 1,
            softWrap: false,
            style: (strong
                    ? theme.textTheme.titleMedium
                    : theme.textTheme.bodyMedium
                        ?.copyWith(fontWeight: FontWeight.w700))
                ?.copyWith(
              color: color ??
                  (negative && amount > 0
                      ? StageTone.danger.ink(context)
                      : null),
              fontFeatures: AppFonts.tabular,
            ),
          ),
        ],
      ),
    );
  }
}

/// Maosh ro'yxatidagi bo'lim: nomi va undagi xodimlar.
class PayrollDepartment {
  const PayrollDepartment({
    required this.title,
    required this.icon,
    required this.tone,
    required this.rows,
    required this.roles,
  });

  final String title;
  final IconData icon;
  final StageTone tone;
  final List<MonthPayroll> rows;

  /// Xodim → uning BOSHQA bo'limlari (qisqa nom). Bir odam bir necha ish
  /// qilsa — u asosiy bo'limida bir marta chiqadi, qolganlari belgi.
  final Map<String, List<String>> roles;
}

/// Ish turi → bo'lim.
const _pieceSection = {
  PieceKind.wash: WorkSection.yuvish,
  PieceKind.pack: WorkSection.qadoqlash,
  PieceKind.courier: WorkSection.yetgazma,
  PieceKind.dispatch: WorkSection.yangi,
};

/// Maosh sozlanmagan xodim uchun — vakolatlar bo'yicha. "Buyurtma qabul
/// qilish" eng oxirida: u ko'pchilikka QO'SHIMCHA vakolat sifatida
/// beriladi.
const _sectionFallback = [
  WorkSection.yuvish,
  WorkSection.qadoqlash,
  WorkSection.yetgazma,
  WorkSection.ombor,
  WorkSection.yangi,
];

/// Xodimning asosiy bo'limi.
///
/// Ilgari vakolatlar tartibidagi birinchisi olinardi — buyurtma qabul
/// qilish vakolati bor yuvuvchi ham "Dispetcherlar" ga tushib qolardi.
/// Endi:
///  1. shu oy qaysi ishidan ko'proq ishlab topgan bo'lsa — o'sha;
///  2. hali ishlamagan bo'lsa — maoshida yoqilgan ish turi;
///  3. maosh sozlanmagan bo'lsa — vakolatlari.
WorkSection? _primarySection(MonthPayroll r, Set<WorkSection> sections) {
  final w = r.work;
  final earned = {
    PieceKind.wash: w.washNet,
    PieceKind.pack: w.packPay,
    PieceKind.courier: w.courierPay,
    PieceKind.dispatch: w.dispatcherPay,
  };
  final kinds = r.pay?.activePieces ?? const <PieceKind>{};
  PieceKind? best;
  for (final k in PieceKind.values) {
    if (!kinds.contains(k) || earned[k]! <= 0) continue;
    if (best == null || earned[k]! > earned[best]!) best = k;
  }
  if (best != null) return _pieceSection[best];
  for (final k in PieceKind.values) {
    if (kinds.contains(k)) return _pieceSection[k];
  }
  for (final s in _sectionFallback) {
    if (sections.contains(s)) return s;
  }
  return null;
}

const _departmentOrder = [
  WorkSection.yangi,
  WorkSection.yuvish,
  WorkSection.qadoqlash,
  WorkSection.yetgazma,
  WorkSection.ombor,
];

(String, IconData, StageTone) _departmentLook(WorkSection? s) => switch (s) {
      WorkSection.yangi => (
          'Dispetcherlar',
          Icons.support_agent_rounded,
          StageTone.info
        ),
      WorkSection.yuvish => (
          'Yuvuvchilar',
          Icons.local_laundry_service_rounded,
          StageTone.washing
        ),
      WorkSection.qadoqlash => (
          'Qadoqlovchilar',
          Icons.inventory_2_rounded,
          StageTone.packaging
        ),
      WorkSection.yetgazma => (
          'Dastavchiklar',
          Icons.moped_rounded,
          StageTone.pickup
        ),
      WorkSection.ombor => (
          'Omborxona',
          Icons.warehouse_rounded,
          StageTone.warehouse
        ),
      null => ('Boshqalar', Icons.person_outline_rounded, StageTone.neutral),
    };

/// Oylik hisoblarni xodimlarning asosiy bo'limi bo'yicha guruhlaydi.
List<PayrollDepartment> payrollDepartments(
  List<MonthPayroll> rows,
  List<Employee> employees,
) {
  final byId = {for (final e in employees) e.id: e};
  final grouped = <WorkSection?, List<MonthPayroll>>{};
  final roles = <WorkSection?, Map<String, List<String>>>{};
  for (final r in rows) {
    final sections = byId[r.employeeId]?.sections ?? const <WorkSection>{};
    final primary = _primarySection(r, sections);
    grouped.putIfAbsent(primary, () => []).add(r);
    final others = [
      for (final s in _departmentOrder)
        if (s != primary && sections.contains(s)) s.shortLabel,
    ];
    if (others.isNotEmpty) (roles[primary] ??= {})[r.employeeId] = others;
  }
  return [
    for (final s in [..._departmentOrder, null])
      if (grouped[s] != null)
        () {
          final (title, icon, tone) = _departmentLook(s);
          return PayrollDepartment(
            title: title,
            icon: icon,
            tone: tone,
            rows: grouped[s]!,
            roles: roles[s] ?? const {},
          );
        }(),
  ];
}
