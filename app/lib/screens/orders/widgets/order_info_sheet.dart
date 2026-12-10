import 'package:flutter/material.dart' hide Text;

import '../../../l10n/text.dart';
import '../../../models/order.dart';
import '../../../models/order_status.dart';
import '../../../theme/app_colors.dart';
import '../../../theme/app_theme.dart';
import '../../../ui/sheets.dart';
import '../../../utils/money.dart';
import '../../../utils/phone.dart';
import '../../../utils/uz_dates.dart';

/// "Varoqcha" — buyurtmaning to'liq ma'lumoti bitta oynada: kim qabul
/// qildi (dispetcher), kim olib keldi, oldindan to'lov, summalar va
/// muhim sanalar. Kartaning o'zi faqat kundalik ish uchun kerakli
/// narsani ko'rsatadi — qolgani shu yerda.
class OrderInfoSheet extends StatelessWidget {
  const OrderInfoSheet({
    super.key,
    required this.order,
    required this.canSeePhone,
  });

  final Order order;
  final bool canSeePhone;

  String _stamp(ActorStamp? s) {
    if (s == null) return '—';
    final when = UzDates.dateTime(UzDates.fromMillis(s.at));
    return s.name.isEmpty ? when : '${s.name} · $when';
  }

  @override
  Widget build(BuildContext context) {
    final o = order;
    final created = UzDates.dateTime(UzDates.fromMillis(o.createdAt));
    final closed = o.status.isClosed;
    final call = o.lastCall;

    return SheetFrame(
      title: 'Buyurtma varoqchasi',
      subtitle: '${o.code} · ${o.customerName.isEmpty ? 'Mijoz' : o.customerName}',
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          _Group(title: 'Buyurtma', rows: [
            _Row('Turi', o.deliveryType.label),
            _Row(
              'Qabul qildi (dispetcher)',
              o.createdByName.isEmpty ? created : '${o.createdByName} · $created',
            ),
            if (o.deliveryType == DeliveryType.olibKelish)
              _Row('Olib keldi', o.pickedUp == null ? 'Hali olib kelinmagan' : _stamp(o.pickedUp)),
            if (o.hasCourier) _Row('Biriktirilgan dastavchik', o.courierName),
            _Row(
              'Topshirish muddati',
              o.deadline == null
                  ? 'Belgilanmagan'
                  : UzDates.date(UzDates.fromMillis(o.deadline!)),
            ),
            if (o.readyAt != null) _Row('Tayyor bo\'ldi', _stamp(o.ready)),
            if (o.delivered != null) _Row('Topshirdi', _stamp(o.delivered)),
          ]),
          _Group(title: 'Mijoz', rows: [
            _Row('Ism', o.customerName.isEmpty ? '—' : o.customerName),
            _Row(
              'Telefon',
              digitsOnly(o.customerPhone).isEmpty
                  ? '—'
                  : canSeePhone
                      ? formatPhoneForDisplay(o.customerPhone)
                      : 'Yashirin',
            ),
            _Row('Manzil', o.address.isEmpty ? 'Kiritilmagan' : o.address),
            _Row('GPS nuqta', o.hasPickupLocation ? 'Saqlangan' : 'Saqlanmagan'),
          ]),
          _Group(title: 'To\'lov', rows: [
            _Row('Jami', formatSom(o.totalPrice), strong: true),
            _Row(
              'Oldindan to\'lov',
              o.prepaidAmount > 0 ? formatSom(o.prepaidAmount) : 'Yo\'q',
              tone: o.prepaidAmount > 0 ? StageTone.success : null,
            ),
            if (closed) ...[
              _Row(
                'To\'landi${o.paymentMethod == null ? '' : ' (${o.paymentMethod})'}',
                formatSom(o.paymentAmount ?? 0),
                tone: StageTone.success,
              ),
              if (o.debtAmount > 0)
                _Row('Qarz', formatSom(o.debtAmount), tone: StageTone.danger),
              if (o.discountAmount > 0)
                _Row('Skidka', formatSom(o.discountAmount)),
            ] else
              _Row('Olinishi kerak', formatSom(o.remainingDue), strong: true),
          ]),
          _Group(title: 'Boshqa', rows: [
            _Row('Xizmatlar', '${o.items.length} ta'),
            _Row('Izohlar', o.comments.isEmpty ? 'Yo\'q' : '${o.comments.length} ta'),
            if (call != null)
              _Row(
                'Oxirgi qo\'ng\'iroq',
                '${UzDates.dateTime(UzDates.fromMillis(call.at))}'
                    '${call.note.isEmpty ? '' : ' — ${call.note}'}',
                tone: StageTone.danger,
              ),
          ]),
        ],
      ),
    );
  }
}

class _Row {
  const _Row(this.label, this.value, {this.strong = false, this.tone});

  final String label;
  final String value;
  final bool strong;
  final StageTone? tone;
}

class _Group extends StatelessWidget {
  const _Group({required this.title, required this.rows});

  final String title;
  final List<_Row> rows;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.only(left: 2, bottom: 6),
            child: Text(
              title,
              style: theme.textTheme.labelLarge
                  ?.copyWith(color: context.colorTextSecondary),
            ),
          ),
          Container(
            decoration: BoxDecoration(
              color: context.colorSurface,
              borderRadius: BorderRadius.circular(Radii.md),
              border: Border.all(color: context.colorBorder),
            ),
            child: Column(
              children: [
                for (var i = 0; i < rows.length; i++) ...[
                  if (i > 0) Divider(height: 1, color: context.colorBorder),
                  Padding(
                    padding: const EdgeInsets.symmetric(
                        horizontal: 14, vertical: 11),
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          flex: 5,
                          child: Text(
                            rows[i].label,
                            style: theme.textTheme.bodyMedium
                                ?.copyWith(color: context.colorTextSecondary),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          flex: 6,
                          child: Text(
                            rows[i].value,
                            textAlign: TextAlign.right,
                            style: theme.textTheme.bodyMedium?.copyWith(
                              fontWeight: rows[i].strong || rows[i].tone != null
                                  ? FontWeight.w700
                                  : FontWeight.w500,
                              color: rows[i].tone?.ink(context),
                              fontFeatures: AppFonts.tabular,
                            ),
                          ),
                        ),
                      ],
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
