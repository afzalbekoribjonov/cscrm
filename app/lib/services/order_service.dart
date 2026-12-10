import 'dart:async';

import 'package:firebase_database/firebase_database.dart';
import 'package:flutter/foundation.dart';

import '../models/business_policies.dart';
import '../models/cash.dart';
import '../models/item_status.dart';
import '../models/measure_unit.dart';
import '../models/order.dart';
import '../models/order_history_entry.dart';
import '../models/order_item.dart';
import '../models/order_status.dart';
import '../utils/combine_streams.dart';
import '../utils/date_utils.dart';
import '../utils/firebase_map.dart';
import '../utils/offline_write.dart';
import '../utils/order_totals.dart';
import '../models/payroll.dart';
import '../utils/money.dart';
import '../utils/phone.dart';
import 'cash_service.dart';
import 'policy_service.dart';
import 'tenant_scope.dart';
import 'work_ledger.dart';

/// Hisoblash bosqichida tayyorlangan, alohida jismoniy birlikka aylantirilgan
/// mahsulot — hali Firebase'ga yozilmagan, faqat qurilmada.
class NewOrderItemDraft {
  const NewOrderItemDraft({
    required this.productId,
    required this.productName,
    required this.hajm,
    required this.price,
    this.unit,
    this.quantity = 0,
  });

  final String productId;
  final String productName;
  final String hajm;
  final double price;

  /// Statistika uchun raqamli o'lchov - o'lchanmagan xizmatda null/0.
  final MeasureUnit? unit;
  final double quantity;

  Map<String, Object?> toFirebase({
    required String itemId,
    required String createdBy,
  }) =>
      {
        'itemId': itemId,
        'productId': productId,
        'productName': productName,
        'hajm': hajm,
        'price': price,
        'createdBy': createdBy,
        // Yangi xizmat NAVBATDA turadi — yuvish xodim "Yuvish" tugmasini
        // bosganda boshlanadi. Ilgari darhol "Yuvilmoqda" bo'lardi.
        'status': ItemStatus.navbatda.key,
        if (unit != null) 'unit': unit!.key,
        if (quantity > 0) 'quantity': quantity,
      };
}

/// Navbatni bo'shatish uchun kerak bo'ladigan amallar.
///
/// Tor shartnoma — [OrderSyncService] butun [OrderService] ga emas,
/// shunga bog'lanadi. Sababi amaliy: [OrderService] Firebase
/// ulanishini talab qiladi va uni sinovda yaratib bo'lmaydi, navbat
/// mantig'i esa aynan sinovdan o'tishi kerak — u yerda buyurtma ikki
/// marta yozilib qolishi mumkin.
abstract interface class OrderWriter {
  Future<int> allocateOrderId();
  Future<bool> exists(int orderId);
  Future<void> writeOrder({
    required int orderId,
    required String customerName,
    required String customerPhone,
    String address,
    DateTime? deadline,
    required DeliveryType deliveryType,
    required List<NewOrderItemDraft> items,
    required String createdBy,
    required String createdByName,
    String? comment,
    int? createdAt,
    double? pickupLat,
    double? pickupLng,
    String? courierId,
    String? courierName,
    double prepaid,
    String prepaidMethod,
  });
}

class OrderService implements OrderWriter {
  OrderService({
    TenantScope? scope,
    WorkLedger? ledger,
    BusinessPolicies Function()? policies,
  })  : _scope = scope ?? TenantScope.current,
        _ledgerOverride = ledger,
        _policies = policies ?? (() => PolicyCenter.instance.value);

  /// "Ishxonam qoidalari" (qayta yuvish jarimasi va h.k.).
  final BusinessPolicies Function() _policies;

  /// Barcha yo'llar shu doiradan o'tadi - `/tenants/{tenantId}/...`.
  final TenantScope _scope;

  final WorkLedger? _ledgerOverride;

  /// Maosh uchun ish hisobi (kim nima qildi, qancha ishbayi). Buyurtma
  /// yozuvidan ALOHIDA va "yubor va kutma" uslubida yoziladi — u
  /// buyurtma bilan ishlashni hech qachon to'xtatmaydi.
  late final WorkLedger _ledger = _ledgerOverride ?? WorkLedger(scope: _scope);

  /// Xodim qo'lidagi pul (kassa). Faqat yangi qoidalar joylangach yoziladi.
  late final CashService _cash = CashService(scope: _scope);

  /// Tranzaksiya MUVAFFAQIYATLI yakunlangach [onCommitted] chaqiriladi.
  ///
  /// Ish hisobi faqat shundan keyin yoziladi: tranzaksiya bekor bo'lsa
  /// (masalan boshqa xodim xizmatni allaqachon o'tkazib bo'lgan) yoki
  /// rad etilsa, ishbayi ham yozilmaydi. Internet yo'q bo'lsa — aloqa
  /// tiklanib, server tasdiqlagach yoziladi.
  Future<void> _transact(
    DatabaseReference ref,
    TransactionHandler handler, {
    void Function()? onCommitted,
  }) async {
    final tx = ref.runTransaction(handler);
    if (onCommitted != null) {
      unawaited(tx.then((result) {
        if (result.committed) onCommitted();
      }, onError: (Object _) {}));
    }
    await awaitOrQueue(tx);
  }

  /// Bir vaqtda ochiq turadigan buyurtmalar soni uchun yuqori chegara.
  ///
  /// Operatsion ekranlar faqat FAOL buyurtmalarni ko'rsatadi, ular esa
  /// odatda o'nlab bo'ladi. Chegara shunchaki himoya - ma'lumot buzilib,
  /// minglab yozuv "faol" bo'lib qolsa ham ilova qotib qolmaydi.
  static const _activeLimit = 500;

  /// Bitta buyurtmani jonli kuzatadi - to'liq ko'rinish (OrderDetailScreen)
  /// shu orqali doim eng so'nggi ma'lumotni ko'rsatadi, statik nusxa bilan
  /// ishlash oqibatida kelib chiqadigan "eskirgan holat" muammosi bo'lmaydi.
  Stream<Order?> streamOrder(int orderId) {
    return _scope.ref('orders/$orderId').onValue.map((event) {
      final raw = event.snapshot.value;
      if (raw is! Map) return null;
      try {
        return Order.fromMap('$orderId', raw);
      } catch (e, st) {
        debugPrint('Buyurtmani o\'qib bo\'lmadi ($orderId): $e\n$st');
        return null;
      }
    });
  }

  // -------------------------------------------------------------------
  // Tarix
  // -------------------------------------------------------------------

  /// Tarix yozuvi uchun yangi kalit.
  String _newHistoryKey() => _scope.ref('order_history').push().key!;

  /// Tarix yozuvini tayyorlaydi.
  ///
  /// Yozuv buyurtma tugunida EMAS, alohida `order_history` tugunida
  /// saqlanadi — sabab: RTDB so'rovi buyurtmaning butun daraxtini
  /// qaytaradi va ro'yxat ekranlari tarixni ham yuklab olardi.
  Map<String, Object?> _historyEntry(
    int orderId,
    Map<String, Object?> fields,
  ) =>
      {'orderId': orderId, ...fields};

  /// "Kim va qachon" belgisi — buyurtmaning o'zida saqlanadi.
  ///
  /// Bildirishnomalar va statistika shu maydonlardan foydalanadi, shuning
  /// uchun ular uchun butun tarixni yuklash kerak emas.
  Map<String, Object?> _stamp(
    String prefix, {
    required String byEmployeeId,
    required String byName,
    String? note,
  }) =>
      {
        '${prefix}At': ServerValue.timestamp,
        '${prefix}By': byEmployeeId,
        '${prefix}ByName': byName,
        if (note != null && note.isNotEmpty) '${prefix}Note': note,
      };

  /// Har qanday o'zgarishda yangilanadi — ovozli signal "buni men
  /// qildimmi" degan savolga shu orqali javob topadi.
  Map<String, Object?> _lastAction(String byEmployeeId) => {
        'lastActionAt': ServerValue.timestamp,
        'lastActionBy': byEmployeeId,
      };

  /// Davr ichidagi barcha tarix yozuvlari — hisobot ekranlari uchun
  /// (yuvish hajmi, xodim faolligi).
  Stream<List<OrderHistoryEntry>> streamHistoryBetween(
    DateTime from,
    DateTime to,
  ) {
    return _scope
        .ref('order_history')
        .orderByChild('at')
        .startAt(from.millisecondsSinceEpoch)
        .endAt(to.millisecondsSinceEpoch)
        .onValue
        .map((event) => _parseHistory(event.snapshot));
  }

  List<OrderHistoryEntry> _parseHistory(DataSnapshot snapshot) {
    final raw = asFirebaseMap(snapshot.value);
    final entries = <OrderHistoryEntry>[];
    for (final e in raw.entries) {
      if (e.value is! Map) continue;
      try {
        entries.add(OrderHistoryEntry.fromMap(e.key, e.value as Map));
      } catch (err) {
        debugPrint('Tarix yozuvi o\'qilmadi (${e.key}): $err');
      }
    }
    entries.sort((a, b) => a.at.compareTo(b.at));
    return entries;
  }

  /// Snapshot'ni buyurtmalar ro'yxatiga aylantiradi.
  ///
  /// Bitta buzilgan yozuv butun ro'yxatni yo'qotmasligi kerak - shu yozuv
  /// o'tkazib yuboriladi, qolganlari ko'rsatiladi.
  List<Order> _parse(DataSnapshot snapshot) {
    final raw = asFirebaseMap(snapshot.value);
    final orders = <Order>[];
    for (final entry in raw.entries) {
      if (entry.value is! Map) continue;
      try {
        orders.add(Order.fromMap(entry.key, entry.value as Map));
      } catch (e, st) {
        debugPrint('Buyurtmani o\'qib bo\'lmadi (${entry.key}): $e\n$st');
      }
    }
    orders.sort(_byDeadlineThenNewest);
    return orders;
  }

  /// FAOL buyurtmalar - operatsion ekranlar (Yangi/Yuvish/Qadoqlash/
  /// Yetgazma) shu oqimdan oziqlanadi.
  ///
  /// NEGA MUHIM: ilgari bu yerda butun `orders` daraxti o'qilardi. Kuniga
  /// 20 ta buyurtma qiladigan biznesda ikki yildan keyin bu ~15 000 ta
  /// yozuv degani - har safar to'liq yuklanardi. Endi faqat yetgazilmagan
  /// buyurtmalar keladi, ya'ni yuklama biznesning HAJMIGA emas, joriy
  /// ISH HAJMIGA bog'liq bo'ladi.
  Stream<List<Order>> streamActiveOrders() {
    return _scope
        .ref('orders')
        .orderByChild('active')
        .equalTo(true)
        .limitToLast(_activeLimit)
        .onValue
        .map((event) => _parse(event.snapshot));
  }

  /// Operatsion ekranlar uchun to'liq to'plam.
  ///
  /// Faol buyurtmalar + BUGUN yetgazilganlar.
  ///
  /// Ikkinchisi ATAYLAB qo'shilgan: buyurtma yetgazilgach `active: false`
  /// bo'ladi va faol so'rovga tushmaydi, lekin Yetgazma bo'limidagi
  /// "Yetgazildi" ro'yxati aynan bugungi topshiriqlarni ko'rsatishi kerak.
  /// Faqat faol buyurtmalar bilan bu ro'yxat doim bo'sh chiqardi.
  ///
  /// Kun chegarasi oqim YARATILGANDA hisoblanadi. Ilova yarim tunda ochiq
  /// qolsa ro'yxat o'zi yangilanmaydi — keyingi ochilishda to'g'rilanadi.
  Stream<List<Order>> streamOperational() {
    final now = DateTime.now();
    return combineLatest2(
      streamActiveOrders(),
      streamOrdersDeliveredBetween(startOfDay(now), endOfDay(now)),
      _mergeById,
    );
  }

  /// Berilgan davrda YARATILGAN buyurtmalar - hisobot ekranlari uchun.
  Stream<List<Order>> streamOrdersCreatedBetween(DateTime from, DateTime to) {
    return _scope
        .ref('orders')
        .orderByChild('createdAt')
        .startAt(from.millisecondsSinceEpoch)
        .endAt(to.millisecondsSinceEpoch)
        .onValue
        .map((event) => _parse(event.snapshot));
  }

  /// Berilgan davrda YETGAZILGAN buyurtmalar - daromad hisoboti uchun.
  ///
  /// Yaratilgan sana bo'yicha so'rash noto'g'ri bo'lardi: yanvarda
  /// qabul qilinib martda topshirilgan buyurtmaning puli mart daromadiga
  /// kiradi.
  Stream<List<Order>> streamOrdersDeliveredBetween(DateTime from, DateTime to) {
    return _scope
        .ref('orders')
        .orderByChild('deliveredAt')
        .startAt(from.millisecondsSinceEpoch)
        .endAt(to.millisecondsSinceEpoch)
        .onValue
        .map((event) => _parse(event.snapshot));
  }

  /// Berilgan davrda OLIB KELINGAN (sexga qabul qilingan) buyurtmalar —
  /// boshqaruv panelidagi "Olib kelindi" uchun.
  ///
  /// `pickedUpAt` indeksi 2026-12 qoidalarida qo'shilgan. Qoidalar hali
  /// joylanmagan bo'lsa so'rov INDEKSSIZ butun ro'yxatni yuklab olardi —
  /// shuning uchun chaqiruvchi [CashCenter.ready] ni tekshiradi.
  Stream<List<Order>> streamOrdersPickedUpBetween(DateTime from, DateTime to) {
    return _scope
        .ref('orders')
        .orderByChild('pickedUpAt')
        .startAt(from.millisecondsSinceEpoch)
        .endAt(to.millisecondsSinceEpoch)
        .onValue
        .map((event) => _parse(event.snapshot));
  }

  /// "Faoliyatim" ro'yxatlari uchun: FAOL buyurtmalar + [from] dan beri
  /// topshirilganlar.
  ///
  /// Davrda bajarilgan har qanday ish (olib kelish, yuvish, qadoqlash,
  /// topshirish) shu ikki to'plamdan biriga tushadi: buyurtma hali
  /// topshirilmagan yoki o'sha ishdan KEYIN topshirilgan.
  ///
  /// Yuklama: joriy davr uchun — davrdagi topshirishlar; o'tgan davr
  /// uchun — davr oxiridan yana [_myWorkSlack] ichida topshirilganlar
  /// ham (butun "hozirgacha" emas). Undan ham keyin topshirilgan (masalan
  /// omborda uzoq turgan) buyurtma o'tgan davr RO'YXATIGA tushmasligi
  /// mumkin — summalar baribir ish hisobidan (`work_days`) olinadi.
  Stream<List<Order>> streamMyWork(DateTime from, DateTime to) {
    return combineLatest2(
      streamActiveOrders(),
      streamOrdersDeliveredBetween(from, to.add(_myWorkSlack)),
      _mergeById,
    );
  }

  static const _myWorkSlack = Duration(days: 31);

  /// Qarzi qolgan buyurtmalar.
  ///
  /// `debtAmount` bo'yicha indeks: 0 dan katta qiymatlar. Qarzi yo'q va
  /// hali yetgazilmagan buyurtmalarda bu maydon umuman bo'lmaydi, shuning
  /// uchun ular so'rovga tushmaydi.
  Stream<List<Order>> streamDebtors() {
    return _scope
        .ref('orders')
        .orderByChild('debtAmount')
        .startAt(0.01)
        .onValue
        .map((event) => _parse(event.snapshot));
  }

  /// Davr hisoboti uchun buyurtmalar to'plami.
  ///
  /// UCHTA oqim birlashtiriladi va har biri aniq bir savol uchun kerak:
  ///
  ///  * shu davrda YARATILGAN — "nechta buyurtma qabul qilindi"
  ///  * shu davrda YETGAZILGAN — daromad (yanvarda qabul qilinib martda
  ///    topshirilgan buyurtmaning puli MART daromadiga kiradi, shuning
  ///    uchun yaratilish sanasi bo'yicha hisoblash noto'g'ri bo'lardi)
  ///  * hozir FAOL — sexda turgan, hali yetgazilmagan buyurtmalar
  ///
  /// Bir buyurtma bir nechta oqimda chiqishi mumkin — ID bo'yicha
  /// takrorlanish olib tashlanadi.
  ///
  /// CHEKLOV: davrdan OLDIN yaratilgan, davr ICHIDA olib kelingan va
  /// davrdan KEYIN yetgazilgan buyurtma o'tgan davr hisobotiga tushmaydi
  /// (u uchala so'rovga ham mos kelmaydi). Bu juda kam uchraydigan holat;
  /// aniqroq kerak bo'lsa `pickedUpAt` bo'yicha alohida indeks qo'shiladi.
  Stream<List<Order>> streamOrdersForPeriod(DateTime from, DateTime to) {
    return combineLatest2(
      combineLatest2(
        streamOrdersCreatedBetween(from, to),
        streamOrdersDeliveredBetween(from, to),
        _mergeById,
      ),
      streamActiveOrders(),
      _mergeById,
    );
  }

  /// Hisobot ekranlari uchun: davr buyurtmalari VA davr tarixi.
  ///
  /// Tarix endi alohida tugunda, shuning uchun uni alohida so'rash kerak.
  /// Ikkalasi bitta oqimda birlashtiriladi — ekran ikki `StreamBuilder`
  /// bilan ovora bo'lmasin va ular bir-biriga mos kelmagan holatni
  /// ko'rsatib qo'ymasin.
  Stream<({List<Order> orders, List<OrderHistoryEntry> history})> streamReport(
    DateTime from,
    DateTime to,
  ) {
    return combineLatest2(
      streamOrdersForPeriod(from, to),
      streamHistoryBetween(from, to),
      (List<Order> orders, List<OrderHistoryEntry> history) =>
          (orders: orders, history: history),
    );
  }

  /// Ikki ro'yxatni ID bo'yicha birlashtiradi (takrorlanishsiz).
  List<Order> _mergeById(List<Order> a, List<Order> b) {
    final byId = <int, Order>{for (final o in a) o.id: o};
    for (final o in b) {
      byId[o.id] = o;
    }
    return byId.values.toList()..sort(_byDeadlineThenNewest);
  }

  /// Oxirgi [limit] ta buyurtma - boshqaruv ro'yxati uchun.
  Stream<List<Order>> streamRecentOrders({int limit = 200}) {
    return _scope
        .ref('orders')
        .orderByChild('createdAt')
        .limitToLast(limit)
        .onValue
        .map((event) => _parse(event.snapshot));
  }

  /// Har doim eng yaqin topshirish sanasiga ega buyurtma birinchi keladi.
  /// Muddati bo'lmagan buyurtmalar oxiriga tushadi, lekin yo'qolmaydi.
  /// Muddatlar teng bo'lsa, yangi buyurtma birinchi.
  int _byDeadlineThenNewest(Order a, Order b) {
    final ad = a.deadline;
    final bd = b.deadline;
    if (ad == null && bd == null) return b.id.compareTo(a.id);
    if (ad == null) return 1;
    if (bd == null) return -1;
    final cmp = ad.compareTo(bd);
    return cmp != 0 ? cmp : b.id.compareTo(a.id);
  }

  /// Serverdagi umumiy hisoblagichdan keyingi buyurtma raqamini oladi.
  ///
  /// Raqamni qurilmada o'ylab topib bo'lmaydi: ikki xodim bir vaqtda
  /// buyurtma ochsa, ikkalasida ham bir xil raqam chiqib qolardi.
  /// Tranzaksiya buni istisno qiladi.
  ///
  /// Internet yo'q bo'lsa [TimeoutException] chiqadi — chaqiruvchi
  /// buyurtmani navbatga qo'yadi va keyinroq qayta uradi.
  @override
  Future<int> allocateOrderId() async {
    final counterRef = _scope.ref('counters/orderId');
    final result = await awaitOrFail(counterRef.runTransaction((current) {
      // `as int` ATAYLAB ishlatilmaydi: hisoblagichga biror sababdan
      // matn yoki kasr son yozilib qolsa, tip xatosi butun "yangi
      // buyurtma" oqimini to'xtatib qo'yardi va bunda sababi ham
      // ko'rinmasdi. Endi kutilmagan qiymat 0 deb qabul qilinadi.
      final next = switch (current) {
        final int n => n + 1,
        final num n => n.toInt() + 1,
        final String s => (int.tryParse(s) ?? 0) + 1,
        _ => 1,
      };
      return Transaction.success(next);
    }));

    if (!result.committed) {
      throw StateError(
        'Buyurtma raqamini olishning iloji bo\'lmadi. Qayta urinib ko\'ring.',
      );
    }
    return (result.snapshot.value as num).toInt();
  }

  /// Shu raqamli buyurtma allaqachon yozilganmi.
  ///
  /// Navbatni bo'shatishda ishlatiladi: raqam olingandan keyin ilova
  /// yopilib qolgan bo'lsa, buyurtma yozilib ulgurganmi yoki yo'qmi —
  /// shu tekshiruv aytadi va ikkinchi nusxa yaratilmaydi.
  @override
  Future<bool> exists(int orderId) async {
    final snap = await _scope.ref('orders/$orderId/id').get();
    return snap.exists;
  }

  /// Buyurtmani RAQAMI MA'LUM holda yozadi.
  ///
  /// Raqam olish ([allocateOrderId]) dan ajratilgani bejiz emas:
  /// internetsiz yaratilgan buyurtma avval qurilmada saqlanadi, raqam
  /// esa aloqa tiklangach olinadi. O'sha paytda faqat SHU metod
  /// chaqiriladi.
  @override
  Future<void> writeOrder({
    required int orderId,
    required String customerName,
    required String customerPhone,
    String address = '',
    DateTime? deadline,
    required DeliveryType deliveryType,
    required List<NewOrderItemDraft> items,
    required String createdBy,
    required String createdByName,
    String? comment,
    int? createdAt,
    double? pickupLat,
    double? pickupLng,
    String? courierId,
    String? courierName,
    double prepaid = 0,
    String prepaidMethod = '',
  }) async {

    final itemsMap = <String, Object?>{};
    var totalPrice = 0.0;
    for (var i = 0; i < items.length; i++) {
      final draft = items[i];
      final index = i + 1;
      itemsMap['$index'] = draft.toFirebase(
        itemId: '$orderId/$index',
        createdBy: createdBy,
      );
      totalPrice += draft.price;
    }

    // "Ishni boshlash" endi alohida bosqich sifatida ishlatilmaydi: o'zi
    // kelgan mijoz buyurtmasi to'g'ridan-to'g'ri yuvishga, olib kelinishi
    // kerak bo'lgani esa "Olib kelish"ga tushadi (qabul qilingach yana
    // to'g'ridan-to'g'ri yuvishga o'tadi - qarang: advanceStatus). Shundan
    // keyin har bir mahsulot Yuvish/Qadoqlash bo'limlarida mustaqil
    // siljiydi - buyurtmaning umumiy holati faqat barcha mahsulot "tayyor"
    // bo'lganda avtomatik yangilanadi (qarang: updateItemStatus).
    final initialStatus = deliveryType == DeliveryType.olibKelish
        ? OrderStatus.olibKelish
        : OrderStatus.yuvishda;

    final trimmedComment = comment?.trim() ?? '';
    final historyKey = _newHistoryKey();

    // Dispetcher: yaratilgan KUNI faqat SONI yoziladi ("bugun 5 ta
    // buyurtma qabul qildi"). Ulush (qat'iy yoki foiz) 2026-12 dan
    // buyurtma TOPSHIRILGANDA yoziladi (foydalanuvchi qarori). Kvitansiya
    // buyurtmada qoladi — o'chirilsa soni qaytariladi.
    final ledgerOn = _ledger.enabled;
    final rates = _ledger.rates;
    final createCredit = ledgerOn
        ? CreateCredit(
            by: createdBy,
            day: dayKey(createdAt == null
                ? DateTime.now()
                : DateTime.fromMillisecondsSinceEpoch(createdAt)),
            pay: 0,
            mode: rates.dispatcherMode,
          )
        : null;

    // Hisoblagich muvaffaqiyatli oshdi, ya'ni bir soniya oldin aloqa bor
    // edi. Shu sabab yozuvni `awaitOrQueue` bilan qo'yamiz: buyurtma
    // mahalliy keshda darhol paydo bo'ladi va ro'yxatda ko'rinadi.
    //
    // Rad etilgan yozuv endi JIM YO'QOLMAYDI - `awaitOrQueue` uni
    // `WriteRejected` qilib tashlaydi yoki kechroq `WriteFailures` oqimiga
    // yuboradi (qarang: utils/offline_write.dart).
    //
    // Qoladigan kichik xavf: hisoblagich oshgandan keyin ilova butunlay
    // yopilib qolsa, o'sha raqam ishlatilmay qoladi va raqamlarda bo'shliq
    // paydo bo'ladi (#57 dan keyin #59). Bu zararsiz - raqam faqat
    // identifikator, ketma-ketligi hisobotlarda ishlatilmaydi.
    // Buyurtma va uning birinchi tarix yozuvi BITTA yozuvda ketadi —
    // biri yozilib ikkinchisi qolib ketmasligi uchun.
    await awaitOrQueue(_scope.root.update({
      'orders/$orderId': {
        'id': orderId,
        'customerName': customerName.trim(),
        'customerPhone': normalizePhone(customerPhone),
        'address': address.trim(),
        if (deadline != null) 'deadline': deadline.millisecondsSinceEpoch,
        'deliveryType': deliveryType.key,
        'status': initialStatus.key,
        // Faol buyurtmalar alohida indeks orqali so'raladi - shu sabab
        // butun tarixni yuklash shart emas (qarang: streamActiveOrders).
        'active': true,
        'createdBy': createdBy,
        'createdByName': createdByName,
        // Navbatdan kelgan buyurtmada bu — buyurtma QURILMADA
        // yozilgan payt, serverga yetib kelgan payt emas. Aks holda
        // internetsiz ertalab yozilgan buyurtma kechqurungi
        // hisobotga tushib qolardi.
        'createdAt': createdAt ?? ServerValue.timestamp,
        'items': itemsMap,
        'itemCount': items.length,
        if (pickupLat != null && pickupLng != null) ...{
          'pickupLat': pickupLat,
          'pickupLng': pickupLng,
        },
        'totalPrice': totalPrice,
        // Oldindan to'lov ("Ishxonam qoidalari") — topshirishda faqat
        // qolgani so'raladi.
        if (prepaid > 0) 'prepaidAmount': prepaid,
        'lastActionAt': ServerValue.timestamp,
        'lastActionBy': createdBy,
        if (createCredit != null) 'createCredit': createCredit.toMap(),
        // Olib kelish uchun biriktirilgan dastavchik (dispetcher tanlagan).
        if (courierId != null && courierId.isNotEmpty) ...{
          'courierId': courierId,
          'courierName': courierName ?? '',
          'courierAt': ServerValue.timestamp,
        },
        if (trimmedComment.isNotEmpty)
          'comments': {
            '0': {
              'text': trimmedComment,
              'authorId': createdBy,
              'authorName': createdByName,
              'createdAt': ServerValue.timestamp,
            },
          },
      },
      'order_history/$historyKey': _historyEntry(orderId, {
        'type': 'order_created',
        'byEmployeeId': createdBy,
        'byName': createdByName,
        'at': ServerValue.timestamp,
        'toStatus': initialStatus.key,
      }),
      if (prepaid > 0)
        'order_history/${_newHistoryKey()}': _prepaymentEntry(
          orderId,
          amount: prepaid,
          method: prepaidMethod,
          byEmployeeId: createdBy,
          byName: createdByName,
          // Navbatdagi buyurtmada — pul olingan (qurilmada yozilgan) payt.
          at: createdAt,
        ),
    }));

    if (prepaid > 0) {
      _cash.collect(
        employeeId: createdBy,
        employeeName: createdByName,
        method: PayMethod.fromPaymentLabel(prepaidMethod),
        amount: prepaid,
        orderId: orderId,
        note: 'Oldindan to\'lov',
      );
    }

    if (createCredit != null) {
      _ledger.commit(LedgerBatch()
        ..create(createCredit.day, createdBy, createdByName,
            pay: createCredit.pay));
    }
  }

  /// Buyurtma darajasidagi (mahsulotlarga bog'liq bo'lmagan) holat
  /// o'zgarishlari uchun - hozircha faqat "Olib kelish -> Yuvishda"
  /// (Qabul qilindi) shu orqali amalga oshiriladi.
  ///
  /// [deadline] berilsa (buyurtmada muddat yo'q bo'lsa) shu yozuv bilan
  /// BIRGA belgilanadi — "Ishxonam qoidalari"dagi topshirish muddati.
  Future<void> advanceStatus({
    required Order order,
    required OrderStatus toStatus,
    required String byEmployeeId,
    required String byName,
    DateTime? deadline,
    double prepaid = 0,
    String prepaidMethod = '',
  }) async {
    final historyKey = _newHistoryKey();

    // "Olib kelish -> Yuvishda" = buyurtma sexga qabul qilindi. Kim qabul
    // qilgani belgilanadi - yetgazma statistikasi shundan hisoblanadi
    // (ilgari buning uchun butun tarix qidirilardi).
    final accepted = order.status == OrderStatus.olibKelish &&
        toStatus == OrderStatus.yuvishda;

    // Olib kelish ulushi — QABUL QILINGANDA (2026-12-10). Narx ma'lum
    // bo'lsa darhol yoziladi; o'lchanmagan bo'lsa 0 ("tez orada") va narx
    // aniqlanganda tuzatiladi ([_revisePickup]), topshirishda esa yakuniy
    // narx bilan solishtiriladi ([markDelivered]).
    final pickupSum = order.totalPrice > 0 ? order.totalPrice : 0.0;
    final pickup = accepted && order.pickupShare == null && _ledger.extended
        ? OrderShare(
            by: byEmployeeId,
            name: byName,
            day: dayKey(DateTime.now()),
            sum: pickupSum,
            pay: _ledger.rates.pickupPay(pickupSum),
            pct: _ledger.rates.pickupPct,
          )
        : null;

    await awaitOrQueue(_scope.root.update({
      if (pickup != null)
        'orders/${order.id}/pickupCredit': pickup.toMap(),
      'orders/${order.id}/status': toStatus.key,
      if (deadline != null && order.deadline == null)
        'orders/${order.id}/deadline': deadline.millisecondsSinceEpoch,
      if (toStatus == OrderStatus.yuvishda)
        'orders/${order.id}/washStartedAt': ServerValue.timestamp,
      // Olib kelish uchun biriktirish shu bosqich bilan tugaydi —
      // topshirishga keyin alohida biriktiriladi.
      if (accepted) ...{
        'orders/${order.id}/courierId': null,
        'orders/${order.id}/courierName': null,
        'orders/${order.id}/courierAt': null,
      },
      ...(accepted
              ? _stamp('pickedUp', byEmployeeId: byEmployeeId, byName: byName)
              : const <String, Object?>{})
          .map((k, v) => MapEntry('orders/${order.id}/$k', v)),
      ..._lastAction(byEmployeeId)
          .map((k, v) => MapEntry('orders/${order.id}/$k', v)),
      'order_history/$historyKey': _historyEntry(order.id, {
        'type': 'status_changed',
        'byEmployeeId': byEmployeeId,
        'byName': byName,
        'at': ServerValue.timestamp,
        'fromStatus': order.status.key,
        'toStatus': toStatus.key,
      }),
      // Olib kelishda olingan oldindan to'lov — qabul qilish bilan BIRGA.
      if (prepaid > 0) ...{
        'orders/${order.id}/prepaidAmount': ServerValue.increment(prepaid),
        'order_history/${_newHistoryKey()}': _prepaymentEntry(
          order.id,
          amount: prepaid,
          method: prepaidMethod,
          byEmployeeId: byEmployeeId,
          byName: byName,
        ),
      },
    }));

    if (prepaid > 0) {
      _cash.collect(
        employeeId: byEmployeeId,
        employeeName: byName,
        method: PayMethod.fromPaymentLabel(prepaidMethod),
        amount: prepaid,
        orderId: order.id,
        note: 'Oldindan to\'lov',
      );
    }
    if (pickup != null) {
      _ledger.commit(LedgerBatch()
        ..pickup(pickup.day, pickup.by, pickup.name,
            sum: pickup.sum, pay: pickup.pay));
    }
  }

  /// Narx o'zgargan bo'lsa — olib kelish ulushi yangi narxga moslanadi.
  ///
  /// Tranzaksiya ICHIDA, `totalPrice` hisoblangandan keyin chaqiriladi;
  /// o'zgargan bo'lsa (avvalgi, yangi) qaytaradi — ish hisobiga
  /// `onCommitted` da yoziladi. Topshirilgan buyurtma bu yerda
  /// tuzatilmaydi: yakuniy narx [markDelivered] da solishtiriladi.
  (OrderShare, OrderShare)? _revisePickup(Map<String, dynamic> map) {
    if (!_ledger.extended) return null;
    if (map['status'] == OrderStatus.yetgazildi.key) return null;
    final before = OrderShare.fromMap(map['pickupCredit']);
    if (before == null) return null;
    final total = (map['totalPrice'] as num?)?.toDouble() ?? 0;
    final sum = total > 0 ? total : 0.0;
    if (sum == before.sum) return null;
    final after = before.revised(sum);
    map['pickupCredit'] = after.toMap();
    return (before, after);
  }

  void _commitPickupRevision((OrderShare, OrderShare)? r) {
    if (r == null) return;
    _ledger.commit(LedgerBatch()
      ..revisePickup(r.$1, r.$2, today: dayKey(DateTime.now())));
  }

  /// Oldindan to'lov tarix yozuvi. Tushum hisoboti uni O'Z KUNIDA
  /// sanaydi (topshirishdagi summaga kirmaydi — qarang: markDelivered).
  Map<String, Object?> _prepaymentEntry(
    int orderId, {
    required double amount,
    required String method,
    required String byEmployeeId,
    required String byName,
    int? at,
  }) =>
      _historyEntry(orderId, {
        'type': 'prepayment',
        'byEmployeeId': byEmployeeId,
        'byName': byName,
        'at': at ?? ServerValue.timestamp,
        'amount': amount,
        'method': method,
        'note': 'Oldindan to\'lov: $method orqali ${formatSom(amount)}',
      });

  /// Bitta mahsulotning sexdagi holatini o'zgartiradi. Shu o'zgarish
  /// natijasida buyurtmadagi BARCHA mahsulot "Tayyor" bo'lib qolsa,
  /// buyurtmaning umumiy holati ham avtomatik "Yetgazishga tayyor"ga
  /// o'tadi (qo'lda tugma bosish shart emas).
  Future<void> updateItemStatus({
    required Order order,
    required OrderItem item,
    required ItemStatus toStatus,
    String? rewashReason,
    required String byEmployeeId,
    required String byName,
  }) async {
    final trimmedReason = rewashReason?.trim() ?? '';
    final ledgerOn = _ledger.enabled;
    final rates = _ledger.rates;
    final today = dayKey(DateTime.now());

    // Tranzaksiya ichida (SERVERDAGI holatdan) aniqlanadi. Tranzaksiya
    // bir necha marta ishlashi mumkin — har safar boshidan tozalanadi,
    // oxirgi (tasdiqlangan) ishlashning natijasi qoladi.
    ItemCredit? credited;
    ItemCredit? reversed;
    // Xizmatning hozirgi turi, o'lchami va narxi — qayta yuvish
    // yig'indisi uchun (eski kvitansiyalarda bu ma'lumot yo'q).
    ItemCredit? current;
    var changed = false;

    await _mutateOrder(
      orderId: order.id,
      byEmployeeId: byEmployeeId,
      historyEntry: {
        'type': 'item_status_changed',
        'byEmployeeId': byEmployeeId,
        'byName': byName,
        'at': ServerValue.timestamp,
        'fromStatus': item.status.key,
        'toStatus': toStatus.key,
        'itemProductName': item.productName,
        'itemKey': item.key,
        // Hajm tarixga ham yoziladi: xodimning kunlik ishi ("12 m² yuvdi")
        // shu yozuvlardan hisoblanadi — buyurtmani qayta yuklamasdan.
        if (item.hasNumericMeasure) 'quantity': item.quantity,
        if (item.unit != null) 'unit': item.unit!.key,
        if (trimmedReason.isNotEmpty) 'note': trimmedReason,
      },
      mutate: (map, items) {
        credited = null;
        reversed = null;
        current = null;
        changed = false;
        final existing = items[item.key];
        if (existing is! Map) return;
        final updated = Map<String, dynamic>.from(existing);
        // Boshqa xodim xizmatni allaqachon shu holatga o'tkazgan bo'lsa,
        // ishbayi IKKINCHI marta yozilmaydi.
        changed = updated['status'] != toStatus.key;
        updated['status'] = toStatus.key;
        if (trimmedReason.isNotEmpty) {
          updated['rewashReason'] = trimmedReason;
        }
        // Qayta yuvishga qaytgan xizmat yana navbatga turadi — keyingi
        // "Yuvish" bosilganda vaqt yangidan boshlanadi.
        if (toStatus == ItemStatus.qaytaYuvildi) {
          updated.remove('washStartedAt');
        }

        if (ledgerOn && changed) {
          final productId = updated['productId'] as String? ?? '';
          final unit = MeasureUnit.fromKey(updated['unit'] as String?);
          final rawQty = updated['quantity'];
          final qty = rawQty is num && rawQty > 0 ? rawQty.toDouble() : 0.0;
          final rawPrice = updated['price'];
          final price = rawPrice is num && rawPrice > 0 ? rawPrice.toDouble() : 0.0;
          current = ItemCredit(
            by: byEmployeeId,
            name: byName,
            day: today,
            pay: 0,
            unit: unit,
            quantity: qty,
            productId: productId,
            price: price,
          );
          switch (toStatus) {
            case ItemStatus.qadoqlashda:
              // Yuvildi — ishbayi yuvgan xodimga, bugungi kunga.
              credited = ItemCredit(
                by: byEmployeeId,
                name: byName,
                day: today,
                pay: rates.washPay(productId, unit, qty),
                unit: unit,
                quantity: qty,
                productId: productId,
                price: price,
              );
              updated['washCredit'] = credited!.toMap();
            case ItemStatus.tayyor:
              credited = ItemCredit(
                by: byEmployeeId,
                name: byName,
                day: today,
                pay: rates.packPay(productId, unit, qty),
                unit: unit,
                quantity: qty,
                productId: productId,
                price: price,
              );
              updated['packCredit'] = credited!.toMap();
            case ItemStatus.qaytaYuvildi:
              // Yuvgan xodimning shu xizmat uchun olgan ishbayi qaytarib
              // olinadi. Kvitansiya o'chiriladi — ikki marta olinmaydi.
              reversed = ItemCredit.fromMap(updated['washCredit']);
              updated.remove('washCredit');
              // Qaytarilgan kvitansiya saqlanadi (2026-12-10): xodimning
              // "Faoliyatim" ro'yxati asl yuvishni ham, ushlanmani ham
              // hisobdagidek ko'rsatadi.
              final back = reversed;
              if (back != null) {
                // Jarima ish hisobiga faqat kengaytirilgan rejimda yoziladi
                // ([LedgerBatch.fine]) — kvitansiyada ham shunday.
                final fine =
                    _ledger.extended ? _policies().rewashFineAmount : 0.0;
                updated['rewashedCredit'] = {
                  ...back.toMap(),
                  'rday': today,
                  if (fine > 0) 'fine': fine,
                };
              }
            case ItemStatus.navbatda:
            case ItemStatus.yuvilmoqda:
              break;
          }
        }
        items[item.key] = updated;

        // "Hammasi tayyor" tekshiruvi endi SERVERDAGI joriy holatdan
        // bajariladi. Ilgari u qurilmadagi eski nusxadan hisoblanardi:
        // ikki xodim bir vaqtda oxirgi ikki xizmatni tayyor deb belgilasa,
        // ikkalasi ham "hali hammasi tayyor emas" deb ko'rardi va buyurtma
        // sexda qotib qolardi.
        // Qayta yuvishga qaytarish - bu boshqalar bilishi kerak bo'lgan
        // hodisa, shuning uchun buyurtmada belgilanadi (bildirishnoma shu
        // maydondan quriladi, tarixdan emas).
        if (toStatus == ItemStatus.qaytaYuvildi) {
          map.addAll(_stamp(
            'lastRewash',
            byEmployeeId: byEmployeeId,
            byName: byName,
            note: trimmedReason.isNotEmpty
                ? '${item.productName} — $trimmedReason'
                : item.productName,
          ));
        }

        if (allItemsReady(items)) {
          if (map['status'] != OrderStatus.yetgazishgaTayyor.key) {
            map['status'] = OrderStatus.yetgazishgaTayyor.key;
            map.addAll(_stamp(
              'ready',
              byEmployeeId: byEmployeeId,
              byName: byName,
            ));
          }
        } else if (map['status'] == OrderStatus.yetgazishgaTayyor.key) {
          // Xizmat qayta yuvishga qaytarildi - buyurtma ham sexga qaytadi.
          map['status'] = OrderStatus.yuvishda.key;
          map['readyAt'] = null;
          map['readyBy'] = null;
          map['readyByName'] = null;
        }
      },
      onCommitted: () {
        if (!changed) return;
        final batch = LedgerBatch();
        final c = credited;
        if (c != null) {
          if (toStatus == ItemStatus.qadoqlashda) {
            batch.wash(c);
          } else {
            batch.pack(c);
          }
        }
        final r = reversed;
        if (r != null) {
          batch.rewash(today, r, item: current);
          // Qayta yuvish jarimasi — yuvgan xodimga (qoida yoqilgan bo'lsa).
          batch.fine(today, r.by, r.name, _policies().rewashFineAmount);
        }
        _ledger.commit(batch);

        if (toStatus == ItemStatus.qaytaYuvildi) {
          _warnWasher(
            order: order,
            item: item,
            reason: trimmedReason,
            washed: r,
            byEmployeeId: byEmployeeId,
            byName: byName,
          );
        }
      },
    );
  }

  /// Qayta yuvishga qaytgan xizmatni YUVGAN xodimni ogohlantiradi.
  ///
  /// Kim yuvgani xizmatdagi kvitansiyadan olinadi. Maosh hisobi
  /// yoqilishidan OLDIN yuvilgan xizmatlarda kvitansiya yo'q — ular uchun
  /// buyurtma tarixidan qidiriladi (bitta kichik, indeksli so'rov).
  void _warnWasher({
    required Order order,
    required OrderItem item,
    required String reason,
    required ItemCredit? washed,
    required String byEmployeeId,
    required String byName,
  }) {
    if (!_ledger.enabled) return;
    final fine = _policies().rewashFineAmount;
    WarningDraft draft(String id) => WarningDraft(
          employeeId: id,
          orderId: order.id,
          itemKey: item.key,
          productName: item.productName,
          reason: reason,
          byId: byEmployeeId,
          byName: byName,
          deduction: washed?.pay ?? 0,
          fine: id == byEmployeeId ? 0 : fine,
        );
    if (washed != null) {
      _ledger.warn(draft(washed.by));
      return;
    }
    unawaited(() async {
      try {
        final snap = await awaitOrFail(
          _scope
              .ref('order_history')
              .orderByChild('orderId')
              .equalTo(order.id)
              .get(),
          timeout: const Duration(seconds: 10),
        );
        final washer = lastWasherOf(_parseHistory(snap), item.key);
        if (washer == null) return;
        _ledger.warn(draft(washer));
        // Kvitansiyasiz (eski) xizmat: jarima tarixdan topilgan xodimga.
        if (fine > 0 && washer != byEmployeeId) {
          _ledger.commit(
              LedgerBatch()..fine(dayKey(DateTime.now()), washer, '', fine));
        }
      } catch (e) {
        debugPrint('Yuvgan xodim topilmadi: $e');
      }
    }());
  }

  /// "Yuvish" tugmasi: navbatdagi (yoki qayta yuvishga qaytgan) xizmatlar
  /// "Yuvilmoqda" holatiga o'tadi.
  ///
  /// Bir nechta xizmat BITTA tranzaksiyada o'tadi ("Hammasini yuvish").
  /// Holat SERVERDAGI joriy qiymatdan tekshiriladi: boshqa xodim shu
  /// xizmatni allaqachon yuvishga olgan bo'lsa, u qayta o'zgartirilmaydi.
  Future<void> startWash({
    required Order order,
    required List<OrderItem> items,
    required String byEmployeeId,
    required String byName,
  }) async {
    if (items.isEmpty) return;
    final keys = {for (final i in items) i.key};
    final started = <OrderItem>[];

    await awaitOrQueue(
        _scope.ref('orders/${order.id}').runTransaction((current) {
      if (current == null) return Transaction.abort();
      final map = Map<String, dynamic>.from(current as Map);
      final all = Map<String, dynamic>.from(asFirebaseMap(map['items']));
      started.clear();
      for (final key in keys) {
        final raw = all[key];
        if (raw is! Map) continue;
        final status = ItemStatus.fromKey(raw['status'] as String? ?? '');
        if (!status.awaitsWash) continue;
        final updated = Map<String, dynamic>.from(raw)
          ..['status'] = ItemStatus.yuvilmoqda.key
          ..['washStartedAt'] = ServerValue.timestamp;
        all[key] = updated;
        started.add(items.firstWhere((i) => i.key == key));
      }
      if (started.isEmpty) return Transaction.abort();
      map['items'] = all;
      map.addAll(_lastAction(byEmployeeId));
      return Transaction.success(map);
    }));

    if (started.isEmpty) return;
    await awaitOrQueue(_scope.root.update({
      for (final item in started)
        'order_history/${_newHistoryKey()}': _historyEntry(order.id, {
          'type': 'item_status_changed',
          'byEmployeeId': byEmployeeId,
          'byName': byName,
          'at': ServerValue.timestamp,
          'fromStatus': item.status.key,
          'toStatus': ItemStatus.yuvilmoqda.key,
          'itemProductName': item.productName,
          'itemKey': item.key,
          if (item.hasNumericMeasure) 'quantity': item.quantity,
          if (item.unit != null) 'unit': item.unit!.key,
        }),
    }));
  }

  /// BO'LIB TOPSHIRISH: tayyor xizmatlarning bir qismi buyurtmaning
  /// qolganidan oldin mijozga beriladi.
  ///
  /// Xizmat holati "Tayyor" bo'lib qoladi, faqat topshirilgani belgilanadi
  /// (`handedAt`) — ilovaning eski versiyalari ham uni to'g'ri ko'radi.
  /// Buyurtma ochiq qoladi; qolgan xizmatlar tayyor bo'lgach odatdagidek
  /// topshiriladi.
  ///
  /// [amount] — shu topshirishda olingan pul (0 — "keyin to'laydi").
  /// U `prepaidAmount` ga qo'shiladi va tarixga alohida yoziladi: kunlik
  /// tushum uni AYNAN shu kunga qo'shadi, oxirgi topshirishda esa
  /// mijozdan faqat qolgan qismi so'raladi.
  Future<void> handOverItems({
    required Order order,
    required List<OrderItem> items,
    required double amount,
    required String method,
    required String byEmployeeId,
    required String byName,
  }) async {
    if (items.isEmpty) return;
    final keys = {for (final i in items) i.key};
    final handed = <OrderItem>[];
    var applied = 0.0;
    // Dastavchik ulushi — AYNAN topshirilgan xizmatlar narxidan.
    var handedSum = 0.0;
    final today = dayKey(DateTime.now());
    // Ulush kvitansiyasi buyurtmada ham saqlanadi (2026-12-10). Kalit
    // tranzaksiyadan TASHQARIDA: qayta urinishda ham bitta yozuv.
    final shareKey = _newHistoryKey();
    OrderShare? deliverShare;

    // `markDelivered` bilan bir xil yo'l: aloqa sust bo'lsa ham mijoz
    // eshigi oldida ish to'xtamasin — o'zgarish qurilmada darhol
    // qo'llanadi va aloqa tiklanganda serverda qayta tekshiriladi.
    await _transact(_scope.ref('orders/${order.id}'), (current) {
      if (current == null) return Transaction.abort();
      final map = Map<String, dynamic>.from(current as Map);
      if (map['status'] == OrderStatus.yetgazildi.key) {
        return Transaction.abort();
      }
      final all = Map<String, dynamic>.from(asFirebaseMap(map['items']));
      handed.clear();
      handedSum = 0;
      for (final key in keys) {
        final raw = all[key];
        if (raw is! Map) continue;
        if (raw['status'] != ItemStatus.tayyor.key) continue;
        if ((raw['handedAt'] as num?) != null) continue;
        all[key] = Map<String, dynamic>.from(raw)
          ..['handedAt'] = ServerValue.timestamp
          ..['handedBy'] = byEmployeeId
          ..['handedByName'] = byName;
        handed.add(items.firstWhere((i) => i.key == key));
        final price = raw['price'];
        if (price is num && price > 0) handedSum += price;
      }
      if (handed.isEmpty) return Transaction.abort();

      // Olingan pul buyurtmaning qolgan qarzidan oshib ketmaydi.
      final total = sumItemPrices(all);
      final prepaid = (map['prepaidAmount'] as num?)?.toDouble() ?? 0;
      final open = (total - prepaid).clamp(0, double.infinity).toDouble();
      applied = amount <= 0 ? 0 : (amount > open ? open : amount);
      if (applied > 0) map['prepaidAmount'] = prepaid + applied;

      deliverShare = null;
      if (_ledger.enabled) {
        final rates = _ledger.rates;
        final share = OrderShare(
          by: byEmployeeId,
          name: byName,
          day: today,
          sum: handedSum,
          pay: rates.courierPay(handedSum),
          pct: rates.courierPct,
        );
        deliverShare = share;
        map['deliverCredits'] = {
          ...asFirebaseMap(map['deliverCredits']),
          shareKey: {...share.toMap(), 'at': ServerValue.timestamp},
        };
      }

      map['items'] = all;
      map.addAll(_lastAction(byEmployeeId));
      return Transaction.success(map);
    }, onCommitted: () {
      // Olingan pul — topshirgan xodimning qo'liga (kassaga topshirguncha).
      if (applied > 0) {
        _cash.collect(
          employeeId: byEmployeeId,
          employeeName: byName,
          method: PayMethod.fromPaymentLabel(method),
          amount: applied,
          orderId: order.id,
          note: 'Bo\'lib topshirish',
        );
      }
      if (!_ledger.enabled) return;
      _ledger.commit(LedgerBatch()
        ..deliver(today, byEmployeeId, byName,
            sum: handedSum,
            pay: deliverShare?.pay ?? _ledger.rates.courierPay(handedSum)));
    });

    if (handed.isEmpty) return;
    final names = handed.map((i) => i.productName).join(', ');
    await awaitOrQueue(_scope
        .ref('order_history/${_newHistoryKey()}')
        .set(_historyEntry(order.id, {
          'type': 'partial_delivery',
          'byEmployeeId': byEmployeeId,
          'byName': byName,
          'at': ServerValue.timestamp,
          'amount': applied,
          'method': method,
          'note': applied > 0
              ? '${handed.length} ta xizmat topshirildi ($names) · '
                  '$method orqali ${formatSom(applied)}'
              : '${handed.length} ta xizmat topshirildi ($names)',
        })));
  }

  /// Mavjud buyurtmaga yangi mahsulot(lar) qo'shadi - Yuvish yoki Olib
  /// kelish bo'limidan "Mahsulot qo'shish" orqali. Tranzaksiya orqali
  /// ishlaydi, shunda ikki xodim bir vaqtda mahsulot qo'shsa ham kalitlar
  /// to'qnashmaydi.
  Future<void> addItemsToOrder({
    required int orderId,
    required List<NewOrderItemDraft> items,
    required String createdBy,
    required String createdByName,
  }) async {
    if (items.isEmpty) return;
    final ref = _scope.ref('orders/$orderId');
    (OrderShare, OrderShare)? pickupRevision;
    // Tranzaksiya server bilan ishlaydi (bir vaqtda ikki xodim xizmat
    // qo'shsa kalitlar to'qnashmasligi uchun) - aloqa bo'lmasa uzoq
    // kutmay, tushunarli xatolik bilan qaytamiz.
    await awaitOrFail(ref.runTransaction((current) {
      // Har urinishda qaytadan: oxirgi (qabul qilingan) urinish hisoblanadi.
      pickupRevision = null;
      if (current == null) return Transaction.success(current);
      final map = Map<String, dynamic>.from(current as Map);
      final existingItems = asFirebaseMap(map['items']);

      var maxKey = 0;
      for (final key in existingItems.keys) {
        final n = int.tryParse(key) ?? 0;
        if (n > maxKey) maxKey = n;
      }

      var totalPrice = (map['totalPrice'] as num?)?.toDouble() ?? 0;
      final newItemsMap = Map<String, dynamic>.from(existingItems);
      for (var i = 0; i < items.length; i++) {
        final draft = items[i];
        final index = maxKey + i + 1;
        newItemsMap['$index'] = draft.toFirebase(
          itemId: '$orderId/$index',
          createdBy: createdBy,
        );
        totalPrice += draft.price;
      }

      map.addAll(_lastAction(createdBy));
      map['items'] = newItemsMap;
      map['totalPrice'] = totalPrice;
      map['itemCount'] = newItemsMap.length;
      pickupRevision = _revisePickup(map);
      return Transaction.success(map);
    }));
    _commitPickupRevision(pickupRevision);

    await awaitOrQueue(_scope
        .ref('order_history/${_newHistoryKey()}')
        .set(_historyEntry(orderId, {
          'type': 'item_updated',
          'byEmployeeId': createdBy,
          'byName': createdByName,
          'at': ServerValue.timestamp,
          'note': items.length == 1
              ? '${items.first.productName} qo\'shildi'
              : '${items.length} ta mahsulot qo\'shildi',
        })));
  }

  /// Buyurtmani TRANZAKSIYA orqali o'zgartiradi.
  ///
  /// NEGA TRANZAKSIYA: ilgari bu amallar umumiy narxni qurilmadagi ESKI
  /// nusxadan hisoblab (`order.totalPrice - item.price + price`), natijani
  /// to'liq qayta yozardi. Ikki xodim bir buyurtmaning ikki xil xizmatini
  /// bir vaqtda o'lchasa, keyingi yozuv birinchisini bekor qilardi va
  /// narx noto'g'ri qolardi.
  ///
  /// Tranzaksiya har safar SERVERDAGI joriy holatdan o'qiydi, shuning
  /// uchun bunday to'qnashuv bo'lmaydi. Oflayn ham ishlaydi: Firebase
  /// o'zgarishni darhol mahalliy qo'llaydi va aloqa tiklanganda server
  /// tomonida qayta hisoblab yuboradi.
  Future<void> _mutateOrder({
    required int orderId,
    required String byEmployeeId,
    required Map<String, Object?> historyEntry,
    required void Function(Map<String, dynamic> order, Map<String, dynamic> items)
        mutate,
    void Function()? onCommitted,
  }) async {
    final ref = _scope.ref('orders/$orderId');
    (OrderShare, OrderShare)? pickupRevision;

    await _transact(ref, (current) {
      // Buyurtma o'chirilgan bo'lsa qayta yaratib yubormaymiz.
      if (current == null) return Transaction.abort();

      final map = Map<String, dynamic>.from(current as Map);
      final items = Map<String, dynamic>.from(asFirebaseMap(map['items']));

      mutate(map, items);

      map['items'] = items;
      map['totalPrice'] = sumItemPrices(items);
      map['itemCount'] = items.length;
      map.addAll(_lastAction(byEmployeeId));
      // Narx o'zgarishi (o'lchash, xizmat o'chirish) olib kelish ulushiga.
      pickupRevision = _revisePickup(map);

      return Transaction.success(map);
    }, onCommitted: () {
      _commitPickupRevision(pickupRevision);
      onCommitted?.call();
    });

    // Tarix ALOHIDA yoziladi: tranzaksiya faqat o'z tuguni ichiga yoza
    // oladi, tarix esa endi boshqa tugunda. Nazariy jihatdan tranzaksiya
    // bekor bo'lib tarix yozilib qolishi mumkin — audit jurnali uchun bu
    // zararsiz (ortiqcha yozuv, yo'qolgan yozuv emas).
    await awaitOrQueue(_scope
        .ref('order_history/${_newHistoryKey()}')
        .set(_historyEntry(orderId, historyEntry)));
  }

  /// Xizmatning o'lchamini (va ixtiyoriy ravishda mahsulot turini)
  /// yangilaydi. [newProductId]/[newProductName] berilsa xizmat turi ham
  /// almashadi - masalan "Gilam" o'rniga "Palos" tanlansa.
  Future<void> updateItemMeasurement({
    required Order order,
    required OrderItem item,
    required String hajm,
    required double price,
    required MeasureUnit unit,
    required double quantity,
    String? newProductId,
    String? newProductName,
    required String byEmployeeId,
    required String byName,
  }) async {
    final productChanged =
        newProductName != null && newProductName != item.productName;
    final oldLabel = item.isMeasured
        ? '${item.hajm} (${formatSom(item.price)})'
        : 'o\'lchanmagan';
    // Xizmat yuvilgandan KEYIN o'lchangan yoki o'lchami tuzatilgan bo'lsa,
    // yuvgan xodimning ishbayi yangi o'lchamga moslanadi (o'sha kuni).
    ItemCredit? creditBefore;
    ItemCredit? creditAfter;

    await _mutateOrder(
      orderId: order.id,
      byEmployeeId: byEmployeeId,
      historyEntry: {
        'type': 'item_updated',
        'byEmployeeId': byEmployeeId,
        'byName': byName,
        'at': ServerValue.timestamp,
        'itemProductName': newProductName ?? item.productName,
        'itemKey': item.key,
        'note': productChanged
            ? '${item.productName} → $newProductName · $oldLabel → $hajm (${formatSom(price)})'
            : '$oldLabel → $hajm (${formatSom(price)})',
      },
      mutate: (map, items) {
        final existing = items[item.key];
        if (existing is! Map) return;
        final updated = Map<String, dynamic>.from(existing);
        updated['hajm'] = hajm;
        updated['price'] = price;
        updated['unit'] = unit.key;
        updated['quantity'] = quantity;
        if (newProductId != null) updated['productId'] = newProductId;
        if (newProductName != null) updated['productName'] = newProductName;

        creditBefore = null;
        creditAfter = null;
        final washed = ItemCredit.fromMap(updated['washCredit']);
        if (washed != null && _ledger.enabled) {
          final productId = updated['productId'] as String? ?? '';
          final revised = ItemCredit(
            by: washed.by,
            name: washed.name,
            day: washed.day,
            pay: _ledger.rates.washPay(productId, unit, quantity),
            unit: unit,
            quantity: quantity,
            productId: productId,
            price: price,
          );
          if (revised.pay != washed.pay ||
              revised.unit != washed.unit ||
              revised.quantity != washed.quantity ||
              revised.price != washed.price ||
              revised.productId != washed.productId) {
            creditBefore = washed;
            creditAfter = revised;
            updated['washCredit'] = revised.toMap();
          }
        }
        items[item.key] = updated;
      },
      onCommitted: () {
        final before = creditBefore;
        final after = creditAfter;
        if (before == null || after == null) return;
        _ledger.commit(LedgerBatch()
          ..reviseWash(before, after, today: dayKey(DateTime.now())));
      },
    );
  }

  /// Buyurtmadan bitta xizmatni butunlay o'chiradi va umumiy narxni
  /// qayta hisoblaydi. Xizmat kalitlari qayta raqamlanmaydi - qolgan
  /// xizmatlarning ID raqami ("6/2") o'zgarmasligi kerak.
  Future<void> deleteItem({
    required Order order,
    required OrderItem item,
    required String byEmployeeId,
    required String byName,
  }) async {
    await _mutateOrder(
      orderId: order.id,
      byEmployeeId: byEmployeeId,
      historyEntry: {
        'type': 'item_deleted',
        'byEmployeeId': byEmployeeId,
        'byName': byName,
        'at': ServerValue.timestamp,
        'itemProductName': item.productName,
        'itemKey': item.key,
        'note': item.isMeasured
            ? '${item.productName} (${item.hajm}) o\'chirildi'
            : '${item.productName} o\'chirildi',
      },
      mutate: (map, items) => items.remove(item.key),
    );
  }

  /// Topshirish sanasini belgilaydi - buyurtma qabul qilinayotganda
  /// (sana majburiy bo'lgan bosqichda) ishlatiladi.
  Future<void> setDeadline({
    required int orderId,
    required DateTime deadline,
    required String byEmployeeId,
    required String byName,
  }) async {
    final historyKey = _newHistoryKey();
    await awaitOrQueue(_scope.root.update({
      'orders/$orderId/deadline': deadline.millisecondsSinceEpoch,
      ..._lastAction(byEmployeeId)
          .map((k, v) => MapEntry('orders/$orderId/$k', v)),
      'order_history/$historyKey': _historyEntry(orderId, {
        'type': 'item_updated',
        'byEmployeeId': byEmployeeId,
        'byName': byName,
        'at': ServerValue.timestamp,
        'note':
            'Topshirish sanasi belgilandi: ${deadline.day.toString().padLeft(2, '0')}.'
                '${deadline.month.toString().padLeft(2, '0')}.${deadline.year}',
      }),
    }));
  }

  /// Dastavchik "Olib kelish" bosqichida turgan buyurtma uchun GPS
  /// koordinatalarini saqlaydi - "Qabul qilindi" tugmasi shundan keyingina
  /// faollashadi.
  Future<void> savePickupLocation({
    required int orderId,
    required double latitude,
    required double longitude,
  }) async {
    await awaitOrQueue(_scope.ref('orders/$orderId').update({
      'pickupLat': latitude,
      'pickupLng': longitude,
    }));
  }

  Future<void> addItemComment({
    required int orderId,
    required String itemKey,
    required String text,
    required String authorId,
    required String authorName,
  }) async {
    final ref = _scope.ref('orders/$orderId/items/$itemKey/comments').push();
    await ref.set({
      'text': text.trim(),
      'authorId': authorId,
      'authorName': authorName,
      'createdAt': ServerValue.timestamp,
    });
  }

  /// Yetgazma bo'limida "Yetgazildi" bosilib, to'lov kiritilgach chaqiriladi.
  /// Yetgazildi deb belgilaydi. To'liq summa olinmagan bo'lsa, farq
  /// [debtAmount] (mijoz keyin to'laydi) yoki [discountAmount] (kechirildi)
  /// sifatida aniq yoziladi - taxmin qilinmaydi, chunki ikkalasining
  /// moliyaviy ma'nosi butunlay boshqa.
  /// [shortfallIsDiscount] — yetmagan qismni kechirishmi (`true`) yoki
  /// qarz deb yozishmi (`false`). SUMMANI esa server o'zi hisoblaydi.
  ///
  /// NEGA TRANZAKSIYA: farq buyurtmaning SERVERDAGI joriy narxidan
  /// olinadi, dastavchik oynani ochganda ko'rgan narxdan emas. Dastavchik
  /// mijoz oldida turganda sexdagi xodim buyurtmaga yangi xizmat qo'shishi
  /// mumkin — eski narxdan hisoblansa, o'sha farq hech qayerda qayd
  /// etilmay yo'qolib ketardi.
  Future<void> markDelivered({
    required Order order,
    required String paymentMethod,
    required double paymentAmount,
    required bool shortfallIsDiscount,
    required String byEmployeeId,
    required String byName,
  }) async {
    // Haqiqatda olingan summa tranzaksiya ichida hisoblanadi — tarixga
    // AYNAN shu yoziladi (so'ralgan emas).
    var received = paymentAmount;

    // Maosh ulushlari — tranzaksiya ichida, SERVERDAGI holatdan:
    //  * dastavchik: hali berilmagan (shu payt topshirilgan) xizmatlar
    //    narxidan foiz;
    //  * dispetcher (foiz rejimi): buyurtmaning YAKUNIY narxidan foiz,
    //    buyurtmani yaratgan xodimga.
    final today = dayKey(DateTime.now());
    var deliverSum = 0.0;
    var orderTotal = 0.0;
    var creatorId = '';
    var creatorName = '';
    var pickerId = '';
    var pickerName = '';
    CreateCredit? createCredit;
    // Ulush kvitansiyalari (2026-12-10) — tranzaksiya ichida aniqlanadi.
    final shareKey = _newHistoryKey();
    var deliverPay = 0.0;
    OrderShare? dispatchShare;
    OrderShare? pickupBefore;
    OrderShare? pickupAfter;
    OrderShare? pickupLegacy;

    await _transact(_scope.ref('orders/${order.id}'), (current) {
      if (current == null) return Transaction.abort();
      final map = Map<String, dynamic>.from(current as Map);

      // Allaqachon yetgazilgan bo'lsa qayta yozmaymiz - aks holda
      // ikkinchi bosish to'lovni ustiga yozib yuborardi.
      if (map['status'] == OrderStatus.yetgazildi.key) {
        return Transaction.abort();
      }

      final items = Map<String, dynamic>.from(asFirebaseMap(map['items']));
      deliverSum = 0;
      for (final raw in items.values) {
        if (raw is! Map || (raw['handedAt'] as num?) != null) continue;
        final price = raw['price'];
        if (price is num && price > 0) deliverSum += price;
      }
      orderTotal = sumItemPrices(items);
      creatorId = map['createdBy'] as String? ?? '';
      creatorName = map['createdByName'] as String? ?? '';
      createCredit = CreateCredit.fromMap(map['createCredit']);
      // Olib kelgan dastavchik (faqat "Olib kelish" turidagi buyurtmada).
      pickerId = map['pickedUpBy'] as String? ?? '';
      pickerName = map['pickedUpByName'] as String? ?? '';

      // Ulush kvitansiyalari: topshirish, olib kelish (yakuniy narx bilan
      // solishtiriladi) va dispetcher. Ish hisobiga AYNAN shular yoziladi.
      final rates = _ledger.rates;
      deliverPay = rates.courierPay(deliverSum);
      dispatchShare = null;
      pickupBefore = null;
      pickupAfter = null;
      pickupLegacy = null;
      if (_ledger.enabled) {
        map['deliverCredits'] = {
          ...asFirebaseMap(map['deliverCredits']),
          shareKey: {
            ...OrderShare(
              by: byEmployeeId,
              name: byName,
              day: today,
              sum: deliverSum,
              pay: deliverPay,
              pct: rates.courierPct,
            ).toMap(),
            'at': ServerValue.timestamp,
          },
        };
        final paidAtCreation = createCredit != null &&
            createCredit!.mode == DispatcherMode.fixed &&
            createCredit!.pay > 0;
        if (!paidAtCreation && creatorId.isNotEmpty) {
          final pay = rates.dispatchPay(orderTotal);
          if (pay > 0 || rates.dispatcherValue > 0) {
            final share = OrderShare(
              by: creatorId,
              name: creatorName,
              day: today,
              sum: orderTotal,
              pay: pay,
              pct: rates.dispatcherMode == DispatcherMode.percent
                  ? rates.dispatcherValue
                  : 0,
            );
            dispatchShare = share;
            map['dispatchCredit'] = share.toMap();
          }
        }
      }
      if (_ledger.extended) {
        final stored = OrderShare.fromMap(map['pickupCredit']);
        if (stored != null) {
          // Qabul qilinganda yozilgan — yakuniy narxga moslanadi.
          if (stored.sum != orderTotal) {
            final revised = stored.revised(orderTotal);
            pickupBefore = stored;
            pickupAfter = revised;
            map['pickupCredit'] = revised.toMap();
          }
        } else if (pickerId.isNotEmpty && rates.pickupPct > 0) {
          // 2026-12-10 dan OLDIN olib kelingan — ulush shu yerda.
          final share = OrderShare(
            by: pickerId,
            name: pickerName,
            day: today,
            sum: orderTotal,
            pay: rates.pickupPay(orderTotal),
            pct: rates.pickupPct,
          );
          pickupLegacy = share;
          map['pickupCredit'] = share.toMap();
        }
      }
      // Bo'lib topshirishda oldindan olingan pul — mijozdan faqat qolgan
      // qismi so'raladi va farq (qarz/skidka) shu qoldiqdan hisoblanadi.
      final prepaid = (map['prepaidAmount'] as num?)?.toDouble() ?? 0;
      final total = sumItemPrices(items);
      final due = total - prepaid;
      final settlement = splitDeliveryPayment(
        orderTotal: due > 0 ? due : 0,
        paid: paymentAmount,
        shortfallIsDiscount: shortfallIsDiscount,
      );

      // Hali berilmagan xizmatlar shu payt topshirildi.
      for (final entry in items.entries.toList()) {
        final raw = entry.value;
        if (raw is! Map || (raw['handedAt'] as num?) != null) continue;
        items[entry.key] = Map<String, dynamic>.from(raw)
          ..['handedAt'] = ServerValue.timestamp
          ..['handedBy'] = byEmployeeId
          ..['handedByName'] = byName;
      }
      map['items'] = items;

      map['status'] = OrderStatus.yetgazildi.key;
      // Buyurtma operatsion oqimdan chiqdi - endi faol ro'yxatga
      // qo'shilmaydi va kundalik yuklamaga ta'sir qilmaydi.
      map['active'] = false;
      map['paymentMethod'] = paymentMethod;
      // Jami olingan: oldindan + hozir.
      map['paymentAmount'] = prepaid + settlement.paid;
      // Yetkazish lahzasidagi summa. `paymentAmount` keyin qarz to'langan
      // sari o'sadi, bu esa o'zgarmaydi - daromadni "qaysi kuni pul
      // olindi" bo'yicha hisoblash uchun aynan shu kerak. Oldindan
      // olingan qism bu yerga KIRMAYDI — u o'z kunida alohida sanalgan.
      map['deliveryPaidAmount'] = settlement.paid;
      received = settlement.paid;
      map['debtAmount'] = settlement.debt;
      map['discountAmount'] = settlement.discount;

      final parts = <String>[
        '$paymentMethod orqali ${formatSom(settlement.paid)} qabul qilindi',
        if (settlement.debt > 0)
          'qarz: ${formatSom(settlement.debt)}',
        if (settlement.discount > 0)
          'skidka: ${formatSom(settlement.discount)}',
      ];

      // Kim yetkazgani buyurtmada belgilanadi — yetgazma statistikasi va
      // bildirishnoma shu maydondan quriladi, butun tarixni yuklamasdan.
      map.addAll(_stamp(
        'delivered',
        byEmployeeId: byEmployeeId,
        byName: byName,
        note: parts.join(' · '),
      ));
      map.addAll(_lastAction(byEmployeeId));

      return Transaction.success(map);
    }, onCommitted: () {
      // Olingan pul — topshirgan xodimning qo'liga (kassaga topshirguncha).
      if (received > 0) {
        _cash.collect(
          employeeId: byEmployeeId,
          employeeName: byName,
          method: PayMethod.fromPaymentLabel(paymentMethod),
          amount: received,
          orderId: order.id,
        );
      }
      if (!_ledger.enabled) return;
      final batch = LedgerBatch()
        ..deliver(today, byEmployeeId, byName,
            sum: deliverSum, pay: deliverPay);
      // Olib kelish ulushi — olib kelgan dastavchikka: qabul qilinganda
      // yozilgani yakuniy narxga tuzatiladi; eski buyurtmada — shu yerda.
      final before = pickupBefore;
      final after = pickupAfter;
      if (before != null && after != null) {
        batch.revisePickup(before, after, today: today);
      }
      final legacy = pickupLegacy;
      if (legacy != null) {
        batch.pickup(today, legacy.by, legacy.name,
            sum: legacy.sum, pay: legacy.pay);
      }
      // Dispetcher ulushi — TOPSHIRILGANDA (qat'iy yoki foiz). 2026-12
      // dan oldin yaratilganda "har buyurtmaga N so'm" olgan buyurtma
      // uchun IKKINCHI marta yozilmaydi.
      final dispatch = dispatchShare;
      if (dispatch != null) {
        batch.dispatch(today, dispatch.by, dispatch.name,
            sum: dispatch.sum, pay: dispatch.pay);
      }
      _ledger.commit(batch);
    });

    // Tarix alohida tugunda — tranzaksiya u yerga yoza olmaydi.
    //
    // Taqsimot (qarz/skidka) tranzaksiya ICHIDA, serverdagi joriy narxdan
    // hisoblanadi va tashqariga chiqmaydi. Shu sabab tarixga olingan
    // summa yoziladi; to'liq taqsimot buyurtmaning o'zida ko'rinadi.
    await awaitOrQueue(_scope
        .ref('order_history/${_newHistoryKey()}')
        .set(_historyEntry(order.id, {
          'type': 'status_changed',
          'byEmployeeId': byEmployeeId,
          'byName': byName,
          'at': ServerValue.timestamp,
          'fromStatus': order.status.key,
          'toStatus': OrderStatus.yetgazildi.key,
          // Summa alohida maydonda — xodimning kunlik hisoboti uchun.
          // Tushum hisobi buni SANAMAYDI (u buyurtmaning o'zidagi
          // `deliveryPaidAmount` dan olinadi), shuning uchun ikki marta
          // qo'shilmaydi.
          'amount': received,
          'method': paymentMethod,
          'note': '$paymentMethod orqali ${formatSom(received)} qabul qilindi',
        })));
  }

  /// Qarzni to'liq yoki qisman yopadi - qarzdorlar ro'yxatidan
  /// "To'lov qabul qilish" orqali chaqiriladi.
  Future<void> settleDebt({
    required Order order,
    required double amount,
    required String method,
    required String byEmployeeId,
    required String byName,
  }) async {
    // Haqiqatda olingan summa tranzaksiya ichida hisoblanadi (qarzdan
    // ortiq to'lov qabul qilinmaydi). Uni tashqariga chiqaramiz -
    // tarixga so'ralgan emas, AYNAN OLINGAN summa yozilishi kerak.
    var appliedAmount = 0.0;

    // Tranzaksiya, chunki bu yerda ikkita PUL maydoni oshiriladi/kamaytiriladi.
    // Ilgari ular qurilmadagi eski nusxadan hisoblanardi - ikki joydan bir
    // vaqtda qarz yopilsa, bittasining to'lovi yo'qolardi.
    //
    // Qancha olinishi ham SERVERDAGI qarzdan kelib chiqadi: shu bilan qarz
    // manfiy songa tushib ketmaydi.
    await _transact(_scope.ref('orders/${order.id}'), (current) {
      if (current == null) return Transaction.abort();
      final map = Map<String, dynamic>.from(current as Map);

      final currentDebt = (map['debtAmount'] as num?)?.toDouble() ?? 0;
      if (currentDebt <= 0) {
        // Boshqa birov allaqachon yopib bo'lgan - ikki marta yozmaymiz.
        return Transaction.abort();
      }

      final payment = applyDebtPayment(
        currentDebt: currentDebt,
        currentPaid: (map['paymentAmount'] as num?)?.toDouble() ?? 0,
        amount: amount,
      );
      final applied = payment.applied;
      appliedAmount = applied;
      final remaining = payment.remainingDebt;

      map['debtAmount'] = remaining;
      map['paymentAmount'] = payment.totalPaid;
      map.addAll(_stamp(
        'lastDebtPayment',
        byEmployeeId: byEmployeeId,
        byName: byName,
        note: remaining > 0
            ? '$method orqali ${formatSom(applied)} qarz to\'landi · qoldi: ${formatSom(remaining)}'
            : '$method orqali ${formatSom(applied)} - qarz to\'liq yopildi',
      ));
      map.addAll(_lastAction(byEmployeeId));

      return Transaction.success(map);
    }, onCommitted: () {
      // Qarz puli — qabul qilgan xodimning qo'liga.
      if (appliedAmount > 0) {
        _cash.collect(
          employeeId: byEmployeeId,
          employeeName: byName,
          method: PayMethod.fromPaymentLabel(method),
          amount: appliedAmount,
          orderId: order.id,
          note: 'Qarz to\'lovi',
        );
      }
    });

    // Tarix alohida tugunda. Aniq qolgan qarz tranzaksiya ichida
    // hisoblanadi, shuning uchun tarixga kiritilgan summa yoziladi.
    await awaitOrQueue(_scope
        .ref('order_history/${_newHistoryKey()}')
        .set(_historyEntry(order.id, {
          'type': 'debt_settled',
          'byEmployeeId': byEmployeeId,
          'byName': byName,
          'at': ServerValue.timestamp,
          // Summa va usul ALOHIDA maydonlarda. Ilgari ular faqat izoh
          // matni ichida edi va hisobot ularni o'qiy olmasdi - natijada
          // qarz to'lovi daromadga umuman tushmasdi.
          'amount': appliedAmount,
          'method': method,
          'note':
              '$method orqali ${formatSom(appliedAmount)} qabul qilindi',
        })));
  }

  Future<void> addComment({
    required int orderId,
    required String text,
    required String authorId,
    required String authorName,
  }) async {
    final ref = _scope.ref('orders/$orderId/comments').push();
    await ref.set({
      'text': text.trim(),
      'authorId': authorId,
      'authorName': authorName,
      'createdAt': ServerValue.timestamp,
    });
  }

  /// Telefon raqami bo'yicha mijozning OXIRGI buyurtmasini topadi — yangi
  /// buyurtmada ism, manzil va GPS avtomatik to'ldirilishi uchun.
  ///
  /// So'rov `customerPhone` indeksiga tayanadi va bitta yozuv qaytaradi.
  /// INDEKSSIZ bunday so'rov butun buyurtmalar ro'yxatini yuklab
  /// yuborardi — shuning uchun [indexReady] (baza qoidalari yangilangani)
  /// `false` bo'lsa umuman yuborilmaydi.
  Future<Order?> lastOrderOfCustomer(
    String phone, {
    required bool indexReady,
  }) async {
    final orders =
        await ordersOfCustomer(phone, indexReady: indexReady, limit: 1);
    return orders.isEmpty ? null : orders.first;
  }

  /// Mijozning oxirgi [limit] ta buyurtmasi (yangisi birinchi) — qidiruvda
  /// topshirilgan eski buyurtmalarni topish uchun. [lastOrderOfCustomer]
  /// dagi kabi faqat indeks tayyor bo'lsa so'raladi.
  Future<List<Order>> ordersOfCustomer(
    String phone, {
    required bool indexReady,
    int limit = 20,
  }) async {
    final normalized = normalizePhone(phone);
    if (!indexReady || normalized.length != 12) return const [];
    final snap = await awaitOrFail(
      _scope
          .ref('orders')
          .orderByChild('customerPhone')
          .equalTo(normalized)
          .limitToLast(limit)
          .get(),
      timeout: const Duration(seconds: 8),
    );
    return _parse(snap)..sort((a, b) => b.createdAt.compareTo(a.createdAt));
  }

  /// Bitta buyurtmani raqami bo'yicha bir marta o'qiydi (qidiruvda —
  /// qurilmada yo'q, masalan allaqachon topshirilgan buyurtma).
  Future<Order?> fetchOrder(int orderId) async {
    final snap = await awaitOrFail(
      _scope.ref('orders/$orderId').get(),
      timeout: const Duration(seconds: 8),
    );
    final raw = snap.value;
    return raw is Map ? Order.fromMap('$orderId', raw) : null;
  }

  /// Dastavchik biriktirish yoki olib tashlash ([courierId] bo'sh).
  ///
  /// Biriktirilgan buyurtmani faqat o'sha dastavchik ko'radi; bo'sh
  /// bo'lsa — hamma dastavchikka ko'rinadi. "Yubor va kutma": internet
  /// bo'lmasa navbatda turadi, ekranda darhol ko'rinadi.
  Future<void> assignCourier({
    required Order order,
    String courierId = '',
    String courierName = '',
    required String byEmployeeId,
  }) async {
    final base = 'orders/${order.id}';
    final clear = courierId.isEmpty;
    await awaitOrQueue(_scope.root.update({
      '$base/courierId': clear ? null : courierId,
      '$base/courierName': clear ? null : courierName,
      '$base/courierAt': clear ? null : ServerValue.timestamp,
      ..._lastAction(byEmployeeId).map((k, v) => MapEntry('$base/$k', v)),
    }));
  }

  /// Buyurtmani o'chiradi. Yaratilganda dispetcherga yozilgan ulush
  /// (bo'lsa) qaytarib olinadi — o'chirilgan buyurtma uchun to'lanmaydi.
  Future<void> deleteOrder(Order order) async {
    await awaitOrQueue(_scope.ref('orders/${order.id}').remove());
    final today = dayKey(DateTime.now());
    final batch = LedgerBatch();
    final credit = order.createCredit;
    if (credit != null) batch.uncreate(credit, today: today);
    // Olib kelish ulushi qabul qilinganda yozilgan — buyurtma bekor
    // qilinsa qaytariladi (tushum bo'lmaydi).
    final pickup = order.pickupShare;
    if (pickup != null && _ledger.extended) {
      batch.unpickup(pickup, today: today);
    }
    _ledger.commit(batch);
  }

  /// Buyurtmaning asosiy ma'lumotlarini tahrirlaydi (mahsulotlar, holat va
  /// tarixga tegmaydi). Muddat ixtiyoriy - null berilsa o'chiriladi.
  Future<void> updateOrderDetails({
    required int orderId,
    required String customerName,
    required String customerPhone,
    required String address,
    required DateTime? deadline,
    required DeliveryType deliveryType,
  }) async {
    await awaitOrQueue(_scope.ref('orders/$orderId').update({
      'customerName': customerName.trim(),
      'customerPhone': normalizePhone(customerPhone),
      'address': address.trim(),
      'deadline': deadline?.millisecondsSinceEpoch,
      'deliveryType': deliveryType.key,
    }));
  }
}

/// Xizmatni oxirgi marta kim yuvgani (qadoqlashga o'tkazgani) — buyurtma
/// tarixidan. Maosh hisobi yoqilishidan oldin yuvilgan xizmatlar uchun.
String? lastWasherOf(List<OrderHistoryEntry> history, String itemKey) {
  String? washer;
  var at = -1;
  for (final h in history) {
    if (h.type != 'item_status_changed' ||
        h.toStatus != ItemStatus.qadoqlashda.key ||
        h.itemKey != itemKey ||
        h.byEmployeeId.isEmpty) {
      continue;
    }
    if (h.at >= at) {
      at = h.at;
      washer = h.byEmployeeId;
    }
  }
  return washer;
}
