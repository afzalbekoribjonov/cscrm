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

/// Jadvaldagi ustunlar (№ va Mijoz doim bor va qotirilgan).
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
/// № va Mijoz ustunlari chapda QOTIRILGAN, qolganlari (manzil, xizmatlar,
/// telefon, holat, muddat, dastavchik) chapga-o'ngga suriladi. Ikkala
/// qism bitta vertikal aylantirishda (bog'langan) — qatorlar doim bir
/// chiziqda turadi.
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
  // Chap (qotirilgan) va o'ng (suriladigan) qism — bitta aylantirish.
  final _left = ScrollController();
  final _right = ScrollController();
  final _horizontal = ScrollController();
  final _shadow = ValueNotifier<bool>(false);
  var _syncing = false;

  static const _numberWidth = 58.0;
  static const _nameWidth = 128.0;

  @override
  void initState() {
    super.initState();
    _left.addListener(() => _sync(_left, _right));
    _right.addListener(() => _sync(_right, _left));
    _horizontal.addListener(() {
      final scrolled = _horizontal.hasClients && _horizontal.offset > 1;
      if (_shadow.value != scrolled) _shadow.value = scrolled;
    });
  }

  void _sync(ScrollController from, ScrollController to) {
    if (_syncing || !from.hasClients || !to.hasClients) return;
    final offset = from.offset;
    if ((to.offset - offset).abs() < 0.5) return;
    _syncing = true;
    to.jumpTo(offset.clamp(0, to.position.maxScrollExtent));
    _syncing = false;
  }

  @override
  void dispose() {
    _left.dispose();
    _right.dispose();
    _horizontal.dispose();
    _shadow.dispose();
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

    final scale = MediaQuery.textScalerOf(context).scale(1).clamp(1.0, 1.5);
    final rowHeight = (52 * scale).roundToDouble();
    final headerHeight = (38 * scale).roundToDouble();
    final bottom = MediaQuery.paddingOf(context).bottom + widget.bottomPadding;
    final policies = PolicyCenter.instance.value;
    final now = DateTime.now();
    final canSeePhone = widget.user.access.can(StaffPermission.viewPhone);

    return Column(
      children: [
        if (header != null) header,
        Expanded(
          child: LayoutBuilder(builder: (context, constraints) {
            final frozen = (_numberWidth + _nameWidth) * scale.clamp(1, 1.2);
            final numberWidth = _numberWidth * scale.clamp(1, 1.2);
            final nameWidth = frozen - numberWidth;
            var widths = [
              for (final c in widget.columns) c.width * scale.clamp(1, 1.25),
            ];
            final natural = widths.fold(0.0, (s, w) => s + w);
            final available = constraints.maxWidth - frozen;
            // Keng ekranda (planshet) ustunlar ekranni to'ldiradi.
            if (natural < available) {
              final k = available / natural;
              widths = [for (final w in widths) w * k];
            }
            final scrollWidth = widths.fold(0.0, (s, w) => s + w);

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

            final left = Column(
              children: [
                _HeaderCells(
                  height: headerHeight,
                  cells: [
                    ('№', numberWidth),
                    ('Mijoz', nameWidth),
                  ],
                ),
                Expanded(
                  child: ListView.builder(
                    controller: _left,
                    padding: EdgeInsets.only(bottom: bottom),
                    itemExtent: rowHeight,
                    itemCount: rows.length,
                    itemBuilder: (context, i) => _FrozenRow(
                      data: rows[i],
                      numberWidth: numberWidth,
                      nameWidth: nameWidth,
                      onTap: () => _open(rows[i].order),
                    ),
                  ),
                ),
              ],
            );

            final right = SingleChildScrollView(
              controller: _horizontal,
              scrollDirection: Axis.horizontal,
              child: SizedBox(
                width: scrollWidth,
                child: Column(
                  children: [
                    _HeaderCells(
                      height: headerHeight,
                      cells: [
                        for (var i = 0; i < widget.columns.length; i++)
                          (widget.columns[i].label, widths[i]),
                      ],
                    ),
                    Expanded(
                      child: ListView.builder(
                        controller: _right,
                        padding: EdgeInsets.only(bottom: bottom),
                        itemExtent: rowHeight,
                        itemCount: rows.length,
                        itemBuilder: (context, i) => _ScrollRow(
                          data: rows[i],
                          columns: widget.columns,
                          widths: widths,
                          canSeePhone: canSeePhone,
                          onTap: () => _open(rows[i].order),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            );

            // DIQQAT: ilgari chegara va soya qotirilgan qism ustiga "old
            // qatlam" (foreground) bezagi bilan chizilardi va undagi fon
            // rangi № hamda Mijoz ustunlarini butunlay yopib qo'yardi.
            // Endi chegara — alohida 1 px chiziq, soya — o'ng qism chetidagi
            // shaffof gradient (qatorlar ustiga tushmaydi).
            final shadowColor = Colors.black
                .withValues(alpha: context.isDarkTheme ? 0.4 : 0.10);
            return Stack(
              fit: StackFit.expand,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    SizedBox(width: frozen, child: left),
                    ColoredBox(
                      color: context.colorBorder,
                      child: const SizedBox(width: 1),
                    ),
                    Expanded(child: right),
                  ],
                ),
                Positioned(
                  left: frozen + 1,
                  top: 0,
                  bottom: 0,
                  width: 10,
                  child: IgnorePointer(
                    child: ValueListenableBuilder<bool>(
                      valueListenable: _shadow,
                      builder: (context, shadow, _) => AnimatedOpacity(
                        opacity: shadow ? 1 : 0,
                        duration: const Duration(milliseconds: 150),
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            gradient: LinearGradient(
                              colors: [
                                shadowColor,
                                shadowColor.withValues(alpha: 0),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ],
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

class _FrozenRow extends StatelessWidget {
  const _FrozenRow({
    required this.data,
    required this.numberWidth,
    required this.nameWidth,
    required this.onTap,
  });

  final _RowData data;
  final double numberWidth;
  final double nameWidth;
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
          if (stripe != null)
            Container(width: 4, color: stripe),
          SizedBox(
            width: numberWidth - (stripe == null ? 0 : 4),
            child: Padding(
              padding: const EdgeInsets.only(left: 12, right: 4),
              child: Row(
                children: [
                  Flexible(
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: Alignment.centerLeft,
                      child: Text(
                        '${data.order.id}',
                        maxLines: 1,
                        style: theme.textTheme.titleMedium?.copyWith(
                          color: ink ?? context.colorPrimaryInk,
                          fontWeight: FontWeight.w700,
                          fontFeatures: AppFonts.tabular,
                        ),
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
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: theme.textTheme.bodyMedium?.copyWith(
                  color: ink,
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _ScrollRow extends StatelessWidget {
  const _ScrollRow({
    required this.data,
    required this.columns,
    required this.widths,
    required this.canSeePhone,
    required this.onTap,
  });

  final _RowData data;
  final List<OrderColumn> columns;
  final List<double> widths;
  final bool canSeePhone;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return _RowShell(
      tone: data.tone,
      onTap: onTap,
      child: Row(
        children: [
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
