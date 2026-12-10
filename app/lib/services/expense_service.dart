import 'package:firebase_database/firebase_database.dart';
import 'package:flutter/foundation.dart';

import '../models/cash.dart';
import '../models/expense.dart';
import '../utils/firebase_map.dart';
import '../utils/offline_write.dart';
import 'cash_service.dart';
import 'tenant_scope.dart';

/// Chiqim pulining manbai va kimniki — kassa jurnali uchun.
class ExpenseMoney {
  const ExpenseMoney({
    required this.source,
    required this.method,
    this.employeeId = '',
    this.employeeName = '',
  });

  final ExpenseSource source;
  final PayMethod method;

  /// [ExpenseSource.hand] da — kimning qo'lidagi pul.
  final String employeeId;
  final String employeeName;
}

class ExpenseService {
  ExpenseService({TenantScope? scope})
      : _scope = scope ?? TenantScope.current;

  final TenantScope _scope;

  DatabaseReference get _ref => _scope.ref('expenses');

  /// Berilgan davrdagi chiqimlar — eng yangisi birinchi.
  ///
  /// DAVR SHART. Ilgari bu yerda BARCHA chiqimlar o'qilardi: "chiqimlar
  /// soni kam" degan hisob bilan. Lekin ular yillar davomida
  /// to'planadi va hech qachon o'chirilmaydi — ya'ni ekran har
  /// ochilganda yuklanadigan hajm biznes yoshi bilan birga o'sib
  /// boraveradi.
  ///
  /// `spentAt` indeksi qoidalarda bor, shuning uchun server faqat
  /// kerakli qismini yuboradi.
  Stream<List<Expense>> streamExpensesBetween(DateTime from, DateTime to) {
    return _ref
        .orderByChild('spentAt')
        .startAt(from.millisecondsSinceEpoch)
        .endAt(to.millisecondsSinceEpoch)
        .onValue
        .map((event) {
      final raw = asFirebaseMap(event.snapshot.value);
      final expenses = <Expense>[];
      for (final entry in raw.entries) {
        if (entry.value is! Map) continue;
        try {
          expenses.add(Expense.fromMap(entry.key, entry.value as Map));
        } catch (e, st) {
          debugPrint('Chiqimni o\'qib bo\'lmadi (${entry.key}): $e\n$st');
        }
      }
      expenses.sort((a, b) => b.spentAt.compareTo(a.spentAt));
      return expenses;
    });
  }

  // ------------------------------------------------------------ turkumlar

  /// Chiqim turkumlari. Biznes hali o'z ro'yxatini saqlamagan bo'lsa —
  /// standart ro'yxat.
  Stream<List<ExpenseCategory>> streamCategories() => _scope
          .ref('settings/expense_categories')
          .onValue
          .map((e) {
        final raw = asFirebaseMap(e.snapshot.value);
        final list = <ExpenseCategory>[
          for (final entry in raw.entries)
            if (ExpenseCategory.fromMap(entry.key, entry.value) != null)
              ExpenseCategory.fromMap(entry.key, entry.value)!,
        ];
        return list.isEmpty
            ? ExpenseCategory.defaults
            : ExpenseCategory.normalize(list);
      });

  Future<void> saveCategories(List<ExpenseCategory> categories) async {
    final list = ExpenseCategory.normalize(categories);
    await awaitOrFail(
      _scope.ref('settings/expense_categories').set({
        for (var i = 0; i < list.length; i++)
          list[i].id: ExpenseCategory(
            id: list[i].id,
            name: list[i].name,
            sort: list[i].id == ExpenseCategory.otherId ? 99 : i + 1,
          ).toMap(),
      }),
      timeout: const Duration(seconds: 10),
    );
  }

  String newCategoryId() =>
      _scope.ref('settings/expense_categories').push().key!;

  // ------------------------------------------------------------- yozish

  /// Pul harakati (kassa jurnali + qoldiq). Kassa yoqilmagan yoki pul
  /// shaxsiy bo'lsa — hech narsa yozilmaydi.
  void _spend(
    CashBatch batch, {
    required bool back,
    required String expenseId,
    required double amount,
    required ExpenseMoney money,
    required String category,
    required String byId,
    required String byName,
    String? note,
  }) {
    final source = switch (money.source) {
      ExpenseSource.kassa => CashSource.kassa,
      ExpenseSource.hand => CashSource.hand,
      ExpenseSource.personal => null,
    };
    if (source == null) return;
    batch.move(
      key: CashService(scope: _scope).newKey(),
      kind: back ? CashMoveKind.expenseBack : CashMoveKind.expense,
      amount: amount,
      method: money.method,
      source: source,
      employeeId: source == CashSource.hand ? money.employeeId : '',
      employeeName: source == CashSource.hand ? money.employeeName : '',
      byId: byId,
      byName: byName,
      expenseId: expenseId,
      category: category,
      note: note,
    );
  }

  Future<void> addExpense({
    required String title,
    required double amount,
    required DateTime spentAt,
    required String note,
    required String createdBy,
    required String createdByName,
    ExpenseCategory? category,
    ExpenseMoney? money,
  }) async {
    final key = _ref.push().key!;
    final batch = CashBatch();
    final cashOn = CashService.enabled &&
        money != null &&
        money.source != ExpenseSource.personal;
    if (cashOn) {
      _spend(
        batch,
        back: false,
        expenseId: key,
        amount: amount,
        money: money,
        category: category?.name ?? '',
        byId: createdBy,
        byName: createdByName,
        note: title,
      );
    }
    await awaitOrQueue(_scope.root.update({
      'expenses/$key': {
        'title': title.trim(),
        'amount': amount,
        'spentAt': spentAt.millisecondsSinceEpoch,
        'note': note.trim(),
        'createdBy': createdBy,
        'createdByName': createdByName,
        'createdAt': ServerValue.timestamp,
        if (category != null) 'categoryId': category.id,
        if (category != null) 'categoryName': category.name,
        if (money != null) 'source': money.source.key,
        if (money != null) 'method': money.method.key,
        if (money != null && money.source == ExpenseSource.hand) ...{
          'employeeId': money.employeeId,
          'employeeName': money.employeeName,
        },
        if (cashOn && !batch.isEmpty) 'cash': true,
      },
      ...batch.toUpdate(),
    }));
  }

  /// Tahrirlash: pul harakati bo'lgan bo'lsa — eskisi joyiga qaytadi,
  /// yangisi yoziladi (bitta yozuvda; bir qoldiq yo'liga tushgan
  /// o'zgarishlar [CashBatch] ichida jamlanadi).
  Future<void> updateExpense({
    required Expense before,
    required String title,
    required double amount,
    required DateTime spentAt,
    required String note,
    required String byId,
    required String byName,
    ExpenseCategory? category,
    ExpenseMoney? money,
  }) async {
    final batch = CashBatch();
    if (before.cash && before.source != null && before.method != null) {
      _spend(
        batch,
        back: true,
        expenseId: before.id,
        amount: before.amount,
        money: ExpenseMoney(
          source: before.source!,
          method: before.method!,
          employeeId: before.employeeId,
          employeeName: before.employeeName,
        ),
        category: before.categoryName,
        byId: byId,
        byName: byName,
        note: 'Tahrir: ${before.title}',
      );
    }
    final cashOn = CashService.enabled &&
        money != null &&
        money.source != ExpenseSource.personal &&
        amount > 0;
    if (cashOn) {
      _spend(
        batch,
        back: false,
        expenseId: before.id,
        amount: amount,
        money: money,
        category: category?.name ?? before.categoryName,
        byId: byId,
        byName: byName,
        note: title,
      );
    }
    final id = before.id;
    await awaitOrQueue(_scope.root.update({
      'expenses/$id/title': title.trim(),
      'expenses/$id/amount': amount,
      'expenses/$id/spentAt': spentAt.millisecondsSinceEpoch,
      'expenses/$id/note': note.trim(),
      if (category != null) 'expenses/$id/categoryId': category.id,
      if (category != null) 'expenses/$id/categoryName': category.name,
      if (money != null) 'expenses/$id/source': money.source.key,
      if (money != null) 'expenses/$id/method': money.method.key,
      if (money != null) ...{
        'expenses/$id/employeeId':
            money.source == ExpenseSource.hand ? money.employeeId : null,
        'expenses/$id/employeeName':
            money.source == ExpenseSource.hand ? money.employeeName : null,
      },
      'expenses/$id/cash': cashOn ? true : null,
      ...batch.toUpdate(),
    }));
  }

  /// O'chirish: pul harakati bo'lgan bo'lsa — pul joyiga qaytadi.
  Future<void> deleteExpense(
    Expense expense, {
    required String byId,
    required String byName,
  }) async {
    final batch = CashBatch();
    if (expense.cash && expense.source != null && expense.method != null) {
      _spend(
        batch,
        back: true,
        expenseId: expense.id,
        amount: expense.amount,
        money: ExpenseMoney(
          source: expense.source!,
          method: expense.method!,
          employeeId: expense.employeeId,
          employeeName: expense.employeeName,
        ),
        category: expense.categoryName,
        byId: byId,
        byName: byName,
        note: 'O\'chirildi: ${expense.title}',
      );
    }
    await awaitOrQueue(_scope.root.update({
      'expenses/${expense.id}': null,
      ...batch.toUpdate(),
    }));
  }
}
