import '../models/measure_unit.dart';
import '../models/order.dart';
import '../models/payroll.dart';
import 'team_stats.dart' show formatQuantity;

/// Buyurtmalardagi xizmatlar → xizmat → birlik → yig'indi (soni, hajm,
/// summa). "Savdo jarayoni" va hisobotlar uchun.
ProductTallies tallyItems(Iterable<Order> orders) {
  final out = <String, Map<String, ProductTally>>{};
  for (final o in orders) {
    for (final i in o.items) {
      final pid = i.productId.isEmpty ? '_' : i.productId;
      final unit = i.hasNumericMeasure ? i.unit!.key : 'none';
      final t = (out[pid] ??= {})[unit] ??= ProductTally();
      t.n += 1;
      if (i.hasNumericMeasure) t.q += i.quantity;
      t.s += i.price;
    }
  }
  return out;
}

/// Buyurtmalardagi xizmat nomlari (mahsulot keyin o'chirilgan bo'lsa ham
/// nomi ko'rinsin).
Map<String, String> itemNames(Iterable<Order> orders) => {
      for (final o in orders)
        for (final i in o.items)
          if (i.productName.isNotEmpty)
            (i.productId.isEmpty ? '_' : i.productId): i.productName,
    };

/// Bir nechta yig'indini qo'shadi (masalan butun jamoaning yuvgani).
ProductTallies mergeTallies(Iterable<ProductTallies> parts) {
  final out = <String, Map<String, ProductTally>>{};
  for (final part in parts) {
    for (final p in part.entries) {
      final units = out[p.key] ??= {};
      for (final u in p.value.entries) {
        (units[u.key] ??= ProductTally()).addAll(u.value);
      }
    }
  }
  return out;
}

double talliesSum(ProductTallies t) {
  var sum = 0.0;
  for (final units in t.values) {
    for (final u in units.values) {
      sum += u.s;
    }
  }
  return sum;
}

int talliesCount(ProductTallies t) {
  var n = 0;
  for (final units in t.values) {
    for (final u in units.values) {
      n += u.n;
    }
  }
  return n;
}

/// Bitta birlik bo'lagi: "145 m²", "kichik: 2 ta", "3 ta".
String unitPartLabel(String unitKey, ProductTally t) {
  final unit = MeasureUnit.fromKey(unitKey);
  final q = t.q > 0 ? formatQuantity(t.q) : '${t.n}';
  return switch (unit) {
    MeasureUnit.m2 => '$q m²',
    MeasureUnit.metr => '$q m',
    MeasureUnit.kg => '$q kg',
    MeasureUnit.dona => '$q dona',
    MeasureUnit.kichik => 'kichik: $q ta',
    MeasureUnit.katta => 'katta: $q ta',
    null => '${t.n} ta',
  };
}

/// Ko'rsatish uchun tayyor qator.
class ServiceRow {
  const ServiceRow({
    required this.productId,
    required this.name,
    required this.parts,
  });

  final String productId;
  final String name;

  /// (birlik matni, summa) — birliklar tartibida.
  final List<(String, double)> parts;

  double get sum => parts.fold(0.0, (a, p) => a + p.$2);
}

const _unitOrder = ['m2', 'metr', 'kg', 'dona', 'kichik', 'katta', 'none'];

/// Yig'indini qatorlarga aylantiradi: eng ko'p summali xizmat tepada.
///
/// [value] — qatordagi summa: odatda mijoz narxi (`s`); xodimga esa
/// uning ishbayisi (`p`) ko'rsatiladi.
List<ServiceRow> serviceRows(
  ProductTallies tallies, {
  Map<String, String> names = const {},
  double Function(ProductTally t) value = customerSum,
}) {
  final rows = <ServiceRow>[];
  for (final p in tallies.entries) {
    final units = p.value.entries.where((e) => !e.value.isEmpty).toList()
      ..sort((a, b) =>
          _rank(a.key).compareTo(_rank(b.key)));
    if (units.isEmpty) continue;
    rows.add(ServiceRow(
      productId: p.key,
      name: names[p.key] ?? 'Boshqa xizmat',
      parts: [for (final u in units) (unitPartLabel(u.key, u.value), value(u.value))],
    ));
  }
  rows.sort((a, b) {
    final bySum = b.sum.compareTo(a.sum);
    return bySum != 0 ? bySum : a.name.compareTo(b.name);
  });
  return rows;
}

double customerSum(ProductTally t) => t.s;
double piecePaySum(ProductTally t) => t.p;

int _rank(String unitKey) {
  final i = _unitOrder.indexOf(unitKey);
  return i < 0 ? _unitOrder.length : i;
}
