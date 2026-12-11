import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'staff_permission.dart';
import 'work_section.dart';

/// Lavozim bo'yicha tayyor vakolatlar to'plami — "Tez tanlash".
///
/// Bu faqat BOSHLANG'ICH tanlov: andoza bosilgach egasi istalgan
/// vakolatni qo'shadi yoki olib tashlaydi. Bazaga andoza nomi emas,
/// tanlangan bo'lim va vakolatlarning o'zi yoziladi — keyin andoza
/// o'zgarsa ham, mavjud xodimlarning vakolati o'zgarmaydi.
@immutable
class AccessPreset {
  const AccessPreset({
    required this.key,
    required this.label,
    required this.hint,
    required this.icon,
    required this.sections,
    required this.permissions,
  });

  final String key;
  final String label;
  final String hint;
  final IconData icon;
  final Set<WorkSection> sections;
  final Set<StaffPermission> permissions;

  /// Tanlov aynan shu andozaga tengmi (ortiq ham, kam ham emas).
  bool matches(Set<WorkSection> s, Set<StaffPermission> p) =>
      setEquals(s, sections) && setEquals(p, permissions);

  static const washer = AccessPreset(
    key: 'washer',
    label: 'Yuvuvchi',
    hint: 'Yuvish va o\'lchash',
    icon: Icons.local_laundry_service_outlined,
    sections: {WorkSection.yuvish},
    permissions: {StaffPermission.measure, StaffPermission.comment},
  );

  static const packer = AccessPreset(
    key: 'packer',
    label: 'Qadoqlovchi',
    hint: 'Qadoqlash va qayta yuvishga qaytarish',
    icon: Icons.inventory_2_outlined,
    sections: {WorkSection.qadoqlash},
    permissions: {StaffPermission.rewash, StaffPermission.comment},
  );

  static const courier = AccessPreset(
    key: 'courier',
    label: 'Dastavchik',
    hint: 'Olib kelish, topshirish va ombor',
    icon: Icons.local_shipping_outlined,
    sections: {WorkSection.yetgazma, WorkSection.ombor},
    permissions: {
      StaffPermission.viewPhone,
      StaffPermission.handExpense,
      StaffPermission.comment,
    },
  );

  static const dispatcher = AccessPreset(
    key: 'dispatcher',
    label: 'Dispetcher',
    hint: 'Buyurtma qabul qilish, dastavchik biriktirish',
    icon: Icons.support_agent_outlined,
    sections: {WorkSection.yangi},
    permissions: {
      StaffPermission.viewPhone,
      StaffPermission.editOrder,
      StaffPermission.assignCourier,
      StaffPermission.comment,
      StaffPermission.customers,
    },
  );

  static const cashier = AccessPreset(
    key: 'cashier',
    label: 'Kassir',
    hint: 'Kassa, qarzdorlar va chiqimlar',
    icon: Icons.point_of_sale_outlined,
    sections: {},
    permissions: {
      StaffPermission.kassa,
      StaffPermission.debtors,
      StaffPermission.expenses,
    },
  );

  static final manager = AccessPreset(
    key: 'manager',
    label: 'Menejer',
    hint: 'Barcha bo\'lim va vakolatlar',
    icon: Icons.workspace_premium_outlined,
    sections: WorkSection.values.toSet(),
    permissions: StaffPermission.values.toSet(),
  );

  static final all = [washer, packer, courier, dispatcher, cashier, manager];
}
