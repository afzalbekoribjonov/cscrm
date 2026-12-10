import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/system_message.dart';
import '../../services/message_center.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../ui/surfaces.dart';
import '../../utils/open_link.dart';
import '../../utils/uz_dates.dart';

/// Qo'llanma videolari — ilovadan qanday foydalanish.
///
/// Videolar Telegram botda saqlanadi: "Videoni ko'rish" botni ochadi,
/// "Start" bosilganda video keladi (saqlab yoki uzatib bo'lmaydi).
/// Ro'yxat xodimning bo'limiga qarab SERVERDA tanlanadi — dastavchik
/// yuvuvchining videolarini ko'rmaydi.
class GuidesScreen extends StatelessWidget {
  const GuidesScreen({super.key, this.fresh = const {}});

  /// Qo'ng'iroq ochilgandagi yangi videolar ([MessageCenter.guideKey]).
  final Set<String> fresh;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(title: const Text('Qo\'llanma videolari')),
      body: ListenableBuilder(
        listenable: MessageCenter.instance,
        builder: (context, _) {
          final guides = MessageCenter.instance.guides;
          if (guides.isEmpty) {
            return const EmptyState(
              icon: Icons.smart_display_outlined,
              tone: StageTone.info,
              title: 'Hozircha video yo\'q',
              message: 'Ilovadan foydalanish bo\'yicha videolar qo\'shilganda '
                  'shu yerda ko\'rinadi.',
            );
          }
          return ListView(
            padding: EdgeInsets.fromLTRB(Gap.page, 8, Gap.page,
                24 + MediaQuery.of(context).padding.bottom),
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(2, 0, 2, 12),
                child: Text(
                  '«Videoni ko\'rish» Telegram\'ni ochadi — «Start» tugmasini '
                  'bosing, video shu zahoti keladi.',
                  style: theme.textTheme.bodySmall,
                ),
              ),
              for (final g in guides) ...[
                _GuideCard(
                  guide: g,
                  fresh: fresh.contains(MessageCenter.guideKey(g)),
                ),
                const SizedBox(height: 10),
              ],
            ],
          );
        },
      ),
    );
  }
}

class _GuideCard extends StatelessWidget {
  const _GuideCard({required this.guide, required this.fresh});

  final GuideVideo guide;
  final bool fresh;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    const tone = StageTone.info;
    final duration = guide.durationLabel;
    final when = DateTime.fromMillisecondsSinceEpoch(guide.publishedAt);
    return AppCard(
      borderColor: fresh ? tone.fill.withValues(alpha: 0.45) : null,
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const IconTile(
                  icon: Icons.play_circle_outline_rounded,
                  tone: tone,
                  size: 42),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (fresh) ...[
                      const TonePill(
                          label: 'Yangi', tone: StageTone.danger, dense: true),
                      const SizedBox(height: 6),
                    ],
                    Text(guide.title, style: theme.textTheme.titleMedium),
                    const SizedBox(height: 2),
                    Text(
                      [
                        if (duration != null) duration,
                        UzDates.dateTime(when),
                      ].join(' · '),
                      style: theme.textTheme.bodySmall,
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          OutlinedButton.icon(
            onPressed: () => openExternalLink(context, guide.url),
            icon: const Icon(Icons.play_arrow_rounded),
            label: const Text('Videoni ko\'rish'),
          ),
        ],
      ),
    );
  }
}
