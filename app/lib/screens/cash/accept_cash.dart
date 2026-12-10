import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/app_user.dart';
import '../../models/cash.dart';
import '../../services/cash_service.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../ui/sheets.dart';
import '../../utils/money.dart';

/// "X SO'MNI QABUL QILISH" tugmasi matni.
String acceptButtonLabel(double total) =>
    '${formatMoney(total)} SO\'MNI QABUL QILISH';

/// Xodim qo'lidagi pulni kassaga qabul qilish (tasdiqlash oynasi bilan).
///
/// Pul ikki turda (naqd va karta) alohida qabul qilinadi — kassada ham
/// ular alohida turadi. Qabul qilinmagan pul ertangi kunga qo'shilib
/// boraveradi.
Future<bool> confirmAcceptCash(
  BuildContext context, {
  required HandBalance hand,
  required AppUser user,
  required String displayName,
}) async {
  final money = hand.money;
  final ok = await showAppSheet<bool>(
    context,
    (ctx) => _AcceptSheet(money: money, name: displayName),
  );
  if (ok != true) return false;
  try {
    await CashService().accept(
      employeeId: hand.employeeId,
      employeeName: hand.name.isEmpty ? displayName : hand.name,
      amount: CashPair(
        naqd: money.naqd > 0 ? money.naqd : 0,
        karta: money.karta > 0 ? money.karta : 0,
      ),
      byId: user.id,
      byName: user.historyName,
    );
    if (context.mounted) {
      showResult(context, '${formatSom(money.total)} kassaga qabul qilindi');
    }
    return true;
  } catch (e) {
    if (context.mounted) {
      showResult(context, 'Qabul qilinmadi. Qayta urinib ko\'ring.',
          error: true);
    }
    return false;
  }
}

class _AcceptSheet extends StatelessWidget {
  const _AcceptSheet({required this.money, required this.name});

  final CashPair money;
  final String name;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    Widget line(String label, double v, IconData icon) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Row(
            children: [
              Icon(icon, size: 20, color: context.colorTextSecondary),
              const SizedBox(width: 10),
              Expanded(child: Text(label, style: theme.textTheme.bodyLarge)),
              Text(
                formatSom(v),
                style: theme.textTheme.titleMedium?.copyWith(
                  fontFeatures: AppFonts.tabular,
                ),
              ),
            ],
          ),
        );

    return SheetFrame(
      title: 'Pulni kassaga qabul qilish',
      subtitle: '$name qo\'lidagi pul',
      actions: Row(
        children: [
          Expanded(
            child: OutlinedButton(
              style: OutlinedButton.styleFrom(minimumSize: const Size(0, 52)),
              onPressed: () => Navigator.of(context).pop(false),
              child: const Text('Bekor qilish'),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            flex: 2,
            child: FilledButton.icon(
              style: FilledButton.styleFrom(
                minimumSize: const Size(0, 52),
                backgroundColor: StageTone.success.fill,
              ),
              onPressed: () => Navigator.of(context).pop(true),
              icon: const Icon(Icons.download_done_rounded),
              label: const Text('Qabul qilish'),
            ),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (money.naqd > 0) line('Naqd pul', money.naqd, Icons.payments_outlined),
          if (money.karta > 0)
            line('Karta', money.karta, Icons.credit_card_rounded),
          const Divider(height: 20),
          Row(
            children: [
              Expanded(
                child: Text('Jami', style: theme.textTheme.titleMedium),
              ),
              Text(
                formatSom(money.total),
                style: theme.textTheme.titleLarge?.copyWith(
                  color: StageTone.success.ink(context),
                  fontWeight: FontWeight.w800,
                  fontFeatures: AppFonts.tabular,
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Text(
            'Pul ishxona kassasiga tushadi va $name qo\'lidagi hisob '
            'nolga tushadi.',
            style: theme.textTheme.bodyMedium
                ?.copyWith(color: context.colorTextSecondary),
          ),
        ],
      ),
    );
  }
}
