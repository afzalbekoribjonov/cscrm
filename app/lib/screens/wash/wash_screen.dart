import 'package:flutter/material.dart' hide Text;

import '../../models/app_user.dart';
import '../../models/order.dart';
import '../../models/work_section.dart';
import '../../theme/app_colors.dart';
import '../../ui/choice_chips_bar.dart';
import '../../ui/count_tab.dart';
import '../../utils/order_sections.dart';
import '../../utils/wash_sort.dart';
import '../../widgets/order_table.dart';
import '../home/section_scaffold.dart';

/// "Yuvish" bo'limi (2026-12-09 dan):
///
///  * ikki tab — **Navbatda** (yuvish kutilmoqda) va **Yuvilmoqda**;
///  * saralash — eng yaqin topshirish kuni yoki yaratilgan sana;
///  * buyurtmalar JADVALDA, qatorning rangi holatini aytadi:
///      - topshirish kuni yaqin — och qizil, kun yaqinlashgan sari
///        to'qlashadi (bugun yoki o'tib ketgan — eng to'q);
///      - o'lchanmagan xizmati bor — och sariq;
///      - qolganlari — oq.
///    Ikkalasi birga bo'lsa: fon qizg'ish, chap chetida sariq chiziq.
///
/// Tepadagi ko'rsatkichlar qatori olib tashlandi (foydalanuvchi talabi):
/// kerakli belgi endi qatorning o'zida.
class WashScreen extends StatefulWidget {
  const WashScreen({super.key, required this.sections, required this.user});

  final OrderSections sections;
  final AppUser user;

  @override
  State<WashScreen> createState() => _WashScreenState();
}

class _WashScreenState extends State<WashScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 2, vsync: this);
  var _sort = WashSort.deadline;

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Widget _sortBar() => ChoiceChipsBar<WashSort>(
        values: WashSort.values,
        value: _sort,
        labelOf: (s) => s.label,
        iconOf: (s) => s == WashSort.deadline
            ? Icons.event_rounded
            : Icons.schedule_rounded,
        onChanged: (s) => setState(() => _sort = s),
        padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
      );

  @override
  Widget build(BuildContext context) {
    final all = widget.sections.wash;
    final queued = sortWashOrders(washQueued(all), _sort);
    final washing = sortWashOrders(washInProgress(all), _sort);

    return SectionScaffold(
      user: widget.user,
      section: WorkSection.yuvish,
      sections: widget.sections,
      subtitle: all.isEmpty
          ? 'Navbat bo\'sh'
          : '${all.length} ta buyurtma yuvish bo\'limida',
      bottom: TabBar(
        controller: _tabs,
        // Mavzuda `start` (aylanuvchi tablar uchun); ikki tab — eniga teng.
        tabAlignment: TabAlignment.fill,
        tabs: [
          CountTab(
            label: 'Navbatda',
            count: queued.length,
            tone: StageTone.queued,
          ),
          CountTab(
            label: 'Yuvilmoqda',
            count: washing.length,
            tone: StageTone.washing,
          ),
        ],
      ),
      body: TabBarView(
        controller: _tabs,
        children: [
          OrderTable(
            orders: queued,
            user: widget.user,
            section: WorkSection.yuvish,
            header: queued.isEmpty ? null : _sortBar(),
            rowTone: washRowTone,
            emptyIcon: Icons.hourglass_empty_rounded,
            emptyTitle: 'Navbatda buyurtma yo\'q',
            emptyMessage:
                'Sexga qabul qilingan buyurtmalar shu yerga tushadi.',
          ),
          OrderTable(
            orders: washing,
            user: widget.user,
            section: WorkSection.yuvish,
            header: washing.isEmpty ? null : _sortBar(),
            rowTone: washRowTone,
            emptyIcon: Icons.local_laundry_service_outlined,
            emptyTitle: 'Hozir yuvilayotgan buyurtma yo\'q',
            emptyMessage:
                'Navbatdagi xizmatda "Yuvish" bosilganda u shu yerga o\'tadi.',
          ),
        ],
      ),
    );
  }
}

/// Yuvish jadvalidagi qator rangi.
OrderRowTone? washRowTone(BuildContext context, Order order) {
  final dark = context.isDarkTheme;
  final urgency = deadlineUrgency(order);
  final unmeasured = unmeasuredCount(order) > 0;
  const yellow = Color(0xFFF5B400);
  if (urgency > 0) {
    // 1 → 3 kun qoldi (eng och), 4 → bugun yoki o'tib ketgan (eng to'q).
    const light = [0.0, 0.07, 0.12, 0.18, 0.26];
    const darkA = [0.0, 0.14, 0.20, 0.27, 0.36];
    final a = (dark ? darkA : light)[urgency];
    return OrderRowTone(
      background: Color.alphaBlend(
        AppColors.danger.withValues(alpha: a),
        context.colorSurface,
      ),
      stripe: unmeasured ? yellow : null,
    );
  }
  if (unmeasured) {
    return OrderRowTone(
      background: Color.alphaBlend(
        yellow.withValues(alpha: dark ? 0.16 : 0.16),
        context.colorSurface,
      ),
    );
  }
  return null;
}
