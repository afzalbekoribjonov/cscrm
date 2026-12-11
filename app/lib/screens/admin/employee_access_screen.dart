import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/app_user.dart';
import '../../models/employee.dart';
import '../../models/staff_permission.dart';
import '../../models/work_section.dart';
import '../../services/employee_service.dart';
import '../../theme/app_colors.dart';
import '../../ui/sheets.dart';
import '../../ui/surfaces.dart';
import '../../utils/phone.dart';
import '../home/app_menu.dart';
import 'employee_form_screen.dart';
import 'widgets/access_editor.dart';

/// Mavjud xodimning vakolatlarini o'zgartirish.
///
/// Belgilar faqat EKRANDA o'zgaradi; "Saqlash" bosilganda hammasi BITTA
/// yozuvda bazaga ketadi. Ilgari har bir kalit bosilishi alohida so'rov
/// edi — xodimning telefoni esa har biriga alohida qayta chizilardi.
///
/// Xodim ilovasi o'z yozuvini jonli kuzatadi: saqlangach yangi
/// vakolatlar unda darhol kuchga kiradi.
class EmployeeAccessScreen extends StatefulWidget {
  const EmployeeAccessScreen({
    super.key,
    required this.employee,
    @visibleForTesting this.service,
  });

  final Employee employee;

  /// Faqat sinov uchun.
  final EmployeeService? service;

  @override
  State<EmployeeAccessScreen> createState() => _EmployeeAccessScreenState();
}

class _EmployeeAccessScreenState extends State<EmployeeAccessScreen> {
  late final _service = widget.service ?? EmployeeService();
  late var _sections = {...widget.employee.sections};
  late var _permissions = {...widget.employee.permissions};
  var _saving = false;
  var _done = false;
  String? _error;

  /// Nechta belgi o'zgardi (berilgan + olingan).
  int get _changes =>
      _sections.difference(widget.employee.sections).length +
      widget.employee.sections.difference(_sections).length +
      _permissions.difference(widget.employee.permissions).length +
      widget.employee.permissions.difference(_permissions).length;

  bool get _dirty => !_done && _changes > 0;

  void _reset() => setState(() {
        _sections = {...widget.employee.sections};
        _permissions = {...widget.employee.permissions};
        _error = null;
      });

  Future<void> _save() async {
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final saved = await _service.setAccess(
        widget.employee.id,
        sections: _sections,
        permissions: _permissions,
      );
      if (!mounted) return;
      _done = true;
      showResult(
        context,
        saved
            ? 'Vakolatlar saqlandi'
            : 'Internet yo\'q — vakolatlar aloqa tiklanganda saqlanadi',
      );
      Navigator.of(context).pop(true);
    } on EmployeeServiceException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'Saqlab bo\'lmadi. Qayta urinib ko\'ring.');
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _onPop(bool didPop, Object? _) async {
    if (didPop || _saving) return;
    if (_dirty) {
      final leave = await confirmAction(
        context,
        title: 'Saqlamasdan chiqasizmi?',
        message: '$_changes ta o\'zgarish saqlanmaydi — xodimning '
            'vakolatlari avvalgidek qoladi.',
        confirmLabel: 'Chiqish',
        destructive: true,
        icon: Icons.logout_rounded,
      );
      if (!leave) return;
    }
    _done = true;
    if (mounted) Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final e = widget.employee;
    final theme = Theme.of(context);
    final media = MediaQuery.of(context);
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: _onPop,
      child: Scaffold(
        appBar: AppBar(title: const Text('Vakolatlar')),
        body: Column(
          children: [
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(
                        maxWidth: EmployeeFormScreen.maxContentWidth),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        AppCard(
                          padding: const EdgeInsets.all(14),
                          child: Row(
                            children: [
                              UserAvatar(
                                  initials: initialsOf(e.fullName), size: 44),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      e.fullName.isEmpty ? 'Xodim' : e.fullName,
                                      style: theme.textTheme.titleMedium,
                                    ),
                                    Text(
                                      formatPhoneForDisplay(e.phone),
                                      style: theme.textTheme.bodySmall,
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(height: 8),
                        Padding(
                          padding: const EdgeInsets.symmetric(horizontal: 4),
                          child: Text(
                            'Kerakli belgilarni tanlang va «Saqlash»ni bosing — '
                            'o\'zgarishlar shundan keyin kuchga kiradi.',
                            style: theme.textTheme.bodySmall
                                ?.copyWith(height: 1.3),
                          ),
                        ),
                        const SizedBox(height: 16),
                        AccessEditor(
                          sections: _sections,
                          permissions: _permissions,
                          enabled: !_saving,
                          onChanged: (s, p) => setState(() {
                            _sections = s;
                            _permissions = p;
                            _error = null;
                          }),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
            Container(
              decoration: BoxDecoration(
                color: context.colorSurface,
                border: Border(top: BorderSide(color: context.colorBorder)),
              ),
              padding:
                  EdgeInsets.fromLTRB(16, 10, 16, 10 + media.padding.bottom),
              child: Center(
                child: ConstrainedBox(
                  constraints: const BoxConstraints(
                      maxWidth: EmployeeFormScreen.maxContentWidth),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (_error != null) ...[
                        Text(
                          _error!,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: StageTone.danger.ink(context),
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                        const SizedBox(height: 8),
                      ],
                      // Holat matni alohida qatorda, tugmalar teng
                      // ulushda — tor ekranda va katta shriftda ham sig'adi.
                      Text(
                        _changes == 0
                            ? 'O\'zgarish yo\'q'
                            : '$_changes ta o\'zgarish saqlanmagan',
                        textAlign: TextAlign.center,
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: _changes == 0
                              ? context.colorTextSecondary
                              : StageTone.warning.ink(context),
                          fontWeight: _changes == 0 ? null : FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Row(
                        children: [
                          if (_changes > 0) ...[
                            Expanded(
                              child: OutlinedButton(
                                style: OutlinedButton.styleFrom(
                                    minimumSize: const Size.fromHeight(48)),
                                onPressed: _saving ? null : _reset,
                                child: const Text('Bekor qilish'),
                              ),
                            ),
                            const SizedBox(width: 10),
                          ],
                          Expanded(
                            child: FilledButton(
                              style: FilledButton.styleFrom(
                                  minimumSize: const Size.fromHeight(48)),
                              onPressed:
                                  _saving || _changes == 0 ? null : _save,
                              child: _saving
                                  ? const SizedBox(
                                      width: 20,
                                      height: 20,
                                      child: CircularProgressIndicator(
                                        strokeWidth: 2.2,
                                        color: Colors.white,
                                      ),
                                    )
                                  : const Text('Saqlash'),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Xodim sahifasidagi qisqa ko'rinish: qaysi bo'limlar va vakolatlar
/// berilgan. O'zgartirish — [EmployeeAccessScreen].
class AccessSummaryCard extends StatelessWidget {
  const AccessSummaryCard({
    super.key,
    required this.sections,
    required this.permissions,
    required this.onEdit,
  });

  final Set<WorkSection> sections;
  final Set<StaffPermission> permissions;
  final VoidCallback onEdit;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final empty = sections.isEmpty && permissions.isEmpty;
    final groups = [
      for (final g in PermissionGroup.values)
        if (g.members.any(permissions.contains)) g,
    ];
    return AppCard(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              IconTile(
                icon: empty
                    ? Icons.gpp_maybe_outlined
                    : Icons.admin_panel_settings_outlined,
                tone: empty ? StageTone.warning : StageTone.brand,
                size: 38,
                radius: 11,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Vakolatlar', style: theme.textTheme.titleSmall),
                    Text(
                      empty
                          ? 'Hech narsa berilmagan'
                          : [
                              '${sections.length} ta bo\'lim',
                              permissions.isEmpty
                                  ? 'qo\'shimcha vakolat yo\'q'
                                  : '${permissions.length} ta qo\'shimcha',
                            ].join(' · '),
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: empty ? StageTone.warning.ink(context) : null,
                      ),
                    ),
                  ],
                ),
              ),
              TextButton.icon(
                key: const ValueKey('edit-access'),
                onPressed: onEdit,
                icon: const Icon(Icons.tune_rounded, size: 18),
                label: Text(empty ? 'Berish' : 'O\'zgartirish'),
              ),
            ],
          ),
          if (sections.isNotEmpty) ...[
            const SizedBox(height: 12),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final s in WorkSection.values)
                  if (sections.contains(s))
                    TonePill(
                      label: s.label,
                      icon: s.icon,
                      tone: StageTone.brand,
                      dense: true,
                    ),
              ],
            ),
          ],
          for (final g in groups) ...[
            const SizedBox(height: 10),
            Text(
              g.label,
              style: theme.textTheme.labelMedium
                  ?.copyWith(color: context.colorTextSecondary),
            ),
            const SizedBox(height: 4),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final p in g.members)
                  if (permissions.contains(p))
                    TonePill(
                      label: p.label,
                      tone: p.sensitive ? StageTone.warning : StageTone.neutral,
                      dense: true,
                    ),
              ],
            ),
          ],
          if (empty) ...[
            const SizedBox(height: 10),
            Text(
              'Xodim hech bir bo\'limni ocha olmaydi — faqat o\'z faoliyatini '
              'ko\'radi.',
              style: theme.textTheme.bodySmall?.copyWith(height: 1.3),
            ),
          ],
        ],
      ),
    );
  }
}
