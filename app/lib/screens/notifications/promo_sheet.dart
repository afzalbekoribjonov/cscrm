import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/system_message.dart';
import '../../services/message_center.dart';
import '../../theme/app_theme.dart';
import '../../ui/sheets.dart';
import 'message_cards.dart';

/// Ilova ochilganda: hali ko'rsatilmagan eng yangi "reklama" xabarini
/// pastki oynada BIR MARTA ko'rsatadi.
///
/// Boshqa sahifa yoki oyna ochiq bo'lsa ko'rsatilmaydi (ish ustiga oyna
/// chiqmasin) — keyingi safar chiqadi. Ko'rsatilgan xabar o'qilgan
/// hisoblanadi; u 🔔 Xabarlar ro'yxatida qolaveradi.
Future<void> showPendingPromo(BuildContext context) async {
  final center = MessageCenter.instance;
  final promo = center.pendingPromo;
  if (promo == null) return;
  if (ModalRoute.of(context)?.isCurrent != true) return;

  await center.markPromoShown(promo);
  if (!context.mounted) return;
  await showAppSheet<void>(context, (_) => PromoSheet(message: promo));
}

class PromoSheet extends StatelessWidget {
  const PromoSheet({super.key, required this.message});

  final SystemMessage message;

  @override
  Widget build(BuildContext context) {
    final media = MediaQuery.of(context);
    return Padding(
      padding: EdgeInsets.fromLTRB(
          Gap.page, 10, Gap.page, 12 + media.padding.bottom),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Flexible(
            child: SingleChildScrollView(
              child: PromoBanner(message: message, showDate: false),
            ),
          ),
          const SizedBox(height: 8),
          TextButton(
            onPressed: () => Navigator.of(context).maybePop(),
            child: const Text('Yopish'),
          ),
        ],
      ),
    );
  }
}
