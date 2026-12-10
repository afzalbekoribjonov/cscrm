import '../../models/cash.dart';
import '../../models/employee.dart';
import '../../models/payroll.dart';
import '../../models/product.dart';
import '../../services/employee_service.dart';
import '../../services/ledger_reader.dart';
import '../../services/payroll_service.dart';
import '../../services/product_service.dart';
import '../../ui/range_picker.dart';

/// Maosh sahifalari uchun ma'lumot manbalari.
///
/// Alohida shartnoma — sahifalarni bazasiz (namunaviy ma'lumot bilan)
/// chizib, ko'z bilan tekshirish uchun. Ilovada doim
/// [FirebasePayrollSources] ishlatiladi.
abstract interface class PayrollSources {
  Stream<PayrollRates> rates();
  Stream<Map<String, StaffPay>> staff();
  Stream<Map<String, Map<String, WorkTally>>> workDays(DateTime from, DateTime to);

  /// Bir oylik jamoa ishi: xodim → yig'indi. Oylik nusxa ishonchli
  /// bo'lsa — BITTA o'qish, aks holda kunlik yozuvlardan.
  Stream<Map<String, WorkTally>> workMonth(DateTime month);
  Stream<List<PayrollPayment>> payments(String month);
  Stream<List<PayrollAdjustment>> adjustments(String month);

  /// Yopilgan oylar: oy → xodim → hisob.
  Stream<Map<String, Map<String, MonthClose>>> closes();
  Stream<List<Employee>> employees();
  Stream<List<Product>> products();

  Future<void> saveRates(PayrollRates rates);
  Future<void> saveStaff(String employeeId, StaffPay pay);
  Future<void> addPayment({
    required String employeeId,
    String employeeName,
    required double amount,
    required PaymentKind kind,
    required String month,
    String note,
    String byId,
    String byName,
    PayMethod method,
  });
  Future<void> deletePayment(
    PayrollPayment payment, {
    String employeeName,
    String byId,
    String byName,
  });
  Future<void> addAdjustment({
    required String employeeId,
    required double amount,
    required AdjustmentKind kind,
    required String month,
    String note,
    String byName,
  });
  Future<void> deleteAdjustment(PayrollAdjustment adjustment);
  Future<void> closeMonth({
    required String employeeId,
    required String employeeName,
    required String month,
    required double accrued,
    required double paidBefore,
    required PayMethod method,
    required String byId,
    required String byName,
  });
  Future<void> reopenMonth(String employeeId, String month);
}

class FirebasePayrollSources implements PayrollSources {
  FirebasePayrollSources();

  late final _payroll = PayrollService();
  late final _ledger = LedgerReader(payroll: _payroll);

  @override
  Stream<PayrollRates> rates() => _payroll.streamRates();

  @override
  Stream<Map<String, StaffPay>> staff() => _payroll.streamStaff();

  @override
  Stream<Map<String, Map<String, WorkTally>>> workDays(
          DateTime from, DateTime to) =>
      _payroll.streamWorkDays(from, to);

  @override
  Stream<Map<String, WorkTally>> workMonth(DateTime month) =>
      _ledger.streamTeam(DateRange.month(month));

  @override
  Stream<List<PayrollPayment>> payments(String month) =>
      _payroll.streamPayments(month);

  @override
  Stream<List<PayrollAdjustment>> adjustments(String month) =>
      _payroll.streamAdjustments(month);

  @override
  Stream<Map<String, Map<String, MonthClose>>> closes() =>
      _payroll.streamCloses();

  @override
  Stream<List<Employee>> employees() => EmployeeService().streamEmployees();

  @override
  Stream<List<Product>> products() => ProductService().streamProducts();

  @override
  Future<void> saveRates(PayrollRates rates) => _payroll.saveRates(rates);

  @override
  Future<void> saveStaff(String employeeId, StaffPay pay) =>
      _payroll.saveStaff(employeeId, pay);

  @override
  Future<void> addPayment({
    required String employeeId,
    String employeeName = '',
    required double amount,
    required PaymentKind kind,
    required String month,
    String note = '',
    String byId = '',
    String byName = '',
    PayMethod method = PayMethod.naqd,
  }) =>
      _payroll.addPayment(
        employeeId: employeeId,
        employeeName: employeeName,
        amount: amount,
        kind: kind,
        month: month,
        note: note,
        byId: byId,
        byName: byName,
        method: method,
      );

  @override
  Future<void> deletePayment(
    PayrollPayment payment, {
    String employeeName = '',
    String byId = '',
    String byName = '',
  }) =>
      _payroll.deletePayment(
        payment,
        employeeName: employeeName,
        byId: byId,
        byName: byName,
      );

  @override
  Future<void> addAdjustment({
    required String employeeId,
    required double amount,
    required AdjustmentKind kind,
    required String month,
    String note = '',
    String byName = '',
  }) =>
      _payroll.addAdjustment(
        employeeId: employeeId,
        amount: amount,
        kind: kind,
        month: month,
        note: note,
        byName: byName,
      );

  @override
  Future<void> deleteAdjustment(PayrollAdjustment adjustment) =>
      _payroll.deleteAdjustment(adjustment);

  @override
  Future<void> closeMonth({
    required String employeeId,
    required String employeeName,
    required String month,
    required double accrued,
    required double paidBefore,
    required PayMethod method,
    required String byId,
    required String byName,
  }) =>
      _payroll.closeMonth(
        employeeId: employeeId,
        employeeName: employeeName,
        month: month,
        accrued: accrued,
        paidBefore: paidBefore,
        method: method,
        byId: byId,
        byName: byName,
      );

  @override
  Future<void> reopenMonth(String employeeId, String month) =>
      _payroll.reopenMonth(employeeId, month);
}
