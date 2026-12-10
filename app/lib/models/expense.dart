import 'package:flutter/material.dart';

import 'cash.dart';

/// Chiqim pulining manbai.
enum ExpenseSource {
  /// Kassadan (boshqaruvchi qo'shgan chiqim).
  kassa('kassa', 'Kassadan'),

  /// Xodim qo'lidagi (mijozdan olgan) puldan.
  hand('hand', 'Qo\'limdagi puldan'),

  /// Xodimning shaxsiy pulidan — kassaga ham, qo'ldagi pulga ham
  /// tegmaydi (keyin qaytariladi).
  personal('personal', 'Shaxsiy pulimdan');

  const ExpenseSource(this.key, this.label);

  final String key;
  final String label;

  static ExpenseSource? fromKey(String? key) {
    for (final s in ExpenseSource.values) {
      if (s.key == key) return s;
    }
    return null;
  }
}

/// Sexning chiqimi (ijara, kimyo, yoqilg'i va h.k.).
///
/// Sof foyda shu chiqimlar yig'indisini daromaddan ayirish orqali
/// hisoblanadi - qarang: `IncomeActivityScreen`.
class Expense {
  const Expense({
    required this.id,
    required this.title,
    required this.amount,
    required this.spentAt,
    required this.note,
    required this.createdBy,
    required this.createdByName,
    required this.createdAt,
    this.categoryId = '',
    this.categoryName = '',
    this.source,
    this.method,
    this.employeeId = '',
    this.employeeName = '',
    this.cash = false,
  });

  factory Expense.fromMap(String id, Map<dynamic, dynamic> map) {
    return Expense(
      id: id,
      title: map['title'] as String? ?? '',
      amount: (map['amount'] as num?)?.toDouble() ?? 0,
      // Chiqim sanasi - haqiqiy sarflangan kun (yozilgan kun emas), shu
      // sabab kalendar filtri aynan shu maydon bo'yicha ishlaydi.
      spentAt: (map['spentAt'] as num?)?.toInt() ??
          (map['createdAt'] as num?)?.toInt() ??
          0,
      note: map['note'] as String? ?? '',
      createdBy: map['createdBy'] as String? ?? '',
      createdByName: map['createdByName'] as String? ?? '',
      createdAt: (map['createdAt'] as num?)?.toInt() ?? 0,
      categoryId: map['categoryId'] as String? ?? '',
      categoryName: map['categoryName'] as String? ?? '',
      source: ExpenseSource.fromKey(map['source'] as String?),
      method: map['method'] is String
          ? PayMethod.fromKey(map['method'] as String)
          : null,
      employeeId: map['employeeId'] as String? ?? '',
      employeeName: map['employeeName'] as String? ?? '',
      cash: map['cash'] == true,
    );
  }

  final String id;
  final String title;
  final double amount;
  final int spentAt;
  final String note;
  final String createdBy;
  final String createdByName;
  final int createdAt;

  /// Turkum. Eski (turkumsiz) chiqimlar — "Boshqa".
  final String categoryId;
  final String categoryName;

  /// Pul qayerdan chiqdi. Kassa joriy etilishidan oldingi chiqimlarda yo'q.
  final ExpenseSource? source;
  final PayMethod? method;

  /// [ExpenseSource.hand] da — kimning qo'lidagi pul.
  final String employeeId;
  final String employeeName;

  /// Kassa jurnaliga yozilgan (o'chirilsa/tahrirlansa pul qaytariladi).
  final bool cash;

  /// Ko'rsatiladigan turkum kaliti — eski yozuvlar "Boshqa".
  String get categoryKey =>
      categoryId.isEmpty ? ExpenseCategory.otherId : categoryId;

  CashSource? get cashSource => switch (source) {
        ExpenseSource.kassa => CashSource.kassa,
        ExpenseSource.hand => CashSource.hand,
        _ => null,
      };
}

/// Chiqim turkumi.
class ExpenseCategory {
  const ExpenseCategory({
    required this.id,
    required this.name,
    this.sort = 50,
  });

  final String id;
  final String name;
  final int sort;

  /// Eski (turkumsiz) chiqimlar va o'chirilgan turkumlar shu yerga tushadi.
  static const otherId = 'boshqa';

  /// Biznes o'z ro'yxatini saqlamaguncha ko'rsatiladigan standart turkumlar.
  static const defaults = [
    ExpenseCategory(id: 'ijara', name: 'Ijara', sort: 1),
    ExpenseCategory(id: 'kommunal', name: 'Kommunal to\'lovlar', sort: 2),
    ExpenseCategory(id: 'yoqilgi', name: 'Yoqilg\'i', sort: 3),
    ExpenseCategory(id: 'kimyo', name: 'Kimyoviy vositalar', sort: 4),
    ExpenseCategory(id: 'tamirlash', name: 'Ta\'mirlash', sort: 5),
    ExpenseCategory(id: 'oziq', name: 'Oziq-ovqat', sort: 6),
    ExpenseCategory(id: 'reklama', name: 'Reklama', sort: 7),
    ExpenseCategory(id: 'soliq', name: 'Soliq', sort: 8),
    ExpenseCategory(id: otherId, name: 'Boshqa', sort: 99),
  ];

  static ExpenseCategory? fromMap(String id, Object? raw) {
    if (raw is! Map) return null;
    final name = (raw['name'] as String? ?? '').trim();
    if (name.isEmpty) return null;
    return ExpenseCategory(
      id: id,
      name: name,
      sort: (raw['sort'] as num?)?.toInt() ?? 50,
    );
  }

  Map<String, Object?> toMap() => {'name': name, 'sort': sort};

  IconData get icon => switch (id) {
        'ijara' => Icons.home_work_outlined,
        'kommunal' => Icons.bolt_outlined,
        'yoqilgi' => Icons.local_gas_station_outlined,
        'kimyo' => Icons.science_outlined,
        'tamirlash' => Icons.build_outlined,
        'oziq' => Icons.restaurant_outlined,
        'reklama' => Icons.campaign_outlined,
        'soliq' => Icons.account_balance_outlined,
        otherId => Icons.more_horiz_rounded,
        _ => Icons.label_outline_rounded,
      };

  /// "Boshqa" har doim ro'yxatda bo'ladi va oxirida turadi.
  static List<ExpenseCategory> normalize(Iterable<ExpenseCategory> list) {
    final out = [...list];
    if (!out.any((c) => c.id == otherId)) {
      out.add(const ExpenseCategory(id: otherId, name: 'Boshqa', sort: 99));
    }
    out.sort((a, b) {
      if (a.id == otherId) return 1;
      if (b.id == otherId) return -1;
      final s = a.sort.compareTo(b.sort);
      return s != 0 ? s : a.name.compareTo(b.name);
    });
    return out;
  }
}
