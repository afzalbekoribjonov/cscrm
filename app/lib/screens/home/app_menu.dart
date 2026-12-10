import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/app_user.dart';
import '../../models/staff_access.dart';
import '../../models/staff_permission.dart';
import '../../models/work_section.dart';
import '../../services/live_sections.dart';
import '../../services/policy_service.dart';
import '../../theme/app_colors.dart';
import '../../ui/action_menu.dart';
import '../../ui/surfaces.dart';
import '../../utils/order_sections.dart';
import '../admin/admin_home_screen.dart';
import '../admin/debtors_screen.dart';
import '../admin/expenses_screen.dart';
import '../admin/income_activity_screen.dart';
import '../cash/kassa_screen.dart';
import '../customers/customers_screen.dart';
import '../settings/settings_screen.dart';
import '../warehouse/warehouse_screen.dart';

/// "⋮" menyusi — foydalanuvchiga ochiq barcha qo'shimcha imkoniyatlar
/// bitta joyda, nomi va izohi bilan.
///
/// Ilgari ular app bar'da qator ikonkalar bo'lib turardi (hisobot,
/// chiqim, qarzdorlar, faoliyat, boshqaruv, sozlamalar) — xodim qaysi
/// belgi nima ekanini eslab qolishi kerak edi. Vakolat yo'q imkoniyat
/// menyuda umuman ko'rinmaydi.
Future<void> openAppMenu(BuildContext context, AppUser user) {
  void push(WidgetBuilder builder) =>
      Navigator.of(context).push(MaterialPageRoute(builder: builder));

  final access = user.access;
  final warehouseOn = PolicyCenter.instance.value.warehouseEnabled;
  final inWarehouse = LiveSections.instance.value.warehouse.length;
  final work = <MenuAction>[
    if (user.isManager)
      MenuAction(
        icon: Icons.dashboard_customize_outlined,
        label: 'Boshqaruv paneli',
        subtitle: 'Xodimlar, xizmatlar, qoidalar va profil',
        onTap: () => push((_) => AdminHomeScreen(user: user)),
      ),
    if (warehouseOn && access.has(WorkSection.ombor))
      MenuAction(
        icon: Icons.warehouse_outlined,
        label: 'Omborxona',
        subtitle: inWarehouse == 0
            ? 'Uzoq olib ketilmagan buyurtmalar'
            : '$inWarehouse ta buyurtma omborda',
        tone: StageTone.warehouse,
        badge: inWarehouse,
        onTap: () => openWarehouse(context, user),
      ),
    if (access.can(StaffPermission.customers))
      MenuAction(
        icon: Icons.groups_2_outlined,
        label: 'Mijozlar',
        subtitle: 'Buyurtmalar soni, summasi, qarzi',
        tone: StageTone.info,
        onTap: () => push((_) => CustomersScreen(user: user)),
      ),
  ];

  final finance = <MenuAction>[
    if (access.can(StaffPermission.kassa))
      MenuAction(
        icon: Icons.point_of_sale_rounded,
        label: 'Kassa',
        subtitle: 'Qoldiq va xodimlardan pulni qabul qilish',
        tone: StageTone.success,
        onTap: () => push((_) => KassaScreen(user: user)),
      ),
    if (access.can(StaffPermission.reports))
      MenuAction(
        icon: Icons.insights_rounded,
        label: 'Hisobotlar',
        subtitle: 'Tushum, buyurtmalar va xodimlar faolligi',
        tone: StageTone.info,
        onTap: () => push((_) => IncomeActivityScreen(
              currentUserId: user.id,
              currentUserName: user.name,
              access: access,
            )),
      ),
    if (access.can(StaffPermission.expenses))
      MenuAction(
        icon: Icons.receipt_long_outlined,
        label: 'Chiqimlar',
        subtitle: 'Oylar bo\'yicha sarflar',
        tone: StageTone.danger,
        onTap: () => push((_) => ExpensesScreen(
              currentUserId: user.id,
              currentUserName: user.name,
              handAllowed: access.can(StaffPermission.handExpense),
            )),
      ),
    if (access.can(StaffPermission.debtors))
      MenuAction(
        icon: Icons.request_quote_outlined,
        label: 'Qarzdorlar',
        subtitle: 'Oylar bo\'yicha to\'lanmagan summalar',
        tone: StageTone.warning,
        onTap: () => push((_) => DebtorsScreen(
              currentUserId: user.id,
              currentUserName: user.name,
              access: access,
            )),
      ),
  ];

  return showActionMenu(
    context,
    title: 'Imkoniyatlar',
    fullPage: true,
    header: _AccountHeader(user: user),
    groups: [
      MenuGroup(actions: work),
      MenuGroup(title: 'Moliya', actions: finance),
      MenuGroup(
        title: 'Ilova',
        actions: [
          MenuAction(
            icon: Icons.settings_outlined,
            label: 'Sozlamalar',
            subtitle: 'Yozuv, mavzu, PIN qulf va hisob',
            tone: StageTone.neutral,
            onTap: () => push((_) => const SettingsScreen()),
          ),
        ],
      ),
    ],
  );
}

/// App bar'ning o'ng chetidagi tugma.
///
///  * BOSHQARUVCHIDA — boshqaruv belgisi: Boshqaruv panelini BIR bosishda,
///    to'liq sahifada ochadi (foydalanuvchi so'rovi, 2026-11-20).
///  * XODIMDA — "⋮": unga ochiq qo'shimcha imkoniyatlar menyusi.
class AppMenuAction extends StatelessWidget {
  const AppMenuAction({super.key, required this.user, this.color});

  final AppUser user;

  /// Bosh sahifaning rangli sarlavhasida — oq.
  final Color? color;

  @override
  Widget build(BuildContext context) {
    if (!user.isManager) {
      return MoreButton(onPressed: () => openAppMenu(context, user));
    }
    return IconButton(
      tooltip: t('Boshqaruv paneli'),
      color: color,
      onPressed: () => Navigator.of(context).push(MaterialPageRoute(
        builder: (_) => AdminHomeScreen(user: user),
      )),
      icon: const Icon(Icons.admin_panel_settings_outlined),
    );
  }
}

class _AccountHeader extends StatelessWidget {
  const _AccountHeader({required this.user});

  final AppUser user;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 8),
      child: Row(
        children: [
          UserAvatar(initials: user.initials, size: 48),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  user.name.isEmpty ? user.roleLabel : user.name,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.titleMedium,
                ),
                const SizedBox(height: 2),
                Text(
                  user.businessName.isEmpty
                      ? user.roleLabel
                      : '${user.roleLabel} · ${user.businessName}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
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

/// Bosh harflardan iborat dumaloq avatar.
class UserAvatar extends StatelessWidget {
  const UserAvatar({super.key, required this.initials, this.size = 40});

  final String initials;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: const BoxDecoration(
        shape: BoxShape.circle,
        gradient: LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [AppColors.primaryDark, AppColors.brand],
        ),
      ),
      alignment: Alignment.center,
      child: Text(
        initials,
        style: TextStyle(
          color: Colors.white,
          fontWeight: FontWeight.w700,
          fontSize: size * 0.36,
          letterSpacing: 0.5,
        ),
      ),
    );
  }
}

/// Omborxona sahifasi — "⋮" menyudan ochiladi. Ma'lumot jonli: qobiq
/// buyurtmalarni yangilashi bilan sahifa ham yangilanadi.
void openWarehouse(BuildContext context, AppUser user) {
  Navigator.of(context).push(MaterialPageRoute(
    builder: (_) => ValueListenableBuilder<OrderSections>(
      valueListenable: LiveSections.instance,
      builder: (_, sections, __) =>
          WarehouseScreen(sections: sections, user: user),
    ),
  ));
}

/// Vakolatni tekshirib, bo'lim sahifasi yoki "vakolat yo'q" ko'rinishini
/// qaytaradi.
Widget guardSection(StaffAccess access, WorkSection section, Widget child) =>
    access.has(section) ? child : const NoAccessView();
