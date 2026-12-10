import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/app_user.dart';
import '../../models/order_status.dart';
import '../../models/payroll.dart';
import '../../services/policy_service.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../ui/range_picker.dart';
import '../../ui/surfaces.dart';
import '../../utils/money.dart';
import '../../utils/my_work_stats.dart';
import '../../utils/order_sections.dart';
import '../../utils/uz_dates.dart';
import '../../widgets/order_table.dart' show orderStatusVisual;
import '../../widgets/stage_visuals.dart';
import '../orders/order_detail_screen.dart';

/// "Faoliyatim" ko'rsatkichi — bosilganda ochiladigan ro'yxat.
enum WorkListKind {
  pickedUp(
    'Olib keldim',
    'Bu davrda olib kelgan buyurtmangiz yo\'q',
    Icons.moped_rounded,
    StageTone.pickup,
  ),
  delivered(
    'Yetgazdim',
    'Bu davrda topshirgan buyurtmangiz yo\'q',
    Icons.task_alt_rounded,
    StageTone.delivered,
  ),
  created(
    'Qabul qildim',
    'Bu davrda qabul qilgan buyurtmangiz yo\'q',
    Icons.support_agent_rounded,
    StageTone.info,
  ),
  dispatched(
    'Topshirildi',
    'Bu davrda qabul qilganlaringizdan topshirilgani yo\'q',
    Icons.task_alt_rounded,
    StageTone.delivered,
  ),
  washed(
    'Yuvdim',
    'Bu davrda yuvgan xizmatingiz yo\'q',
    Icons.local_laundry_service_rounded,
    StageTone.washing,
  ),
  rewash(
    'Qayta yuvish',
    'Bu davrda qayta yuvishga qaytgan xizmat yo\'q',
    Icons.replay_rounded,
    StageTone.rewash,
  ),
  packed(
    'Qadoqladim',
    'Bu davrda qadoqlagan xizmatingiz yo\'q',
    Icons.inventory_2_rounded,
    StageTone.packaging,
  );

  const WorkListKind(this.title, this.empty, this.icon, this.tone);

  final String title;
  final String empty;
  final IconData icon;
  final StageTone tone;

  /// Xizmatlar ro'yxatimi (buyurtmalar emas).
  bool get isItems => this == washed || this == rewash || this == packed;

  List<WorkRow> rowsOf(WorkLists l) => switch (this) {
        WorkListKind.pickedUp => l.pickedUp,
        WorkListKind.delivered => l.delivered,
        WorkListKind.created => l.created,
        WorkListKind.dispatched => l.dispatched,
        WorkListKind.washed => l.washed,
        WorkListKind.rewash => l.rewashed,
        WorkListKind.packed => l.packed,
      };
}

/// Tanlangan davrdagi buyurtmalar (yoki xizmatlar) va har biridan
/// tushgan ulush. Ro'yxat jonli: "Faoliyatim" ma'lumoti yangilansa —
/// shu yerda ham yangilanadi.
class MyWorkListScreen extends StatelessWidget {
  const MyWorkListScreen({
    super.key,
    required this.kind,
    required this.lists,
    required this.range,
    required this.user,
    required this.showShares,
    this.now,
  });

  final WorkListKind kind;
  final ValueListenable<WorkLists?> lists;
  final DateRange range;
  final AppUser user;

  /// Ulushlar ko'rsatiladimi ("Ishbayini xodimga ko'rsatish" va maosh
  /// turi shu ishni o'z ichiga olsa).
  final bool showShares;
  final DateTime? now;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final today = now ?? DateTime.now();
    final bottom = MediaQuery.paddingOf(context).bottom;
    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(kind.title),
            Text(range.label(now: today), style: theme.textTheme.bodySmall),
          ],
        ),
      ),
      body: ValueListenableBuilder<WorkLists?>(
        valueListenable: lists,
        builder: (context, l, _) {
          if (l == null) {
            return const Center(child: CircularProgressIndicator());
          }
          final rows = kind.rowsOf(l);
          if (rows.isEmpty) {
            return EmptyState(
              icon: kind.icon,
              tone: kind.tone,
              title: kind.empty,
              message: range.label(now: today),
            );
          }
          final children = <Widget>[
            _Summary(
              kind: kind,
              rows: rows,
              showShares: showShares,
            ),
            const SizedBox(height: 14),
          ];
          final multiDay = !range.isSingleDay;
          String? lastDay;
          for (final r in rows) {
            if (multiDay && r.day != lastDay) {
              lastDay = r.day;
              children.add(_DayHeader(
                day: r.day,
                rows: [
                  for (final x in rows)
                    if (x.day == r.day) x,
                ],
                showShares: showShares,
                now: today,
              ));
            }
            children
              ..add(_RowTile(
                row: r,
                kind: kind,
                user: user,
                showShares: showShares,
                now: today,
              ))
              ..add(const SizedBox(height: 8));
          }
          return ListView(
            padding: EdgeInsets.fromLTRB(Gap.page, 8, Gap.page, 24 + bottom),
            children: children,
          );
        },
      ),
    );
  }
}

// ---------------------------------------------------------------------------

String _unitWord(WorkListKind kind) => kind.isItems ? 'xizmat' : 'buyurtma';

String _pct(double v) => v == v.roundToDouble()
    ? '${v.toInt()}%'
    : '${v.toString().replaceAll('.', ',')}%';

/// Manfiy summa haqiqiy minus belgisi bilan: "−29 000 so'm".
String _money(double v) => v < 0 ? '−${formatSom(-v)}' : formatSom(v);

String _signed(double v) => v < 0 ? '−${formatSom(-v)}' : '+${formatSom(v)}';

/// Ro'yxat boshidagi yig'indi.
class _Summary extends StatelessWidget {
  const _Summary({
    required this.kind,
    required this.rows,
    required this.showShares,
  });

  final WorkListKind kind;
  final List<WorkRow> rows;
  final bool showShares;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final t = WorkRowTotals.of(rows);
    final notes = <(String, StageTone, IconData)>[
      if (showShares && t.pending > 0)
        (
          '${t.pending} tasining narxi hali to\'liq aniqlanmagan — ulush '
              'tez orada qo\'shiladi',
          StageTone.warning,
          Icons.schedule_rounded,
        ),
      if (showShares && t.expected > 0)
        (
          'Topshirilganda yana ≈ ${formatSom(t.expected)} yoziladi',
          StageTone.info,
          Icons.hourglass_bottom_rounded,
        ),
      if (showShares && rows.any((r) => r.approx))
        (
          '≈ — 2026-12-10 dan oldingi ish: joriy foizdan taxminiy',
          StageTone.neutral,
          Icons.info_outline_rounded,
        ),
    ];
    final deduction = kind == WorkListKind.rewash;
    return AppCard(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              IconTile(icon: kind.icon, tone: kind.tone, size: 40, radius: 12),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${t.count} ta',
                      style: theme.textTheme.headlineSmall?.copyWith(
                        fontWeight: FontWeight.w800,
                        fontFeatures: AppFonts.tabular,
                      ),
                    ),
                    Text(
                      _unitWord(kind),
                      style: theme.textTheme.bodySmall
                          ?.copyWith(color: context.colorTextSecondary),
                    ),
                  ],
                ),
              ),
              if (showShares)
                Flexible(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text(
                        deduction ? 'Ushlanma' : 'Ulush',
                        style: theme.textTheme.bodySmall
                            ?.copyWith(color: context.colorTextSecondary),
                      ),
                      FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.centerRight,
                        child: Text(
                          _money(t.credited),
                          style: theme.textTheme.titleLarge?.copyWith(
                            color: t.credited < 0
                                ? StageTone.danger.ink(context)
                                : StageTone.success.ink(context),
                            fontWeight: FontWeight.w800,
                            fontFeatures: AppFonts.tabular,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
            ],
          ),
          for (final n in notes) ...[
            const SizedBox(height: 10),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(n.$3, size: 16, color: _noteInk(context, n.$2)),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    n.$1,
                    style: theme.textTheme.bodySmall
                        ?.copyWith(color: _noteInk(context, n.$2)),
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

Color _noteInk(BuildContext context, StageTone tone) =>
    tone == StageTone.neutral ? context.colorTextSecondary : tone.ink(context);

/// Ko'p kunlik davrda — kun sarlavhasi: sana, soni va ulush.
class _DayHeader extends StatelessWidget {
  const _DayHeader({
    required this.day,
    required this.rows,
    required this.showShares,
    required this.now,
  });

  final String day;
  final List<WorkRow> rows;
  final bool showShares;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final date = dayFromKey(day);
    final t = WorkRowTotals.of(rows);
    final label = date == null
        ? day
        : '${UzDates.relativeDay(date, now: now)}, '
            '${UzDates.weekdays[date.weekday - 1].toLowerCase()}';
    return Padding(
      padding: const EdgeInsets.fromLTRB(4, 8, 4, 8),
      child: Row(
        children: [
          Expanded(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.titleSmall,
            ),
          ),
          const SizedBox(width: 8),
          Text(
            showShares
                ? '${t.count} ta · ${_money(t.credited)}'
                : '${t.count} ta',
            style: theme.textTheme.bodySmall?.copyWith(
              color: context.colorTextSecondary,
              fontFeatures: AppFonts.tabular,
            ),
          ),
        ],
      ),
    );
  }
}

/// Bitta qator: buyurtma (yoki xizmat), holati, summa va ulush.
///
/// Ulush sarlavha qatorida (o'ngda); mijoz, holat va tafsilot — butun
/// kenglikda (tor ekranda ham so'z bo'linmaydi).
class _RowTile extends StatelessWidget {
  const _RowTile({
    required this.row,
    required this.kind,
    required this.user,
    required this.showShares,
    required this.now,
  });

  final WorkRow row;
  final WorkListKind kind;
  final AppUser user;
  final bool showShares;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final o = row.order;
    final item = row.item;
    final status = item != null
        ? ItemStage.of(item).visual
        : orderStatusVisual(o, placeOf(o, PolicyCenter.instance.value, now));
    final customer = o.customerName.trim().isEmpty ? 'Mijoz' : o.customerName;
    final title =
        item == null ? o.code : '${o.code}/${item.key} · ${item.productName}';
    final subtitle = item == null
        ? customer
        : [customer, if (item.hajm.isNotEmpty) item.hajm].join(' · ');
    final detail = _detail();

    return AppCard(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
      onTap: () => Navigator.of(context).push(MaterialPageRoute<void>(
        builder: (_) => OrderDetailScreen(orderId: o.id, user: user),
      )),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.only(top: 1),
                  child: Text(
                    title,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: theme.textTheme.titleSmall?.copyWith(
                      fontWeight: FontWeight.w800,
                      fontFeatures: AppFonts.tabular,
                    ),
                  ),
                ),
              ),
              if (showShares) ...[
                const SizedBox(width: 10),
                _ShareBadge(row: row),
              ],
            ],
          ),
          const SizedBox(height: 2),
          Text(
            subtitle,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: theme.textTheme.bodyMedium,
          ),
          const SizedBox(height: 6),
          Wrap(
            spacing: 8,
            runSpacing: 4,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              TonePill(
                label: row.deduction ? 'Qayta yuvishga qaytdi' : status.label,
                tone: row.deduction ? StageTone.danger : status.tone,
                dense: true,
                dot: true,
              ),
              if (detail.isNotEmpty)
                Text(
                  detail,
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: context.colorTextSecondary,
                    fontFeatures: AppFonts.tabular,
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }

  /// "14:20 · 90 000 so'm × 5%", "2 marta · 340 000 so'm × 5%".
  String _detail() {
    final parts = <String>[];
    final at = row.at;
    if (at != null && at > 0) {
      final d = DateTime.fromMillisecondsSinceEpoch(at);
      final sameDay = dayKey(d) == row.day;
      parts.add(sameDay ? UzDates.time(d) : UzDates.dateTime(d, now: now));
    }
    if (kind == WorkListKind.delivered && row.count > 1) {
      parts.add('${row.count} marta');
    }
    if (row.item == null) {
      if (row.sum > 0) {
        final money = formatSom(row.sum);
        parts.add(
            showShares && row.pct > 0 ? '$money × ${_pct(row.pct)}' : money);
      } else if (row.order.status != OrderStatus.yetgazildi) {
        parts.add('narx aniqlanmagan');
      }
    } else if (row.sum > 0) {
      parts.add(formatSom(row.sum));
    } else if (!row.item!.isMeasured) {
      parts.add('o\'lchanmagan');
    }
    return parts.join(' · ');
  }
}

/// O'ngdagi ulush: yozilgan, tez orada, topshirilganda yoki ushlanma.
class _ShareBadge extends StatelessWidget {
  const _ShareBadge({required this.row});

  final WorkRow row;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    Widget caption(String text, StageTone tone) => Padding(
          padding: const EdgeInsets.only(top: 2),
          child: Text(
            text,
            style:
                theme.textTheme.labelSmall?.copyWith(color: tone.ink(context)),
          ),
        );

    final children = <Widget>[];
    switch (row.state) {
      case ShareState.pending:
        children.add(const TonePill(
          label: 'tez orada',
          tone: StageTone.warning,
          icon: Icons.schedule_rounded,
          dense: true,
        ));
      case ShareState.onDelivery:
        children
          ..add(const TonePill(
            label: 'topshirilganda',
            tone: StageTone.info,
            dense: true,
          ))
          ..add(caption('≈ ${formatSom(row.share)}', StageTone.info));
      case ShareState.credited:
        final value = row.share;
        children.add(Text(
          row.approx ? '≈ ${_signed(value)}' : _signed(value),
          style: theme.textTheme.titleSmall?.copyWith(
            color: value < 0
                ? StageTone.danger.ink(context)
                : value == 0
                    ? context.colorTextSecondary
                    : StageTone.success.ink(context),
            fontWeight: FontWeight.w800,
            fontFeatures: AppFonts.tabular,
          ),
        ));
        if (row.fine > 0) {
          children
              .add(caption('jarima −${formatSom(row.fine)}', StageTone.danger));
        }
        if (row.partial) {
          children.add(caption('yana qo\'shiladi', StageTone.warning));
        }
        if (row.rewash && !row.deduction) {
          children.add(caption('ushlab qolindi', StageTone.danger));
        }
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.end,
      children: children,
    );
  }
}
