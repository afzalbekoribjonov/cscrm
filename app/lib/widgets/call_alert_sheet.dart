import 'package:flutter/material.dart' hide Text;

import '../l10n/text.dart';
import '../models/app_user.dart';
import '../models/employee.dart';
import '../models/item_status.dart';
import '../models/order.dart';
import '../models/work_section.dart';
import '../services/alert_center.dart';
import '../services/policy_service.dart';
import '../services/staff_directory.dart';
import '../theme/app_colors.dart';
import '../theme/app_theme.dart';
import '../ui/sheets.dart';
import '../utils/order_sections.dart';

/// Tez tanlanadigan izohlar — dispetcher ko'pincha shularni yozadi.
const _quickNotes = [
  'Tezroq olib kelinsin',
  'Buyurtma qachon tayyor bo\'ladi?',
  'Bugun uyda bo\'lmaydi',
  'Manzil o\'zgardi',
  'Qayta qo\'ng\'iroq qiling',
];

/// Buyurtma hozir qayerda bo'lsa — shu bosqichning xodimlari (standart
/// tanlov). Dastavchik biriktirilgan bo'lsa — faqat u.
Set<String> defaultCallRecipients(Order order, List<Employee> staff) {
  if (order.hasCourier) return {order.courierId};
  final place = placeOf(order, PolicyCenter.instance.value, DateTime.now());
  final sections = <WorkSection>{};
  switch (place) {
    case OrderPlace.pickup:
    case OrderPlace.almostReady:
    case OrderPlace.ready:
      sections.add(WorkSection.yetgazma);
    case OrderPlace.warehouse:
      sections
        ..add(WorkSection.ombor)
        ..add(WorkSection.yetgazma);
    case OrderPlace.workshop:
      final active = order.items.where((i) => !i.isHanded);
      if (active.isEmpty || active.any((i) => i.status.isWashStage)) {
        sections.add(WorkSection.yuvish);
      }
      if (active.any((i) => i.status == ItemStatus.qadoqlashda)) {
        sections.add(WorkSection.qadoqlash);
      }
    case OrderPlace.delivered:
      break;
  }
  return {
    for (final e in staff)
      if (e.active && e.sections.any(sections.contains)) e.id,
  };
}

/// "Mijoz qo'ng'iroq qildi" — xodimlarga tezkor xabar.
Future<void> showCallAlertSheet(
  BuildContext context, {
  required Order order,
  required AppUser user,
}) async {
  StaffDirectory.instance.ensure();
  final sent = await showAppSheet<bool>(
    context,
    (_) => _CallAlertSheet(order: order, user: user),
  );
  if (sent == true && context.mounted) {
    showResult(context, 'Xabar yuborildi', icon: Icons.send_rounded);
  }
}

class _CallAlertSheet extends StatefulWidget {
  const _CallAlertSheet({required this.order, required this.user});

  final Order order;
  final AppUser user;

  @override
  State<_CallAlertSheet> createState() => _CallAlertSheetState();
}

class _CallAlertSheetState extends State<_CallAlertSheet> {
  final _note = TextEditingController();
  Set<String>? _selected;
  var _toManager = true;
  var _sending = false;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _send(List<Employee> staff) async {
    final ids = {...?_selected};
    final owner = _toManager && !widget.user.isManager
        ? await StaffDirectory.instance.ownerUid()
        : null;
    if (owner != null) ids.add(owner);
    ids.remove(widget.user.id);
    if (ids.isEmpty) {
      if (mounted) {
        showResult(context, 'Kamida bitta xodimni tanlang', error: true);
      }
      return;
    }
    setState(() => _sending = true);
    try {
      await AlertService().sendCall(
        order: widget.order,
        recipientIds: ids,
        byId: widget.user.id,
        byName: widget.user.name,
        note: _note.text,
      );
      if (mounted) Navigator.of(context).pop(true);
    } catch (_) {
      if (mounted) {
        setState(() => _sending = false);
        showResult(context, 'Xabar yuborilmadi. Qayta urinib ko\'ring.',
            error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final o = widget.order;
    return ValueListenableBuilder<List<Employee>>(
      valueListenable: StaffDirectory.instance,
      builder: (context, all, _) {
        final staff = [
          for (final e in all)
            if (e.active && e.id != widget.user.id) e,
        ];
        _selected ??= staff.isEmpty
            ? null
            : defaultCallRecipients(o, staff);
        final selected = _selected ?? const <String>{};
        return SheetFrame(
          title: 'Mijoz qo\'ng\'iroq qildi',
          subtitle: '${o.code} · ${o.customerName}',
          actions: FilledButton.icon(
            onPressed: _sending ? null : () => _send(staff),
            icon: _sending
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(
                        strokeWidth: 2, color: Colors.white),
                  )
                : const Icon(Icons.send_rounded),
            label: const Text('Xabar yuborish'),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Izoh', style: theme.textTheme.titleSmall),
              const SizedBox(height: 8),
              TextField(
                controller: _note,
                maxLength: 300,
                minLines: 1,
                maxLines: 3,
                textCapitalization: TextCapitalization.sentences,
                decoration: InputDecoration(
                  hintText: t('Mijoz nima dedi? (ixtiyoriy)'),
                  counterText: '',
                ),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: [
                  for (final q in _quickNotes)
                    ActionChip(
                      label: Text(q),
                      onPressed: () => setState(() => _note.text = q),
                    ),
                ],
              ),
              const SizedBox(height: 18),
              Text('Kimga', style: theme.textTheme.titleSmall),
              const SizedBox(height: 4),
              Text(
                'Buyurtma hozir turgan bosqichning xodimlari oldindan '
                'belgilangan.',
                style: theme.textTheme.bodySmall,
              ),
              const SizedBox(height: 8),
              if (!widget.user.isManager)
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  value: _toManager,
                  onChanged: (v) => setState(() => _toManager = v ?? false),
                  title: const Text('Boshqaruvchi'),
                  secondary: const Icon(Icons.verified_user_outlined),
                  controlAffinity: ListTileControlAffinity.trailing,
                ),
              if (staff.isEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 12),
                  child: Text(
                    'Xodimlar ro\'yxati yuklanmoqda…',
                    style: theme.textTheme.bodySmall,
                  ),
                ),
              for (final e in staff)
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  value: selected.contains(e.id),
                  onChanged: (v) => setState(() {
                    final next = {...selected};
                    v == true ? next.add(e.id) : next.remove(e.id);
                    _selected = next;
                  }),
                  title: Text(e.fullName.isEmpty ? 'Xodim' : e.fullName),
                  subtitle: Text(
                    e.sections.isEmpty
                        ? 'Bo\'lim yo\'q'
                        : WorkSection.values
                            .where(e.sections.contains)
                            .map((s) => s.label)
                            .join(', '),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  secondary: CircleAvatar(
                    radius: 18,
                    backgroundColor: StageTone.brand.soft(context),
                    child: Text(
                      e.firstName.isEmpty ? '?' : e.firstName[0],
                      style: TextStyle(
                        fontFamily: AppFonts.sans,
                        fontWeight: FontWeight.w700,
                        color: StageTone.brand.ink(context),
                      ),
                    ),
                  ),
                  controlAffinity: ListTileControlAffinity.trailing,
                ),
            ],
          ),
        );
      },
    );
  }
}
