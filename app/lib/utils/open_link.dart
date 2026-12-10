import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../ui/sheets.dart';

/// Tashqi havolani ochadi (Telegram bot, sayt).
///
/// `t.me` havolasi telefonda Telegram o'rnatilgan bo'lsa to'g'ridan-to'g'ri
/// unda ochiladi, bo'lmasa — brauzerda. Faqat `https://` — xabardagi
/// tugma hech qachon boshqa sxemani ochmaydi.
Future<bool> openExternalLink(BuildContext context, String url) async {
  final uri = Uri.tryParse(url);
  final telegram = uri?.host == 't.me';
  final failText = telegram
      ? 'Telegram ochilmadi. Telefoningizda Telegram borligini tekshiring.'
      : 'Havolani ochib bo\'lmadi';
  if (uri == null || uri.scheme != 'https') {
    showResult(context, failText, error: true);
    return false;
  }
  try {
    final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!ok && context.mounted) showResult(context, failText, error: true);
    return ok;
  } catch (_) {
    if (context.mounted) showResult(context, failText, error: true);
    return false;
  }
}
