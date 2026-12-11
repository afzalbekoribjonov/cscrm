// ignore_for_file: invalid_use_of_visible_for_testing_member
// Ekranlarni PNG qilib chizadi — ko'z bilan tekshirish uchun.
//
// Ishga tushirish (`app/` papkasidan):
//     flutter test tool/screenshots_test.dart
//
// Fayllar `build/screens/` ga tushadi (git'ga kirmaydi).
//
// NEGA KERAK: joylashuv xatolari — matn chetdan chiqib ketishi, element
// bir-birining ustiga tushishi, tor ekranda siqilib qolishi — sinov
// tekshiruvlarida KO'RINMAYDI. Ular faqat chizilgan rasmda ko'rinadi.
//
// Ma'lumot namunaviy (tool/sample_data.dart) — bazaga ulanilmaydi.

import 'package:cscrm/screens/admin/admin_home_screen.dart';
import 'package:cscrm/screens/admin/income_activity_screen.dart';
import 'package:cscrm/screens/payroll/employee_payroll_screen.dart';
import 'package:cscrm/screens/payroll/payroll_screen.dart';
import 'package:cscrm/screens/payroll/payroll_settings_screen.dart';
import 'package:cscrm/screens/warnings/warnings_screen.dart';
import 'package:cscrm/models/system_message.dart';
import 'package:cscrm/screens/notifications/guides_screen.dart';
import 'package:cscrm/screens/notifications/notifications_screen.dart';
import 'package:cscrm/screens/notifications/promo_sheet.dart';
import 'package:cscrm/services/message_center.dart';
import 'package:cscrm/services/warning_center.dart';
import 'package:cscrm/ui/range_picker.dart';
import 'package:cscrm/screens/admin/debtors_screen.dart';
import 'package:cscrm/screens/admin/employee_detail_screen.dart';
import 'package:cscrm/screens/admin/employees_list_screen.dart';
import 'package:cscrm/screens/admin/employee_access_screen.dart';
import 'package:cscrm/screens/admin/employee_form_screen.dart';
import 'package:cscrm/screens/auth/login_screen.dart';
import 'package:cscrm/screens/lock/app_lock_screen.dart';
import 'package:cscrm/screens/settings/change_account_pin_screen.dart';
import 'package:cscrm/screens/settings/set_app_pin_screen.dart';
import 'package:cscrm/services/auth_service.dart';
import 'package:cscrm/services/pin_status_center.dart';
import 'package:cscrm/screens/admin/expenses_screen.dart';
import 'package:cscrm/screens/admin/policies_screen.dart';
import 'package:cscrm/screens/admin/products_admin_screen.dart';
import 'package:cscrm/screens/admin/profile_screen.dart';
import 'package:cscrm/screens/settings/settings_screen.dart';
import 'package:cscrm/services/license_controller.dart';
import 'package:cscrm/services/license_service.dart';
import 'package:cscrm/services/policy_service.dart';
import 'package:cscrm/l10n/material_cyrillic.dart';
import 'package:cscrm/l10n/script.dart';
import 'package:cscrm/models/access_preset.dart';
import 'package:cscrm/models/app_user.dart';
import 'package:cscrm/models/employee.dart';
import 'package:cscrm/models/staff_access.dart';
import 'package:cscrm/models/work_section.dart';
import 'package:cscrm/models/expense.dart';
import 'package:cscrm/screens/activity/my_work_screen.dart';
import 'package:cscrm/screens/activity/my_work_list_screen.dart';
import 'package:cscrm/services/payroll_center.dart';
import 'package:cscrm/models/payroll.dart';
import 'package:cscrm/utils/my_work_stats.dart';
import 'package:cscrm/models/business_policies.dart';
import 'package:cscrm/screens/customers/customers_screen.dart';
import 'package:cscrm/screens/orders/widgets/prepayment_sheet.dart';
import 'package:cscrm/screens/cash/kassa_screen.dart';
import 'package:cscrm/screens/expenses/expense_form.dart';
import 'package:cscrm/screens/home/manager_home_screen.dart';
import 'package:cscrm/screens/new_order/product_picker_sheet.dart';
import 'package:cscrm/services/cash_center.dart';
import 'package:cscrm/services/staff_directory.dart';
import 'package:cscrm/ui/sheets.dart';
import 'package:cscrm/screens/dashboard/employee_day_screen.dart';
import 'package:cscrm/screens/delivery/yetgazma_screen.dart';
import 'package:cscrm/screens/new_order/new_order_screen.dart';
import 'package:cscrm/screens/new_order/today_orders_screen.dart';
import 'package:cscrm/screens/orders/order_detail_screen.dart';
import 'package:cscrm/screens/packaging/packaging_screen.dart';
import 'package:cscrm/screens/search/order_search_screen.dart';
import 'package:cscrm/screens/wash/wash_screen.dart';
import 'package:cscrm/screens/warehouse/warehouse_screen.dart';
import 'package:cscrm/theme/app_theme.dart';
import 'package:cscrm/ui/app_nav_bar.dart';
import 'package:cscrm/ui/uz_date_picker.dart';
import 'package:cscrm/utils/order_sections.dart';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'render.dart';
import 'sample_data.dart';

const _phone = Size(390, 844);
const _narrow = Size(320, 640);
const _tall = Size(390, 1500);
const _taller = Size(390, 2300);

Widget _app(Widget home, {bool dark = false}) => MaterialApp(
      theme: AppTheme.light(),
      darkTheme: AppTheme.dark(),
      themeMode: dark ? ThemeMode.dark : ThemeMode.light,
      debugShowCheckedModeBanner: false,
      locale: const Locale('uz'),
      supportedLocales: const [Locale('uz')],
      localizationsDelegates: [
        if (ScriptController.instance.isCyrillic)
          const UzCyrillicMaterialDelegate()
        else
          GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      home: home,
    );

final _manager = AppUser(
  id: 'owner',
  name: 'Afzalbek',
  access: const StaffAccess.admin(),
  businessName: 'Nihol gilam yuvish',
);

final _washer = AppUser(
  id: 'e2',
  name: 'Jasur Toshmatov',
  access: StaffAccess.fromKeys(
    const ['yuvish', 'qadoqlash'],
    permissionKeys: const ['measure', 'rewash', 'comment', 'view_phone'],
  ),
);

final _courier = AppUser(
  id: 'e3',
  name: 'Sardor Aliyev',
  access: StaffAccess.fromKeys(
    const ['yetgazma', 'ombor', 'yangi'],
    permissionKeys: const ['view_phone', 'comment', 'hand_expense'],
  ),
);

/// Kassir: "Kassa" vakolati bilan (2026-12-10).
final _cashier = AppUser(
  id: 'e4',
  name: 'Dilnoza Karimova',
  access: StaffAccess.fromKeys(
    const ['yangi'],
    permissionKeys: const ['kassa', 'view_phone'],
  ),
);

/// Telefon sozlamasidagi kattalashtirilgan shrift (115%).
class _BigText extends StatelessWidget {
  const _BigText(this.child);
  final Widget child;

  @override
  Widget build(BuildContext context) => MediaQuery(
        data: MediaQuery.of(context)
            .copyWith(textScaler: const TextScaler.linear(1.15)),
        child: child,
      );
}

/// Ochilishi bilan davr kalendarini ko'rsatadigan yordamchi sahifa.
class _RangeHarness extends StatefulWidget {
  const _RangeHarness();

  @override
  State<_RangeHarness> createState() => _RangeHarnessState();
}

class _RangeHarnessState extends State<_RangeHarness> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      final now = DateTime.now();
      showRangePicker(
        context,
        initial: DateRange(now.subtract(const Duration(days: 8)),
            now.subtract(const Duration(days: 2))),
      );
    });
  }

  @override
  Widget build(BuildContext context) => const Scaffold();
}

/// Ochilishi bilan kalendarni ko'rsatadigan yordamchi sahifa.
class _PickerHarness extends StatefulWidget {
  const _PickerHarness();

  @override
  State<_PickerHarness> createState() => _PickerHarnessState();
}

class _PickerHarnessState extends State<_PickerHarness> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      showUzDatePicker(
        context,
        title: 'Topshirish sanasi',
        initial: DateTime.now().add(const Duration(days: 3)),
        first: DateTime.now(),
      );
    });
  }

  @override
  Widget build(BuildContext context) => const Scaffold();
}

/// Ochilishi bilan pastki oynani (chiqim, xizmat tanlash) ko'rsatadigan
/// yordamchi sahifa.
class _SheetHarness extends StatefulWidget {
  const _SheetHarness(this.open);
  final void Function(BuildContext context) open;

  @override
  State<_SheetHarness> createState() => _SheetHarnessState();
}

class _SheetHarnessState extends State<_SheetHarness> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => widget.open(context));
  }

  @override
  Widget build(BuildContext context) => const Scaffold();
}

void main() {
  testWidgets('ekranlar chiziladi', (tester) async {
    SharedPreferences.setMockInitialValues({
      'session_role': 'owner',
      'session_tenant_id': 't1',
      'session_tenant_name': 'Nihol gilam yuvish',
      'session_user_id': 'u1',
      'session_display_name': 'Afzalbek',
    });
    await initializeDateFormatting('uz');
    await loadRenderFont();

    final sections = OrderSections.from(sampleOrders, now: sampleNow);
    final sources = SampleDashboardSources();
    final home = SampleHomeSources();
    final myWork = SampleMyWorkSources();
    StaffDirectory.instance.debugSet(sampleEmployees, ownerUid: 'owner');
    // Kassa qoidalari joylangan holat — yangi imkoniyatlar ko'rinadi.
    CashCenter.instance.debugSet(
        isReady: true, owner: true, cash: sampleCashBalance);
    Widget managerHome() => ManagerHomeScreen(
          user: _manager,
          sections: sections,
          operational: sampleOrders,
          sources: home,
          now: sampleNow,
        );
    final today = sampleOrders
        .where((o) => o.createdAt >= DateTime(sampleNow.year, sampleNow.month, sampleNow.day).millisecondsSinceEpoch)
        .toList();

    Future<void> shot(String name, Widget screen,
        {Size size = _phone, bool dark = false}) async {
      await renderToPng(
        tester,
        child: _app(screen, dark: dark),
        path: 'build/screens/$name.png',
        size: size,
      );
    }

    for (final cyr in [false, true]) {
      ScriptController.instance.value =
          cyr ? UzScript.cyrillic : UzScript.latin;
      final p = cyr ? 'kirill-' : '';

      await shot('${p}asosiy', managerHome(), size: _taller);

      await shot('${p}yuvish', WashScreen(sections: sections, user: _washer));
      await shot('${p}buyurtma-yuvish', OrderDetailScreen(
        orderId: 1282,
        user: _washer,
        section: WorkSection.yuvish,
        orderStream: Stream.value(sampleOrders[1]),
      ), size: _tall);
      await shot('${p}yetgazma', YetgazmaScreen(sections: sections, user: _courier));
    }
    ScriptController.instance.value = UzScript.latin;

    // Kunduzgi/tungi va tor ekran.
    await shot('asosiy-tun', managerHome(), size: _tall, dark: true);
    await shot('asosiy-tor', managerHome(), size: const Size(320, 2300));

    await shot('qadoqlash', PackagingScreen(sections: sections, user: _washer));
    await shot('qadoqlash-tun',
        PackagingScreen(sections: sections, user: _washer), dark: true);
    await shot('omborxona', WarehouseScreen(sections: sections, user: _courier));
    await shot('yangi', TodayOrdersScreen(
      sections: sections,
      user: _courier,
      todaysOrders: today,
    ));
    await shot('vakolat-yoq',
        YetgazmaScreen(sections: sections, user: _washer));
    await shot('yuvish-tor', WashScreen(sections: sections, user: _washer),
        size: _narrow);

    await shot('buyurtma-olib-kelish', OrderDetailScreen(
      orderId: 1281,
      user: _courier,
      section: WorkSection.yetgazma,
      orderStream: Stream.value(sampleOrders[0]),
    ), size: _tall);
    await shot('buyurtma-omborxona', OrderDetailScreen(
      orderId: 1286,
      user: _courier,
      section: WorkSection.ombor,
      orderStream: Stream.value(sampleOrders[5]),
    ), size: _tall);
    await shot('buyurtma-deyarli-tayyor', OrderDetailScreen(
      orderId: 1283,
      user: _courier,
      section: WorkSection.yetgazma,
      orderStream: Stream.value(sampleOrders[2]),
    ), size: _tall);
    await shot('buyurtma-qadoqlash', OrderDetailScreen(
      orderId: 1284,
      user: _washer,
      section: WorkSection.qadoqlash,
      orderStream: Stream.value(sampleOrders[3]),
    ), size: _tall);
    await shot('buyurtma-boshqaruvchi', OrderDetailScreen(
      orderId: 1283,
      user: _manager,
      orderStream: Stream.value(sampleOrders[2]),
    ), size: _tall);
    await shot('buyurtma-tun', OrderDetailScreen(
      orderId: 1282,
      user: _washer,
      section: WorkSection.yuvish,
      orderStream: Stream.value(sampleOrders[1]),
    ), size: _tall, dark: true);

    await shot('qidiruv', OrderSearchScreen(sections: sections, user: _manager));
    await shot('yangi-buyurtma', NewOrderScreen(user: _courier, sections: sections));
    await shot('xodim-kuni', EmployeeDayScreen(
      employees: sampleEmployees,
      user: _manager,
      initialEmployeeId: 'e2',
      sources: sources,
    ));
    await shot('kalendar', const _PickerHarness());

    // Katta shrift (telefon sozlamasida 115%) va tor ekran — so'zlar
    // bo'linib ketmasligini tekshirish uchun.
    ScriptController.instance.value = UzScript.cyrillic;
    await shot('kirill-asosiy-katta-shrift', _BigText(managerHome()),
        size: const Size(360, 2300));
    await shot('kirill-yuvish-katta-shrift',
        _BigText(WashScreen(sections: sections, user: _washer)),
        size: const Size(360, 780));
    ScriptController.instance.value = UzScript.latin;

    // --- Boshqaruv bo'limlari ---
    LicenseController.instance.value =
        LicenseResolution(status: sampleLicense(), fromCache: false);
    PolicyCenter.instance.serverReady.value = true;
    await shot('boshqaruv', AdminHomeScreen(user: _manager), size: _tall);
    await shot('qonuniyatlar', const PoliciesScreen(), size: const Size(390, 1900));
    await shot('sozlamalar', const SettingsScreen(), size: _tall);
    await shot('profil', ProfileScreen(
      businessName: 'Nihol gilam yuvish',
      service: SampleLicenseService(),
      now: () => sampleNow,
    ), size: _tall);
    await shot('chiqimlar', ExpensesScreen(
      currentUserId: 'owner',
      currentUserName: 'Boshqaruvchi',
      expensesOf: (_, __) => Stream.value(sampleExpensesMonths),
      categoriesOf: () => Stream.value(ExpenseCategory.defaults),
    ), size: _tall);
    await shot('qarzdorlar', DebtorsScreen(
      currentUserId: 'owner',
      currentUserName: 'Boshqaruvchi',
      access: const StaffAccess.admin(),
      debtors: Stream.value(sampleDebtors),
    ));
    await shot('xizmatlar', ProductsAdminScreen(products: Stream.value(sampleProducts)));
    await shot('xodimlar', EmployeesListScreen(employees: Stream.value(sampleEmployees)));
    // "Eski PIN" — 8 raqamli talabdan oldin qo'yilgan PIN.
    PinStatusCenter.instance.debugSet({sampleEmployees[1].id});
    await shot('xodimlar-eski-pin',
        EmployeesListScreen(employees: Stream.value(sampleEmployees)));
    await shot('xodim-tahrir-eski-pin',
        EmployeeFormScreen(employee: sampleEmployees[1]));
    PinStatusCenter.instance.clear();
    await shot('xodim-yangi', const EmployeeFormScreen(),
        size: const Size(390, 3400));
    await shot('xodim-yangi-tor', const _BigText(EmployeeFormScreen()),
        size: const Size(320, 4200));
    // Haqiqiy tor telefon oynasi (pastki tugma bilan).
    await shot('xodim-yangi-tor-ekran', const _BigText(EmployeeFormScreen()),
        size: _narrow);
    await shot('xodim-yangi-keng', const EmployeeFormScreen(),
        size: const Size(1280, 2200));
    // Vakolatlarni o'zgartirish — "Dastavchik" andozasi bilan.
    final courierStaff = Employee(
      id: 'e3',
      firstName: 'Sardor',
      phone: '998900000003',
      active: true,
      createdAt: 0,
      createdBy: 'owner',
      sections: AccessPreset.courier.sections,
      permissions: AccessPreset.courier.permissions,
    );
    await shot('vakolatlar', EmployeeAccessScreen(employee: courierStaff),
        size: const Size(390, 2900));
    await shot('vakolatlar-tun', EmployeeAccessScreen(employee: courierStaff),
        size: const Size(390, 2900), dark: true);
    await shot('vakolatlar-keng', EmployeeAccessScreen(employee: courierStaff),
        size: const Size(1280, 1500));
    ScriptController.instance.value = UzScript.cyrillic;
    await shot('kirill-vakolatlar-tor',
        _BigText(EmployeeAccessScreen(employee: courierStaff)),
        size: const Size(320, 3800));
    ScriptController.instance.value = UzScript.latin;

    // Kirish va PIN ekranlari — telefonning raqamli klaviaturasi bilan.
    await shot('kirish-xodim', const LoginScreen(service: _NoSignIn()));
    await shot('kirish-xodim-tun', const LoginScreen(service: _NoSignIn()),
        dark: true);
    await shot('kirish-xodim-tor', const LoginScreen(service: _NoSignIn()),
        size: _narrow);
    await shot('kirish-veb', const LoginScreen(service: _NoSignIn()),
        size: const Size(1280, 800));
    await shot('kirish-iphone-veb',
        const LoginScreen(service: _NoSignIn(), forceInstallHint: true),
        size: const Size(390, 1000));
    final prefs = await SharedPreferences.getInstance();
    await prefs.setInt('login_last_role', 1);
    await shot('kirish-ega', const LoginScreen(service: _NoSignIn()));
    await prefs.remove('login_last_role');
    await shot('pin-almashtirish', const ChangeAccountPinScreen());
    await shot('qulf', AppLockScreen(onUnlocked: () {}));
    await shot('qulf-pin', const SetAppPinScreen());
    await shot('xodim', EmployeeDetailScreen(
      employee: sampleEmployees[1],
      sources: sources,
      employeeStream: Stream.value(sampleEmployees[1]),
    ), size: const Size(390, 2100));
    ScriptController.instance.value = UzScript.cyrillic;
    await shot('kirill-sozlamalar', const SettingsScreen(), size: _tall);
    await shot('kirill-qarzdorlar', DebtorsScreen(
      currentUserId: 'owner',
      currentUserName: 'Boshqaruvchi',
      access: const StaffAccess.admin(),
      debtors: Stream.value(sampleDebtors),
    ));
    ScriptController.instance.value = UzScript.latin;
    LicenseController.instance.value = null;


    // --- Maosh, hisobot, ogohlantirish (2026-11-20) ---
    final payroll = SamplePayrollSources();
    await shot('maosh', PayrollScreen(user: _manager, sources: payroll),
        size: _tall);
    await shot('maosh-tor', _BigText(PayrollScreen(user: _manager, sources: payroll)),
        size: const Size(320, 1500));
    await shot('maosh-xodim', EmployeePayrollScreen(
      employee: sampleEmployees[0],
      user: _manager,
      initialMonth: DateTime(sampleNow.year, sampleNow.month),
      sources: payroll,
    ), size: const Size(390, 1700));
    await shot('maosh-sozlamasi', PayrollSettingsScreen(sources: payroll),
        size: const Size(390, 1800));
    await shot('hisobot', IncomeActivityScreen(
      currentUserId: 'owner',
      currentUserName: 'Boshqaruvchi',
      access: const StaffAccess.admin(),
      sources: SampleReportSources(),
    ), size: const Size(390, 1900));
    await shot('hisobot-tor', _BigText(IncomeActivityScreen(
      currentUserId: 'owner',
      currentUserName: 'Boshqaruvchi',
      access: const StaffAccess.admin(),
      sources: SampleReportSources(),
    )), size: const Size(320, 1400));
    await shot('kalendar-davr', const _RangeHarness(), size: const Size(390, 900));

    // --- Kassa, Faoliyatim, chiqim va xizmat tanlash (2026-12-09) ---
    await shot('kassa', KassaScreen(
      user: _manager,
      moves: (_) => Stream.value(sampleCashMoves),
      now: sampleNow,
    ), size: _tall);
    await shot('kassa-tor', _BigText(KassaScreen(
      user: _manager,
      moves: (_) => Stream.value(sampleCashMoves),
      now: sampleNow,
    )), size: const Size(320, 1400));
    await shot('chiqim-egasi', _SheetHarness((c) => showExpenseForm(
          c,
          userId: 'owner',
          userName: 'Boshqaruvchi',
          categories: Stream.value(ExpenseCategory.defaults),
        )), size: const Size(390, 900));
    await shot('xizmat-tanlash', _SheetHarness((c) => showAppSheet<void>(
          c,
          (_) => ProductPickerSheet(products: Stream.value(sampleProducts)),
        )), size: const Size(390, 900));
    await shot('xizmat-tanlash-tor', _SheetHarness((c) => showAppSheet<void>(
          c,
          (_) => _BigText(
              ProductPickerSheet(products: Stream.value(sampleProducts))),
        )), size: const Size(320, 700));

    // Xodim ko'rinishi: kassaga yozolmaydi, qo'lidagi puldan sarflaydi.
    CashCenter.instance.debugSet(owner: false, hand: sampleCashBalance.hands['e3']);
    // Foizlar — eski (kvitansiyasiz) yozuvning taxmini shundan.
    PayrollCenter.instance.debugSet(samplePayrollRates, isReady: false);
    await shot('faoliyatim-dastavchik', MyWorkScreen(
      user: _courier,
      sources: myWork,
      now: sampleNow,
    ), size: _tall);
    // Ko'rsatkich bosilganda ochiladigan ro'yxatlar (2026-12-10).
    WorkLists listsOf(String me, DateRange range) => buildWorkLists(
          sampleMyWorkOrders,
          me: me,
          from: range.from,
          to: range.to,
          rates: samplePayrollRates,
        );
    final todayRange = DateRange.today(now: sampleNow);
    final weekRange = DateRange(sampleNow.subtract(const Duration(days: 6)), sampleNow);
    for (final (name, kind, user, range) in <(String, WorkListKind, AppUser, DateRange)>[
      ('faoliyatim-olib-keldim', WorkListKind.pickedUp, _courier, todayRange),
      ('faoliyatim-yetgazdim', WorkListKind.delivered, _courier, todayRange),
      ('faoliyatim-qabul-qildim', WorkListKind.created, _courier, todayRange),
      ('faoliyatim-yuvdim', WorkListKind.washed, _washer, todayRange),
      ('faoliyatim-qayta-yuvish', WorkListKind.rewash, _washer, todayRange),
      ('faoliyatim-yetgazdim-hafta', WorkListKind.delivered, _courier, weekRange),
    ]) {
      await shot(name, MyWorkListScreen(
        kind: kind,
        lists: ValueNotifier(listsOf(user.id, range)),
        range: range,
        user: user,
        showShares: true,
        now: sampleNow,
      ), size: _tall);
    }
    await shot('faoliyatim-olib-keldim-tor', _BigText(MyWorkListScreen(
      kind: WorkListKind.pickedUp,
      lists: ValueNotifier(listsOf('e3', todayRange)),
      range: todayRange,
      user: _courier,
      showShares: true,
      now: sampleNow,
    )), size: const Size(320, 1100));
    await shot('faoliyatim-bosh', MyWorkListScreen(
      kind: WorkListKind.dispatched,
      lists: ValueNotifier(listsOf('e3', todayRange)),
      range: todayRange,
      user: _courier,
      showShares: true,
      now: sampleNow,
    ), size: const Size(390, 700));
    await shot('faoliyatim-yuvuvchi', MyWorkScreen(
      user: _washer,
      sources: myWork,
      now: sampleNow,
    ), size: _tall);
    await shot('faoliyatim-tor', _BigText(MyWorkScreen(
      user: _courier,
      sources: myWork,
      now: sampleNow,
    )), size: const Size(320, 1500));
    await shot('chiqim-dastavchik', _SheetHarness((c) => showExpenseForm(
          c,
          userId: 'e3',
          userName: 'Sardor Aliyev',
          categories: Stream.value(ExpenseCategory.defaults),
        )), size: const Size(390, 900));
    CashCenter.instance.debugSet(owner: true);
    WarningCenter.instance.value = [
      WorkWarning(
        id: 'w1',
        at: sampleNow.subtract(const Duration(minutes: 40)).millisecondsSinceEpoch,
        orderId: 1284,
        productName: 'Gilam',
        reason: "Chetlarida dog' qolgan",
        byName: 'Malika Yusupova',
        deduction: 9000,
        fine: 20000,
      ),
      WorkWarning(
        id: 'w0',
        at: sampleNow.subtract(const Duration(days: 3)).millisecondsSinceEpoch,
        orderId: 1201,
        productName: 'Palos',
        reason: 'Hidi ketmagan',
        byName: 'Boshqaruvchi',
        seenAt: 1,
      ),
    ];
    await shot('ogohlantirishlar', const WarningsScreen());
    await shot('yuvish-ogohlantirish', WashScreen(sections: sections, user: _washer));
    WarningCenter.instance.value = const [];

    // --- Ishxonam qoidalari va vakolatlar (2026-12-10) ---
    PolicyCenter.instance.value = BusinessPolicies.defaults.copyWith(
      prepaymentEnabled: true,
      handLimitEnabled: true,
      handLimit: 1000000,
      rewashFineEnabled: true,
    );
    await shot('qonuniyatlar-yangi', const PoliciesScreen(),
        size: const Size(390, 2900));
    await shot('mijozlar', CustomersScreen(
      user: _manager,
      source: SampleCustomerSource(),
      now: sampleNow,
    ), size: _tall);
    await shot('mijozlar-tor', _BigText(CustomersScreen(
      user: _manager,
      source: SampleCustomerSource(),
      now: sampleNow,
    )), size: const Size(320, 1200));
    await shot('asosiy-chegara', managerHome(), size: _taller);
    await shot('buyurtma-oldindan', OrderDetailScreen(
      orderId: 1281,
      user: _courier,
      section: WorkSection.yetgazma,
      orderStream: Stream.value(samplePrepaidPickup),
    ), size: _tall);
    await shot('qabul-oldindan', _SheetHarness((c) => showPickupPrepaymentSheet(
          c,
          order: sampleOrders[0],
        )), size: const Size(390, 900));
    await shot('yangi-buyurtma-oldindan',
        NewOrderScreen(user: _manager, sections: sections),
        size: const Size(390, 2000));
    CashCenter.instance.debugSet(owner: false, cashier: true);
    await shot('kassa-kassir', KassaScreen(
      user: _cashier,
      moves: (_) => Stream.value(sampleCashMoves),
      now: sampleNow,
    ), size: _tall);
    CashCenter.instance.debugSet(
        cashier: false, hand: sampleCashBalance.hands['e3']);
    await shot('faoliyatim-chegara', MyWorkScreen(
      user: _courier,
      sources: myWork,
      now: sampleNow,
    ), size: _tall);
    PolicyCenter.instance.value =
        PolicyCenter.instance.value.copyWith(showPiecePay: false);
    await shot('faoliyatim-ishbayisiz', MyWorkScreen(
      user: _washer,
      sources: myWork,
      now: sampleNow,
    ), size: _tall);
    await shot('chiqim-vakolatsiz', _SheetHarness((c) => showExpenseForm(
          c,
          userId: 'e2',
          userName: 'Jasur Toshmatov',
          categories: Stream.value(ExpenseCategory.defaults),
          handAllowed: false,
        )), size: const Size(390, 900));

    // Qo'ng'iroq (2026-12-10): yangi versiya, qo'llanma videolari,
    // reklama banneri, tugmali xabarlar.
    final ms = sampleNow.millisecondsSinceEpoch;
    const bot = 'https://t.me/cscrm_bot';
    final promo = SystemMessage(
      id: 'm2',
      title: 'Yangi qoʻllanma: buyurtma qabul qilish',
      body: 'Ilovadan foydalanish boʻyicha qisqa video — 3 daqiqada '
          'yangi buyurtmani toʻgʻri qabul qilishni oʻrganing.',
      kind: 'yangilik',
      createdAt: ms - 3600000,
      style: 'promo',
      action: const MessageAction(
          type: 'video', label: 'Videoni koʻrish', url: '$bot?start=v_v1'),
    );
    void seedMessages() => MessageCenter.instance.debugSet(
          messages: [
            promo,
            SystemMessage(
              id: 'm1',
              title: 'Texnik ishlar',
              body: 'Yakshanba 02:00–03:00 da ilova qisqa vaqt '
                  'ishlamasligi mumkin.',
              kind: 'eslatma',
              createdAt: ms - 2 * 86400000,
              action: const MessageAction(
                  type: 'link', label: 'Batafsil', url: 'https://cscrm.uz'),
            ),
            SystemMessage(
              id: 'm0',
              title: 'Yangi imkoniyat: qarzdorlar hisoboti',
              body: 'Endi qarzdor mijozlar roʻyxatini bir bosishda koʻrasiz.',
              kind: 'yangilik',
              createdAt: ms - 6 * 86400000,
            ),
          ],
          guides: [
            GuideVideo(
                id: 'v1',
                title: 'Buyurtma qabul qilish',
                url: '$bot?start=v_v1',
                publishedAt: ms - 3600000,
                duration: 154),
            GuideVideo(
                id: 'v2',
                title: 'Yuvish bosqichini yakunlash va qadoqlashga oʻtkazish',
                url: '$bot?start=v_v2',
                publishedAt: ms - 3 * 86400000,
                duration: 97),
            GuideVideo(
                id: 'v3',
                title: 'Kassa',
                url: '$bot?start=v_v3',
                publishedAt: ms - 9 * 86400000,
                duration: 3725),
          ],
          release: AppRelease(
            id: 'r2',
            version: '1.1.0',
            build: 261210143,
            notes: 'Qoʻllanma videolari, yangi versiya haqida xabar va '
                'tezroq ishlash.',
            url: '$bot?start=apk',
            publishedAt: ms - 1800000,
          ),
          seen: {'m0', 'g:v3'},
        );
    seedMessages();
    await shot('xabarlar', const NotificationsScreen(), size: _tall);
    seedMessages();
    await shot('xabarlar-tun', const NotificationsScreen(),
        size: _tall, dark: true);
    seedMessages();
    await shot('xabarlar-tor', const NotificationsScreen(),
        size: const Size(320, 1500));
    seedMessages();
    ScriptController.instance.value = UzScript.cyrillic;
    await shot('kirill-xabarlar', const NotificationsScreen(), size: _tall);
    ScriptController.instance.value = UzScript.latin;
    seedMessages();
    await shot('qollanma', const GuidesScreen(fresh: {'g:v1', 'g:v2'}));
    await shot('reklama-oyna', _SheetHarness((c) => showAppSheet<void>(
          c,
          (_) => PromoSheet(message: promo),
        )));
    MessageCenter.instance.debugSet();

    PolicyCenter.instance.value = BusinessPolicies.defaults;
    CashCenter.instance.debugSet(owner: true);
    PayrollCenter.instance.debugSet(PayrollRates.empty, isReady: false);

    for (final width in [320.0, 390.0]) {
      await shot('menyu-${width.toInt()}', Scaffold(
        body: const SizedBox.shrink(),
        bottomNavigationBar: AppNavBar(
          currentIndex: 2,
          onTap: (_) {},
          destinations: [
            const NavDestination(
              icon: Icons.space_dashboard_outlined,
              selectedIcon: Icons.space_dashboard_rounded,
              label: 'Asosiy',
            ),
            for (final s in WorkSection.values.where((s) => s != WorkSection.ombor))
              NavDestination(
                icon: s.icon,
                selectedIcon: s.selectedIcon,
                label: s.shortLabel,
                badge: s == WorkSection.yuvish ? 4 : 0,
                locked: s == WorkSection.yetgazma,
              ),
          ],
        ),
      ), size: Size(width, 160));
    }
  });
}


/// Rasmlar uchun: kirish tugmasi bosilmaydi.
class _NoSignIn implements SignInBackend {
  const _NoSignIn();

  @override
  Future<SignInResult> employeeSignIn({
    required String phone,
    required String pin,
    String? tenantId,
  }) =>
      throw UnimplementedError();

  @override
  Future<SignInResult> ownerSignIn({
    required String login,
    required String password,
  }) =>
      throw UnimplementedError();
}
