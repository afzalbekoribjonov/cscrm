import 'package:flutter/material.dart' hide Text;

import '../../../l10n/text.dart';
import '../../../models/cash.dart';
import '../../../models/order.dart';
import '../../../theme/app_colors.dart';
import '../../../ui/sheets.dart';
import '../../../utils/delivery_stats.dart';
import '../../../utils/money.dart';
import '../../payroll/payroll_widgets.dart' show MoneyField;

/// Mijozdan oldindan olingan pul ("Ishxonam qoidalari", 2026-12-10).
class Prepayment {
  const Prepayment(this.amount, this.method);

  static const none = Prepayment(0, PayMethod.naqd);

  final double amount;
  final PayMethod method;

  bool get isEmpty => amount <= 0;

  /// Buyurtma va tarixdagi to'lov yorlig'i ("Naqd pul" / "Karta") —
  /// tushum hisoboti shu yorliq bo'yicha naqd va kartaga ajratadi.
  String get label =>
      method == PayMethod.karta ? cardPaymentLabel : cashPaymentLabel;
}

/// Summa va usul (naqd/karta): yangi buyurtma formasida va "Qabul
/// qilindi" oynasida.
class PrepaymentFields extends StatelessWidget {
  const PrepaymentFields({
    super.key,
    required this.controller,
    required this.method,
    required this.onMethod,
    this.onChanged,
    this.autofocus = false,
  });

  final TextEditingController controller;
  final PayMethod method;
  final ValueChanged<PayMethod> onMethod;
  final VoidCallback? onChanged;
  final bool autofocus;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        MoneyField(
          controller: controller,
          label: 'Oldindan to\'lov',
          autofocus: autofocus,
          onChanged: onChanged,
        ),
        const SizedBox(height: 10),
        SegmentedButton<PayMethod>(
          segments: const [
            ButtonSegment(
              value: PayMethod.naqd,
              icon: Icon(Icons.payments_outlined),
              label: Text('Naqd'),
            ),
            ButtonSegment(
              value: PayMethod.karta,
              icon: Icon(Icons.credit_card_rounded),
              label: Text('Karta'),
            ),
          ],
          selected: {method},
          onSelectionChanged: (s) => onMethod(s.first),
        ),
      ],
    );
  }
}

/// "Qabul qilindi" (olib kelish) oldidan: mijoz oldindan to'lov berdimi.
///
/// Natija: `null` — bekor qilindi; summasi 0 — to'lovsiz qabul qilinadi.
Future<Prepayment?> showPickupPrepaymentSheet(
  BuildContext context, {
  required Order order,
}) =>
    showAppSheet<Prepayment>(
      context,
      (_) => _PickupPrepaymentSheet(order: order),
    );

class _PickupPrepaymentSheet extends StatefulWidget {
  const _PickupPrepaymentSheet({required this.order});

  final Order order;

  @override
  State<_PickupPrepaymentSheet> createState() => _PickupPrepaymentSheetState();
}

class _PickupPrepaymentSheetState extends State<_PickupPrepaymentSheet> {
  final _amount = TextEditingController();
  var _method = PayMethod.naqd;

  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final o = widget.order;
    final amount = parseMoney(_amount.text);
    return SheetFrame(
      title: 'Sexga qabul qilish',
      subtitle: '№${o.id} · ${o.customerName}',
      actions: FilledButton.icon(
        style: FilledButton.styleFrom(minimumSize: const Size.fromHeight(52)),
        onPressed: () =>
            Navigator.of(context).pop(Prepayment(amount, _method)),
        icon: const Icon(Icons.move_to_inbox_rounded),
        label: Text(amount > 0
            ? '${formatSom(amount)} bilan qabul qilish'
            : 'To\'lovsiz qabul qilish'),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Mijoz oldindan to\'lov bergan bo\'lsa, summasini kiriting. '
            'Topshirishda faqat qolgan qismi so\'raladi.',
            style: theme.textTheme.bodyMedium,
          ),
          if (o.prepaidAmount > 0) ...[
            const SizedBox(height: 8),
            Text(
              'Avval olingan: ${formatSom(o.prepaidAmount)}',
              style: theme.textTheme.bodyMedium?.copyWith(
                color: StageTone.success.ink(context),
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
          const SizedBox(height: 14),
          PrepaymentFields(
            controller: _amount,
            method: _method,
            onMethod: (m) => setState(() => _method = m),
            onChanged: () => setState(() {}),
          ),
        ],
      ),
    );
  }
}
