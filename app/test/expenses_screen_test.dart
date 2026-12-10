import 'package:cscrm/l10n/script.dart';
import 'package:cscrm/models/expense.dart';
import 'package:cscrm/screens/admin/expenses_screen.dart';
import 'package:cscrm/theme/app_theme.dart';
import 'package:cscrm/utils/money.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

/// Chiqimlar (2026-12-09): turkumlar bo'yicha taqsimot, eski (turkumsiz)
/// chiqimlar "Boshqa"da, turkum bosilsa ro'yxatda faqat o'sha qoladi.
void main() {
  final now = DateTime(2026, 12, 10, 12);
  int at(int day) => DateTime(2026, 12, day, 10).millisecondsSinceEpoch;

  Expense expense(
    String id,
    String title,
    double amount, {
    String categoryId = '',
    String categoryName = '',
    int day = 9,
  }) =>
      Expense(
        id: id,
        title: title,
        amount: amount,
        spentAt: at(day),
        note: '',
        createdBy: 'owner',
        createdByName: 'Boshqaruvchi',
        createdAt: at(day),
        categoryId: categoryId,
        categoryName: categoryName,
      );

  final expenses = [
    expense('a', 'Benzin', 200000,
        categoryId: 'yoqilgi', categoryName: "Yoqilg'i"),
    expense('b', "Noyabr ijarasi", 1500000,
        categoryId: 'ijara', categoryName: 'Ijara', day: 2),
    // Turkum joriy etilishidan oldingi yozuv.
    expense('c', 'Eski chiqim', 50000),
    // O'chirilgan turkumdagi yozuv ham "Boshqa"ga tushadi.
    expense('d', 'Kitob', 30000, categoryId: 'yoq', categoryName: "O'chgan"),
  ];

  Future<void> pump(WidgetTester tester) async {
    tester.view.physicalSize = const Size(1080, 4200);
    tester.view.devicePixelRatio = 2.6;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      theme: AppTheme.light(),
      home: ExpensesScreen(
        currentUserId: 'owner',
        currentUserName: 'Boshqaruvchi',
        expensesOf: (_, __) => Stream.value(expenses),
        categoriesOf: () => Stream.value(ExpenseCategory.defaults),
        now: () => now,
      ),
    ));
    await tester.pumpAndSettle();
  }

  testWidgets("turkumlar bo'yicha taqsimot, eskilari — Boshqa", (tester) async {
    await pump(tester);
    expect(find.text(t("Turkumlar bo'yicha")), findsOneWidget);
    expect(find.text('Ijara'), findsWidgets);
    expect(find.text(t("Yoqilg'i")), findsWidgets);
    expect(find.text('Boshqa'), findsWidgets);
    // Boshqa = 50 000 + 30 000.
    expect(find.text(t(formatSom(80000))), findsOneWidget);
  });

  testWidgets('turkum bosilsa ro\'yxatda faqat o\'sha qoladi', (tester) async {
    await pump(tester);
    expect(find.text('Benzin'), findsOneWidget);
    expect(find.text('Eski chiqim'), findsOneWidget);

    await tester.tap(find.text('Boshqa').first);
    await tester.pumpAndSettle();
    expect(find.text('Benzin'), findsNothing);
    expect(find.text('Eski chiqim'), findsOneWidget);
    expect(find.text('Kitob'), findsOneWidget);

    await tester.tap(find.text('Hammasi'));
    await tester.pumpAndSettle();
    expect(find.text('Benzin'), findsOneWidget);
  });
}
