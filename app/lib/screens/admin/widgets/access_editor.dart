import 'package:flutter/material.dart' hide Text;

import '../../../l10n/text.dart';
import '../../../models/access_preset.dart';
import '../../../models/staff_permission.dart';
import '../../../models/work_section.dart';
import '../../../theme/app_colors.dart';
import '../../../ui/surfaces.dart';

typedef AccessChanged = void Function(
  Set<WorkSection> sections,
  Set<StaffPermission> permissions,
);

/// Xodim vakolatlarini TANLASH: tez tanlash andozalari, bo'limlar va
/// guruhlangan qo'shimcha vakolatlar.
///
/// Bu vidjet bazaga HECH NARSA yozmaydi — tanlov [onChanged] orqali ota
/// ekranga beriladi, u esa hammasini BITTA tugma bilan saqlaydi (xodimni
/// yaratish yoki "Saqlash"). Ilgari har bir kalit bosilganda Firebase'ga
/// alohida so'rov ketardi.
///
/// Keng ekranda (planshet, kompyuterdagi veb-versiya) guruhlar ikki
/// ustunda turadi; matnlar qisqartirilmaydi — kerak bo'lsa keyingi
/// qatorga o'tadi.
class AccessEditor extends StatelessWidget {
  const AccessEditor({
    super.key,
    required this.sections,
    required this.permissions,
    required this.onChanged,
    this.enabled = true,
  });

  final Set<WorkSection> sections;
  final Set<StaffPermission> permissions;
  final AccessChanged onChanged;
  final bool enabled;

  /// Shu kenglikdan boshlab guruhlar ikki ustunda.
  static const wideBreakpoint = 640.0;

  void _setSection(WorkSection s, bool on) => onChanged(
      on ? ({...sections, s}) : ({...sections}..remove(s)), permissions);

  void _setPermission(StaffPermission p, bool on) => onChanged(
      sections, on ? ({...permissions, p}) : ({...permissions}..remove(p)));

  void _setGroup(PermissionGroup g, bool on) => onChanged(
        sections,
        on
            ? ({...permissions, ...g.members})
            : ({...permissions}..removeAll(g.members)),
      );

  @override
  Widget build(BuildContext context) {
    final sectionsGroup = _AccessGroup(
      icon: Icons.dashboard_customize_outlined,
      title: 'Bo\'limlar',
      subtitle: 'Xodim faqat tanlangan bo\'limlarni ochadi',
      selected: sections.length,
      total: WorkSection.values.length,
      enabled: enabled,
      onAll: (on) => onChanged(
          on ? WorkSection.values.toSet() : <WorkSection>{}, permissions),
      children: [
        for (final s in WorkSection.values)
          AccessTile(
            icon: s.icon,
            label: s.label,
            hint: s.accessHint,
            selected: sections.contains(s),
            enabled: enabled,
            onChanged: (on) => _setSection(s, on),
          ),
      ],
    );

    Widget group(PermissionGroup g) => _AccessGroup(
          icon: g.icon,
          title: g.label,
          subtitle: g.hint,
          selected: g.members.where(permissions.contains).length,
          total: g.members.length,
          enabled: enabled,
          onAll: (on) => _setGroup(g, on),
          children: [
            for (final p in g.members)
              AccessTile(
                icon: p.icon,
                label: p.label,
                hint: p.hint,
                sensitive: p.sensitive,
                selected: permissions.contains(p),
                enabled: enabled,
                onChanged: (on) => _setPermission(p, on),
              ),
          ],
        );

    return LayoutBuilder(
      builder: (context, constraints) {
        final wide = constraints.maxWidth >= wideBreakpoint;
        const gap = SizedBox(height: 20);
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _PresetPicker(
              sections: sections,
              permissions: permissions,
              enabled: enabled,
              onPick: (p) => onChanged({...p.sections}, {...p.permissions}),
              onClear: () => onChanged(<WorkSection>{}, <StaffPermission>{}),
            ),
            gap,
            if (wide)
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        sectionsGroup,
                        gap,
                        group(PermissionGroup.money),
                      ],
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        group(PermissionGroup.orders),
                        gap,
                        group(PermissionGroup.customers),
                      ],
                    ),
                  ),
                ],
              )
            else ...[
              sectionsGroup,
              gap,
              group(PermissionGroup.orders),
              gap,
              group(PermissionGroup.customers),
              gap,
              group(PermissionGroup.money),
            ],
            const SizedBox(height: 12),
            const _Notes(),
          ],
        );
      },
    );
  }
}

/// "Tez tanlash": lavozim andozalari va umumiy hisob.
class _PresetPicker extends StatelessWidget {
  const _PresetPicker({
    required this.sections,
    required this.permissions,
    required this.enabled,
    required this.onPick,
    required this.onClear,
  });

  final Set<WorkSection> sections;
  final Set<StaffPermission> permissions;
  final bool enabled;
  final ValueChanged<AccessPreset> onPick;
  final VoidCallback onClear;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final matched = AccessPreset.all
        .where((p) => p.matches(sections, permissions))
        .firstOrNull;
    final empty = sections.isEmpty && permissions.isEmpty;
    return AppCard(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Tez tanlash', style: theme.textTheme.titleSmall),
          const SizedBox(height: 2),
          Text(
            'Lavozimni tanlang — keyin istalgan vakolatni qo\'shasiz '
            'yoki olib tashlaysiz.',
            style: theme.textTheme.bodySmall?.copyWith(height: 1.3),
          ),
          const SizedBox(height: 12),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final p in AccessPreset.all)
                ChoiceChip(
                  key: ValueKey('preset-${p.key}'),
                  avatar: Icon(p.icon, size: 18),
                  showCheckmark: false,
                  label: Text(p.label),
                  tooltip: t(p.hint),
                  selected: matched == p,
                  onSelected: enabled ? (_) => onPick(p) : null,
                ),
            ],
          ),
          const SizedBox(height: 12),
          Divider(height: 1, color: context.colorBorder),
          const SizedBox(height: 10),
          Row(
            children: [
              Icon(
                empty
                    ? Icons.info_outline_rounded
                    : Icons.verified_user_outlined,
                size: 18,
                color: empty
                    ? StageTone.warning.ink(context)
                    : StageTone.brand.ink(context),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  empty
                      ? 'Hech narsa tanlanmagan — xodim faqat o\'z faoliyatini '
                          'ko\'radi.'
                      : [
                          '${sections.length} ta bo\'lim · '
                              '${permissions.length} ta vakolat',
                          if (matched != null) '«${matched.label}»',
                        ].join(' · '),
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: empty
                        ? StageTone.warning.ink(context)
                        : context.colorTextPrimary,
                    fontWeight: empty ? null : FontWeight.w600,
                    height: 1.3,
                  ),
                ),
              ),
              if (!empty)
                TextButton(
                  onPressed: enabled ? onClear : null,
                  style: TextButton.styleFrom(
                    visualDensity: VisualDensity.compact,
                    padding: const EdgeInsets.symmetric(horizontal: 8),
                  ),
                  child: const Text('Tozalash'),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Bitta guruh: sarlavha, tanlanganlar soni, "Hammasi" va qatorlar.
class _AccessGroup extends StatelessWidget {
  const _AccessGroup({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.selected,
    required this.total,
    required this.enabled,
    required this.onAll,
    required this.children,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final int selected;
  final int total;
  final bool enabled;
  final ValueChanged<bool> onAll;
  final List<Widget> children;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final all = selected == total;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(4, 0, 0, 8),
          child: Row(
            children: [
              Icon(icon, size: 20, color: context.colorTextSecondary),
              const SizedBox(width: 8),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: theme.textTheme.titleSmall
                          ?.copyWith(fontWeight: FontWeight.w700),
                    ),
                    Text(subtitle, style: theme.textTheme.bodySmall),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              TonePill(
                label: '$selected/$total',
                tone: selected > 0 ? StageTone.brand : StageTone.neutral,
                dense: true,
              ),
              TextButton(
                onPressed: enabled ? () => onAll(!all) : null,
                style: TextButton.styleFrom(
                  visualDensity: VisualDensity.compact,
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                ),
                child: Text(all ? 'Tozalash' : 'Hammasi'),
              ),
            ],
          ),
        ),
        AppCard(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              for (var i = 0; i < children.length; i++) ...[
                if (i > 0)
                  Divider(height: 1, indent: 64, color: context.colorBorder),
                children[i],
              ],
            ],
          ),
        ),
      ],
    );
  }
}

/// Bitta vakolat qatori: ikonka, nomi, to'liq izohi va belgilash katagi.
///
/// Butun qator bosiladi. Matn QISQARTIRILMAYDI — tor ekranda va katta
/// shriftda ham to'liq o'qiladi.
class AccessTile extends StatelessWidget {
  const AccessTile({
    super.key,
    required this.icon,
    required this.label,
    required this.hint,
    required this.selected,
    required this.onChanged,
    this.sensitive = false,
    this.enabled = true,
  });

  final IconData icon;
  final String label;
  final String hint;
  final bool selected;
  final ValueChanged<bool> onChanged;
  final bool sensitive;
  final bool enabled;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return MergeSemantics(
      child: InkWell(
        onTap: enabled ? () => onChanged(!selected) : null,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 6, 12),
          child: Row(
            children: [
              IconTile(
                icon: icon,
                tone: selected ? StageTone.brand : StageTone.neutral,
                size: 38,
                radius: 11,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Wrap(
                      spacing: 6,
                      runSpacing: 2,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        Text(
                          label,
                          style: theme.textTheme.bodyLarge
                              ?.copyWith(fontWeight: FontWeight.w600),
                        ),
                        if (sensitive)
                          const TonePill(
                            label: 'Muhim',
                            tone: StageTone.warning,
                            dense: true,
                          ),
                      ],
                    ),
                    const SizedBox(height: 2),
                    Text(
                      hint,
                      style: theme.textTheme.bodySmall?.copyWith(height: 1.3),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 4),
              Checkbox(
                value: selected,
                onChanged: enabled ? (v) => onChanged(v ?? false) : null,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _Notes extends StatelessWidget {
  const _Notes();

  @override
  Widget build(BuildContext context) {
    final style = Theme.of(context)
        .textTheme
        .bodySmall
        ?.copyWith(color: context.colorTextSecondary, height: 1.35);
    Widget line(IconData icon, String text) => Padding(
          padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 3),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Padding(
                padding: const EdgeInsets.only(top: 1),
                child: Icon(icon, size: 16, color: context.colorTextTertiary),
              ),
              const SizedBox(width: 8),
              Expanded(child: Text(text, style: style)),
            ],
          ),
        );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        line(
          Icons.link_rounded,
          'Qo\'shimcha vakolat bo\'lim ichidagi amalni kengaytiradi: masalan '
          'o\'lchash uchun Yuvish bo\'limi ham tanlangan bo\'lishi kerak.',
        ),
        line(
          Icons.shield_outlined,
          '«Muhim» belgili vakolatlar pulga yoki qaytarib bo\'lmaydigan '
          'o\'zgarishga tegadi — ularni ishonchli xodimga bering.',
        ),
      ],
    );
  }
}
