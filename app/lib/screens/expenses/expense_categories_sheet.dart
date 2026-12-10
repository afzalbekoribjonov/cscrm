import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/expense.dart';
import '../../services/expense_service.dart';
import '../../theme/app_colors.dart';
import '../../ui/sheets.dart';
import '../../ui/surfaces.dart';

/// Chiqim turkumlarini boshqarish (faqat EGA): qo'shish, nomini
/// o'zgartirish, o'chirish. "Boshqa" doim bor va o'chirilmaydi — eski
/// (turkumsiz) va o'chirilgan turkumdagi chiqimlar shu yerga tushadi.
Future<void> showExpenseCategories(
  BuildContext context, {
  required List<ExpenseCategory> categories,
  required ExpenseService service,
}) async {
  final saved = await showAppSheet<bool>(
    context,
    (_) => _CategoriesSheet(initial: categories, service: service),
  );
  if (saved == true && context.mounted) {
    showResult(context, 'Turkumlar saqlandi');
  }
}

class _CategoriesSheet extends StatefulWidget {
  const _CategoriesSheet({required this.initial, required this.service});

  final List<ExpenseCategory> initial;
  final ExpenseService service;

  @override
  State<_CategoriesSheet> createState() => _CategoriesSheetState();
}

class _CategoriesSheetState extends State<_CategoriesSheet> {
  late final List<ExpenseCategory> _list =
      ExpenseCategory.normalize(widget.initial);
  final _newCtrl = TextEditingController();
  var _saving = false;
  var _dirty = false;

  @override
  void dispose() {
    _newCtrl.dispose();
    super.dispose();
  }

  bool _taken(String name, {String? except}) => _list.any((c) =>
      c.id != except && c.name.toLowerCase() == name.trim().toLowerCase());

  void _add() {
    final name = _newCtrl.text.trim();
    if (name.isEmpty) return;
    if (_taken(name)) {
      showResult(context, 'Bu nomli turkum bor', error: true);
      return;
    }
    setState(() {
      _list.insert(
        _list.length - 1, // "Boshqa" oxirida qoladi.
        ExpenseCategory(id: widget.service.newCategoryId(), name: name),
      );
      _newCtrl.clear();
      _dirty = true;
    });
  }

  Future<void> _rename(int index) async {
    final c = _list[index];
    final ctrl = TextEditingController(text: c.name);
    final name = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Turkum nomi'),
        content: TextField(
          controller: ctrl,
          autofocus: true,
          maxLength: 60,
          textCapitalization: TextCapitalization.sentences,
          decoration: const InputDecoration(counterText: ''),
          onSubmitted: (v) => Navigator.of(ctx).pop(v),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('Bekor qilish'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(ctx).pop(ctrl.text),
            child: const Text('Saqlash'),
          ),
        ],
      ),
    );
    ctrl.dispose();
    final trimmed = name?.trim() ?? '';
    if (trimmed.isEmpty || trimmed == c.name || !mounted) return;
    if (_taken(trimmed, except: c.id)) {
      showResult(context, 'Bu nomli turkum bor', error: true);
      return;
    }
    setState(() {
      _list[index] = ExpenseCategory(id: c.id, name: trimmed, sort: c.sort);
      _dirty = true;
    });
  }

  Future<void> _remove(int index) async {
    final c = _list[index];
    final ok = await confirmAction(
      context,
      title: '"${c.name}" turkumini o\'chirish',
      message: 'Bu turkumdagi chiqimlar "Boshqa"da ko\'rinadi. '
          'Chiqimlarning o\'zi o\'chmaydi.',
      confirmLabel: 'O\'chirish',
      destructive: true,
    );
    if (!ok || !mounted) return;
    setState(() {
      _list.removeAt(index);
      _dirty = true;
    });
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    try {
      await widget.service.saveCategories(_list);
      if (mounted) Navigator.of(context).pop(true);
    } catch (_) {
      if (mounted) {
        setState(() => _saving = false);
        showResult(context, 'Saqlab bo\'lmadi. Qayta urinib ko\'ring.',
            error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SheetFrame(
      title: 'Chiqim turkumlari',
      subtitle: 'Nomini o\'zgartirish uchun bosing',
      actions: FilledButton.icon(
        style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(50)),
        onPressed: _saving || !_dirty ? null : _save,
        icon: _saving
            ? const SizedBox(
                width: 18,
                height: 18,
                child:
                    CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
              )
            : const Icon(Icons.check_rounded),
        label: Text(_dirty ? 'Saqlash' : 'Saqlangan'),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _newCtrl,
                  maxLength: 60,
                  textCapitalization: TextCapitalization.sentences,
                  onSubmitted: (_) => _add(),
                  decoration: InputDecoration(
                    labelText: t('Yangi turkum'),
                    hintText: t('Masalan: Qadoq materiali'),
                    counterText: '',
                  ),
                ),
              ),
              const SizedBox(width: 8),
              IconButton.filled(
                tooltip: t('Qo\'shish'),
                onPressed: _add,
                icon: const Icon(Icons.add_rounded),
              ),
            ],
          ),
          const SizedBox(height: 12),
          AppCard(
            padding: const EdgeInsets.symmetric(vertical: 4),
            child: Column(
              children: [
                for (var i = 0; i < _list.length; i++) ...[
                  if (i > 0)
                    Divider(height: 1, indent: 56, color: context.colorBorder),
                  ListTile(
                    leading: Icon(_list[i].icon),
                    title: Text(
                      _list[i].name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodyLarge,
                    ),
                    subtitle: _list[i].id == ExpenseCategory.otherId
                        ? Text('Doim bor — o\'chirilmaydi',
                            style: theme.textTheme.bodySmall)
                        : null,
                    onTap: () => _rename(i),
                    trailing: _list[i].id == ExpenseCategory.otherId
                        ? null
                        : IconButton(
                            tooltip: t('O\'chirish'),
                            onPressed: () => _remove(i),
                            icon: Icon(Icons.delete_outline_rounded,
                                color: context.colorTextTertiary),
                          ),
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
