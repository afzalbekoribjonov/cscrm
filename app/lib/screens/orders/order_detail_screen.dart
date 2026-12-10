import 'dart:async';

import 'package:flutter/material.dart' hide Text;
import 'package:url_launcher/url_launcher.dart';

import '../../l10n/text.dart';
import '../../models/app_user.dart';
import '../../models/business_policies.dart';
import '../../models/item_status.dart';
import '../../models/order.dart';
import '../../models/order_item.dart';
import '../../models/order_status.dart';
import '../../models/product.dart';
import '../../models/staff_permission.dart';
import '../../models/work_section.dart';
import '../../services/location_service.dart';
import '../../services/order_service.dart';
import '../../services/policy_service.dart';
import '../../services/product_service.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../ui/action_menu.dart';
import '../../ui/sheets.dart';
import '../../ui/surfaces.dart';
import '../../ui/uz_date_picker.dart';
import '../../utils/date_utils.dart';
import '../../utils/money.dart';
import '../../utils/order_sections.dart';
import '../../utils/phone.dart';
import '../../utils/uz_dates.dart';
import '../../widgets/call_alert_sheet.dart';
import '../../widgets/courier_picker.dart';
import '../../widgets/edit_order_sheet.dart';
import '../../widgets/payment_dialog.dart';
import '../../widgets/phone_link.dart';
import '../../widgets/stage_visuals.dart';
import '../../widgets/order_table.dart' show orderStatusVisual;
import '../../widgets/stream_error_view.dart';
import '../new_order/cart_line.dart';
import '../new_order/product_picker_sheet.dart';
import 'widgets/comment_bubble.dart';
import 'widgets/edit_item_sheet.dart';
import 'widgets/handover_sheet.dart';
import 'widgets/order_info_sheet.dart';
import 'widgets/prepayment_sheet.dart';
import 'widgets/order_item_tile.dart';
import 'widgets/order_sheets.dart';

/// Buyurtmaning to'liq ko'rinishi. Jonli: boshqa xodim nimanidir
/// o'zgartirsa, ekran darhol yangilanadi.
///
/// Bo'limdan ochilganda FAQAT shu bo'limning xizmatlari to'liq
/// ko'rsatiladi va faqat shu bo'limning amallari ochiq. Boshqa
/// bo'limdagi xizmatlar pastda belgilar bilan.
class OrderDetailScreen extends StatefulWidget {
  const OrderDetailScreen({
    super.key,
    required this.orderId,
    required this.user,
    this.section,
    @visibleForTesting this.orderStream,
  });

  /// Faqat sinov/rasm uchun — bazasiz namunaviy buyurtma.
  final Stream<Order?>? orderStream;

  final int orderId;
  final AppUser user;

  /// Qaysi bo'limdan ochilgani. `null` — boshqaruvchi yoki qidiruvdan:
  /// barcha xizmatlar ko'rinadi.
  final WorkSection? section;

  @override
  State<OrderDetailScreen> createState() => _OrderDetailScreenState();
}

class _OrderDetailScreenState extends State<OrderDetailScreen> {
  late final _service = OrderService();
  late final _orderStream =
      widget.orderStream ?? _service.streamOrder(widget.orderId);

  final _commentCtrl = TextEditingController();
  var _sendingComment = false;
  var _busy = false;

  AppUser get _user => widget.user;
  String get _byName => _user.historyName;
  BusinessPolicies get _policies => PolicyCenter.instance.value;

  @override
  void dispose() {
    _commentCtrl.dispose();
    super.dispose();
  }

  // ------------------------------------------------------------ vakolatlar

  bool _canIn(WorkSection s) => _user.access.canActIn(widget.section, s);
  bool get _canWashHere => _canIn(WorkSection.yuvish);
  bool get _canPackageHere => _canIn(WorkSection.qadoqlash);
  bool get _canTransportHere =>
      _canIn(WorkSection.yetgazma) || _canIn(WorkSection.ombor);

  /// Buyurtma ma'lumoti va xizmatlarini o'zgartirish.
  ///
  /// Topshirilgan buyurtma YOPIQ — boshqaruvchiga ham: puli olingan va
  /// kunlik hisobotga kirgan, keyin o'zgarsa hisobot buzilardi.
  bool _canManage(Order order) {
    if (order.status.isClosed) return false;
    if (_user.isManager) return true;
    if (order.status.isInWorkshop) return _canWashHere;
    if (order.status == OrderStatus.olibKelish) return _canTransportHere;
    return false;
  }

  bool _canEditDetails(Order o) =>
      _canManage(o) && _user.access.can(StaffPermission.editOrder);
  bool _canDelete(Order o) =>
      !o.status.isClosed && _user.access.can(StaffPermission.deleteOrder);
  bool get _canSeePhone => _user.access.can(StaffPermission.viewPhone);
  bool get _canComment => _user.access.can(StaffPermission.comment);

  ItemPermissions _itemPermissions(Order order) => ItemPermissions(
        wash: _canWashHere && order.status.isInWorkshop,
        package: _canPackageHere,
        measure: _canManage(order) && _user.access.can(StaffPermission.measure),
        rewash: _user.access.can(StaffPermission.rewash),
        delete:
            _canManage(order) && _user.access.can(StaffPermission.manageItems),
        comment: _canComment,
        measureBeforeWash: _policies.measureBeforeWash,
        measureBeforePackaging: _policies.measureBeforePackaging,
      );

  // ---------------------------------------------------------------- amallar

  Future<void> _run(Future<void> Function() action, {String? done}) async {
    setState(() => _busy = true);
    try {
      await action();
      if (mounted && done != null) showResult(context, done);
    } on TimeoutException {
      if (mounted) {
        showResult(context,
            'Internet aloqasi yo\'q. Aloqa tiklanganda qayta urinib ko\'ring.',
            error: true);
      }
    } on LocationFailure catch (e) {
      if (mounted) showResult(context, e.message, error: true);
    } catch (e) {
      debugPrint('Buyurtma amali bajarilmadi: $e');
      if (mounted) {
        showResult(context, 'Amalni bajarib bo\'lmadi. Qayta urinib ko\'ring.',
            error: true);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _startWash(Order order, List<OrderItem> items) => _run(
        () => _service.startWash(
          order: order,
          items: items,
          byEmployeeId: _user.id,
          byName: _byName,
        ),
        done: items.length == 1
            ? '${items.first.productName} yuvishga olindi'
            : '${items.length} ta xizmat yuvishga olindi',
      );

  Future<void> _advanceItem(Order order, OrderItem item, ItemStatus to) => _run(
        () => _service.updateItemStatus(
          order: order,
          item: item,
          toStatus: to,
          byEmployeeId: _user.id,
          byName: _byName,
        ),
        done: to == ItemStatus.tayyor
            ? '${item.productName} tayyor'
            : '${item.productName} qadoqlashga o\'tdi',
      );

  Future<void> _rewash(Order order, OrderItem item) async {
    final reason = await showDialog<String>(
      context: context,
      builder: (_) => RewashReasonDialog(
        productName: item.productName,
        reasonRequired: _policies.rewashReasonRequired,
      ),
    );
    if (reason == null || !mounted) return;
    await _run(
      () => _service.updateItemStatus(
        order: order,
        item: item,
        toStatus: ItemStatus.qaytaYuvildi,
        rewashReason: reason,
        byEmployeeId: _user.id,
        byName: _byName,
      ),
      done: '${item.productName} qayta yuvishga qaytarildi',
    );
  }

  Future<void> _measure(Order order, OrderItem item) async {
    Product? product;
    setState(() => _busy = true);
    try {
      product = await ProductService().getProduct(item.productId);
    } catch (_) {
      product = null;
    } finally {
      if (mounted) setState(() => _busy = false);
    }
    if (!mounted) return;
    if (product == null) {
      showResult(context, 'Bu xizmat turi o\'chirilgan — o\'lchab bo\'lmadi.',
          error: true);
      return;
    }
    final result = await showAppSheet<ItemEditResult>(
      context,
      (_) => EditItemSheet(
        product: product!,
        currentHajm: item.hajm,
        currentPrice: item.price,
        canChangeProduct: _user.access.can(StaffPermission.manageItems),
      ),
    );
    if (result == null || !mounted) return;
    await _run(
      () => _service.updateItemMeasurement(
        order: order,
        item: item,
        hajm: result.hajm,
        price: result.price,
        unit: result.unit,
        quantity: result.quantity,
        newProductId:
            result.productId == item.productId ? null : result.productId,
        newProductName:
            result.productName == item.productName ? null : result.productName,
        byEmployeeId: _user.id,
        byName: _byName,
      ),
      done: 'O\'lcham saqlandi',
    );
  }

  Future<void> _deleteItem(Order order, OrderItem item) async {
    final ok = await confirmAction(
      context,
      title: 'Xizmatni o\'chirish',
      message: '"${item.productName}" buyurtmadan o\'chiriladi va narx qayta '
          'hisoblanadi.',
      confirmLabel: 'O\'chirish',
      destructive: true,
    );
    if (!ok || !mounted) return;
    await _run(
      () => _service.deleteItem(
        order: order,
        item: item,
        byEmployeeId: _user.id,
        byName: _byName,
      ),
      done: 'Xizmat o\'chirildi',
    );
  }

  Future<void> _addProducts(Order order) async {
    final cart = await showAppSheet<List<CartLine>>(
      context,
      (_) => const ProductPickerSheet(),
    );
    if (cart == null || cart.isEmpty || !mounted) return;
    await _run(
      () => _service.addItemsToOrder(
        orderId: order.id,
        items: expandCartToDrafts(cart),
        createdBy: _user.id,
        createdByName: _byName,
      ),
      done: 'Xizmat qo\'shildi',
    );
  }

  Future<void> _openComments(OrderItem item) => showAppSheet<void>(
        context,
        (_) => ItemCommentsSheet(
          title: item.productName,
          comments: item.comments,
          canWrite: _canComment,
          onSend: (text) => _service.addItemComment(
            orderId: widget.orderId,
            itemKey: item.key,
            text: text,
            authorId: _user.id,
            authorName: _byName,
          ),
        ),
      );

  Future<void> _saveGps(Order order) => _run(() async {
        final position = await LocationService().getCurrentLocation();
        await _service.savePickupLocation(
          orderId: order.id,
          latitude: position.latitude,
          longitude: position.longitude,
        );
      }, done: 'Manzil GPS orqali saqlandi');

  Future<void> _acceptPickup(Order order) async {
    final p = _policies;
    DateTime? deadline;
    if (order.deadline == null) {
      if (p.deadlineDays > 0) {
        deadline =
            startOfDay(DateTime.now()).add(Duration(days: p.deadlineDays));
      } else if (p.deadlineRequired) {
        deadline = await showUzDatePicker(
          context,
          title: 'Topshirish sanasi',
          initial: startOfDay(DateTime.now()).add(const Duration(days: 1)),
          first: startOfDay(DateTime.now()),
          last: DateTime.now().add(const Duration(days: 365)),
        );
        if (deadline == null || !mounted) return;
      }
    }
    // "Ishxonam qoidalari": olib kelishda oldindan to'lov.
    var prepayment = Prepayment.none;
    if (p.prepaymentEnabled) {
      final result = await showPickupPrepaymentSheet(context, order: order);
      if (result == null || !mounted) return;
      prepayment = result;
    }
    await _run(
      () => _service.advanceStatus(
        order: order,
        toStatus: OrderStatus.yuvishda,
        byEmployeeId: _user.id,
        byName: _byName,
        deadline: deadline,
        prepaid: prepayment.amount,
        prepaidMethod: prepayment.isEmpty ? '' : prepayment.label,
      ),
      done: prepayment.isEmpty
          ? 'Buyurtma sexga qabul qilindi'
          : 'Qabul qilindi · ${formatSom(prepayment.amount)} olindi',
    );
  }

  Future<void> _deliver(Order order) async {
    final result = await showAppSheet<PaymentResult>(
      context,
      (_) => PaymentDialog(
        orderTotal: order.totalPrice,
        prepaid: order.prepaidAmount,
        allowDiscount: _user.access.can(StaffPermission.discount),
        allowDebt: _policies.debtAllowed,
      ),
    );
    if (result == null || !mounted) return;
    await _run(
      () => _service.markDelivered(
        order: order,
        paymentMethod: result.method,
        paymentAmount: result.amount,
        shortfallIsDiscount: result.shortfallIsDiscount,
        byEmployeeId: _user.id,
        byName: _byName,
      ),
      done: 'Buyurtma topshirildi',
    );
  }

  Future<void> _handOver(Order order) async {
    final result = await showAppSheet<HandoverResult>(
      context,
      (_) => HandoverSheet(order: order),
    );
    if (result == null || !mounted) return;
    await _run(
      () => _service.handOverItems(
        order: order,
        items: result.items,
        amount: result.amount,
        method: result.method,
        byEmployeeId: _user.id,
        byName: _byName,
      ),
      done: '${result.items.length} ta xizmat topshirildi',
    );
  }

  /// "Yo'lga chiqish": GPS saqlangan bo'lsa — aniq nuqtaga, aks holda
  /// manzil matni bo'yicha.
  Future<void> _openDirections(Order order) async {
    try {
      if (order.hasPickupLocation) {
        await LocationService()
            .openDirections(order.pickupLat!, order.pickupLng!);
      } else if (order.address.trim().isNotEmpty) {
        await LocationService().openAddress(order.address.trim());
      } else {
        showResult(context, 'Manzil kiritilmagan — avval manzilni yozing.',
            error: true);
      }
    } on LocationFailure catch (e) {
      if (mounted) showResult(context, e.message, error: true);
    }
  }

  bool _canRoute(Order o) =>
      o.hasPickupLocation || o.address.trim().isNotEmpty;

  /// Dastavchik biriktirish va almashtirish — ALOHIDA vakolat
  /// ("Dastavchik biriktirish", 2026-12-10). Boshqaruvchida doim bor.
  /// Dastavchikning o'zi "Men olaman" bilan olishi bunga kirmaydi.
  bool get _canAssign =>
      _user.isManager || _user.access.can(StaffPermission.assignCourier);

  /// Mijoz qo'ng'irog'i haqida xabar yuborish huquqi.
  bool get _canAlert =>
      _user.isManager || _user.access.has(WorkSection.yangi);

  Future<void> _assign(Order order) async {
    final choice = await pickCourier(context, currentId: order.courierId);
    if (choice == null || !mounted) return;
    await _run(
      () => _service.assignCourier(
        order: order,
        courierId: choice.id,
        courierName: choice.name,
        byEmployeeId: _user.id,
      ),
      done: choice.isNone
          ? 'Biriktirish olib tashlandi'
          : '${choice.name} biriktirildi',
    );
  }

  /// Dastavchik o'zini biriktiradi ("Men olaman") yoki bo'shatadi.
  Future<void> _takeSelf(Order order, {required bool take}) => _run(
        () => _service.assignCourier(
          order: order,
          courierId: take ? _user.id : '',
          courierName: take ? _user.name : '',
          byEmployeeId: _user.id,
        ),
        done: take
            ? 'Buyurtma sizga biriktirildi'
            : 'Buyurtma boshqa dastavchiklarga ham ko\'rinadi',
      );

  void _openSheetInfo(Order order) => showAppSheet<void>(
        context,
        (_) => OrderInfoSheet(order: order, canSeePhone: _canSeePhone),
      );

  Future<void> _call(Order order) async {
    final digits = digitsOnly(order.customerPhone);
    if (digits.isEmpty) return;
    await launchUrl(Uri(scheme: 'tel', path: '+$digits'),
        mode: LaunchMode.externalApplication);
  }

  Future<void> _confirmDelete(Order order) async {
    final ok = await confirmAction(
      context,
      title: 'Buyurtmani o\'chirish',
      message: '${order.code} (${order.customerName}) butunlay o\'chiriladi. '
          'Bu amalni ortga qaytarib bo\'lmaydi.',
      confirmLabel: 'O\'chirish',
      destructive: true,
    );
    if (!ok || !mounted) return;
    await _service.deleteOrder(order);
    if (mounted) Navigator.of(context).pop();
  }

  Future<void> _sendComment(Order order) async {
    final text = _commentCtrl.text.trim();
    if (text.isEmpty) return;
    setState(() => _sendingComment = true);
    try {
      await _service.addComment(
        orderId: order.id,
        text: text,
        authorId: _user.id,
        authorName: _byName,
      );
      _commentCtrl.clear();
    } finally {
      if (mounted) setState(() => _sendingComment = false);
    }
  }

  void _openMenu(Order order) {
    showActionMenu(
      context,
      title: order.code,
      fullPage: true,
      groups: [
        MenuGroup(actions: [
          if (_canAlert && !order.status.isClosed)
            MenuAction(
              icon: Icons.campaign_rounded,
              label: 'Mijoz qo\'ng\'iroq qildi',
              subtitle: 'Mas\'ul xodimlarga xabar yuborish',
              tone: StageTone.danger,
              onTap: () =>
                  showCallAlertSheet(context, order: order, user: _user),
            ),
          if (_canAssign && _isCourierStage(order))
            MenuAction(
              icon: Icons.moped_rounded,
              label: 'Dastavchik biriktirish',
              subtitle: order.hasCourier
                  ? 'Hozir: ${order.courierName}'
                  : 'Biriktirilmagan — hammaga ko\'rinadi',
              tone: StageTone.pickup,
              onTap: () => _assign(order),
            ),
          if (_canEditDetails(order))
            MenuAction(
              icon: Icons.edit_outlined,
              label: 'Ma\'lumotlarni tahrirlash',
              subtitle: 'Ism, telefon, manzil va muddat',
              onTap: () => showAppSheet<void>(
                  context, (_) => EditOrderSheet(order: order)),
            ),
          if (_canSeePhone && digitsOnly(order.customerPhone).isNotEmpty)
            MenuAction(
              icon: Icons.call_outlined,
              label: 'Qo\'ng\'iroq qilish',
              subtitle: formatPhoneForDisplay(order.customerPhone),
              tone: StageTone.success,
              onTap: () => _call(order),
            ),
          if (_canRoute(order))
            MenuAction(
              icon: Icons.near_me_outlined,
              label: 'Xaritada yo\'l',
              subtitle: order.hasPickupLocation
                  ? 'GPS nuqtasiga yo\'nalish'
                  : 'Manzil bo\'yicha yo\'nalish',
              tone: StageTone.info,
              onTap: () => _openDirections(order),
            ),
        ]),
        MenuGroup(actions: [
          if (_canDelete(order))
            MenuAction(
              icon: Icons.delete_outline_rounded,
              label: 'Buyurtmani o\'chirish',
              destructive: true,
              onTap: () => _confirmDelete(order),
            ),
        ]),
      ],
    );
  }

  // ---------------------------------------------------------------- chizish

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<Order?>(
      stream: _orderStream,
      builder: (context, snapshot) {
        final title = '№ ${widget.orderId}';
        if (snapshot.hasError) {
          return Scaffold(
            appBar: AppBar(title: Text(title)),
            body: StreamErrorView(error: snapshot.error!),
          );
        }
        if (!snapshot.hasData) {
          return Scaffold(
            appBar: AppBar(title: Text(title)),
            body: const Center(child: CircularProgressIndicator()),
          );
        }
        final order = snapshot.data;
        if (order == null) {
          return Scaffold(
            appBar: AppBar(title: Text(title)),
            body: const EmptyState(
              icon: Icons.delete_sweep_outlined,
              title: 'Bu buyurtma o\'chirilgan',
            ),
          );
        }
        return ValueListenableBuilder<BusinessPolicies>(
          valueListenable: PolicyCenter.instance,
          builder: (context, _, __) => _buildBody(context, order),
        );
      },
    );
  }

  bool _isCourierStage(Order o) {
    final place = placeOf(o, _policies, DateTime.now());
    return place == OrderPlace.pickup ||
        place == OrderPlace.almostReady ||
        place == OrderPlace.ready ||
        place == OrderPlace.warehouse;
  }

  Widget _buildBody(BuildContext context, Order order) {
    final theme = Theme.of(context);
    final place = placeOf(order, _policies, DateTime.now());
    final status = orderStatusVisual(order, place, section: widget.section);
    final perms = _itemPermissions(order);
    final section = widget.section;
    final mine = [
      for (final i in order.items)
        if (itemBelongsTo(i, section, order)) i,
    ];
    final others = [
      for (final i in order.items)
        if (!itemBelongsTo(i, section, order)) i,
    ];
    final awaitingWash = mine
        .where((i) => i.status.awaitsWash && !i.isHanded)
        .where((i) => !(_policies.measureBeforeWash && !i.hasNumericMeasure))
        .toList();
    final canManage = _canManage(order);
    final bar = _bottomBar(order, place);
    final courierStage = _isCourierStage(order);

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 4,
        title: Align(
          alignment: Alignment.centerLeft,
          child: TonePill(
            label: status.label,
            tone: status.tone,
            icon: status.icon,
          ),
        ),
        actions: [
          IconButton(
            tooltip: t('Buyurtma varoqchasi'),
            onPressed: () => _openSheetInfo(order),
            icon: const Icon(Icons.receipt_long_outlined),
          ),
          MoreButton(onPressed: () => _openMenu(order)),
          const SizedBox(width: 4),
        ],
      ),
      bottomNavigationBar: bar,
      body: AbsorbPointer(
        absorbing: _busy,
        child: Stack(
          children: [
            ListView(
              padding: EdgeInsets.fromLTRB(Gap.page, 4, Gap.page,
                  bar == null ? 32 + MediaQuery.paddingOf(context).bottom : 24),
              children: [
                _HeaderCard(order: order, canSeePhone: _canSeePhone),
                if (_recentCall(order)) ...[
                  const SizedBox(height: 10),
                  _CallStrip(call: order.lastCall!),
                ],
                if (courierStage) ...[
                  const SizedBox(height: 10),
                  _CourierRow(
                    order: order,
                    me: _user.id,
                    canAssign: _canAssign,
                    canTake: _canTransportHere,
                    onAssign: () => _assign(order),
                    onTake: () => _takeSelf(order, take: true),
                    onRelease: () => _takeSelf(order, take: false),
                  ),
                ],
                const SizedBox(height: 20),
                SectionHeader(
                  title: section == null || section == WorkSection.yangi
                      ? 'Xizmatlar'
                      : '${section.label} bo\'limida',
                  subtitle: mine.isEmpty
                      ? null
                      : '${mine.length} ta xizmat'
                          '${order.items.length != mine.length ? ' · jami ${order.items.length}' : ''}',
                ),
                if (perms.wash && awaitingWash.length >= 2) ...[
                  FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: StageTone.washing.fill,
                      minimumSize: const Size.fromHeight(50),
                    ),
                    onPressed: () => _startWash(order, awaitingWash),
                    icon: const Icon(Icons.local_laundry_service_rounded),
                    label: Text('Hammasini yuvish (${awaitingWash.length})'),
                  ),
                  const SizedBox(height: 10),
                ],
                if (order.items.isEmpty)
                  AppCard(
                    child: Row(
                      children: [
                        const IconTile(
                            icon: Icons.playlist_add_rounded,
                            tone: StageTone.warning),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Text(
                            'Xizmat hali qo\'shilmagan.',
                            style: theme.textTheme.bodyLarge,
                          ),
                        ),
                      ],
                    ),
                  )
                else if (mine.isEmpty)
                  AppCard(
                    child: Text(
                      'Bu bo\'limda hozir ish yo\'q — xizmatlar boshqa '
                      'bo\'limlarda.',
                      style: theme.textTheme.bodyLarge
                          ?.copyWith(color: context.colorTextSecondary),
                    ),
                  ),
                for (final item in mine) ...[
                  OrderItemTile(
                    key: ValueKey(item.key),
                    item: item,
                    permissions: perms,
                    busy: _busy,
                    onWash: () => _startWash(order, [item]),
                    onAdvance: (to) => _advanceItem(order, item, to),
                    onRewash: () => _rewash(order, item),
                    onMeasure: () => _measure(order, item),
                    onDelete: () => _deleteItem(order, item),
                    onComments: () => _openComments(item),
                  ),
                  const SizedBox(height: 10),
                ],
                if (canManage) ...[
                  const SizedBox(height: 2),
                  _AddServiceButton(onPressed: () => _addProducts(order)),
                  const SizedBox(height: 12),
                ],
                if (others.isNotEmpty) _OtherSectionsCard(items: others),
                const SizedBox(height: 18),
                _CommentsCard(
                  order: order,
                  canComment: _canComment,
                  controller: _commentCtrl,
                  sending: _sendingComment,
                  onSend: () => _sendComment(order),
                ),
              ],
            ),
            if (_busy)
              const Positioned(
                left: 0,
                right: 0,
                top: 0,
                child: LinearProgressIndicator(minHeight: 2),
              ),
          ],
        ),
      ),
    );
  }

  bool _recentCall(Order o) {
    final c = o.lastCall;
    if (c == null || o.status.isClosed) return false;
    return DateTime.now().millisecondsSinceEpoch - c.at <
        const Duration(hours: 24).inMilliseconds;
  }

  /// Pastda doim ko'rinadigan amallar paneli (foydalanuvchi talabi,
  /// 2026-12-09): "GPS saqlash | Qabul qilindi" va "Yo'lga chiqish |
  /// Topshirish" — yonma-yon, eng pastda. Faqat tegishli bo'limdan.
  Widget? _bottomBar(Order order, OrderPlace place) {
    if (!_canTransportHere || order.status.isClosed) return null;

    if (order.status == OrderStatus.olibKelish) {
      final gpsMissing =
          _policies.pickupGpsRequired && !order.hasPickupLocation;
      return _ActionBar(
        note: order.hasPickupLocation
            ? 'Manzil GPS orqali saqlangan'
            : gpsMissing
                ? 'Qabul qilishdan oldin GPS manzilni saqlang'
                : 'Mijoz manzilida GPS saqlab qo\'ying',
        noteTone: gpsMissing ? StageTone.warning : StageTone.neutral,
        secondary: OutlinedButton.icon(
          onPressed: () => _saveGps(order),
          icon: Icon(order.hasPickupLocation
              ? Icons.check_circle_rounded
              : Icons.my_location_rounded),
          label: Text(
              order.hasPickupLocation ? 'GPS yangilash' : 'GPS saqlash'),
        ),
        primary: FilledButton.icon(
          onPressed: gpsMissing ? null : () => _acceptPickup(order),
          icon: const Icon(Icons.move_to_inbox_rounded),
          label: const Text('Qabul qilindi'),
        ),
      );
    }

    final due = order.prepaidAmount > 0
        ? 'Qolgan to\'lov: ${formatSom(order.remainingDue)}'
        : order.totalPrice > 0
            ? 'To\'lov: ${formatSom(order.totalPrice)}'
            : 'Mijozga topshirish kutilmoqda';
    final route = OutlinedButton.icon(
      onPressed: _canRoute(order) ? () => _openDirections(order) : null,
      icon: const Icon(Icons.near_me_rounded),
      label: const Text('Yo\'lga chiqish'),
    );

    if (place == OrderPlace.ready || place == OrderPlace.warehouse) {
      return _ActionBar(
        note: due,
        noteTone: place == OrderPlace.warehouse
            ? StageTone.warehouse
            : StageTone.ready,
        secondary: route,
        primary: FilledButton.icon(
          onPressed: () => _deliver(order),
          icon: const Icon(Icons.task_alt_rounded),
          label: const Text('Topshirish'),
        ),
      );
    }

    if (place == OrderPlace.almostReady && _policies.partialHandoverEnabled) {
      final ready = order.readyToHandItems.length;
      final rest = order.unhandedItems.length - ready;
      return _ActionBar(
        note: '$ready ta tayyor · $rest ta hali sexda',
        noteTone: StageTone.almost,
        secondary: route,
        primary: FilledButton.icon(
          style:
              FilledButton.styleFrom(backgroundColor: StageTone.almost.fill),
          onPressed: () => _handOver(order),
          icon: const Icon(Icons.call_split_rounded),
          // Uzun yozuv tugmaga sig'masa ikki qatorga bo'linib kesilardi.
          label: const FittedBox(
            fit: BoxFit.scaleDown,
            child: Text('Bo\'lib topshirish', maxLines: 1),
          ),
        ),
      );
    }
    return null;
  }
}

// ---------------------------------------------------------------------------

class _HeaderCard extends StatelessWidget {
  const _HeaderCard({required this.order, required this.canSeePhone});

  final Order order;
  final bool canSeePhone;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final badge = deadlineBadge(order);
    final deadline = order.deadline;

    return AppCard(
      padding: const EdgeInsets.fromLTRB(16, 16, 16, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Buyurtma raqami — katta, chap tepada.
              ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 120),
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.topLeft,
                  child: Text(
                    '${order.id}',
                    style: theme.textTheme.displaySmall?.copyWith(
                      fontSize: 34,
                      fontWeight: FontWeight.w800,
                      height: 1.0,
                      color: context.colorPrimaryInk,
                      fontFeatures: AppFonts.tabular,
                    ),
                  ),
                ),
              ),
              const SizedBox(width: 14),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      order.customerName.isEmpty ? 'Mijoz' : order.customerName,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.titleLarge
                          ?.copyWith(fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 3),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Padding(
                          padding: const EdgeInsets.only(top: 2),
                          child: Icon(Icons.place_outlined,
                              size: 17,
                              color: order.address.isEmpty
                                  ? context.colorTextTertiary
                                  : context.colorTextSecondary),
                        ),
                        const SizedBox(width: 4),
                        Expanded(
                          child: Text(
                            order.address.isEmpty
                                ? 'Manzil kiritilmagan'
                                : order.address,
                            maxLines: 3,
                            overflow: TextOverflow.ellipsis,
                            style: theme.textTheme.bodyLarge?.copyWith(
                              color: order.address.isEmpty
                                  ? context.colorTextTertiary
                                  : context.colorTextSecondary,
                            ),
                          ),
                        ),
                        if (order.hasPickupLocation)
                          const Padding(
                            padding: EdgeInsets.only(left: 6),
                            child: TonePill(
                              label: 'GPS',
                              tone: StageTone.success,
                              icon: Icons.my_location_rounded,
                              dense: true,
                            ),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ],
          ),
          const SizedBox(height: 14),
          Divider(height: 1, color: context.colorBorder),
          const SizedBox(height: 10),
          // Joy yetmasa muddat yorlig'i keyingi qatorga o'tadi — kesilmaydi
          // ("13-dekabr · 3 kun qoldi" to'liq ko'rinadi).
          Wrap(
            spacing: 8,
            runSpacing: 8,
            alignment: WrapAlignment.spaceBetween,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              PhoneLink(
                phone: order.customerPhone,
                masked: !canSeePhone,
                iconSize: 19,
                style: theme.textTheme.bodyLarge,
              ),
              TonePill(
                label: deadline == null
                    ? 'Muddat yo\'q'
                    : '${UzDates.date(UzDates.fromMillis(deadline))}'
                        '${badge == null ? '' : ' · ${badge.label}'}',
                tone: badge?.tone ?? StageTone.neutral,
                icon: Icons.event_rounded,
              ),
            ],
          ),
          if (order.totalPrice > 0) ...[
            const SizedBox(height: 10),
            Row(
              children: [
                Text(
                  'Jami',
                  style: theme.textTheme.bodyLarge
                      ?.copyWith(color: context.colorTextSecondary),
                ),
                const Spacer(),
                Text(
                  formatSom(order.totalPrice),
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                    fontFeatures: AppFonts.tabular,
                  ),
                ),
              ],
            ),
          ],
          // Oldindan (yoki bo'lib topshirishda) olingan pul — alohida
          // qatorda: narx hali ma'lum bo'lmasa ham ko'rinadi va tor
          // ekranda "Jami" qatoriga siqilmaydi.
          if (order.prepaidAmount > 0 && !order.status.isClosed) ...[
            SizedBox(height: order.totalPrice > 0 ? 4 : 10),
            Row(
              children: [
                Expanded(
                  child: Text(
                    'Oldindan to\'lagan',
                    style: theme.textTheme.bodyLarge
                        ?.copyWith(color: context.colorTextSecondary),
                  ),
                ),
                Text(
                  formatSom(order.prepaidAmount),
                  style: theme.textTheme.titleMedium?.copyWith(
                    color: StageTone.success.ink(context),
                    fontWeight: FontWeight.w700,
                    fontFeatures: AppFonts.tabular,
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// "Mijoz qo'ng'iroq qildi" belgisi (oxirgi 24 soat).
class _CallStrip extends StatelessWidget {
  const _CallStrip({required this.call});

  final CustomerCall call;

  @override
  Widget build(BuildContext context) {
    const tone = StageTone.danger;
    final theme = Theme.of(context);
    return Container(
      padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
      decoration: BoxDecoration(
        color: tone.soft(context),
        borderRadius: BorderRadius.circular(Radii.md),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(Icons.phone_callback_rounded, color: tone.ink(context)),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Mijoz qo\'ng\'iroq qildi · '
                  '${UzDates.dateTime(UzDates.fromMillis(call.at))}',
                  style: theme.textTheme.titleSmall
                      ?.copyWith(color: tone.ink(context)),
                ),
                if (call.note.isNotEmpty)
                  Text(
                    '"${call.note}"',
                    style: theme.textTheme.bodyMedium
                        ?.copyWith(color: tone.ink(context)),
                  ),
                if (call.byName.isNotEmpty)
                  Text(
                    call.byName,
                    style: theme.textTheme.bodySmall,
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Biriktirilgan dastavchik va uni o'zgartirish.
class _CourierRow extends StatelessWidget {
  const _CourierRow({
    required this.order,
    required this.me,
    required this.canAssign,
    required this.canTake,
    required this.onAssign,
    required this.onTake,
    required this.onRelease,
  });

  final Order order;
  final String me;
  final bool canAssign;
  final bool canTake;
  final VoidCallback onAssign;
  final VoidCallback onTake;
  final VoidCallback onRelease;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final assigned = order.hasCourier;
    final mine = order.courierId == me;
    final tone = assigned ? StageTone.pickup : StageTone.neutral;

    Widget? action;
    if (canAssign) {
      action = TextButton(
        onPressed: onAssign,
        child: Text(assigned ? 'O\'zgartirish' : 'Biriktirish'),
      );
    } else if (canTake && !assigned) {
      action = FilledButton.tonal(
        onPressed: onTake,
        child: const Text('Men olaman'),
      );
    } else if (canTake && mine) {
      action = TextButton(
        onPressed: onRelease,
        child: const Text('Bo\'shatish'),
      );
    }

    return AppCard(
      padding: const EdgeInsets.fromLTRB(14, 10, 8, 10),
      child: Row(
        children: [
          IconTile(icon: Icons.moped_rounded, tone: tone, size: 40, radius: 12),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Dastavchik', style: theme.textTheme.bodySmall),
                Text(
                  !assigned
                      ? 'Biriktirilmagan'
                      : mine
                          ? '${order.courierName} (siz)'
                          : order.courierName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.titleMedium?.copyWith(
                    color: assigned ? null : context.colorTextSecondary,
                  ),
                ),
              ],
            ),
          ),
          if (action != null) action,
        ],
      ),
    );
  }
}

/// Ko'zga yaqqol ko'rinadigan "Xizmat qo'shish" tugmasi.
class _AddServiceButton extends StatelessWidget {
  const _AddServiceButton({required this.onPressed});

  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return OutlinedButton.icon(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size.fromHeight(54),
        side: BorderSide(color: context.colorPrimaryInk, width: 1.4),
        foregroundColor: context.colorPrimaryInk,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(Radii.md),
        ),
      ),
      onPressed: onPressed,
      icon: const Icon(Icons.add_circle_outline_rounded, size: 24),
      label: const Text('Xizmat qo\'shish'),
    );
  }
}

/// Pastdagi amallar paneli: qisqa izoh va ikki tugma yonma-yon.
class _ActionBar extends StatelessWidget {
  const _ActionBar({
    required this.note,
    required this.noteTone,
    required this.secondary,
    required this.primary,
  });

  final String note;
  final StageTone noteTone;
  final Widget secondary;
  final Widget primary;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Container(
      padding: EdgeInsets.fromLTRB(
          Gap.page, 10, Gap.page, 12 + MediaQuery.paddingOf(context).bottom),
      decoration: BoxDecoration(
        color: context.colorSurface,
        border: Border(top: BorderSide(color: context.colorBorder)),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            note,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            textAlign: TextAlign.center,
            style: theme.textTheme.bodyMedium?.copyWith(
              color: noteTone == StageTone.neutral
                  ? context.colorTextSecondary
                  : noteTone.ink(context),
              fontWeight: FontWeight.w600,
              fontFeatures: AppFonts.tabular,
            ),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: SizedBox(height: 52, child: secondary),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: SizedBox(height: 52, child: primary),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Boshqa bo'limlardagi xizmatlar — faqat belgi va son. Ular boshqa
/// xodimning ishi: bu yerda batafsil ko'rsatilmaydi.
class _OtherSectionsCard extends StatelessWidget {
  const _OtherSectionsCard({required this.items});

  final List<OrderItem> items;

  @override
  Widget build(BuildContext context) {
    final counts = <ItemStage, int>{};
    for (final item in items) {
      final s = ItemStage.of(item);
      counts[s] = (counts[s] ?? 0) + 1;
    }
    return AppCard(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
      color: context.colorSurfaceMuted,
      borderColor: Colors.transparent,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            'Boshqa bo\'limlarda',
            style: Theme.of(context).textTheme.labelLarge?.copyWith(
                  color: context.colorTextSecondary,
                  fontWeight: FontWeight.w700,
                ),
          ),
          const SizedBox(height: 8),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              for (final stage in ItemStage.values)
                if (counts.containsKey(stage))
                  TonePill(
                    label:
                        '${counts[stage]} · ${stage.visual.label.toLowerCase()}',
                    tone: stage.visual.tone,
                    icon: stage.visual.icon,
                    dense: true,
                  ),
            ],
          ),
        ],
      ),
    );
  }
}

class _CommentsCard extends StatelessWidget {
  const _CommentsCard({
    required this.order,
    required this.canComment,
    required this.controller,
    required this.sending,
    required this.onSend,
  });

  final Order order;
  final bool canComment;
  final TextEditingController controller;
  final bool sending;
  final VoidCallback onSend;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    if (order.comments.isEmpty && !canComment) return const SizedBox.shrink();
    return AppCard(
      padding: const EdgeInsets.fromLTRB(14, 12, 8, 12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Icon(Icons.forum_outlined,
                  size: 18, color: context.colorTextSecondary),
              const SizedBox(width: 8),
              Text(
                order.comments.isEmpty
                    ? 'Izohlar'
                    : 'Izohlar · ${order.comments.length}',
                style: theme.textTheme.titleSmall,
              ),
            ],
          ),
          if (order.comments.isNotEmpty) const SizedBox(height: 8),
          for (final c in order.comments)
            CommentBubble(
              authorName: c.authorName,
              text: c.text,
              createdAt: c.createdAt,
            ),
          if (canComment) ...[
            const SizedBox(height: 8),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: controller,
                    minLines: 1,
                    maxLines: 4,
                    textInputAction: TextInputAction.send,
                    onSubmitted: (_) => onSend(),
                    decoration: InputDecoration(
                      hintText: t('Izoh yozing…'),
                      isDense: true,
                    ),
                  ),
                ),
                IconButton(
                  tooltip: t('Yuborish'),
                  onPressed: sending ? null : onSend,
                  icon: sending
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : Icon(Icons.send_rounded,
                          color: context.colorPrimaryInk),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}
