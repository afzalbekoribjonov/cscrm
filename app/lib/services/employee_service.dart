import 'dart:async';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_database/firebase_database.dart';

import '../models/employee.dart';
import '../models/payroll.dart';
import '../models/staff_permission.dart';
import '../models/work_section.dart';
import '../utils/firebase_map.dart';
import '../utils/offline_write.dart';
import '../utils/phone.dart';
import 'api_client.dart';
import 'payroll_service.dart';
import 'tenant_scope.dart';

class EmployeeServiceException implements Exception {
  EmployeeServiceException(this.message, {this.code});
  final String message;

  /// Server kodi (`phone_taken`, `weak_pin`, `invalid_pay`, ...) — xato
  /// formaning qaysi maydoni ostida ko'rsatilishini aniqlaydi.
  final String? code;

  @override
  String toString() => message;
}

/// Yangi qo'shilgan xodim.
class CreatedEmployee {
  const CreatedEmployee({required this.id, required this.paySaved});

  final String id;

  /// Maosh turi saqlandimi. Maosh berilmagan bo'lsa — `false`.
  final bool paySaved;
}

/// Xodimlarni boshqarish.
///
/// O'QISH bazadan to'g'ridan-to'g'ri (jonli oqim kerak), lekin PIN bilan
/// bog'liq har qanday AMAL serverdan o'tadi:
///
///  * PIN bcrypt bilan hash'lanadi — buni qurilma qila olmaydi
///  * telefon indeksi (`employee_phone_index`) mijozga berk tugun, uni
///    faqat Admin SDK yozadi
///
/// Shu sabab `createEmployee` va `setPin` HTTP orqali ishlaydi.
///
/// Vakolatlar (2026-12-11 dan) ekranda TANLANADI va bitta tugma bilan
/// BITTA yozuvda saqlanadi — har bir belgi uchun alohida so'rov ketmaydi.
class EmployeeService {
  EmployeeService({TenantScope? scope, ApiClient? api, PayrollService? payroll})
      : _scope = scope,
        _ref = (scope ?? TenantScope.current).ref('employees'),
        _api = api ?? ApiClient.instance,
        _payroll = payroll;

  final TenantScope? _scope;
  final DatabaseReference _ref;
  final ApiClient _api;
  final PayrollService? _payroll;

  /// Yozuv javobini shuncha kutamiz; ulgurmasa — o'zgarish navbatda.
  static const writeTimeout = Duration(seconds: 10);

  Stream<List<Employee>> streamEmployees() {
    return _ref.onValue.map((event) {
      final raw = asFirebaseMap(event.snapshot.value);
      final employees = <Employee>[];
      for (final entry in raw.entries) {
        if (entry.value is! Map) continue;
        employees.add(Employee.fromMap(entry.key, entry.value as Map));
      }
      employees.sort((a, b) =>
          a.fullName.toLowerCase().compareTo(b.fullName.toLowerCase()));
      return employees;
    });
  }

  /// Bitta xodimni jonli kuzatadi.
  Stream<Employee?> streamEmployee(String id) {
    return _ref.child(id).onValue.map((event) {
      final raw = event.snapshot.value;
      if (raw is! Map) return null;
      return Employee.fromMap(id, raw);
    });
  }

  /// Yangi xodim qo'shadi (server orqali) — vakolatlari va (berilsa)
  /// maosh turi bilan birga, BITTA so'rovda.
  ///
  /// Telefon takrorlanmasligi ham SERVERDA tekshiriladi — ilovadagi
  /// tekshiruv ikki xodim bir vaqtda qo'shilganda ishlamas edi.
  Future<CreatedEmployee> createEmployee({
    required String name,
    required String phone,
    required String pin,
    Set<WorkSection> sections = const {},
    Set<StaffPermission> permissions = const {},
    StaffPay? pay,
  }) async {
    final Map<String, dynamic> response;
    try {
      response = await _api.post('/api/v1/employees', body: {
        'firstName': name.trim(),
        'phone': normalizePhone(phone),
        'pin': pin,
        'sections': [
          for (final s in WorkSection.values)
            if (sections.contains(s)) s.key,
        ],
        'permissions': [
          for (final p in StaffPermission.values)
            if (permissions.contains(p)) p.key,
        ],
        if (pay != null) 'pay': payBody(pay),
      });
    } on ApiException catch (e) {
      throw EmployeeServiceException(e.message, code: e.code);
    }
    final id = response['employeeId'] as String;
    if (pay == null) return CreatedEmployee(id: id, paySaved: false);
    if (response['pay'] == true) return CreatedEmployee(id: id, paySaved: true);

    // Eski server `pay` ni bilmaydi va jim tashlab yuboradi — maosh
    // turini ilovaning o'zi yozadi (ega uchun qoidalar ruxsat beradi).
    try {
      await (_payroll ?? PayrollService(scope: _scope)).saveStaff(id, pay);
      return CreatedEmployee(id: id, paySaved: true);
    } catch (_) {
      return CreatedEmployee(id: id, paySaved: false);
    }
  }

  /// Serverga yuboriladigan maosh turi (`backend/src/services/staff-pay.ts`).
  static Map<String, Object?> payBody(StaffPay pay) => {
        'type': pay.type.key,
        'monthly': pay.type.hasFixed ? pay.monthly : 0,
        'pieces': [
          for (final k in PieceKind.values)
            if (pay.type.hasPiece && pay.pieces.contains(k)) k.key,
        ],
      };

  /// Ism va faollikni yangilaydi — bitta yozuvda.
  ///
  /// Familiya 2026-12-11 dan saqlanmaydi: eski yozuvdagi familiya formada
  /// ism bilan birga ko'rsatilgan ([Employee.fullName]) va shu yerda bitta
  /// ism bo'lib saqlanadi.
  ///
  /// PIN bu yerda O'ZGARMAYDI — buning uchun [setPin], chunki hash faqat
  /// serverda hisoblanadi.
  ///
  /// `false` — javob kelmadi (internet yo'q): o'zgarish navbatda turibdi,
  /// Firebase aloqa tiklanganda o'zi yuboradi.
  Future<bool> updateEmployee({
    required String id,
    required String name,
    bool? active,
  }) =>
      _write(id, {
        'firstName': name.trim(),
        'lastName': null,
        if (active != null) 'active': active,
      });

  /// PIN-kodni almashtiradi (server orqali).
  Future<void> setPin({required String id, required String pin}) async {
    try {
      await _api.post('/api/v1/employees/$id/pin', body: {'pin': pin});
    } on ApiException catch (e) {
      throw EmployeeServiceException(e.message, code: e.code);
    }
  }

  Future<void> setActive(String id, bool active) async {
    await _ref.child(id).update({'active': active});
  }

  /// Bo'lim va qo'shimcha vakolatlarni BIRDANIGA saqlaydi — bitta yozuv.
  ///
  /// Faqat ilovaga ma'lum kalitlar yoziladi (berilgani `true`, olingani
  /// o'chiriladi): yangi versiyada qo'shilgan vakolat eski ilovadan
  /// saqlanganda o'chib ketmaydi.
  Future<bool> setAccess(
    String id, {
    required Set<WorkSection> sections,
    required Set<StaffPermission> permissions,
  }) =>
      _write(id, accessUpdate(sections, permissions));

  /// [setAccess] yozadigan o'zgarishlar (sinov uchun ochiq).
  static Map<String, Object?> accessUpdate(
    Set<WorkSection> sections,
    Set<StaffPermission> permissions,
  ) =>
      {
        for (final s in WorkSection.values)
          'sections/${s.key}': sections.contains(s) ? true : null,
        for (final p in StaffPermission.values)
          'permissions/${p.key}': permissions.contains(p) ? true : null,
      };

  Future<bool> _write(String id, Map<String, Object?> update) async {
    try {
      await awaitOrFail(_ref.child(id).update(update), timeout: writeTimeout);
      return true;
    } on TimeoutException {
      return false;
    } on FirebaseException catch (e) {
      throw EmployeeServiceException(
        e.code == 'permission-denied'
            ? 'Bu amalga ruxsat yo\'q. O\'zgarish saqlanmadi.'
            : 'Saqlab bo\'lmadi. Qayta urinib ko\'ring.',
        code: e.code,
      );
    }
  }

  /// Xodimni o'chiradi (server orqali — telefon indeksi ham tozalanadi).
  Future<void> deleteEmployee(String id) async {
    try {
      await _api.delete('/api/v1/employees/$id');
    } on ApiException catch (e) {
      throw EmployeeServiceException(e.message, code: e.code);
    }
  }
}
