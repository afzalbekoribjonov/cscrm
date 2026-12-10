import '../../models/order.dart';
import '../../models/payroll.dart';
import '../../models/product.dart';
import '../../services/cash_center.dart';
import '../../services/ledger_reader.dart';
import '../../services/order_service.dart';
import '../../services/product_service.dart';
import '../../ui/range_picker.dart';

/// Boshqaruvchi bosh sahifasi uchun ma'lumot manbalari.
///
/// Alohida shartnoma — sahifani bazasiz (namunaviy ma'lumot bilan)
/// chizib tekshirish uchun. "Bugun" uchun buyurtmalar so'ralmaydi —
/// ular qobiqdagi jonli ro'yxatdan olinadi.
abstract interface class HomeSources {
  /// Davrda yaratilgan buyurtmalar.
  Stream<List<Order>> created(DateRange range);

  /// Davrda mijozdan olib kelingan buyurtmalar ([ready] bo'lmasa `null`
  /// — indeks hali joylanmagan, so'ralmaydi).
  Stream<List<Order>>? pickedUp(DateRange range);

  /// Davrda topshirilgan buyurtmalar.
  Stream<List<Order>> delivered(DateRange range);

  /// Davrdagi jamoa ishi: xodim → yig'indi.
  Stream<Map<String, WorkTally>> team(DateRange range);

  Stream<List<Product>> products();
}

class FirebaseHomeSources implements HomeSources {
  FirebaseHomeSources();

  late final _orders = OrderService();
  late final _ledger = LedgerReader();

  @override
  Stream<List<Order>> created(DateRange range) =>
      _orders.streamOrdersCreatedBetween(range.from, range.to);

  @override
  Stream<List<Order>>? pickedUp(DateRange range) =>
      CashCenter.instance.ready.value
          ? _orders.streamOrdersPickedUpBetween(range.from, range.to)
          : null;

  @override
  Stream<List<Order>> delivered(DateRange range) =>
      _orders.streamOrdersDeliveredBetween(range.from, range.to);

  @override
  Stream<Map<String, WorkTally>> team(DateRange range) =>
      _ledger.streamTeam(range);

  @override
  Stream<List<Product>> products() => ProductService().streamProducts();
}
