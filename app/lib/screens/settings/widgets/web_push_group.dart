import 'package:flutter/material.dart';

import '../../../services/web_push.dart';
import '../../../theme/app_colors.dart';
import 'settings_group.dart';

/// "Bildirishnomalar" — faqat veb-versiyada (iPhone, brauzer).
///
/// Android ilovada bildirishnoma tizim orqali o'zi yoqiladi; vebda esa
/// foydalanuvchi ruxsatni o'zi berishi kerak — Safari buni faqat tugma
/// bosilganda so'rashga ruxsat beradi.
class WebPushGroup extends StatefulWidget {
  const WebPushGroup({super.key, this.controller});

  /// Sinovda soxtasi beriladi.
  final WebPushController? controller;

  @override
  State<WebPushGroup> createState() => _WebPushGroupState();
}

class _WebPushGroupState extends State<WebPushGroup> {
  late final WebPushController _c = widget.controller ?? WebPushController.instance;

  @override
  void initState() {
    super.initState();
    // Ekran ochilganda tayyorlanadi: bosilganda ruxsat darhol so'ralsin.
    _c.refresh();
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: _c,
      builder: (context, _) {
        final status = _c.status;
        final on = status == WebPushStatus.on;
        final canToggle = !_c.busy && (status == WebPushStatus.off || on);
        return SettingsGroup(
          title: 'Bildirishnomalar',
          footer: _c.error ?? _footer(status),
          children: [
            SettingsTile(
              icon: on ? Icons.notifications_active_rounded : Icons.notifications_none_rounded,
              tone: on ? StageTone.success : StageTone.brand,
              label: 'CSCRM xabarlari',
              value: _value(status),
              trailing: status == WebPushStatus.off || on
                  ? Switch(
                      value: on,
                      // Ruxsat so'rovi shu bosish ichida ketadi (iPhone talabi).
                      onChanged: canToggle ? (v) => v ? _c.enable() : _c.disable() : null,
                    )
                  : const SizedBox.shrink(),
            ),
          ],
        );
      },
    );
  }

  static String _value(WebPushStatus s) => switch (s) {
        WebPushStatus.on => 'Yoqilgan — yangilik va eslatmalar ekranga keladi',
        WebPushStatus.off => 'O\'chirilgan — xabarlar faqat ilova ichida',
        WebPushStatus.denied => 'Qurilma sozlamasida taqiqlangan',
        WebPushStatus.install => 'Avval ilovani bosh ekranga qo\'shing',
        WebPushStatus.unsupported => 'Bu brauzerda mavjud emas',
      };

  static String? _footer(WebPushStatus s) => switch (s) {
        WebPushStatus.install =>
          'iPhone\'da bildirishnoma faqat bosh ekrandagi ilovada ishlaydi: '
              'Safari\'da pastdagi «Ulashish» tugmasini bosing → «Bosh ekranga '
              'qo\'shish» → «Qo\'shish». So\'ng CSCRM\'ni bosh ekrandagi belgidan '
              'oching va shu yerda yoqing.',
        WebPushStatus.denied =>
          'Yoqish uchun: iPhone — Sozlamalar → Bildirishnomalar → CSCRM → '
              '«Ruxsat berish». Kompyuterda — manzil qatoridagi qulf belgisi → '
              'Bildirishnomalar → «Ruxsat».',
        WebPushStatus.unsupported =>
          'iPhone\'da iOS 16.4 yoki yangiroq kerak. Kompyuterda — Chrome, Edge, '
              'Firefox yoki Safari\'ning yangi versiyasi.',
        WebPushStatus.off || WebPushStatus.on =>
          'Push faqat CSCRM xabarlari uchun. Buyurtmalardagi har bir o\'zgarish '
              'bildirishnoma bilan kelmaydi — ular ilovaning o\'zida ko\'rinadi.',
      };
}
