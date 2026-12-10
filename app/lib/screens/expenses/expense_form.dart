import 'package:flutter/material.dart' hide Text;
import 'package:flutter/services.dart';

import '../../l10n/text.dart';
import '../../models/cash.dart';
import '../../models/expense.dart';
import '../../services/cash_center.dart';
import '../../services/expense_service.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../ui/sheets.dart';
import '../../ui/uz_date_picker.dart';
import '../../utils/date_utils.dart';
import '../../utils/money.dart';
import '../../utils/uz_dates.dart';

/// Chiqim qo'shish yoki tahrirlash oynasi.
///
/// Natija: `true` — saqlandi, `false` — o'chirildi, `null` — bekor qilindi.
///
/// Pul qayerdan chiqadi (2026-12-09, foydalanuvchi talabi):
///  * biznes EGASI — kassadan (naqd yoki karta);
///  * xodim (dastavchik) — qo'lidagi naqd yoki karta pulidan, yoki
///    shaxsiy pulidan (kassaga ham, qo'ldagi pulga ham tegmaydi).
/// Kassa qoidalari joylanmagan bo'lsa manba so'ralmaydi — chiqim faqat
/// ro'yxatga yoziladi (avvalgidek).
Future<bool?> showExpenseForm(
  BuildContext context, {
  required String userId,
  required String userName,
  Expense? expense,
  ExpenseService? service,
  Stream<List<ExpenseCategory>>? categories,
  ExpenseSource? initialSource,
  bool handAllowed = true,
}) =>
    showAppSheet<bool>(
      context,
      (_) => ExpenseFormSheet(
        userId: userId,
        userName: userName,
        expense: expense,
        service: service,
        categories: categories,
        initialSource: initialSource,
        handAllowed: handAllowed,
      ),
    );

class ExpenseFormSheet extends StatefulWidget {
  const ExpenseFormSheet({
    super.key,
    required this.userId,
    required this.userName,
    this.service,
    this.expense,
    this.categories,
    this.initialSource,
    this.handAllowed = true,
  });

  final String userId;
  final String userName;
  /// Berilmasa — saqlash paytida joriy biznes uchun yaratiladi.
  final ExpenseService? service;
  final Expense? expense;

  /// Faqat sinov/rasm uchun — bazasiz turkumlar.
  final Stream<List<ExpenseCategory>>? categories;
  final ExpenseSource? initialSource;

  /// Xodim qo'lidagi pulidan chiqim qila oladi ("O'z pulidan chiqim"
  /// vakolati, 2026-12-10). Bo'lmasa — faqat shaxsiy pulidan.
  final bool handAllowed;

  @override
  State<ExpenseFormSheet> createState() => _ExpenseFormSheetState();
}

/// Xodim uchun manba tanlovi: qo'ldagi naqd, qo'ldagi karta yoki shaxsiy.
enum _HandChoice { naqd, karta, personal }

class _ExpenseFormSheetState extends State<ExpenseFormSheet> {
  late final _titleCtrl =
      TextEditingController(text: _initialTitle(widget.expense));
  late final _amountCtrl = TextEditingController(
    text: widget.expense == null ? '' : formatMoney(widget.expense!.amount),
  );
  late final _noteCtrl = TextEditingController(text: widget.expense?.note ?? '');
  late DateTime _spentAt = widget.expense == null
      ? DateTime.now()
      : DateTime.fromMillisecondsSinceEpoch(widget.expense!.spentAt);
  late String? _categoryId = widget.expense?.categoryKey;
  late final Stream<List<ExpenseCategory>> _categories =
      widget.categories ?? _service.streamCategories();
  late final ExpenseService _service = widget.service ?? ExpenseService();

  var _method = PayMethod.naqd;
  late var _hand =
      widget.initialSource == ExpenseSource.personal || !widget.handAllowed
          ? _HandChoice.personal
          : _HandChoice.naqd;

  var _saving = false;
  var _showErrors = false;

  Expense? get _before => widget.expense;
  bool get _isEdit => _before != null;
  bool get _owner => CashCenter.instance.isOwner;
  bool get _cashReady => CashCenter.instance.ready.value;

  /// Chiqim nomi turkum nomi bilan bir xil bo'lsa — maydon bo'sh
  /// ko'rsatiladi (turkum chiplarda tanlangan).
  static String _initialTitle(Expense? e) {
    if (e == null) return '';
    return e.title == e.categoryName ? '' : e.title;
  }

  /// Xodim boshqa birovning kassadagi yoki qo'lidagi pulga tegadigan
  /// chiqimini o'zgartira olmaydi (qoidalar ham rad etadi).
  bool get _canEdit {
    final e = _before;
    if (e == null || _owner || !e.cash) return true;
    return e.source == ExpenseSource.hand &&
        e.employeeId == widget.userId &&
        widget.handAllowed;
  }

  @override
  void dispose() {
    _titleCtrl.dispose();
    _amountCtrl.dispose();
    _noteCtrl.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    final picked = await showUzDatePicker(
      context,
      title: 'Chiqim sanasi',
      initial: _spentAt,
      last: DateTime.now(),
      quickDays: const [QuickDay('Bugun', 0), QuickDay('Kecha', -1)],
    );
    if (picked != null && mounted) setState(() => _spentAt = picked);
  }

  /// Yangi chiqim uchun pul manbai (kassa qoidalari bilan).
  ExpenseMoney? _newMoney() {
    if (!_cashReady) return null;
    if (_owner) {
      return ExpenseMoney(source: ExpenseSource.kassa, method: _method);
    }
    return switch (_hand) {
      _HandChoice.naqd => ExpenseMoney(
          source: ExpenseSource.hand,
          method: PayMethod.naqd,
          employeeId: widget.userId,
          employeeName: widget.userName,
        ),
      _HandChoice.karta => ExpenseMoney(
          source: ExpenseSource.hand,
          method: PayMethod.karta,
          employeeId: widget.userId,
          employeeName: widget.userName,
        ),
      _HandChoice.personal => ExpenseMoney(
          source: ExpenseSource.personal,
          method: PayMethod.naqd,
          employeeId: widget.userId,
          employeeName: widget.userName,
        ),
    };
  }

  /// Tahrirda manba O'ZGARMAYDI: farq o'sha joyning o'zida tuzatiladi.
  /// Kassa joriy etilishidan oldingi chiqim pulga umuman ta'sir qilmaydi.
  ExpenseMoney? _editMoney(Expense e) {
    final source = e.source;
    final method = e.method;
    if (!_cashReady || source == null || method == null) return null;
    return ExpenseMoney(
      source: source,
      method: method,
      employeeId: e.employeeId,
      employeeName: e.employeeName,
    );
  }

  Future<void> _save(List<ExpenseCategory> categories) async {
    final amount = parseMoney(_amountCtrl.text);
    final category =
        categories.where((c) => c.id == _categoryId).firstOrNull;
    if (category == null || amount <= 0) {
      setState(() => _showErrors = true);
      return;
    }
    final typed = _titleCtrl.text.trim();
    final title = typed.isEmpty ? category.name : typed;
    setState(() => _saving = true);
    try {
      final before = _before;
      if (before != null) {
        await _service.updateExpense(
          before: before,
          title: title,
          amount: amount,
          spentAt: _spentAt,
          note: _noteCtrl.text,
          byId: widget.userId,
          byName: widget.userName,
          category: category,
          money: _editMoney(before),
        );
      } else {
        await _service.addExpense(
          title: title,
          amount: amount,
          spentAt: _spentAt,
          note: _noteCtrl.text,
          createdBy: widget.userId,
          createdByName: widget.userName,
          category: category,
          money: _newMoney(),
        );
      }
      if (mounted) Navigator.of(context).pop(true);
    } catch (_) {
      if (mounted) {
        showResult(context, 'Saqlab bo\'lmadi. Qayta urinib ko\'ring.',
            error: true);
      }
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _delete() async {
    final e = _before!;
    final ok = await confirmAction(
      context,
      title: 'Chiqimni o\'chirish',
      message: '"${e.title}" (${formatSom(e.amount)}) o\'chiriladi.'
          '${e.cash ? ' Pul joyiga qaytariladi.' : ''}',
      confirmLabel: 'O\'chirish',
      destructive: true,
    );
    if (!ok || !mounted) return;
    setState(() => _saving = true);
    try {
      await _service.deleteExpense(
        e,
        byId: widget.userId,
        byName: widget.userName,
      );
      if (mounted) Navigator.of(context).pop(false);
    } catch (_) {
      if (mounted) {
        setState(() => _saving = false);
        showResult(context, 'O\'chirib bo\'lmadi. Qayta urinib ko\'ring.',
            error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<List<ExpenseCategory>>(
      stream: _categories,
      builder: (context, snap) {
        final categories = snap.data ?? ExpenseCategory.defaults;
        return _form(context, categories);
      },
    );
  }

  Widget _form(BuildContext context, List<ExpenseCategory> categories) {
    final theme = Theme.of(context);
    final canEdit = _canEdit;
    final noCategory = _showErrors &&
        !categories.any((c) => c.id == _categoryId);
    return SheetFrame(
      title: _isEdit ? 'Chiqimni tahrirlash' : 'Yangi chiqim',
      subtitle: canEdit ? null : 'Bu chiqimni faqat boshqaruvchi o\'zgartiradi',
      actions: !canEdit
          ? null
          : Row(
              children: [
                if (_isEdit) ...[
                  IconButton.outlined(
                    tooltip: t('O\'chirish'),
                    onPressed: _saving ? null : _delete,
                    icon: const Icon(Icons.delete_outline_rounded,
                        color: AppColors.danger),
                  ),
                  const SizedBox(width: 10),
                ],
                Expanded(
                  child: FilledButton.icon(
                    style: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(50)),
                    onPressed: _saving ? null : () => _save(categories),
                    icon: _saving
                        ? const SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(
                                strokeWidth: 2, color: Colors.white),
                          )
                        : const Icon(Icons.check_rounded),
                    label: const Text('Saqlash'),
                  ),
                ),
              ],
            ),
      child: AbsorbPointer(
        absorbing: !canEdit,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Turkum', style: theme.textTheme.titleSmall),
            const SizedBox(height: 8),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final c in categories)
                  ChoiceChip(
                    avatar: Icon(c.icon, size: 18),
                    label: Text(c.name),
                    selected: c.id == _categoryId,
                    onSelected: (_) => setState(() => _categoryId = c.id),
                  ),
              ],
            ),
            if (noCategory)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Text(
                  'Turkumni tanlang',
                  style: theme.textTheme.bodySmall
                      ?.copyWith(color: StageTone.danger.ink(context)),
                ),
              ),
            const SizedBox(height: 16),
            TextField(
              controller: _amountCtrl,
              autofocus: !_isEdit,
              keyboardType: TextInputType.number,
              inputFormatters: [
                FilteringTextInputFormatter.digitsOnly,
                const MoneyInputFormatter(),
              ],
              onChanged: (_) => setState(() {}),
              style: theme.textTheme.titleLarge
                  ?.copyWith(fontFeatures: AppFonts.tabular),
              decoration: InputDecoration(
                labelText: t('Summa'),
                suffixText: t('so\'m'),
                prefixIcon: const Icon(Icons.payments_outlined),
                errorText: _showErrors && parseMoney(_amountCtrl.text) <= 0
                    ? t('Summani kiriting')
                    : null,
              ),
            ),
            if (_cashReady) ...[
              const SizedBox(height: 16),
              _isEdit ? _sourceReadOnly(context) : _sourcePicker(context),
            ],
            const SizedBox(height: 14),
            TextField(
              controller: _titleCtrl,
              textCapitalization: TextCapitalization.sentences,
              maxLength: 120,
              decoration: InputDecoration(
                labelText: t('Nima uchun (ixtiyoriy)'),
                hintText: t('Masalan: 20 litr benzin'),
                prefixIcon: const Icon(Icons.edit_note_rounded),
                counterText: '',
              ),
            ),
            const SizedBox(height: 14),
            InkWell(
              onTap: _pickDate,
              borderRadius: BorderRadius.circular(Radii.md),
              child: InputDecorator(
                decoration: InputDecoration(
                  labelText: t('Sana'),
                  prefixIcon: const Icon(Icons.event_outlined),
                  suffixIcon: const Icon(Icons.expand_more_rounded),
                ),
                child: Text(
                  '${UzDates.relativeDay(_spentAt)}'
                  '${isSameDay(_spentAt, DateTime.now()) ? '' : ', ${UzDates.weekdays[_spentAt.weekday - 1]}'}',
                  style: theme.textTheme.bodyLarge,
                ),
              ),
            ),
            const SizedBox(height: 14),
            TextField(
              controller: _noteCtrl,
              minLines: 1,
              maxLines: 3,
              textCapitalization: TextCapitalization.sentences,
              decoration: InputDecoration(
                labelText: t('Izoh (ixtiyoriy)'),
                prefixIcon: const Icon(Icons.notes_rounded),
              ),
            ),
          ],
        ),
      ),
    );
  }

  /// Yangi chiqim: pul qayerdan chiqadi.
  Widget _sourcePicker(BuildContext context) {
    final theme = Theme.of(context);
    if (_owner) {
      return ValueListenableBuilder<CashBalance>(
        valueListenable: CashCenter.instance.balance,
        builder: (context, b, _) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Kassadan chiqadi', style: theme.textTheme.titleSmall),
            const SizedBox(height: 8),
            SegmentedButton<PayMethod>(
              segments: [
                ButtonSegment(
                  value: PayMethod.naqd,
                  icon: const Icon(Icons.payments_outlined),
                  label: _SegmentLabel('Naqd', b.kassa.naqd),
                ),
                ButtonSegment(
                  value: PayMethod.karta,
                  icon: const Icon(Icons.credit_card_rounded),
                  label: _SegmentLabel('Karta', b.kassa.karta),
                ),
              ],
              selected: {_method},
              onSelectionChanged: (s) => setState(() => _method = s.first),
            ),
          ],
        ),
      );
    }
    return ValueListenableBuilder<HandBalance?>(
      valueListenable: CashCenter.instance.myHand,
      builder: (context, hand, _) {
        final m = hand?.money ?? CashPair.zero;
        final amount = parseMoney(_amountCtrl.text);
        final available = switch (_hand) {
          _HandChoice.naqd => m.naqd,
          _HandChoice.karta => m.karta,
          _HandChoice.personal => double.infinity,
        };
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text('Pul qayerdan', style: theme.textTheme.titleSmall),
            const SizedBox(height: 8),
            if (!widget.handAllowed)
              // Vakolat yo'q — qo'ldagi pulga tegmaydi.
              Text(
                'Shaxsiy pulingizdan. Qo\'ldagi (mijozlardan olingan) '
                'puldan chiqim uchun "O\'z pulidan chiqim" vakolati kerak.',
                style: theme.textTheme.bodyMedium,
              )
            else ...[
            SegmentedButton<_HandChoice>(
              showSelectedIcon: false,
              segments: [
                ButtonSegment(
                  value: _HandChoice.naqd,
                  label: _SegmentLabel('Naqd', m.naqd),
                ),
                ButtonSegment(
                  value: _HandChoice.karta,
                  label: _SegmentLabel('Karta', m.karta),
                ),
                const ButtonSegment(
                  value: _HandChoice.personal,
                  label: _SegmentLabel('Shaxsiy', null),
                ),
              ],
              selected: {_hand},
              onSelectionChanged: (s) => setState(() => _hand = s.first),
            ),
            const SizedBox(height: 6),
            Text(
              _hand == _HandChoice.personal
                  ? 'O\'z pulingizdan — qo\'ldagi pulga tegmaydi.'
                  : amount > available
                      ? 'Qo\'lingizda ${formatSom(available)} bor — chiqim '
                          'undan ko\'p.'
                      : 'Mijozlardan olgan pulingizdan ayriladi.',
              style: theme.textTheme.bodySmall?.copyWith(
                color: _hand != _HandChoice.personal && amount > available
                    ? StageTone.warning.ink(context)
                    : null,
              ),
            ),
            ],
          ],
        );
      },
    );
  }

  /// Tahrir: manba faqat ko'rsatiladi.
  Widget _sourceReadOnly(BuildContext context) {
    final e = _before!;
    final theme = Theme.of(context);
    final label = switch (e.source) {
      ExpenseSource.kassa => 'Kassadan · ${e.method?.label.toLowerCase() ?? ''}',
      ExpenseSource.hand =>
        '${e.employeeName.isEmpty ? 'Xodim' : e.employeeName} qo\'lidagi '
            '${e.method == PayMethod.karta ? 'karta' : 'naqd'} puldan',
      ExpenseSource.personal => 'Shaxsiy pulidan',
      null => 'Kassa joriy etilishidan oldingi chiqim',
    };
    return Container(
      padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
      decoration: BoxDecoration(
        color: context.colorSurfaceMuted,
        borderRadius: BorderRadius.circular(Radii.md),
      ),
      child: Row(
        children: [
          Icon(expenseSourceIcon(e.source),
              size: 20, color: context.colorTextSecondary),
          const SizedBox(width: 10),
          Expanded(
            child: Text(label,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodyMedium),
          ),
        ],
      ),
    );
  }
}

/// Segment yorlig'i: nom va (bo'lsa) qoldiq.
class _SegmentLabel extends StatelessWidget {
  const _SegmentLabel(this.label, this.amount);

  final String label;
  final double? amount;

  @override
  Widget build(BuildContext context) {
    final a = amount;
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(label, maxLines: 1, overflow: TextOverflow.ellipsis),
        if (a != null)
          FittedBox(
            fit: BoxFit.scaleDown,
            child: Text(
              formatSom(a),
              maxLines: 1,
              style: Theme.of(context).textTheme.labelSmall?.copyWith(
                    fontFeatures: AppFonts.tabular,
                  ),
            ),
          ),
      ],
    );
  }
}

/// Chiqim manbai belgisi.
IconData expenseSourceIcon(ExpenseSource? source) => switch (source) {
      ExpenseSource.kassa => Icons.point_of_sale_rounded,
      ExpenseSource.hand => Icons.account_balance_wallet_outlined,
      ExpenseSource.personal => Icons.person_outline_rounded,
      null => Icons.receipt_long_outlined,
    };
