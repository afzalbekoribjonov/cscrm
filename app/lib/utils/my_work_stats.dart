import '../models/order.dart';
import '../models/order_item.dart';
import '../models/order_status.dart';
import '../models/payroll.dart';
import 'date_utils.dart';

/// "Faoliyatim" ro'yxatlari (2026-12-10): xodim qaysi buyurtmada nima
/// qilgani va undan qancha ulush tushgani.
///
/// Manba — buyurtmalarning o'zidagi kvitansiyalar ([OrderShare],
/// [ItemCredit]): ular ish hisobiga (`work_days`) yozilgan summaning AYNAN
/// nusxasi, shuning uchun ro'yxat yig'indisi hisob bilan bir xil chiqadi.
/// Kvitansiyasi yo'q eski yozuvlar (2026-12-10 dan oldingi) joriy foizdan
/// taxminan hisoblanadi va [WorkRow.approx] bilan belgilanadi.
///
/// Qaysi buyurtmalar kerak: FAOL buyurtmalar + davr BOSHIDAN beri
/// topshirilganlar. Davrda bajarilgan har qanday ish (olib kelish,
/// yuvish, topshirish) shu ikki to'plamdan biriga albatta tushadi:
/// buyurtma hali topshirilmagan yoki o'sha ishdan keyin topshirilgan.

/// Qatordagi ulush holati.
enum ShareState {
  /// Hisobga yozilgan.
  credited,

  /// Narx hali aniqlanmagan (o'lchanmagan) — "tez orada".
  pending,

  /// Topshirilganda yoziladi (dispetcher, eski olib kelish).
  onDelivery,
}

/// Ro'yxatdagi bitta qator: buyurtma (yoki xizmat) va undan tushgan ulush.
class WorkRow {
  const WorkRow({
    required this.order,
    required this.day,
    required this.share,
    required this.state,
    this.at,
    this.item,
    this.sum = 0,
    this.pct = 0,
    this.count = 1,
    this.partial = false,
    this.approx = false,
    this.rewash = false,
    this.deduction = false,
    this.fine = 0,
  });

  final Order order;

  /// Xizmat qatori (yuvish, qadoqlash) — aks holda butun buyurtma.
  final OrderItem? item;

  /// Ish yozilgan kun ("20261210").
  final String day;

  /// Aniq lahza (ms), ma'lum bo'lsa.
  final int? at;

  /// Ulush hisoblangan summa: buyurtma narxi, topshirilgan xizmatlar
  /// narxi yoki xizmat narxi.
  final double sum;

  /// Foiz ulushda — necha foiz (qat'iy summada va ishbayida 0).
  final double pct;

  /// Ulush: [ShareState.credited] — yozilgani, boshqalarida — kutilayotgani.
  /// Qayta yuvish qatorida manfiy (ushlanma).
  final double share;
  final ShareState state;

  /// Topshirish qatorida — davrdagi topshirishlar soni (bo'lib topshirish).
  final int count;

  /// Olib kelish: narxning bir qismi hali aniqlanmagan (o'lchanmagan
  /// xizmat bor) — ulush yana oshadi.
  final bool partial;

  /// Kvitansiyasiz eski yozuv — joriy foizdan hisoblangan.
  final bool approx;

  /// Qayta yuvishga qaytgan xizmat (asl yuvish yoki ushlanma qatori).
  final bool rewash;

  /// Qayta yuvish USHLANMASI qatori (asl yuvish emas) — soniga kirmaydi.
  final bool deduction;

  /// Qayta yuvish jarimasi (musbat son, ayiriladi).
  final double fine;

  /// Hisobga yozilgan sof summa (kutilayotgani — 0).
  double get credited => state == ShareState.credited ? share - fine : 0;

  /// Saralash kaliti: avval aniq lahza, bo'lmasa kun boshi.
  int get sortAt => at ?? (dayFromKey(day)?.millisecondsSinceEpoch ?? 0);
}

/// Bir xodimning davrdagi barcha ro'yxatlari.
class WorkLists {
  const WorkLists({
    this.pickedUp = const [],
    this.delivered = const [],
    this.created = const [],
    this.dispatched = const [],
    this.washed = const [],
    this.rewashed = const [],
    this.packed = const [],
  });

  /// Olib keldim — olib kelish ulushi yozilgan kun bo'yicha.
  final List<WorkRow> pickedUp;

  /// Yetgazdim — har bir buyurtma (davrdagi topshirishlari jamlangan).
  final List<WorkRow> delivered;

  /// Qabul qildim — yaratilgan kun bo'yicha (ulush topshirilganda).
  final List<WorkRow> created;

  /// Topshirildi — dispetcher ulushi yozilgan kun bo'yicha.
  final List<WorkRow> dispatched;

  /// Yuvdim — yuvilgan xizmatlar (keyin qayta yuvishga qaytgani ham —
  /// o'z kunida, [WorkRow.rewash] belgisi bilan).
  final List<WorkRow> washed;

  /// Qayta yuvish — ushlanma (va jarima) qatorlari, qaytarilgan kunda.
  final List<WorkRow> rewashed;

  /// Qadoqladim — xizmatlar.
  final List<WorkRow> packed;
}

/// Ro'yxat yig'indisi.
class WorkRowTotals {
  const WorkRowTotals({
    required this.count,
    required this.credited,
    required this.pending,
    required this.expected,
  });

  /// Qatorlar soni.
  final int count;

  /// Hisobga yozilgan sof ulush.
  final double credited;

  /// Narxi hali aniqlanmagan ("tez orada") qatorlar soni.
  final int pending;

  /// Topshirilganda yoziladigan kutilayotgan ulush.
  final double expected;

  static WorkRowTotals of(List<WorkRow> rows) {
    var count = 0;
    var credited = 0.0;
    var pending = 0;
    var expected = 0.0;
    for (final r in rows) {
      count++;
      credited += r.credited;
      if (r.state == ShareState.pending || r.partial) pending++;
      if (r.state == ShareState.onDelivery) expected += r.share;
    }
    return WorkRowTotals(
      count: count,
      credited: credited,
      pending: pending,
      expected: expected,
    );
  }
}

/// Buyurtmalardan [me] ning [from]–[to] davrdagi ro'yxatlari.
///
/// [rates] — kvitansiyasiz eski yozuvlar va hali topshirilmagan
/// buyurtmadagi kutilayotgan dispetcher ulushi uchun.
WorkLists buildWorkLists(
  Iterable<Order> orders, {
  required String me,
  required DateTime from,
  required DateTime to,
  required PayrollRates rates,
}) {
  final fromKey = dayKey(from);
  final toKey = dayKey(to);
  bool inDays(String day) =>
      day.compareTo(fromKey) >= 0 && day.compareTo(toKey) <= 0;
  bool inRange(int? at) => at != null && isWithinRange(at, from, to);

  final pickedUp = <WorkRow>[];
  final delivered = <WorkRow>[];
  final created = <WorkRow>[];
  final dispatched = <WorkRow>[];
  final washed = <WorkRow>[];
  final rewashed = <WorkRow>[];
  final packed = <WorkRow>[];

  final seen = <int>{};
  for (final o in orders) {
    if (me.isEmpty || !seen.add(o.id)) continue;
    final delivered_ = o.status == OrderStatus.yetgazildi;

    // --- Olib keldim ---
    final pickup = o.pickupShare;
    if (pickup != null) {
      if (pickup.by == me && inDays(pickup.day)) {
        // Foiz 0 bo'lsa (olib kelish uchun ulush yo'q) — kutiladigan narsa
        // ham yo'q: "tez orada" yozilmaydi.
        final paid = pickup.pct > 0;
        final known = pickup.sum > 0;
        pickedUp.add(WorkRow(
          order: o,
          day: pickup.day,
          at: o.pickedUpAt,
          sum: pickup.sum,
          pct: pickup.pct,
          share: pickup.pay,
          state: known || !paid ? ShareState.credited : ShareState.pending,
          partial: paid &&
              known &&
              !delivered_ &&
              o.items.any((i) => !i.isMeasured),
        ));
      }
    } else if (o.pickedUp?.employeeId == me &&
        inRange(o.pickedUpAt) &&
        !delivered_) {
      // 2026-12-10 dan oldin olib kelingan — ulush topshirilganda.
      final total = o.totalPrice > 0 ? o.totalPrice : 0.0;
      pickedUp.add(WorkRow(
        order: o,
        day: dayKey(DateTime.fromMillisecondsSinceEpoch(o.pickedUpAt!)),
        at: o.pickedUpAt,
        sum: total,
        pct: rates.pickupPct,
        share: rates.pickupPay(total),
        state: rates.pickupPct <= 0
            ? ShareState.credited
            : total > 0
                ? ShareState.onDelivery
                : ShareState.pending,
      ));
    }

    // --- Yetgazdim ---
    if (o.deliverShares.isNotEmpty) {
      final mine = [
        for (final s in o.deliverShares)
          if (s.by == me && inDays(s.day)) s,
      ];
      if (mine.isNotEmpty) {
        final last = mine.last;
        delivered.add(WorkRow(
          order: o,
          day: last.day,
          at: last.at > 0 ? last.at : o.deliveredAt,
          sum: mine.fold(0, (a, s) => a + s.sum),
          pct: last.pct,
          share: mine.fold(0, (a, s) => a + s.pay),
          state: ShareState.credited,
          count: mine.length,
        ));
      }
    } else {
      // Kvitansiyasiz (eski) topshirish — xizmatlardagi belgidan.
      final handed = [
        for (final i in o.items)
          if (i.handedBy == me && inRange(i.handedAt)) i,
      ];
      if (handed.isNotEmpty) {
        final sum = handed.fold<double>(0, (a, i) => a + i.price);
        final at =
            handed.map((i) => i.handedAt!).reduce((a, b) => a > b ? a : b);
        delivered.add(WorkRow(
          order: o,
          day: dayKey(DateTime.fromMillisecondsSinceEpoch(at)),
          at: at,
          sum: sum,
          pct: rates.courierPct,
          share: rates.courierPay(sum),
          state: ShareState.credited,
          count: handed.map((i) => i.handedAt).toSet().length,
          approx: true,
        ));
      }
    }

    // --- Qabul qildim (yaratilgan kun bo'yicha) ---
    if (o.createdBy == me && inRange(o.createdAt)) {
      created.add(_createdRow(o, me, rates));
    }

    // --- Topshirildi (dispetcher ulushi yozilgan kun bo'yicha) ---
    final dispatch = o.dispatchShare;
    if (dispatch != null) {
      if (dispatch.by == me && inDays(dispatch.day)) {
        dispatched.add(WorkRow(
          order: o,
          day: dispatch.day,
          at: o.deliveredAt,
          sum: dispatch.sum,
          pct: dispatch.pct,
          share: dispatch.pay,
          state: ShareState.credited,
        ));
      }
    } else if (o.createdBy == me &&
        delivered_ &&
        inRange(o.deliveredAt) &&
        !_paidAtCreation(o)) {
      final total = o.totalPrice > 0 ? o.totalPrice : 0.0;
      dispatched.add(WorkRow(
        order: o,
        day: dayKey(DateTime.fromMillisecondsSinceEpoch(o.deliveredAt!)),
        at: o.deliveredAt,
        sum: total,
        pct: _dispatchPct(rates),
        share: rates.dispatchPay(total),
        state: ShareState.credited,
        approx: true,
      ));
    }

    // --- Yuvdim / Qadoqladim (xizmatlar) ---
    for (final item in o.items) {
      final w = item.washCredit;
      if (w != null && w.by == me && inDays(w.day)) {
        washed.add(_itemRow(o, item, w, revisable: true));
      }
      final r = item.rewashedCredit;
      if (r != null && r.by == me) {
        // Asl yuvish — o'z kunida (hisobda ham shunday).
        if (inDays(r.day)) {
          washed.add(_itemRow(o, item, r, rewash: true));
        }
        // Qaytarilgan kun — ushlanma va jarima.
        if (inDays(item.rewashedDay)) {
          rewashed.add(WorkRow(
            order: o,
            item: item,
            day: item.rewashedDay,
            sum: r.price > 0 ? r.price : item.price,
            share: -r.pay,
            fine: item.rewashedFine,
            state: ShareState.credited,
            rewash: true,
            deduction: true,
          ));
        }
      }
      final p = item.packCredit;
      if (p != null && p.by == me && inDays(p.day)) {
        packed.add(_itemRow(o, item, p));
      }
    }
  }

  // Avval KUN bo'yicha (ro'yxat kunlarga bo'linadi), keyin lahza.
  int newestFirst(WorkRow a, WorkRow b) {
    final byDay = b.day.compareTo(a.day);
    if (byDay != 0) return byDay;
    final byAt = b.sortAt.compareTo(a.sortAt);
    if (byAt != 0) return byAt;
    final byOrder = b.order.id.compareTo(a.order.id);
    if (byOrder != 0) return byOrder;
    return (a.item?.key ?? '').compareTo(b.item?.key ?? '');
  }

  for (final list in [
    pickedUp,
    delivered,
    created,
    dispatched,
    washed,
    rewashed,
    packed,
  ]) {
    list.sort(newestFirst);
  }
  return WorkLists(
    pickedUp: pickedUp,
    delivered: delivered,
    created: created,
    dispatched: dispatched,
    washed: washed,
    rewashed: rewashed,
    packed: packed,
  );
}

double _dispatchPct(PayrollRates rates) =>
    rates.dispatcherMode == DispatcherMode.percent ? rates.dispatcherValue : 0;

bool _paidAtCreation(Order o) {
  final c = o.createCredit;
  return c != null && c.mode == DispatcherMode.fixed && c.pay > 0;
}

WorkRow _createdRow(Order o, String me, PayrollRates rates) {
  final day = dayKey(DateTime.fromMillisecondsSinceEpoch(o.createdAt));
  final total = o.totalPrice > 0 ? o.totalPrice : 0.0;
  final dispatch = o.dispatchShare;
  if (dispatch != null && dispatch.by == me) {
    return WorkRow(
      order: o,
      day: day,
      at: o.createdAt,
      sum: dispatch.sum,
      pct: dispatch.pct,
      share: dispatch.pay,
      state: ShareState.credited,
    );
  }
  final c = o.createCredit;
  if (c != null && c.by == me && _paidAtCreation(o)) {
    // Eski "har buyurtmaga N so'm" — yaratilgan kuni yozilgan.
    return WorkRow(
      order: o,
      day: day,
      at: o.createdAt,
      sum: total,
      share: c.pay,
      state: ShareState.credited,
    );
  }
  if (o.status == OrderStatus.yetgazildi) {
    return WorkRow(
      order: o,
      day: day,
      at: o.createdAt,
      sum: total,
      pct: _dispatchPct(rates),
      share: rates.dispatchPay(total),
      state: ShareState.credited,
      approx: true,
    );
  }
  // Hali topshirilmagan — ulush topshirilganda yoziladi.
  final percent = rates.dispatcherMode == DispatcherMode.percent;
  return WorkRow(
    order: o,
    day: day,
    at: o.createdAt,
    sum: total,
    pct: _dispatchPct(rates),
    share: rates.dispatchPay(total),
    state: percent && total <= 0 ? ShareState.pending : ShareState.onDelivery,
  );
}

WorkRow _itemRow(Order o, OrderItem item, ItemCredit c,
    {bool rewash = false, bool revisable = false}) {
  // Yuvilgan paytda o'lchanmagan xizmat: ishbayi o'lchangach yoziladi
  // (o'lchash yuvish kvitansiyasini tuzatadi — qadoqlashda bunday emas).
  final pending = revisable && c.pay <= 0 && !item.isMeasured;
  return WorkRow(
    order: o,
    item: item,
    day: c.day,
    sum: c.price > 0 ? c.price : item.price,
    share: c.pay,
    state: pending ? ShareState.pending : ShareState.credited,
    rewash: rewash,
  );
}
