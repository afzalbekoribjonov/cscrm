import 'package:flutter/material.dart' hide Text;

import '../../../l10n/text.dart';
import '../../../models/payroll.dart';
import '../../../theme/app_colors.dart';
import '../../../ui/surfaces.dart';
import '../../payroll/payroll_widgets.dart';

/// Yangi xodimning maosh turi — IXTIYORIY.
///
/// "Keyinroq" tanlansa hech narsa yozilmaydi: xodimning "Maosh"
/// sahifasida "Maosh turi belgilanmagan" turadi va o'sha yerdan
/// belgilanadi. Tanlansa — xodim bilan birga BITTA yozuvda saqlanadi.
class PayEditor extends StatelessWidget {
  const PayEditor({
    super.key,
    required this.type,
    required this.monthly,
    required this.pieces,
    required this.onType,
    required this.onPiece,
    this.onMonthlyChanged,
    this.error,
    this.enabled = true,
  });

  /// `null` — "Keyinroq".
  final SalaryType? type;
  final TextEditingController monthly;
  final Set<PieceKind> pieces;
  final ValueChanged<SalaryType?> onType;
  final void Function(PieceKind kind, bool on) onPiece;
  final VoidCallback? onMonthlyChanged;
  final String? error;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t0 = type;
    return AppCard(
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              ChoiceChip(
                key: const ValueKey('pay-later'),
                label: const Text('Keyinroq'),
                selected: t0 == null,
                onSelected: enabled ? (_) => onType(null) : null,
              ),
              for (final st in SalaryType.values)
                ChoiceChip(
                  key: ValueKey('pay-${st.key}'),
                  label: Text(st.label),
                  selected: t0 == st,
                  onSelected: enabled ? (_) => onType(st) : null,
                ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            t0 == null
                ? 'Maosh turini keyin xodimning «Maosh» sahifasida '
                    'belgilaysiz.'
                : t0.hint,
            style: theme.textTheme.bodySmall?.copyWith(height: 1.3),
          ),
          if (t0 != null && t0.hasFixed) ...[
            const SizedBox(height: 14),
            MoneyField(
              controller: monthly,
              label: 'Oylik summa',
              onChanged: onMonthlyChanged,
            ),
          ],
          if (t0 != null && t0.hasPiece) ...[
            const SizedBox(height: 16),
            Text('Ishbayi qaysi ishlar uchun',
                style: theme.textTheme.titleSmall),
            const SizedBox(height: 2),
            Text(
              'Bo\'limlarga qarab tanlandi. Narxlar «Maosh sozlamasi»da '
              'belgilanadi.',
              style: theme.textTheme.bodySmall?.copyWith(height: 1.3),
            ),
            const SizedBox(height: 10),
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                for (final k in PieceKind.values)
                  FilterChip(
                    key: ValueKey('piece-${k.key}'),
                    avatar: Icon(k.icon, size: 18),
                    label: Text(k.label),
                    selected: pieces.contains(k),
                    onSelected: enabled ? (on) => onPiece(k, on) : null,
                  ),
              ],
            ),
          ],
          if (error != null) ...[
            const SizedBox(height: 12),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(Icons.error_outline_rounded,
                    size: 18, color: StageTone.danger.ink(context)),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    error!,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: StageTone.danger.ink(context),
                      fontWeight: FontWeight.w600,
                    ),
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
