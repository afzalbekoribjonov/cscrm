import 'package:flutter/material.dart' hide Text;

import '../l10n/text.dart';
import '../theme/app_colors.dart';
import '../theme/app_theme.dart';

/// Yorlig'i yonida soni bo'lgan tab ("Navbatda 12").
class CountTab extends StatelessWidget {
  const CountTab({
    super.key,
    required this.label,
    required this.count,
    this.tone = StageTone.brand,
  });

  final String label;
  final int count;
  final StageTone tone;

  @override
  Widget build(BuildContext context) {
    return Tab(
      height: 44,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(label),
          if (count > 0) ...[
            const SizedBox(width: 6),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 1),
              decoration: BoxDecoration(
                color: tone.soft(context),
                borderRadius: BorderRadius.circular(99),
              ),
              child: Text(
                '$count',
                style: TextStyle(
                  fontFamily: AppFonts.sans,
                  fontSize: 12.5,
                  fontWeight: FontWeight.w700,
                  fontFeatures: AppFonts.tabular,
                  color: tone.ink(context),
                ),
              ),
            ),
          ],
        ],
      ),
    );
  }
}
