import 'dart:async';

import 'package:firebase_database/firebase_database.dart';
import 'package:flutter/foundation.dart';

import '../models/payroll.dart';
import 'cash_center.dart';
import 'payroll_center.dart';
import 'tenant_scope.dart';

/// Bir nechta ish hisobi o'zgarishini BITTA yozuvga yig'adi.
///
/// Sof Dart — Firebase'siz sinovdan o'tadi. Bir yo'lga bir necha marta
/// qo'shilsa (masalan dispetcher va dastavchik bir odam), qiymatlar
/// jamlanadi: bitta yozuvda bir kalit ikki marta bo'lolmaydi.
///
/// Ikki qatlam:
///  * ESKI maydonlar (`work_days` dagi 2026-11 kalitlari) — har doim;
///  * KENGAYTIRILGAN (2026-12): olib kelish ulushi, xizmatlar bo'yicha
///    yig'indi (`wp`/`pp`/`rp`) va OYLIK nusxa (`work_months`) — faqat
///    yangi qoidalar joylangach ([toUpdate] `extended: true`). Aks holda
///    eski qoidalar noma'lum kalit sabab BUTUN yozuvni rad etardi.
class LedgerBatch {
  /// Kun yo'li ichidagi maydon (kun, xodim, maydon) → qo'shiladigan qiymat.
  final _inc = <(String, String, String), double>{};

  /// Faqat kengaytirilgan rejimda yoziladigan maydonlar.
  final _ext = <(String, String, String), double>{};
  final _names = <(String, String), String>{};

  bool _valid(String day, String employeeId) =>
      day.length == 8 &&
      employeeId.isNotEmpty &&
      !employeeId.contains(RegExp(r'[.#$\[\]/]'));

  void _put(Map<(String, String, String), double> into, String day,
      String employeeId, String field, double delta) {
    if (!_valid(day, employeeId) || delta == 0 || !delta.isFinite) return;
    final key = (day, employeeId, field);
    final next = (into[key] ?? 0) + delta;
    if (next == 0) {
      into.remove(key);
    } else {
      into[key] = next;
    }
  }

  void _add(String day, String employeeId, String field, double delta) =>
      _put(_inc, day, employeeId, field, delta);

  void _addExt(String day, String employeeId, String field, double delta) =>
      _put(_ext, day, employeeId, field, delta);

  /// Xodim ismi kun yozuvida ham turadi — xodim keyin o'chirilsa ham
  /// hisobotda "kim" ekani ko'rinib tursin.
  void _name(String day, String employeeId, String name) {
    final n = name.trim();
    if (!_valid(day, employeeId) || n.isEmpty) return;
    _names[(day, employeeId)] = n.length > 120 ? n.substring(0, 120) : n;
  }

  /// Xizmat bo'yicha yig'indi: `wp`/`pp`/`rp` → xizmat → birlik.
  void _product(String group, String day, String employeeId, ItemCredit c,
      {int n = 1, double sign = 1}) {
    final pid = c.productId;
    if (pid.isEmpty || pid.contains(RegExp(r'[.#$\[\]/]'))) return;
    final base = '$group/$pid/${c.unitKey}';
    _addExt(day, employeeId, '$base/n', n * sign);
    _addExt(day, employeeId, '$base/q', c.quantity * sign);
    _addExt(day, employeeId, '$base/s', c.price * sign);
    _addExt(day, employeeId, '$base/p', c.pay * sign);
  }

  /// Xizmat yuvildi (qadoqlashga o'tdi).
  void wash(ItemCredit c) {
    _name(c.day, c.by, c.name);
    _add(c.day, c.by, 'washN', 1);
    if (c.unit != null) _add(c.day, c.by, 'wash/${c.unit!.key}', c.quantity);
    _add(c.day, c.by, 'washPay', c.pay);
    _product('wp', c.day, c.by, c);
  }

  /// Xizmat qadoqlandi (tayyor bo'ldi).
  void pack(ItemCredit c) {
    _name(c.day, c.by, c.name);
    _add(c.day, c.by, 'packN', 1);
    if (c.unit != null) _add(c.day, c.by, 'pack/${c.unit!.key}', c.quantity);
    _add(c.day, c.by, 'packPay', c.pay);
    _product('pp', c.day, c.by, c);
  }

  /// Yuvish kvitansiyasi o'lcham tuzatilgani sababli o'zgardi: eskisi
  /// ayiriladi, yangisi qo'shiladi (soni o'zgarmaydi).
  ///
  /// [today] berilsa va kvitansiya kuni o'tgan (yopilgan) oyda bo'lsa —
  /// farq BUGUNGA yoziladi: o'tgan oyning hisobi muzlatilgan.
  void reviseWash(ItemCredit before, ItemCredit after, {String? today}) {
    final dayBefore =
        today == null ? before.day : effectiveDay(before.day, today);
    final dayAfter = today == null ? after.day : effectiveDay(after.day, today);
    if (before.unit != null) {
      _add(dayBefore, before.by, 'wash/${before.unit!.key}', -before.quantity);
    }
    _add(dayBefore, before.by, 'washPay', -before.pay);
    _product('wp', dayBefore, before.by, before, sign: -1);
    _name(dayAfter, after.by, after.name);
    if (after.unit != null) {
      _add(dayAfter, after.by, 'wash/${after.unit!.key}', after.quantity);
    }
    _add(dayAfter, after.by, 'washPay', after.pay);
    _product('wp', dayAfter, after.by, after);
  }

  /// Yuvgan xizmati qayta yuvishga qaytdi — [day] (bugun) ga ushlanma.
  /// [item] — qaytgan xizmatning HOZIRGI turi va narxi (eski
  /// kvitansiyalarda xizmat ma'lumoti yo'q).
  void rewash(String day, ItemCredit washed, {ItemCredit? item}) {
    _name(day, washed.by, washed.name);
    _add(day, washed.by, 'rewashN', 1);
    _add(day, washed.by, 'rewashPay', washed.pay);
    final ref = item ?? washed;
    _product(
      'rp',
      day,
      washed.by,
      ItemCredit(
        by: washed.by,
        name: washed.name,
        day: day,
        pay: washed.pay,
        unit: ref.unit,
        quantity: ref.quantity,
        productId: ref.productId,
        price: ref.price,
      ),
    );
  }

  /// Qayta yuvish JARIMASI ("Ishxonam qoidalari", 2026-12-10): yuvgan
  /// xodimga [day] (bugun) ga. Faqat yangi qoidalar bilan yoziladi —
  /// jarima summasi ham faqat shu qoidalar joylangach belgilanadi.
  void fine(String day, String employeeId, String name, double amount) {
    if (amount <= 0) return;
    _name(day, employeeId, name);
    _addExt(day, employeeId, 'rewashFine', amount);
  }

  /// Topshirish (oxirgi yoki bo'lib): xizmatlar summasi va ulush.
  void deliver(String day, String employeeId, String name,
      {required double sum, required double pay}) {
    _name(day, employeeId, name);
    _add(day, employeeId, 'deliverN', 1);
    _add(day, employeeId, 'deliverSum', sum);
    _add(day, employeeId, 'deliverPay', pay);
  }

  /// Buyurtma sexga olib kelindi (2026-12-10 dan — QABUL QILINGANDA;
  /// undan oldin olib kelinganlar uchun — topshirilganda): summa va ulush.
  void pickup(String day, String employeeId, String name,
      {required double sum, required double pay}) {
    _name(day, employeeId, name);
    _addExt(day, employeeId, 'pickupN', 1);
    _addExt(day, employeeId, 'pickupSum', sum);
    _addExt(day, employeeId, 'pickupPay', pay);
  }

  /// Olib kelish ulushi tuzatildi: narx aniqlandi yoki o'zgardi (soni
  /// o'zgarmaydi). Kvitansiya kuni o'tgan oyda bo'lsa — farq BUGUNGA.
  void revisePickup(OrderShare before, OrderShare after,
      {required String today}) {
    final day = effectiveDay(before.day, today);
    _name(day, after.by, after.name);
    _addExt(day, after.by, 'pickupSum', after.sum - before.sum);
    _addExt(day, after.by, 'pickupPay', after.pay - before.pay);
  }

  /// Olib kelingan buyurtma o'chirildi — yozilgan ulush qaytariladi.
  void unpickup(OrderShare c, {required String today}) {
    final day = effectiveDay(c.day, today);
    _addExt(day, c.by, 'pickupN', monthOfDay(day) == monthOfDay(c.day) ? -1 : 0);
    _addExt(day, c.by, 'pickupSum', -c.sum);
    _addExt(day, c.by, 'pickupPay', -c.pay);
  }

  /// Buyurtma yaratildi (eski qat'iy rejimda — ulush ham).
  void create(String day, String employeeId, String name, {double pay = 0}) {
    _name(day, employeeId, name);
    _add(day, employeeId, 'createN', 1);
    _add(day, employeeId, 'createPay', pay);
  }

  /// Yaratilgan buyurtma o'chirildi — yozilgan ulush qaytariladi.
  void uncreate(CreateCredit c, {String? today}) {
    final day = today == null ? c.day : effectiveDay(c.day, today);
    _add(day, c.by, 'createN', monthOfDay(day) == monthOfDay(c.day) ? -1 : 0);
    _add(day, c.by, 'createPay', -c.pay);
  }

  /// Yaratgan buyurtmasi topshirildi — dispetcher ulushi.
  void dispatch(String day, String employeeId, String name,
      {required double sum, required double pay}) {
    _name(day, employeeId, name);
    _add(day, employeeId, 'dispatchN', 1);
    _add(day, employeeId, 'dispatchSum', sum);
    _add(day, employeeId, 'dispatchPay', pay);
  }

  bool get isEmpty => _inc.isEmpty && _ext.isEmpty;

  /// Sinov uchun: yo'l → qo'shiladigan qiymat. Kengaytirilgan rejimda
  /// har bir kunlik o'zgarish oylik nusxaga ham qo'shiladi.
  Map<String, double> increments({bool extended = true}) {
    final out = <String, double>{};
    void put(String path, double v) => out[path] = (out[path] ?? 0) + v;
    void emit((String, String, String) k, double v) {
      put('work_days/${k.$1}/${k.$2}/${k.$3}', v);
      if (extended) put('work_months/${monthOfDay(k.$1)}/${k.$2}/${k.$3}', v);
    }

    for (final e in _inc.entries) {
      emit(e.key, e.value);
    }
    if (extended) {
      for (final e in _ext.entries) {
        emit(e.key, e.value);
      }
    }
    out.removeWhere((_, v) => v == 0 || !v.isFinite);
    return out;
  }

  /// Ism yoziladigan yo'llar — faqat haqiqiy o'zgarish bo'lgan yozuvlar
  /// uchun (bo'sh yozuv faqat ism bilan yaratilmasin).
  Map<String, String> names({bool extended = true}) {
    final out = <String, String>{};
    final all = [..._inc.keys, if (extended) ..._ext.keys];
    for (final e in _names.entries) {
      final (day, employeeId) = e.key;
      if (!all.any((k) => k.$1 == day && k.$2 == employeeId)) continue;
      out['work_days/$day/$employeeId/name'] = e.value;
      if (extended) {
        out['work_months/${monthOfDay(day)}/$employeeId/name'] = e.value;
      }
    }
    return out;
  }

  /// Firebase `update` uchun.
  Map<String, Object?> toUpdate({bool extended = true}) {
    final inc = increments(extended: extended);
    return {
      for (final e in inc.entries) e.key: ServerValue.increment(e.value),
      ...names(extended: extended),
    };
  }
}

/// Qayta yuvish ogohlantirishi.
class WarningDraft {
  const WarningDraft({
    required this.employeeId,
    required this.orderId,
    required this.itemKey,
    required this.productName,
    required this.reason,
    required this.byId,
    required this.byName,
    this.deduction = 0,
    this.fine = 0,
  });

  final String employeeId;
  final int orderId;
  final String itemKey;
  final String productName;
  final String reason;
  final String byId;
  final String byName;
  final double deduction;

  /// Qayta yuvish jarimasi (ishbayi ushlanmasidan tashqari).
  final double fine;

  /// Baza qoidalaridagi uzunlik chegaralari — uzun sabab yozilsa ham
  /// ogohlantirish rad etilmasin (qisqartiriladi).
  static String _clip(String s, int max) =>
      s.length <= max ? s : s.substring(0, max);

  Map<String, Object?> toMap() => {
        'at': ServerValue.timestamp,
        'orderId': orderId,
        'itemKey': _clip(itemKey, 32),
        'productName': _clip(productName, 200),
        if (reason.isNotEmpty) 'reason': _clip(reason.trim(), 500),
        'byId': _clip(byId, 128),
        'byName': _clip(byName.isEmpty ? 'Xodim' : byName, 120),
        if (deduction > 0) 'deduction': deduction,
        if (fine > 0) 'fine': fine,
      };
}

/// Ish hisobi va ogohlantirishlarni bazaga yozadi.
///
/// "YUBOR VA KUTMA": buyurtma bilan ishlayotgan ekran bu yozuvni
/// kutmaydi. Internet bo'lmasa Firebase uni navbatda saqlaydi.
/// Xatolik foydalanuvchiga KO'RSATILMAYDI — bu xodimning ishi emas,
/// buyurtma baribir to'g'ri saqlangan; xato faqat jurnalga yoziladi.
class WorkLedger {
  WorkLedger({TenantScope? scope, PayrollCenter? center})
      : _scope = scope,
        _center = center ?? PayrollCenter.instance;

  final TenantScope? _scope;
  final PayrollCenter _center;

  TenantScope? get _target => _scope ?? TenantScope.maybeCurrent;

  /// Qoidalar yangilangan va maosh tugunlari ochiq.
  bool get enabled => _center.ready.value && _target != null;

  /// Kengaytirilgan maydonlar (olib kelish, oylik nusxa) ham yoziladi —
  /// 2026-12 qoidalari joylangan.
  bool get extended => enabled && CashCenter.instance.ready.value;

  PayrollRates get rates => _center.value;

  void commit(LedgerBatch batch) {
    final scope = _target;
    if (!enabled || scope == null || batch.isEmpty) return;
    final update = batch.toUpdate(extended: CashCenter.instance.ready.value);
    if (update.isEmpty) return;
    unawaited(scope.root.update(update).catchError((Object e) {
      debugPrint('Ish hisobi yozilmadi: $e');
    }));
  }

  void warn(WarningDraft draft) {
    final scope = _target;
    if (!enabled || scope == null) return;
    if (draft.employeeId.isEmpty || draft.employeeId == draft.byId) return;
    unawaited(scope
        .ref('warnings/${draft.employeeId}')
        .push()
        .set(draft.toMap())
        .catchError((Object e) {
      debugPrint('Ogohlantirish yozilmadi: $e');
    }));
  }
}
