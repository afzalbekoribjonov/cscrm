import 'package:flutter/material.dart' hide Text;

import '../l10n/text.dart';
import '../theme/app_colors.dart';
import '../theme/app_theme.dart';
import '../utils/money.dart';

/// "Ishxonam qoidalari" (2026-12-10): xodim qo'lidagi pul belgilangan
/// chegaradan oshdi.
///
///  * [self] — xodimning o'ziga ("Faoliyatim"): "kassaga topshiring";
///  * aks holda — boshqaruvchiga: "kassaga topshirishi kerak".
class HandLimitNote extends StatelessWidget {
  const HandLimitNote({super.key, required this.limit, this.self = false});

  final int limit;
  final bool self;

  @override
  Widget build(BuildContext context) {
    final ink = StageTone.danger.ink(context);
    return Container(
      padding: const EdgeInsets.fromLTRB(10, 8, 10, 8),
      decoration: BoxDecoration(
        color: StageTone.danger.soft(context),
        borderRadius: BorderRadius.circular(Radii.sm),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(Icons.warning_amber_rounded, size: 18, color: ink),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              self
                  ? 'Qo\'lingizdagi pul chegaradan '
                      '(${formatSom(limit.toDouble())}) oshdi — '
                      'kassaga topshiring.'
                  : 'Chegaradan (${formatSom(limit.toDouble())}) oshdi — '
                      'kassaga topshirishi kerak.',
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                    color: ink,
                    fontWeight: FontWeight.w600,
                  ),
            ),
          ),
        ],
      ),
    );
  }
}
