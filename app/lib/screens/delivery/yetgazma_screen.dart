import 'package:flutter/material.dart' hide Text;

import '../../models/app_user.dart';
import '../../models/order.dart';
import '../../models/work_section.dart';
import '../../services/location_service.dart';
import '../../theme/app_colors.dart';
import '../../ui/sheets.dart';
import '../../utils/delivery_sort.dart';
import '../../utils/order_sections.dart';
import '../../ui/count_tab.dart';
import '../../widgets/order_table.dart';
import '../home/section_scaffold.dart';
import 'delivery_sort_bar.dart';

/// "Yetgazma" bo'limi — uchta ro'yxat:
///  * **Olib kelish** — mijozdan olib kelinishi kerak;
///  * **Deyarli tayyor** — kamida bitta xizmati tayyor, qolgani sexda
///    (tayyorlarini bo'lib topshirish mumkin);
///  * **Tayyor** — hamma xizmati tayyor, topshirish kutilmoqda.
///
/// Ilgari uchinchi ro'yxat "Yetgazildi" edi — bugun topshirilganlar. U
/// ish ro'yxati emas (qilinadigan ish yo'q) va qo'shimcha so'rov talab
/// qilardi. Bugungi natijalar boshqaruvchining "Asosiy" sahifasida.
class YetgazmaScreen extends StatefulWidget {
  const YetgazmaScreen({
    super.key,
    required this.sections,
    required this.user,
  });

  final OrderSections sections;
  final AppUser user;

  @override
  State<YetgazmaScreen> createState() => _YetgazmaScreenState();
}

class _YetgazmaScreenState extends State<YetgazmaScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 3, vsync: this);
  final _location = LocationService();

  var _sort = DeliverySort.all;
  var _locating = false;

  /// Dastavchikning oxirgi ma'lum joylashuvi — bir marta olinadi:
  /// har chizishda GPS so'rash batareyani bekorga sarflardi.
  double? _lat;
  double? _lng;

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<void> _changeSort(DeliverySort sort) async {
    if (sort != DeliverySort.distance) {
      setState(() => _sort = sort);
      return;
    }
    setState(() => _locating = true);
    try {
      final position = await _location.getCurrentLocation();
      if (!mounted) return;
      setState(() {
        _lat = position.latitude;
        _lng = position.longitude;
        _sort = DeliverySort.distance;
      });
    } on LocationFailure catch (e) {
      if (mounted) showResult(context, e.message, error: true);
    } finally {
      if (mounted) setState(() => _locating = false);
    }
  }

  Widget _sortable(List<Order> orders, String emptyTitle, IconData icon,
      String emptyMessage) {
    return OrderTable(
      orders: sortDeliveries(orders, _sort, fromLat: _lat, fromLng: _lng),
      user: widget.user,
      section: WorkSection.yetgazma,
      columns: OrderColumn.withSum,
      header: DeliverySortBar(
        value: _sort,
        locating: _locating,
        onChanged: _changeSort,
      ),
      emptyIcon: icon,
      emptyTitle: emptyTitle,
      emptyMessage: emptyMessage,
      distanceOf: _sort == DeliverySort.distance
          ? (o) => distanceTo(o, fromLat: _lat, fromLng: _lng)
          : null,
    );
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.sections;
    return SectionScaffold(
      user: widget.user,
      section: WorkSection.yetgazma,
      sections: s,
      subtitle: s.deliveryBadgeCount == 0
          ? 'Hozircha ish yo\'q'
          : '${s.deliveryBadgeCount} ta buyurtma kutilmoqda',
      bottom: TabBar(
        controller: _tabs,
        isScrollable: true,
        tabs: [
          CountTab(
            label: 'Olib kelish',
            count: s.pickup.length,
            tone: StageTone.pickup,
          ),
          CountTab(
            label: 'Deyarli tayyor',
            count: s.almostReady.length,
            tone: StageTone.almost,
          ),
          CountTab(
            label: 'Tayyor',
            count: s.readyForDelivery.length,
            tone: StageTone.ready,
          ),
        ],
      ),
      body: TabBarView(
        controller: _tabs,
        children: [
          OrderTable(
            orders: sortPickups(s.pickup, widget.user.id),
            user: widget.user,
            section: WorkSection.yetgazma,
            emptyIcon: Icons.moped_outlined,
            emptyTitle: 'Olib kelinadigan buyurtma yo\'q',
            emptyMessage: '"Olib kelish" turidagi yangi buyurtmalar shu yerga '
                'tushadi.',
          ),
          _sortable(
            s.almostReady,
            'Deyarli tayyor buyurtma yo\'q',
            Icons.timelapse_rounded,
            'Kamida bitta xizmati tayyor bo\'lgan buyurtmalar shu yerda '
                'ko\'rinadi — ularni bo\'lib topshirish mumkin.',
          ),
          _sortable(
            s.readyForDelivery,
            'Topshirishga tayyor buyurtma yo\'q',
            Icons.check_circle_outline_rounded,
            'Hamma xizmati tayyor bo\'lgan buyurtmalar shu yerga tushadi.',
          ),
        ],
      ),
    );
  }
}

/// Olib kelish ro'yxati: menga biriktirilganlar tepada, keyin
/// biriktirilmaganlar, ichida — eng eskisi birinchi.
List<Order> sortPickups(List<Order> orders, String me) {
  int rank(Order o) => o.courierId == me ? 0 : (o.hasCourier ? 2 : 1);
  return [...orders]..sort((a, b) {
      final r = rank(a).compareTo(rank(b));
      if (r != 0) return r;
      return a.createdAt.compareTo(b.createdAt);
    });
}
