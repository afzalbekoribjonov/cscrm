import 'package:flutter/material.dart' hide Text;

import '../l10n/text.dart';
import '../theme/app_colors.dart';
import '../theme/app_theme.dart';
import '../utils/money.dart';
import '../utils/service_tally.dart';

/// Xizmatlar bo'yicha qatorlar:
///
///   Gilam: 145 m² 984 000 so'm
///   Yakandoz: kichik: 2 ta 100 000 so'm | katta: 1 ta 80 000 so'm
///
/// Summalar kichikroq va yashil. Matn sig'masa keyingi qatorga o'tadi —
/// hech qachon kesilib qolmaydi.
class ServiceLines extends StatelessWidget {
  const ServiceLines({
    super.key,
    required this.rows,
    this.empty = 'Hali yo\'q',
    this.showSums = true,
    this.dense = false,
  });

  final List<ServiceRow> rows;
  final String empty;
  final bool showSums;
  final bool dense;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    if (rows.isEmpty) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: Text(
          empty,
          style: theme.textTheme.bodyMedium
              ?.copyWith(color: context.colorTextTertiary),
        ),
      );
    }
    final base = (dense ? theme.textTheme.bodyMedium : theme.textTheme.bodyLarge)
        ?.copyWith(fontFeatures: AppFonts.tabular, height: 1.35);
    final sumStyle = theme.textTheme.bodySmall?.copyWith(
      color: StageTone.success.ink(context),
      fontWeight: FontWeight.w700,
      fontFeatures: AppFonts.tabular,
    );
    final sep = TextStyle(color: context.colorTextTertiary);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final row in rows)
          Padding(
            padding: EdgeInsets.symmetric(vertical: dense ? 2 : 3),
            child: Text.rich(
              TextSpan(
                style: base,
                children: [
                  TextSpan(
                    text: '${row.name}: ',
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  for (var i = 0; i < row.parts.length; i++) ...[
                    if (i > 0) TextSpan(text: '  |  ', style: sep),
                    TextSpan(text: row.parts[i].$1),
                    if (showSums && row.parts[i].$2 > 0)
                      TextSpan(
                        text: '  ${formatSom(row.parts[i].$2)}',
                        style: sumStyle,
                      ),
                  ],
                ],
              ),
            ),
          ),
      ],
    );
  }
}
