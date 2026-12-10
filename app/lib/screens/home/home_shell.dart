import 'dart:async';

import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/app_user.dart';
import '../../models/employee.dart';
import '../../models/order.dart';
import '../../models/staff_permission.dart';
import '../../models/work_section.dart';
import '../../services/alert_center.dart';
import '../../services/auth_service.dart';
import '../../services/cash_center.dart';
import '../../services/employee_service.dart';
import '../../services/live_sections.dart';
import '../../services/message_center.dart';
import '../../services/order_service.dart';
import '../../services/order_sync_service.dart';
import '../../services/payroll_center.dart';
import '../../services/policy_service.dart';
import '../../services/push_service.dart';
import '../../services/session_service.dart';
import '../../services/sound_service.dart';
import '../../services/staff_directory.dart';
import '../../services/warning_center.dart';
import '../../theme/app_colors.dart';
import '../../ui/app_nav_bar.dart';
import '../../ui/sheets.dart';
import '../../utils/date_utils.dart';
import '../../utils/offline_write.dart';
import '../../utils/order_change_detector.dart';
import '../../utils/order_sections.dart';
import '../../utils/uz_dates.dart';
import '../../widgets/offline_banner.dart';
import '../../widgets/stream_error_view.dart';
import '../../widgets/subscription_banner.dart';
import '../activity/my_work_screen.dart';
import '../auth/login_screen.dart';
import '../delivery/yetgazma_screen.dart';
import '../new_order/today_orders_screen.dart';
import '../notifications/promo_sheet.dart';
import '../orders/order_detail_screen.dart';
import '../packaging/packaging_screen.dart';
import '../wash/wash_screen.dart';
import '../warehouse/warehouse_screen.dart';
import 'manager_home_screen.dart';

/// Ilova qobig'i: pastki menyu va bo'limlar.
///
///  * Boshqaruvchida birinchi bo'lim — **Asosiy** (biznesning to'liq
///    holati, kassa va xodimlar).
///  * Xodimda birinchi bo'lim — **Faoliyatim** (bugungi ishi va
///    hisoblangan ish haqi); ilova shu sahifada ochiladi. Vakolati YO'Q
///    bo'limlar menyuda umuman ko'rinmaydi (2026-12-09).
///  * "Omborxona" — "⋮" menyuda (qoidalarda o'chirilgan bo'lsa — yo'q).
///  * Dastavchikda biriktirilgan buyurtmalar faqat o'ziga ko'rinadi.
class HomeShell extends StatefulWidget {
  const HomeShell({super.key, required this.session});

  final Session session;

  @override
  State<HomeShell> createState() => _HomeShellState();
}

/// Pastki menyudagi bo'lim kaliti.
const _kHome = 'home';
const _kMine = 'mine';

class _HomeShellState extends State<HomeShell> {
  OrderService _orderService = OrderService();

  StreamSubscription<List<Order>>? _ordersSub;
  StreamSubscription<Employee?>? _employeeSub;
  StreamSubscription<LateWriteFailure>? _writeFailureSub;
  Timer? _ticker;

  late AppUser _user = AppUser(
    id: widget.session.actorId,
    name: widget.session.displayName ?? '',
    access: widget.session.access,
    businessName: widget.session.tenantName ?? '',
  );

  List<Order> _orders = const [];
  OrderSections _sections = OrderSections.empty();
  List<Order> _todaysOrders = const [];
  Object? _ordersError;
  var _loaded = false;

  /// Tanlangan bo'lim kaliti: [_kHome], [_kMine] yoki bo'lim kaliti.
  String? _current;

  late final _changeDetector =
      OrderChangeDetector(currentActorId: widget.session.actorId);

  bool get _isManager => _user.isManager;

  /// Faqat dastavchik (dispetcher emas) — biriktirilgan buyurtmalar
  /// faqat o'ziga ko'rinadi.
  bool get _courierOnly =>
      !_isManager &&
      _user.access.has(WorkSection.yetgazma) &&
      !_user.access.has(WorkSection.yangi);

  @override
  void initState() {
    super.initState();
    // CSCRM xabarlari — qo'ng'iroq ustidagi raqam darhol to'g'ri bo'lsin.
    // Yangi "reklama" bo'lsa — bir marta pastki oynada ko'rsatiladi.
    MessageCenter.instance.refresh().then((_) {
      if (mounted) showPendingPromo(context);
    });
    PushService.instance.start();
    OrderSyncService.instance.start();
    PolicyCenter.instance.start();
    PolicyCenter.instance.addListener(_recompute);
    // Maosh: ishbayi narxlari (ish bajarilganda hisoblash uchun) va
    // xodimning qayta yuvish ogohlantirishlari.
    PayrollCenter.instance.start();
    final employeeId = widget.session.employeeId;
    if (employeeId != null && employeeId.isNotEmpty) {
      WarningCenter.instance.start(employeeId);
    }
    // Kassa va qo'ldagi pul (bitta kichik tugun), "mijoz qo'ng'iroq
    // qildi" xabarlari.
    _startCash();
    AlertCenter.instance.start(widget.session.actorId);
    if (_isManager || _user.access.has(WorkSection.yangi)) {
      StaffDirectory.instance.ensure();
    }
    _listenToOrders();
    _listenToEmployee();
    _listenToWriteFailures();
    // Vaqtga bog'liq ro'yxatlar (omborxonaga o'tish, muddat belgilari,
    // "bugun") vaqt o'tishi bilan o'zi yangilanadi.
    _ticker = Timer.periodic(const Duration(minutes: 10), (_) => _recompute());
  }

  /// Kassa: ega — butun kassa; xodim — o'z qo'li; kassir (`kassa`
  /// vakolati) — o'z qo'li va butun kassa. Vakolat o'zgarsa qayta
  /// chaqiriladi (o'zgarmagan bo'lsa hech narsa qilmaydi).
  void _startCash() {
    unawaited(CashCenter.instance.start(
      actorId: widget.session.actorId,
      isOwner: widget.session.isOwner,
      isCashier: _user.access.can(StaffPermission.kassa),
    ));
  }

  @override
  void dispose() {
    _ordersSub?.cancel();
    _employeeSub?.cancel();
    _writeFailureSub?.cancel();
    _ticker?.cancel();
    PolicyCenter.instance.removeListener(_recompute);
    super.dispose();
  }

  // ------------------------------------------------------------ buyurtmalar

  void _listenToOrders() {
    _ordersSub?.cancel();
    // Boshqaruvchiga bugun topshirilganlar ham kerak (bosh sahifadagi
    // bugungi ko'rsatkichlar). Xodimga — faqat faol buyurtmalar: ortiqcha
    // so'rov yo'q.
    final stream = _isManager
        ? _orderService.streamOperational()
        : _orderService.streamActiveOrders();
    _ordersSub = stream.listen(
      (orders) {
        // Ovoz faqat BOSHQA odam qilgan o'zgarishda.
        if (_changeDetector.shouldNotify(orders)) {
          SoundService.instance.playNotification();
        }
        if (!mounted) return;
        _orders = orders;
        _ordersError = null;
        _loaded = true;
        _recompute();
      },
      onError: (Object error) {
        if (!mounted) return;
        setState(() => _ordersError = error);
      },
    );
  }

  void _recompute() {
    if (!mounted) return;
    final now = DateTime.now();
    final dayStart = startOfDay(now).millisecondsSinceEpoch;
    setState(() {
      final all = OrderSections.from(
        _orders,
        policies: PolicyCenter.instance.value,
        now: now,
      );
      _sections = _courierOnly ? all.visibleToCourier(_user.id) : all;
      _todaysOrders = _orders.where((o) => o.createdAt >= dayStart).toList();
    });
    // "⋮" menyudan ochiladigan sahifalar (Omborxona) ham jonli bo'lsin.
    LiveSections.instance.value = _sections;
  }

  void _retryOrdersStream() {
    setState(() {
      _orderService = OrderService();
      _ordersError = null;
      _loaded = false;
    });
    _changeDetector.reset();
    _listenToOrders();
  }

  // ------------------------------------------------------------ vakolatlar

  /// Xodim yozuvi jonli kuzatiladi: vakolat o'zgarsa darhol kuchga
  /// kiradi, bloklansa — tizimdan chiqariladi.
  void _listenToEmployee() {
    final employeeId = widget.session.employeeId;
    if (employeeId == null) return;

    _employeeSub = EmployeeService().streamEmployee(employeeId).listen(
      (employee) async {
        if (!mounted) return;
        if (employee == null || !employee.active) {
          await _forceSignOut(employee == null
              ? 'Hisobingiz o\'chirilgan.'
              : 'Hisobingiz bloklangan. Boshqaruvchiga murojaat qiling.');
          return;
        }
        final access = employee.access;
        if (access.sectionKeys.join(',') != _user.access.sectionKeys.join(',') ||
            access.permissionKeys.join(',') !=
                _user.access.permissionKeys.join(',')) {
          setState(() => _user = _user.withAccess(access));
          _recompute();
          _startCash();
          await SessionService().save(Session.employee(
            tenantId: widget.session.tenantId!,
            tenantName: widget.session.tenantName ?? '',
            userId: widget.session.userId ?? '',
            employeeId: employeeId,
            displayName: widget.session.displayName ?? '',
            access: access,
          ));
        }
      },
      onError: (Object error) => debugPrint('Xodim yozuvi o\'qilmadi: $error'),
    );
  }

  Future<void> _forceSignOut(String reason) async {
    await AuthService().signOut();
    await SessionService().clearSession();
    await PolicyCenter.instance.stop();
    await PayrollCenter.instance.stop();
    await WarningCenter.instance.stop();
    await CashCenter.instance.stop();
    await AlertCenter.instance.stop();
    await StaffDirectory.instance.stop();
    if (!mounted) return;
    showResult(context, reason, error: true);
    Navigator.of(context).pushAndRemoveUntil(
      MaterialPageRoute(builder: (_) => const LoginScreen()),
      (route) => false,
    );
  }

  void _listenToWriteFailures() {
    _writeFailureSub = WriteFailures.stream.listen((failure) {
      if (mounted) showResult(context, failure.message, error: true);
    });
  }

  // ------------------------------------------------------------ navigatsiya

  /// Pastki menyudagi bo'limlar. Omborxona bu yerda YO'Q — u "⋮"
  /// menyuda: kundalik ish bo'limi emas, kamdan-kam ochiladi.
  static const _tabSections = [
    WorkSection.yangi,
    WorkSection.yuvish,
    WorkSection.qadoqlash,
    WorkSection.yetgazma,
  ];

  /// Ko'rinadigan bo'limlar: boshqaruvchida hammasi, xodimda — faqat
  /// vakolatlilari (vakolatsiz bo'lim nomi ham ko'rinmaydi).
  List<String> get _tabs => [
        _isManager ? _kHome : _kMine,
        for (final s in _tabSections)
          if (_isManager || _user.access.has(s)) s.key,
      ];

  int _badgeFor(WorkSection s) => switch (s) {
        WorkSection.yangi => 0,
        WorkSection.yuvish => _sections.wash.length,
        WorkSection.qadoqlash => _sections.packaging.length,
        WorkSection.yetgazma => _sections.deliveryBadgeCount,
        WorkSection.ombor => _sections.warehouse.length,
      };

  Widget _screenFor(String key) {
    if (key == _kHome) {
      return ManagerHomeScreen(
        user: _user,
        sections: _sections,
        operational: _orders,
      );
    }
    if (key == _kMine) return MyWorkScreen(user: _user);
    return switch (WorkSection.fromKey(key)!) {
      WorkSection.yangi => TodayOrdersScreen(
          sections: _sections,
          user: _user,
          todaysOrders: _todaysOrders,
        ),
      WorkSection.yuvish => WashScreen(sections: _sections, user: _user),
      WorkSection.qadoqlash =>
        PackagingScreen(sections: _sections, user: _user),
      WorkSection.yetgazma => YetgazmaScreen(sections: _sections, user: _user),
      WorkSection.ombor => WarehouseScreen(sections: _sections, user: _user),
    };
  }

  NavDestination _destinationFor(String key) {
    if (key == _kHome) {
      return const NavDestination(
        icon: Icons.space_dashboard_outlined,
        selectedIcon: Icons.space_dashboard_rounded,
        label: 'Asosiy',
      );
    }
    if (key == _kMine) {
      return const NavDestination(
        icon: Icons.badge_outlined,
        selectedIcon: Icons.badge_rounded,
        label: 'Faoliyatim',
      );
    }
    final s = WorkSection.fromKey(key)!;
    return NavDestination(
      icon: s.icon,
      selectedIcon: s.selectedIcon,
      label: s.shortLabel,
      badge: _badgeFor(s),
    );
  }

  void _openAlert(CallAlert alert) {
    AlertCenter.instance.acknowledge(alert);
    Navigator.of(context).push(MaterialPageRoute(
      builder: (_) => OrderDetailScreen(orderId: alert.orderId, user: _user),
    ));
  }

  @override
  Widget build(BuildContext context) {
    if (_ordersError != null) {
      return Scaffold(
        body: StreamErrorView(error: _ordersError!, onRetry: _retryOrdersStream),
      );
    }
    if (!_loaded) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }

    final tabs = _tabs;
    // Birinchi ochilishda — birinchi bo'lim (Asosiy / Faoliyatim).
    // Vakolat olib qo'yilgan bo'lim tanlangan bo'lsa — ham.
    if (_current == null || !tabs.contains(_current)) _current = tabs.first;
    final index = tabs.indexOf(_current!);

    final stack = IndexedStack(
      index: index,
      children: [for (final tab in tabs) _screenFor(tab)],
    );

    return Scaffold(
      body: ValueListenableBuilder<List<CallAlert>>(
        valueListenable: AlertCenter.instance,
        builder: (context, _, __) {
          final unseen = AlertCenter.instance.unseen;
          final alert = unseen.isEmpty ? null : unseen.first;
          return Column(
            children: [
              const OfflineBanner(),
              SubscriptionBanner(isOwner: widget.session.isOwner),
              if (alert != null)
                _CallAlertBanner(
                  alert: alert,
                  more: unseen.length - 1,
                  onOpen: () => _openAlert(alert),
                  onDismiss: () => AlertCenter.instance.acknowledge(alert),
                ),
              // Xabar tepadagi tizim chizig'i ostini o'zi egallaydi —
              // ichki sahifa sarlavhasi ikkinchi marta bo'sh joy
              // qoldirmasin. Daraxt tuzilishi o'zgarmaydi (holat saqlanadi).
              Expanded(
                child: MediaQuery.removePadding(
                  context: context,
                  removeTop: alert != null,
                  child: stack,
                ),
              ),
            ],
          );
        },
      ),
      bottomNavigationBar: AppNavBar(
        currentIndex: index,
        onTap: (i) => setState(() => _current = tabs[i]),
        destinations: [for (final tab in tabs) _destinationFor(tab)],
      ),
    );
  }
}

/// "Mijoz qo'ng'iroq qildi" — ekran tepasidagi qizil xabar.
class _CallAlertBanner extends StatelessWidget {
  const _CallAlertBanner({
    required this.alert,
    required this.more,
    required this.onOpen,
    required this.onDismiss,
  });

  final CallAlert alert;
  final int more;
  final VoidCallback onOpen;
  final VoidCallback onDismiss;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    const tone = StageTone.danger;
    final top = MediaQuery.paddingOf(context).top;
    final who = alert.customerName.isEmpty ? 'Mijoz' : alert.customerName;
    return Material(
      color: tone.soft(context),
      child: InkWell(
        onTap: onOpen,
        child: Padding(
          padding: EdgeInsets.fromLTRB(14, 8 + top, 6, 8),
          child: Row(
            children: [
              Icon(Icons.phone_callback_rounded, color: tone.ink(context)),
              const SizedBox(width: 10),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '№${alert.orderId} · $who qo\'ng\'iroq qildi',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.titleSmall?.copyWith(
                        color: tone.ink(context),
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    Text(
                      [
                        if (alert.note.isNotEmpty) '"${alert.note}"',
                        UzDates.time(UzDates.fromMillis(alert.at)),
                        if (alert.byName.isNotEmpty) alert.byName,
                        if (more > 0) 'yana $more ta',
                      ].join(' · '),
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: theme.textTheme.bodySmall
                          ?.copyWith(color: tone.ink(context)),
                    ),
                  ],
                ),
              ),
              TextButton(
                onPressed: onDismiss,
                style: TextButton.styleFrom(foregroundColor: tone.ink(context)),
                child: const Text('Ko\'rdim'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
