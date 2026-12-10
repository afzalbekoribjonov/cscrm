import 'package:flutter/material.dart' hide Text;

import '../l10n/text.dart';
import '../models/employee.dart';
import '../services/staff_directory.dart';
import '../theme/app_colors.dart';
import '../theme/app_theme.dart';
import '../ui/sheets.dart';

/// Tanlangan dastavchik. Bo'sh [id] — biriktirilmasin (hammaga ko'rinadi).
class CourierChoice {
  const CourierChoice(this.id, this.name);

  static const none = CourierChoice('', '');

  final String id;
  final String name;

  bool get isNone => id.isEmpty;
}

/// Dastavchik tanlash oynasi. Bekor qilinsa — null.
Future<CourierChoice?> pickCourier(
  BuildContext context, {
  String currentId = '',
  String title = 'Dastavchik biriktirish',
}) {
  StaffDirectory.instance.ensure();
  return showAppSheet<CourierChoice>(
    context,
    (_) => _CourierSheet(currentId: currentId, title: title),
  );
}

class _CourierSheet extends StatelessWidget {
  const _CourierSheet({required this.currentId, required this.title});

  final String currentId;
  final String title;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ValueListenableBuilder<List<Employee>>(
      valueListenable: StaffDirectory.instance,
      builder: (context, _, __) {
        final couriers = StaffDirectory.instance.couriers;
        return SheetFrame(
          title: title,
          subtitle: 'Biriktirilgan buyurtmani faqat o\'sha dastavchik ko\'radi',
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _tile(
                context,
                selected: currentId.isEmpty,
                icon: Icons.groups_rounded,
                tone: StageTone.neutral,
                title: 'Biriktirilmasin',
                subtitle: 'Barcha dastavchiklarga ko\'rinadi',
                onTap: () => Navigator.of(context).pop(CourierChoice.none),
              ),
              const SizedBox(height: 6),
              if (couriers.isEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 16),
                  child: Text(
                    StaffDirectory.instance.loaded.value
                        ? 'Yetgazma bo\'limiga vakolatli xodim yo\'q.'
                        : 'Xodimlar ro\'yxati yuklanmoqda…',
                    textAlign: TextAlign.center,
                    style: theme.textTheme.bodySmall,
                  ),
                ),
              for (final e in couriers) ...[
                _tile(
                  context,
                  selected: e.id == currentId,
                  icon: Icons.moped_rounded,
                  tone: StageTone.pickup,
                  title: e.fullName.isEmpty ? 'Dastavchik' : e.fullName,
                  subtitle: e.phone.isEmpty ? null : e.phone,
                  onTap: () => Navigator.of(context)
                      .pop(CourierChoice(e.id, e.fullName)),
                ),
                const SizedBox(height: 6),
              ],
            ],
          ),
        );
      },
    );
  }

  Widget _tile(
    BuildContext context, {
    required bool selected,
    required IconData icon,
    required StageTone tone,
    required String title,
    String? subtitle,
    required VoidCallback onTap,
  }) {
    final theme = Theme.of(context);
    return Material(
      color: selected ? context.colorPrimarySoft : context.colorSurface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(Radii.md),
        side: BorderSide(
          color: selected ? context.colorPrimaryInk : context.colorBorder,
        ),
      ),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(Radii.md),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          child: Row(
            children: [
              Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: tone.soft(context),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(icon, color: tone.ink(context), size: 20),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.titleSmall,
                    ),
                    if (subtitle != null)
                      Text(
                        subtitle,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.bodySmall,
                      ),
                  ],
                ),
              ),
              if (selected)
                Icon(Icons.check_circle_rounded,
                    color: context.colorPrimaryInk),
            ],
          ),
        ),
      ),
    );
  }
}
