import '../utils/delivery_stats.dart';
import '../utils/firebase_map.dart';

// ===========================================================================
// KASSA — MA'LUMOT MODELI (2026-12)
//
//  * `cash_balance` — JORIY qoldiq: kassa (naqd/karta) va har bir xodim
//    qo'lidagi pul. `ServerValue.increment` bilan o'zgaradi.
//  * `cash_moves`   — jurnal: har bir o'zgarish (kim, qachon, qancha,
//    nima uchun). Faqat qo'shiladi.
//
// Qoldiq va jurnal HAR DOIM bitta `update()` da yoziladi — ya'ni ular
// hech qachon bir-biridan ajralib qolmaydi: yo ikkalasi yoziladi, yo
// hech biri.
// ===========================================================================

/// To'lov usuli: naqd yoki karta.
enum PayMethod {
  naqd('naqd', 'Naqd'),
  karta('karta', 'Karta');

  const PayMethod(this.key, this.label);

  final String key;
  final String label;

  static PayMethod fromKey(String? key) => key == karta.key ? karta : naqd;

  /// Buyurtmadagi to'lov yorlig'idan ("Naqd pul" / "Karta").
  static PayMethod fromPaymentLabel(String? label) =>
      label == cardPaymentLabel ? karta : naqd;
}

double _num(Object? v) => v is num && v.isFinite ? v.toDouble() : 0;

/// Naqd va karta juftligi.
class CashPair {
  const CashPair({this.naqd = 0, this.karta = 0});

  factory CashPair.fromMap(Object? raw) {
    if (raw is! Map) return const CashPair();
    return CashPair(naqd: _num(raw['naqd']), karta: _num(raw['karta']));
  }

  static const zero = CashPair();

  final double naqd;
  final double karta;

  double get total => naqd + karta;

  bool get isEmpty => naqd == 0 && karta == 0;

  double of(PayMethod method) => method == PayMethod.naqd ? naqd : karta;

  CashPair operator +(CashPair o) =>
      CashPair(naqd: naqd + o.naqd, karta: karta + o.karta);

  CashPair add(PayMethod method, double amount) => method == PayMethod.naqd
      ? CashPair(naqd: naqd + amount, karta: karta)
      : CashPair(naqd: naqd, karta: karta + amount);
}

/// Bitta xodim (yoki boshqaruvchi) qo'lidagi pul.
class HandBalance {
  const HandBalance({
    required this.employeeId,
    this.name = '',
    this.money = CashPair.zero,
  });

  factory HandBalance.fromMap(String id, Object? raw) => HandBalance(
        employeeId: id,
        name: raw is Map ? raw['name'] as String? ?? '' : '',
        money: CashPair.fromMap(raw),
      );

  final String employeeId;
  final String name;
  final CashPair money;

  double get total => money.total;

  /// Yaxlitlash qoldig'i (0.0000001) "pul bor" deb ko'rinmasin.
  bool get hasMoney => money.naqd.abs() >= 1 || money.karta.abs() >= 1;
}

/// Kassa va barcha qo'llardagi pul.
class CashBalance {
  const CashBalance({this.kassa = CashPair.zero, this.hands = const {}});

  factory CashBalance.fromMap(Object? raw) {
    final map = asFirebaseMap(raw);
    final hands = <String, HandBalance>{};
    for (final e in asFirebaseMap(map['hand']).entries) {
      hands[e.key] = HandBalance.fromMap(e.key, e.value);
    }
    return CashBalance(kassa: CashPair.fromMap(map['kassa']), hands: hands);
  }

  static const empty = CashBalance();

  final CashPair kassa;
  final Map<String, HandBalance> hands;

  HandBalance handOf(String employeeId) =>
      hands[employeeId] ?? HandBalance(employeeId: employeeId);

  /// Hamma qo'llardagi jami pul.
  CashPair get inHands =>
      hands.values.fold(CashPair.zero, (s, h) => s + h.money);
}

/// Kassa harakati turi.
enum CashMoveKind {
  /// Xodim mijozdan pul oldi (topshirish, bo'lib topshirish, qarz).
  collect('collect', 'To\'lov olindi'),

  /// Boshqaruvchi xodimdan pulni kassaga qabul qildi.
  accept('accept', 'Kassaga qabul qilindi'),

  /// Qo'lda kirim.
  income('income', 'Kirim'),

  /// Kassadan pul olindi (xarajat emas — masalan, egasi oldi).
  withdraw('withdraw', 'Pul olindi'),

  /// Chiqim (xarajat) — kassadan yoki xodim qo'lidagi puldan.
  expense('expense', 'Chiqim'),

  /// Chiqim o'chirildi yoki kamaytirildi — pul joyiga qaytdi.
  expenseBack('expense_back', 'Chiqim bekor qilindi'),

  /// Maosh (avans yoki oylik) kassadan berildi.
  salary('salary', 'Maosh berildi'),

  /// Maosh to'lovi o'chirildi — pul kassaga qaytdi.
  salaryBack('salary_back', 'Maosh to\'lovi bekor qilindi');

  const CashMoveKind(this.key, this.label);

  final String key;
  final String label;

  static CashMoveKind? fromKey(String? key) {
    for (final k in CashMoveKind.values) {
      if (k.key == key) return k;
    }
    return null;
  }
}

/// Pul qayerdan chiqdi: kassadan yoki xodim qo'lidan.
enum CashSource {
  kassa('kassa'),
  hand('hand');

  const CashSource(this.key);
  final String key;

  static CashSource? fromKey(String? key) {
    for (final s in CashSource.values) {
      if (s.key == key) return s;
    }
    return null;
  }
}

/// Kassa jurnalidagi bitta yozuv.
class CashMove {
  const CashMove({
    required this.id,
    required this.at,
    required this.kind,
    required this.amount,
    required this.method,
    this.source,
    this.employeeId = '',
    this.employeeName = '',
    this.byId = '',
    this.byName = '',
    this.orderId,
    this.category = '',
    this.note = '',
  });

  static CashMove? fromMap(String id, Object? raw) {
    if (raw is! Map) return null;
    final kind = CashMoveKind.fromKey(raw['kind'] as String?);
    if (kind == null) return null;
    return CashMove(
      id: id,
      at: (raw['at'] as num?)?.toInt() ?? 0,
      kind: kind,
      amount: _num(raw['amount']),
      method: PayMethod.fromKey(raw['method'] as String?),
      source: CashSource.fromKey(raw['source'] as String?),
      employeeId: raw['employeeId'] as String? ?? '',
      employeeName: raw['employeeName'] as String? ?? '',
      byId: raw['byId'] as String? ?? '',
      byName: raw['byName'] as String? ?? '',
      orderId: (raw['orderId'] as num?)?.toInt(),
      category: raw['category'] as String? ?? '',
      note: raw['note'] as String? ?? '',
    );
  }

  final String id;
  final int at;
  final CashMoveKind kind;
  final double amount;
  final PayMethod method;
  final CashSource? source;
  final String employeeId;
  final String employeeName;
  final String byId;
  final String byName;
  final int? orderId;
  final String category;
  final String note;

  /// Kassa qoldig'iga ta'siri: + kirdi, − chiqdi, 0 — kassaga tegmaydi.
  double get kassaDelta => switch (kind) {
        CashMoveKind.accept || CashMoveKind.income => amount,
        CashMoveKind.withdraw || CashMoveKind.salary => -amount,
        CashMoveKind.salaryBack => amount,
        CashMoveKind.expense => source == CashSource.hand ? 0 : -amount,
        CashMoveKind.expenseBack => source == CashSource.hand ? 0 : amount,
        CashMoveKind.collect => 0,
      };

  /// Xodim qo'lidagi pulga ta'siri.
  double get handDelta => switch (kind) {
        CashMoveKind.collect => amount,
        CashMoveKind.accept => -amount,
        CashMoveKind.expense => source == CashSource.hand ? -amount : 0,
        CashMoveKind.expenseBack => source == CashSource.hand ? amount : 0,
        _ => 0,
      };
}

/// Davrdagi kassa harakatlari xulosasi.
class CashSummary {
  const CashSummary({
    this.inflow = CashPair.zero,
    this.outflow = CashPair.zero,
    this.collected = CashPair.zero,
  });

  /// Kassaga kirgan (qabul qilingan + qo'lda kirim + qaytgan).
  final CashPair inflow;

  /// Kassadan chiqqan (chiqim, maosh, olingan).
  final CashPair outflow;

  /// Xodimlar mijozlardan olgan (hali kassaga kirmagan bo'lishi mumkin).
  final CashPair collected;

  double get net => inflow.total - outflow.total;

  static CashSummary of(Iterable<CashMove> moves) {
    var inflow = CashPair.zero;
    var outflow = CashPair.zero;
    var collected = CashPair.zero;
    for (final m in moves) {
      final d = m.kassaDelta;
      if (d > 0) inflow = inflow.add(m.method, d);
      if (d < 0) outflow = outflow.add(m.method, -d);
      if (m.kind == CashMoveKind.collect) {
        collected = collected.add(m.method, m.amount);
      }
    }
    return CashSummary(inflow: inflow, outflow: outflow, collected: collected);
  }
}
