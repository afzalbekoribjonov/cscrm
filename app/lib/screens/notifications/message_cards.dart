import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/system_message.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../ui/surfaces.dart';
import '../../utils/open_link.dart';
import '../../utils/uz_dates.dart';

/// Qo'ng'iroq (🔔) ekranidagi kartalar: oddiy xabar, reklama banneri,
/// yangi versiya va qo'llanma videolari bo'limi.

IconData actionIcon(MessageAction action) => switch (action.type) {
      'video' => Icons.play_circle_outline_rounded,
      'release' => Icons.download_rounded,
      _ => Icons.open_in_new_rounded,
    };

(StageTone, IconData) _kindLook(SystemMessage m) => switch (m.kind) {
      'eslatma' => (StageTone.warning, Icons.notifications_active_outlined),
      'taklif' => (StageTone.success, Icons.local_offer_outlined),
      _ => (StageTone.brand, Icons.campaign_outlined),
    };

/// Oddiy xabar.
class MessageCard extends StatelessWidget {
  const MessageCard({super.key, required this.message, required this.fresh});

  final SystemMessage message;
  final bool fresh;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final (tone, icon) = _kindLook(message);
    final when = DateTime.fromMillisecondsSinceEpoch(message.createdAt);
    final action = message.action;

    return AppCard(
      borderColor: fresh ? tone.fill.withValues(alpha: 0.45) : null,
      padding: const EdgeInsets.all(14),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          IconTile(icon: icon, tone: tone, size: 42),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    TonePill(label: message.kindLabel, tone: tone, dense: true),
                    if (fresh) ...[
                      const SizedBox(width: 6),
                      const TonePill(
                          label: 'Yangi', tone: StageTone.danger, dense: true),
                    ],
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(
                        UzDates.dateTime(when),
                        style: theme.textTheme.bodySmall,
                        textAlign: TextAlign.end,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Text(message.title, style: theme.textTheme.titleMedium),
                const SizedBox(height: 4),
                Text(
                  message.body,
                  style: theme.textTheme.bodyMedium
                      ?.copyWith(color: context.colorTextSecondary),
                ),
                if (action != null) ...[
                  const SizedBox(height: 10),
                  OutlinedButton.icon(
                    onPressed: () => openExternalLink(context, action.url),
                    icon: Icon(actionIcon(action), size: 20),
                    label: Text(action.label),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// "Reklama" — rangli banner. Ilova ochilganda bir marta oynada ham
/// chiqadi ([PromoSheet]).
class PromoBanner extends StatelessWidget {
  const PromoBanner({
    super.key,
    required this.message,
    this.fresh = false,
    this.showDate = true,
  });

  final SystemMessage message;
  final bool fresh;
  final bool showDate;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final when = DateTime.fromMillisecondsSinceEpoch(message.createdAt);
    final action = message.action;
    const onBrand = Colors.white;

    return Container(
      padding: const EdgeInsets.fromLTRB(18, 16, 18, 18),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(Radii.lg),
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [AppColors.primaryDark, AppColors.brand, Color(0xFF0098E0)],
        ),
        boxShadow: [
          BoxShadow(
            color: AppColors.brand.withValues(alpha: 0.16),
            blurRadius: 10,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              _GlassPill(label: message.kindLabel),
              if (fresh) ...[
                const SizedBox(width: 6),
                const _GlassPill(label: 'Yangi', strong: true),
              ],
              const SizedBox(width: 8),
              Expanded(
                child: showDate
                    ? Text(
                        UzDates.dateTime(when),
                        style: theme.textTheme.bodySmall
                            ?.copyWith(color: onBrand.withValues(alpha: 0.8)),
                        textAlign: TextAlign.end,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      )
                    : const SizedBox.shrink(),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Text(
            message.title,
            style: theme.textTheme.titleLarge?.copyWith(
              color: onBrand,
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 6),
          Text(
            message.body,
            style: theme.textTheme.bodyMedium
                ?.copyWith(color: onBrand.withValues(alpha: 0.92), height: 1.4),
          ),
          if (action != null) ...[
            const SizedBox(height: 14),
            FilledButton.icon(
              style: FilledButton.styleFrom(
                backgroundColor: onBrand,
                foregroundColor: AppColors.primaryDark,
                iconColor: AppColors.primaryDark,
              ),
              onPressed: () => openExternalLink(context, action.url),
              icon: Icon(actionIcon(action), size: 20),
              label: Text(action.label),
            ),
          ],
        ],
      ),
    );
  }
}

class _GlassPill extends StatelessWidget {
  const _GlassPill({required this.label, this.strong = false});

  final String label;
  final bool strong;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3),
      decoration: BoxDecoration(
        color: strong
            ? Colors.white
            : Colors.white.withValues(alpha: 0.2),
        borderRadius: BorderRadius.circular(Radii.pill),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontFamily: AppFonts.sans,
          color: strong ? AppColors.primaryDark : Colors.white,
          fontWeight: FontWeight.w700,
          fontSize: 11.5,
          height: 1.2,
        ),
      ),
    );
  }
}

/// Yangi versiya — eng tepada. Faqat eski ilovada chiqadi.
class ReleaseCard extends StatelessWidget {
  const ReleaseCard({super.key, required this.release, required this.fresh});

  final AppRelease release;
  final bool fresh;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    const tone = StageTone.success;
    return AppCard(
      borderColor: tone.fill.withValues(alpha: fresh ? 0.6 : 0.35),
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const IconTile(
                  icon: Icons.system_update_rounded, tone: tone, size: 42),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        const TonePill(
                            label: 'Yangi versiya', tone: tone, dense: true),
                        if (fresh) ...[
                          const SizedBox(width: 6),
                          const TonePill(
                              label: 'Yangi',
                              tone: StageTone.danger,
                              dense: true),
                        ],
                      ],
                    ),
                    const SizedBox(height: 8),
                    Text('CSCRM ${release.version}',
                        style: theme.textTheme.titleMedium),
                    if (release.notes.trim().isNotEmpty) ...[
                      const SizedBox(height: 4),
                      Text(
                        release.notes.trim(),
                        style: theme.textTheme.bodyMedium
                            ?.copyWith(color: context.colorTextSecondary),
                      ),
                    ],
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          FilledButton.icon(
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(46),
              backgroundColor: AppColors.success,
            ),
            onPressed: () => openExternalLink(context, release.url),
            icon: const Icon(Icons.download_rounded),
            label: const Text('Yuklab olish'),
          ),
          const SizedBox(height: 8),
          Text(
            'Telegram ochiladi: «Start» tugmasini bosing — bot faylni '
            'yuboradi. Faylni ochib, «O\'rnatish»ni bosing. Ma\'lumotlaringiz '
            'saqlanib qoladi.',
            style: theme.textTheme.bodySmall,
          ),
        ],
      ),
    );
  }
}

/// Qo'llanma videolari bo'limiga kirish.
class GuidesEntry extends StatelessWidget {
  const GuidesEntry({
    super.key,
    required this.total,
    required this.fresh,
    required this.onTap,
  });

  final int total;
  final int fresh;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    const tone = StageTone.info;
    return AppCard(
      onTap: onTap,
      borderColor: fresh > 0 ? tone.fill.withValues(alpha: 0.45) : null,
      padding: const EdgeInsets.all(14),
      child: Row(
        children: [
          const IconTile(
              icon: Icons.smart_display_outlined, tone: tone, size: 42),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Qo\'llanma videolari',
                    style: theme.textTheme.titleMedium),
                const SizedBox(height: 2),
                Text(
                  'Ilovadan qanday foydalanish — $total ta video',
                  style: theme.textTheme.bodySmall,
                ),
              ],
            ),
          ),
          if (fresh > 0) ...[
            TonePill(
                label: '$fresh ta yangi', tone: StageTone.danger, dense: true),
            const SizedBox(width: 4),
          ],
          Icon(Icons.chevron_right_rounded, color: context.colorTextTertiary),
        ],
      ),
    );
  }
}
