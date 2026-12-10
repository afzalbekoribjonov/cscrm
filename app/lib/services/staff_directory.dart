import 'dart:async';

import 'package:flutter/foundation.dart';

import '../models/employee.dart';
import '../models/work_section.dart';
import 'employee_service.dart';
import 'tenant_scope.dart';

/// Xodimlar ro'yxati — butun ilova uchun BITTA jonli nusxa.
///
/// Dastavchik tanlash, "mijoz qo'ng'iroq qildi" xabari va boshqaruv
/// panelidagi ismlar shundan olinadi: har oyna o'zi alohida o'qimaydi.
/// Ro'yxat birinchi kerak bo'lganda ochiladi (tugun kichik — bir necha
/// o'nta yozuv) va chiqishda yopiladi.
class StaffDirectory extends ValueNotifier<List<Employee>> {
  StaffDirectory._() : super(const []);

  static final StaffDirectory instance = StaffDirectory._();

  StreamSubscription<List<Employee>>? _sub;
  String? _tenant;
  String? _ownerUid;
  final loaded = ValueNotifier<bool>(false);

  /// Ro'yxatni kuzatishni boshlaydi (allaqachon boshlangan bo'lsa — hech
  /// narsa qilmaydi).
  void ensure() {
    final scope = TenantScope.maybeCurrent;
    if (scope == null) return;
    if (_sub != null && _tenant == scope.tenantId) return;
    _sub?.cancel();
    _tenant = scope.tenantId;
    _sub = EmployeeService().streamEmployees().listen(
      (list) {
        value = list;
        loaded.value = true;
      },
      onError: (Object e) => debugPrint('Xodimlar o\'qilmadi: $e'),
    );
  }

  List<Employee> get active => [
        for (final e in value)
          if (e.active) e,
      ];

  /// Dastavchiklar: Yetgazma bo'limiga vakolati bor faol xodimlar.
  List<Employee> get couriers => [
        for (final e in active)
          if (e.sections.contains(WorkSection.yetgazma)) e,
      ];

  /// Bo'limga vakolatli faol xodimlar.
  List<Employee> inSection(WorkSection section) => [
        for (final e in active)
          if (e.sections.contains(section)) e,
      ];

  Employee? byId(String id) {
    for (final e in value) {
      if (e.id == id) return e;
    }
    return null;
  }

  /// Biznes egasining (boshqaruvchining) `uid` si — xabar yuborish uchun.
  /// Bir marta o'qiladi.
  Future<String?> ownerUid() async {
    if (_ownerUid != null) return _ownerUid;
    final scope = TenantScope.maybeCurrent;
    if (scope == null) return null;
    try {
      final snap = await scope
          .ref('profile/ownerUid')
          .get()
          .timeout(const Duration(seconds: 6));
      final v = snap.value;
      if (v is String && v.isNotEmpty) _ownerUid = v;
    } catch (e) {
      debugPrint('Boshqaruvchi aniqlanmadi: $e');
    }
    return _ownerUid;
  }

  Future<void> stop() async {
    await _sub?.cancel();
    _sub = null;
    _tenant = null;
    _ownerUid = null;
    value = const [];
    loaded.value = false;
  }

  @visibleForTesting
  void debugSet(List<Employee> employees, {String? ownerUid}) {
    value = employees;
    loaded.value = true;
    _ownerUid = ownerUid;
  }
}
