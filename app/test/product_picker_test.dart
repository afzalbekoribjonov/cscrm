import 'package:cscrm/l10n/script.dart';
import 'package:cscrm/models/calculation_method.dart';
import 'package:cscrm/models/product.dart';
import 'package:cscrm/screens/new_order/cart_line.dart';
import 'package:cscrm/screens/new_order/product_picker_sheet.dart';
import 'package:cscrm/theme/app_theme.dart';
import 'package:cscrm/ui/sheets.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

const _products = [
  Product(
      id: 'g',
      name: 'Gilam',
      method: CalculationMethod.m2,
      price: 12000,
      priceSmall: 0,
      priceLarge: 0,
      createdAt: 0),
  Product(
      id: 'y',
      name: 'Yostiq',
      method: CalculationMethod.dona,
      price: 20000,
      priceSmall: 0,
      priceLarge: 0,
      createdAt: 0),
];

/// Xizmat qo'shish (2026-12-09): har bosishda soni oshadi, bitta tugma
/// bilan hammasi qo'shiladi.
void main() {
  Future<List<CartLine>?> open(
    WidgetTester tester,
    Future<void> Function() interact,
  ) async {
    List<CartLine>? result;
    await tester.pumpWidget(MaterialApp(
      theme: AppTheme.light(),
      home: Builder(
        builder: (context) => Scaffold(
          body: Center(
            child: ElevatedButton(
              onPressed: () async {
                result = await showAppSheet<List<CartLine>>(
                  context,
                  (_) => ProductPickerSheet(products: Stream.value(_products)),
                );
              },
              child: const Text('open'),
            ),
          ),
        ),
      ),
    ));
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await interact();
    return result;
  }

  testWidgets('qatorni bosish sonini oshiradi, tugma hammasini qo\'shadi',
      (tester) async {
    final result = await open(tester, () async {
      expect(find.text(t('Xizmatni tanlang')), findsOneWidget);
      await tester.tap(find.text('Gilam'));
      await tester.pump();
      await tester.tap(find.text('Gilam'));
      await tester.pump();
      await tester.tap(find.text('Yostiq'));
      await tester.pump();
      expect(find.text(t("3 ta xizmatni qo'shish")), findsOneWidget);
      await tester.tap(find.text(t("3 ta xizmatni qo'shish")));
      await tester.pumpAndSettle();
    });
    expect(result, isNotNull);
    expect({for (final l in result!) l.product.id: l.quantity},
        {'g': 2, 'y': 1});
  });

  testWidgets('kamaytirish nolga tushsa xizmat olib tashlanadi',
      (tester) async {
    final result = await open(tester, () async {
      await tester.tap(find.text('Gilam'));
      await tester.pump();
      await tester.tap(find.byTooltip(t('Kamaytirish')));
      await tester.pump();
      expect(find.text(t('Xizmatni tanlang')), findsOneWidget);
      await tester.tap(find.text('Yostiq'));
      await tester.pump();
      await tester.tap(find.text(t("1 ta xizmatni qo'shish")));
      await tester.pumpAndSettle();
    });
    expect(result!.single.product.id, 'y');
  });

  testWidgets('almashtirish rejimida bosilgan xizmat darhol qaytadi',
      (tester) async {
    Product? picked;
    await tester.pumpWidget(MaterialApp(
      theme: AppTheme.light(),
      home: Builder(
        builder: (context) => Scaffold(
          body: Center(
            child: ElevatedButton(
              onPressed: () async {
                picked = await showAppSheet<Product>(
                  context,
                  (_) => ProductPickerSheet(
                    singleSelection: true,
                    products: Stream.value(_products),
                  ),
                );
              },
              child: const Text('open'),
            ),
          ),
        ),
      ),
    ));
    await tester.tap(find.text('open'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Yostiq'));
    await tester.pumpAndSettle();
    expect(picked?.id, 'y');
  });
}
