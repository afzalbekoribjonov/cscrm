import 'package:cscrm/models/app_user.dart';
import 'package:cscrm/models/order.dart';
import 'package:cscrm/models/order_status.dart';
import 'package:cscrm/models/staff_access.dart';
import 'package:cscrm/theme/app_theme.dart';
import 'package:cscrm/widgets/order_table.dart';
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter_test/flutter_test.dart';

Order _order(int id, String name) => Order(
      id: id,
      customerName: name,
      customerPhone: '998901234567',
      address: 'Chilonzor 9-kvartal, 12-uy',
      deadline: null,
      deliveryType: DeliveryType.oziKeldi,
      status: OrderStatus.yuvishda,
      createdBy: '',
      createdByName: '',
      createdAt: 0,
      items: const [],
      totalPrice: 0,
      comments: const [],
    );

/// Jadval (2026-12-10, foydalanuvchi talabi): № va Mijoz ustunlari
/// QOTIRILMAYDI — butun qator birga chapga-o'ngga suriladi, raqam va ism
/// qisqarmaydi.
void main() {
  const user = AppUser(id: 'e1', name: 'Ali', access: StaffAccess.admin());

  Future<void> pump(WidgetTester tester, List<Order> orders) async {
    tester.view.physicalSize = const Size(390, 844);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(MaterialApp(
      theme: AppTheme.light(),
      home: Scaffold(body: OrderTable(orders: orders, user: user)),
    ));
    await tester.pump();
  }

  testWidgets('№ va Mijoz ham boshqa ustunlar bilan birga suriladi',
      (tester) async {
    await pump(tester, [_order(1284, 'Otabek'), _order(1282, 'Sardor')]);

    final number = find.text('1284');
    final name = find.text('Otabek');
    final numberX = tester.getTopLeft(number).dx;
    final nameX = tester.getTopLeft(name).dx;

    await tester.drag(find.text('Sardor'), const Offset(-160, 0));
    await tester.pumpAndSettle();

    expect(tester.getTopLeft(number).dx, lessThan(numberX - 100));
    expect(tester.getTopLeft(name).dx, lessThan(nameX - 100));
    // Sarlavha ham qatorlar bilan birga suriladi.
    expect(find.text('№'), findsOneWidget);
  });

  testWidgets('uzun raqam kichraytirilmaydi va to\'liq ko\'rinadi',
      (tester) async {
    await pump(tester, [_order(1234567, 'Karimov'), _order(5, 'Boshqa')]);

    final long = tester.renderObject<RenderParagraph>(find.text('1234567'));
    expect(long.didExceedMaxLines, isFalse);
    // Raqam o'z ustunidan chiqib ketmaydi (keyingi ustun — ism — undan
    // keyin boshlanadi).
    expect(tester.getTopRight(find.text('1234567')).dx,
        lessThan(tester.getTopLeft(find.text('Karimov')).dx));
    // Shrift o'lchami ikkala qatorda bir xil (FittedBox kichraytirmaydi).
    expect(tester.getSize(find.text('1234567')).height,
        tester.getSize(find.text('5')).height);
  });
}
