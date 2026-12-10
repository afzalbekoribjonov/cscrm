import 'package:flutter/material.dart' hide Text;

import '../l10n/text.dart';
import '../models/app_user.dart';
import '../models/business_policies.dart';
import '../models/order.dart';
import '../models/order_status.dart';
import '../models/staff_permission.dart';
import '../models/work_section.dart';
import '../screens/orders/order_detail_screen.dart';
import '../services/policy_service.dart';
import '../theme/app_colors.dart';
import '../theme/app_theme.dart';
import '../ui/surfaces.dart';
import '../utils/delivery_sort.dart';
import '../utils/money.dart';
import '../utils/order_sections.dart';
import '../utils/phone.dart';
import 'phone_link.dart';
import 'stage_visuals.dart';

/// Jadvaldagi ustunlar (№ va Mijoz doim bor va birinchi turadi).
enum OrderColumn {
  address('Manzil', 176),
  services('Xizmatlar', 176),
  phone('Telefon', 132),
  status('Holati', 132),
  deadline('Muddati', 118),
  courier('Dastavchik', 136),
  sum('Summa', 124),

  /// Tayyor bo'lganidan beri necha kun (Omborxona).
  waiting('Kutmoqda', 104);

  const OrderColumn(this.label, this.width);
  final String label;
  final double width;

  /// Bo'limlardagi standart tartib (foydalanuvchi talabi, 2026-12-09):
  /// № | Mijoz | Manzil | Xizmatlar | Telefon | Holati | Muddati | Dastavchik
  static const standard = [address, services, phone, status, deadline, courier];

  /// Topshirish, omborxona va qidiruvda — summa ham.
  static const withSum = [
    address,
    services,
    phone,
    status,
    deadline,
    courier,
    sum,
  ];
}

/// Qator rangi — masalan "muddati yaqin" (qizg'ish), "o'lchanmagan"
/// (sarg'ish) yoki boshqaruv panelidan ochilgan "olib kelindi" (yashil).
/// Matn rangi fonga moslanadi — har doim o'qiladigan bo'lishi uchun.
class OrderRowTone {
  const OrderRowTone({
    required this.background,
    this.ink,
    this.muted,
    this.stripe,
  });

  final Color background;

  /// Chap chetdagi ingichka chiziq — ikkinchi belgi (masalan muddat
  /// yaqin VA o'lchanmagan: fon qizg'ish, chiziq sariq).
  final Color? stripe;

  /// Asosiy matn rangi (bo'lmasa — mavzuniki).
  final Color? ink;

  /// Ikkinchi darajali matn rangi.
  final Color? muted;

  /// Yashil (boshqaruv panelidan "Olib kelindi" bosilganda).
  static OrderRowTone success(BuildContext context) => context.isDarkTheme
      ? const OrderRowTone(
          background: Color(0xFF12351F),
          ink: Color(0xFFD1FADF),
          muted: Color(0xFF86EFAC),
        )
      : const OrderRowTone(
          background: Color(0xFFE3F6E8),
          ink: Color(0xFF0B3D1E),
          muted: Color(0xFF2F6B44),
        );
}

/// Buyurtmalar JADVALI: har bir buyurtma — bitta qator.
///
/// BUTUN jadval — № va Mijoz ustunlari ham — chapga-o'ngga birga suriladi
/// (foydalanuvchi talabi, 2026-12-10). Ilgari № va Mijoz chapda
/// qotirilgan edi: tor joyda raqam kichrayib, ism qisqarib, yarmi
/// ko'rinmay qolardi. Endi № ustuni eng uzun raqamga moslanadi, ism esa
/// keng ustunda ikki qatorgacha to'liq ko'rinadi.
///
/// Qator balandligi QAT'IY (`itemExtent`): uzun ro'yxat ham silliq
/// aylanadi, ekranda faqat ko'rinayotgan qatorlar chiziladi.
class OrderTable extends StatefulWidget {
  const OrderTable({
    super.key,
    required this.orders,
    required this.user,
    this.section,
    this.columns = OrderColumn.standard,
    this.header,
    this.emptyIcon = Icons.inbox_outlined,
    this.emptyTitle = 'Buyurtma yo\'q',
    this.emptyMessage,
    this.rowTone,
    this.distanceOf,
    this.onOpen,
    this.bottomPadding = 24,
  });

  final List<Order> orders;
  final AppUser user;

  /// Qaysi bo'limda — ochilgan buyurtmada shu bo'limning ishi chiqadi.
  final WorkSection? section;
  final List<OrderColumn> columns;

  /// Jadval ustidagi qism (tablar, saralash, ogohlantirish). Qotirilgan.
  final Widget? header;

  final IconData emptyIcon;
  final String emptyTitle;
  final String? emptyMessage;

  final OrderRowTone? Function(BuildContext context, Order order)? rowTone;

  /// "Manzil bo'yicha" saralanganda — dastavchikdan masofa.
  final double? Function(Order order)? distanceOf;

  /// Berilsa — qator bosilganda buyurtma o'rniga shu chaqiriladi.
  final void Function(Order order)? onOpen;

  final double bottomPadding;

  @override
  State<OrderTable> createState() => _OrderTableState();
}

class _OrderTableState extends State<OrderTable> {
  /// Butun jadval uchun BITTA gorizontal aylantirish: sarlavha va
  /// qatorlar (№ va Mijoz ham) birga suriladi.
  final _horizontal = ScrollController();

  static const _minNumberWidth = 64.0;
  static const _nameWidth = 176.0;

  /// Qo'ng'iroq belgisi (oxirgi 12 soatda mijoz qo'ng'iroq qilgan) uchun
  /// joy — u chiqqanda ustun kengligi sakramasin.
  static const _callIconSpace = 15.0;

  @override
  void dispose() {
    _horizontal.dispose();
    super.dispose();
  }

  void _open(Order order) {
    final custom = widget.onOpen;
    if (custom != null) {
      custom(order);
      return;
    }
    Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => OrderDetailScreen(
        orderId: order.id,
        user: widget.user,
        section: widget.section,
      ),
    ));
  }

  /// № ustuni ro'yxatdagi ENG UZUN raqamga moslanadi — raqam hech qachon
  /// kichraymaydi va qisqarmaydi.
  double _numberWidth(TextStyle? style, double scale) {
    var digits = 1;
    for (final o in widget.orders) {
      final n = '${o.id}'.length;
      if (n > digits) digits = n;
    }
    // Jadval raqamlari bir xil kenglikda (tabular) — eng keng raqam bilan
    // o'lchanadi.
    final painter = TextPainter(
      text: TextSpan(text: '8' * digits, style: style),
      textDirection: TextDirection.ltr,
      textScaler: MediaQuery.textScalerOf(context),
      maxLines: 1,
    )..layout();
    final measured = painter.width;
    painter.dispose();
    final width = 12 + measured + 4 + _callIconSpace + 6;
    final min = _minNumberWidth * scale.clamp(1, 1.2);
    return (width > min ? width : min).ceilToDouble();
  }

  @override
  Widget build(BuildContext context) {
    final header = widget.header;
    if (widget.orders.isEmpty) {
      return Column(
        children: [
          if (header != null) header,
          Expanded(
            child: EmptyState(
              icon: widget.emptyIcon,
              title: widget.emptyTitle,
              message: widget.emptyMessage,
            ),
          ),
        ],
      );
    }

    final theme = Theme.of(context);
    final scale = MediaQuery.textScalerOf(context).scale(1).clamp(1.0, 1.5);
    final rowHeight = (52 * scale).roundToDouble();
    final headerHeight = (38 * scale).roundToDouble();
    final bottom = MediaQuery.paddingOf(context).bottom + widget.bottomPadding;
    final policies = PolicyCenter.instance.value;
    final now = DateTime.now();
    final canSeePhone = widget.user.access.can(StaffPermission.viewPhone);
    final numberStyle = theme.textTheme.titleMedium?.copyWith(
      fontWeight: FontWeight.w700,
      fontFeatures: AppFonts.tabular,
    );

    return Column(
      children: [
        if (header != null) header,
        Expanded(
          child: LayoutBuilder(builder: (context, constraints) {
            final numberWidth = _numberWidth(numberStyle, scale);
            var widths = [
              _nameWidth * scale.clamp(1, 1.25),
              for (final c in widget.columns) c.width * scale.clamp(1, 1.25),
            ];
            final natural = widths.fold(0.0, (s, w) => s + w);
            final available = constraints.maxWidth - numberWidth;
            // Keng ekranda (planshet) ustunlar ekranni to'ldiradi.
            if (natural < available) {
              final k = available / natural;
              widths = [for (final w in widths) w * k];
            }
            final nameWidth = widths.first;
            final cellWidths = widths.sublist(1);
            final tableWidth =
                numberWidth + widths.fold(0.0, (s, w) => s + w);

            final rows = [
              for (final o in widget.orders)
                _RowData.of(
                  context,
                  o,
                  section: widget.section,
                  policies: policies,
                  now: now,
                  tone: widget.rowTone?.call(context, o),
                  distance: widget.distanceOf?.call(o),
                ),
            ];

            return SingleChildScrollView(
              controller: _horizontal,
              scrollDirection: Axis.horizontal,
              child: SizedBox(
                width: tableWidth,
                child: Column(
                  children: [
                    _HeaderCells(
                      height: headerHeight,
                      cells: [
                        ('№', numberWidth),
                        ('Mijoz', nameWidth),
                        for (var i = 0; i < widget.columns.length; i++)
                          (widget.columns[i].label, cellWidths[i]),
                      ],
                    ),
                    Expanded(
                      child: ListView.builder(
                        padding: EdgeInsets.only(bottom: bottom),
                        itemExtent: rowHeight,
                        itemCount: rows.length,
                        itemBuilder: (context, i) => _TableRow(
                          data: rows[i],
                          numberWidth: numberWidth,
                          numberStyle: numberStyle,
                          nameWidth: nameWidth,
                          columns: widget.columns,
                          widths: cellWidths,
                          canSeePhone: canSeePhone,
                          onTap: () => _open(rows[i].order),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            );
          }),
        ),
      ],
    );
  }
}

/// Qator uchun oldindan hisoblangan matnlar — har kadrda qayta
/// hisoblanmaydi.
class _RowData {
  const _RowData({
    required this.order,
    required this.name,
    required this.address,
    required this.addressMuted,
    required this.services,
    required this.servicesWarn,
    required this.status,
    required this.deadline,
    required this.courier,
    required this.courierMuted,
    this.tone,
  });

  final Order order;
  final String name;
  final String address;
  final bool addressMuted;
  final String services;
  final bool servicesWarn;
  final StageVisual status;
  final ({String label, StageTone tone})? deadline;
  final String courier;
  final bool courierMuted;
  final OrderRowTone? tone;

  static _RowData of(
    BuildContext context,
    Order o, {
    required WorkSection? section,
    required BusinessPolicies policies,
    required DateTime now,
    OrderRowTone? tone,
    double? distance,
  }) {
    final place = placeOf(o, policies, now);
    final courier = courierLabel(o, place);
    return _RowData(
      order: o,
      name: o.customerName.trim().isEmpty ? 'Mijoz' : o.customerName.trim(),
      address: o.address.trim().isEmpty
          ? 'Kiritilmagan'
          : distance == null
              ? o.address.trim()
              : '${formatDistance(distance)} · ${o.address.trim()}',
      addressMuted: o.address.trim().isEmpty,
      services: servicesSummary(o),
      servicesWarn: o.items.isEmpty,
      status: orderStatusVisual(o, place, section: section),
      deadline: deadlineBadge(o, now: now),
      courier: courier.label,
      courierMuted: courier.muted,
      tone: tone,
    );
  }
}

/// "Gilam 2 · Parda 1" — xizmatlar nomi va soni, bitta qatorda.
String servicesSummary(Order o) {
  if (o.items.isEmpty) return 'Xizmat qo\'shilmagan';
  final counts = <String, int>{};
  final list = o.status == OrderStatus.yetgazildi ? o.items : o.unhandedItems;
  for (final i in list.isEmpty ? o.items : list) {
    final name = i.productName.trim().isEmpty ? 'Xizmat' : i.productName.trim();
    counts[name] = (counts[name] ?? 0) + 1;
  }
  return counts.entries.map((e) => '${e.key} ${e.value}').join(' · ');
}

/// Buyurtmaning hozirgi holati — sexda bo'lsa aniq bosqichi bilan.
StageVisual orderStatusVisual(Order o, OrderPlace place,
    {WorkSection? section}) {
  if (place != OrderPlace.workshop) return placeVisual(place);
  if (o.items.isEmpty) {
    return const StageVisual(
        'Xizmatsiz', Icons.playlist_add_rounded, StageTone.warning);
  }
  final stages = {for (final i in o.items) ItemStage.of(i)};
  if (section == WorkSection.qadoqlash &&
      stages.contains(ItemStage.packaging)) {
    return ItemStage.packaging.visual;
  }
  for (final s in const [
    ItemStage.rewash,
    ItemStage.washing,
    ItemStage.queued,
    ItemStage.packaging,
  ]) {
    if (stages.contains(s)) return s.visual;
  }
  return placeVisual(place);
}

/// Dastavchik ustuni: olib kelish va topshirishda — biriktirilgan
/// dastavchik; sexda — kim olib kelgani (yoki "O'zi keldi").
({String label, bool muted}) courierLabel(Order o, OrderPlace place) {
  switch (place) {
    case OrderPlace.workshop:
      if (o.deliveryType == DeliveryType.oziKeldi) {
        return (label: 'O\'zi keldi', muted: true);
      }
      final by = o.pickedUp?.name ?? '';
      return by.isEmpty
          ? (label: 'Olib kelingan', muted: true)
          : (label: by, muted: false);
    case OrderPlace.delivered:
      final by = o.delivered?.name ?? '';
      return by.isEmpty
          ? (label: '—', muted: true)
          : (label: by, muted: false);
    case OrderPlace.pickup:
    case OrderPlace.almostReady:
    case OrderPlace.ready:
    case OrderPlace.warehouse:
      return o.hasCourier
          ? (label: o.courierName.isEmpty ? 'Biriktirilgan' : o.courierName,
              muted: false)
          : (label: 'Biriktirilmadi', muted: true);
  }
}

class _HeaderCells extends StatelessWidget {
  const _HeaderCells({required this.height, required this.cells});

  final double height;
  final List<(String, double)> cells;

  @override
  Widget build(BuildContext context) {
    final style = Theme.of(context).textTheme.labelMedium?.copyWith(
          color: context.colorTextSecondary,
          fontWeight: FontWeight.w600,
        );
    return Container(
      height: height,
      decoration: BoxDecoration(
        color: context.colorSurfaceMuted,
        border: Border(bottom: BorderSide(color: context.colorBorder)),
      ),
      child: Row(
        children: [
          for (final (label, width) in cells)
            SizedBox(
              width: width,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: style,
                ),
              ),
            ),
        ],
      ),
    );
  }
}

class _RowShell extends StatelessWidget {
  const _RowShell({
    required this.tone,
    required this.onTap,
    required this.child,
  });

  final OrderRowTone? tone;
  final VoidCallback onTap;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Material(
      color: tone?.background ?? context.colorSurface,
      child: InkWell(
        onTap: onTap,
        child: DecoratedBox(
          decoration: BoxDecoration(
            border: Border(bottom: BorderSide(color: context.colorBorder)),
          ),
          child: child,
        ),
      ),
    );
  }
}

/// Bitta qator: № | Mijoz | qolgan ustunlar — hammasi birga suriladi.
class _TableRow extends StatelessWidget {
  const _TableRow({
    required this.data,
    required this.numberWidth,
    required this.numberStyle,
    required this.nameWidth,
    required this.columns,
    required this.widths,
    required this.canSeePhone,
    required this.onTap,
  });

  final _RowData data;
  final double numberWidth;
  final TextStyle? numberStyle;
  final double nameWidth;
  final List<OrderColumn> columns;
  final List<double> widths;
  final bool canSeePhone;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final ink = data.tone?.ink;
    final called = data.order.lastCall;
    final recentCall = called != null &&
        DateTime.now().millisecondsSinceEpoch - called.at <
            const Duration(hours: 12).inMilliseconds;
    final stripe = data.tone?.stripe;
    return _RowShell(
      tone: data.tone,
      onTap: onTap,
      child: Row(
        children: [
          if (stripe != null) Container(width: 4, color: stripe),
          SizedBox(
            width: numberWidth - (stripe == null ? 0 : 4),
            child: Padding(
              padding: const EdgeInsets.only(left: 12, right: 6),
              child: Row(
                children: [
                  // Kenglik eng uzun raqamga o'lchangan — Flexible faqat
                  // ehtiyot uchun (raqam kichraytirilmaydi).
                  Flexible(
                    child: Text(
                      '${data.order.id}',
                      maxLines: 1,
                      softWrap: false,
                      overflow: TextOverflow.clip,
                      style: numberStyle?.copyWith(
                        color: ink ?? context.colorPrimaryInk,
                      ),
                    ),
                  ),
                  if (recentCall)
                    Padding(
                      padding: const EdgeInsets.only(left: 2),
                      child: Icon(Icons.phone_callback_rounded,
                          size: 13, color: StageTone.danger.ink(context)),
                    ),
                ],
              ),
            ),
          ),
          SizedBox(
            width: nameWidth,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              child: Text(
                data.name,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: ink,
                  fontWeight: FontWeight.w600,
                  height: 1.25,
                ),
              ),
            ),
          ),
          for (var i = 0; i < columns.length; i++)
            SizedBox(
              width: widths[i],
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: _cell(context, columns[i]),
                ),
              ),
            ),
        ],
      ),
    );
  }

  Widget _text(BuildContext context, String text,
      {bool muted = false, Color? color, FontWeight? weight}) {
    final tone = data.tone;
    final c = color ??
        (muted
            ? (tone?.muted ?? context.colorTextSecondary)
            : (tone?.ink ?? context.colorTextPrimary));
    return Text(
      text,
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      softWrap: false,
      style: Theme.of(context).textTheme.bodyMedium?.copyWith(
            color: c,
            fontWeight: weight,
            fontFeatures: AppFonts.tabular,
          ),
    );
  }

  Widget _cell(BuildContext context, OrderColumn column) {
    final o = data.order;
    switch (column) {
      case OrderColumn.address:
        return _text(context, data.address, muted: data.addressMuted);
      case OrderColumn.services:
        return _text(
          context,
          data.services,
          color: data.servicesWarn ? StageTone.warning.ink(context) : null,
          weight: data.servicesWarn ? FontWeight.w600 : null,
        );
      case OrderColumn.phone:
        if (digitsOnly(o.customerPhone).isEmpty) {
          return _text(context, '—', muted: true);
        }
        if (!canSeePhone) {
          return _text(context, maskPhoneShort(o.customerPhone), muted: true);
        }
        return InkWell(
          onTap: () => dialPhone(context, o.customerPhone),
          borderRadius: BorderRadius.circular(6),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Icon(Icons.phone_rounded,
                    size: 14, color: context.colorPrimaryInk),
                const SizedBox(width: 5),
                Flexible(
                  child: _text(context, formatPhoneShort(o.customerPhone),
                      color: context.colorPrimaryInk, weight: FontWeight.w600),
                ),
              ],
            ),
          ),
        );
      case OrderColumn.status:
        return TonePill(
          label: data.status.label,
          tone: data.status.tone,
          icon: data.status.icon,
          dense: true,
        );
      case OrderColumn.deadline:
        final d = data.deadline;
        if (d == null) return _text(context, '—', muted: true);
        return _text(
          context,
          d.label,
          color: d.tone == StageTone.neutral ? null : d.tone.ink(context),
          weight: d.tone == StageTone.neutral ? null : FontWeight.w600,
        );
      case OrderColumn.courier:
        return _text(context, data.courier, muted: data.courierMuted);
      case OrderColumn.waiting:
        final ready = o.readyAt;
        if (ready == null) return _text(context, '—', muted: true);
        final days = DateTime.now()
            .difference(DateTime.fromMillisecondsSinceEpoch(ready))
            .inDays;
        return _text(
          context,
          '$days kun',
          color: StageTone.warehouse.ink(context),
          weight: FontWeight.w600,
        );
      case OrderColumn.sum:
        return _text(
          context,
          o.totalPrice > 0 ? formatSom(o.totalPrice) : '—',
          muted: o.totalPrice <= 0,
          weight: FontWeight.w600,
        );
    }
  }
}
