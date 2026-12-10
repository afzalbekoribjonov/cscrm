import '../l10n/transliterate.dart';
import '../models/order.dart';
import 'phone.dart';

/// So'rov faqat raqamlardan iboratmi (bo'shliq, "+", "№" hisobga olinmaydi).
bool isDigitQuery(String q) {
  final digits = digitsOnly(q);
  return digits.isNotEmpty &&
      digits.length == q.replaceAll(RegExp(r'[\s+№#\-()]'), '').length;
}

/// Buyurtma so'rovga mos keladimi: raqam (№), telefonning bir qismi
/// (kamida 3 ta raqam), mijoz ismi, manzil yoki xizmat nomi. Lotin va
/// kirill bir xil topiladi.
bool orderMatchesQuery(Order o, String query, {int minPhoneDigits = 4}) {
  final q = query.trim();
  if (q.isEmpty) return true;
  if (isDigitQuery(q)) {
    final digits = digitsOnly(q);
    if ('${o.id}' == digits || '${o.id}'.startsWith(digits)) return true;
    return digits.length >= minPhoneDigits &&
        digitsOnly(o.customerPhone).contains(digits);
  }
  final key = searchKey(q);
  final haystack = searchKey([
    o.customerName,
    o.address,
    for (final i in o.items) i.productName,
  ].join(' '));
  return key.split(' ').every(haystack.contains);
}
