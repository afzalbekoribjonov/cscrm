import 'package:flutter/material.dart' hide Text;

import '../../l10n/text.dart';
import '../../models/system_message.dart';
import '../../services/message_center.dart';
import '../../theme/app_colors.dart';
import '../../theme/app_theme.dart';
import '../../ui/surfaces.dart';
import 'guides_screen.dart';
import 'message_cards.dart';

/// Xabarlar — faqat CSCRM'dan keladigan narsalar: e'lonlar, eslatmalar,
/// takliflar, qo'llanma videolari va yangi versiya.
///
/// Tartib: yangi versiya (bo'lsa) → qo'llanma videolari → xabarlar
/// (eng yangisi tepada). "Reklama" xabari rangli banner bo'lib chiqadi.
///
/// Ilgari bu yerda ikkinchi bo'lim ham bor edi: "Faoliyat" (sexdagi har
/// bir harakat). U kuniga o'nlab yozuv berardi, muhim xabarlarni ko'mib
/// yuborardi va har bir buyurtma o'zgarishida qayta hisoblanardi. Endi
/// faqat xabarlar qoldi.
class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({super.key});

  @override
  State<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends State<NotificationsScreen> {
  /// Ekran ochilgandagi o'qilmaganlar — ular ajratib ko'rsatiladi, garchi
  /// ochilishi bilan "o'qildi" deb belgilansa ham.
  final Set<String> _unreadOnOpen = {...MessageCenter.instance.unreadKeys};

  var _refreshing = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      MessageCenter.instance.markAllSeen();
    });
  }

  Future<void> _refresh() async {
    setState(() => _refreshing = true);
    final before = MessageCenter.instance.unreadKeys;
    await MessageCenter.instance.refresh();
    // Yangilaganda kelgan yangilari ham ajralib tursin.
    _unreadOnOpen.addAll(MessageCenter.instance.unreadKeys.difference(before));
    await MessageCenter.instance.markAllSeen();
    if (mounted) setState(() => _refreshing = false);
  }

  void _openGuides() {
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => GuidesScreen(fresh: {..._unreadOnOpen}),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Xabarlar')),
      body: ListenableBuilder(
        listenable: MessageCenter.instance,
        builder: (context, _) {
          final center = MessageCenter.instance;
          final messages = center.messages;
          final guides = center.guides;
          final release = center.release;

          final items = <Widget>[
            if (release != null)
              ReleaseCard(
                release: release,
                fresh: _unreadOnOpen.contains(MessageCenter.releaseKey(release)),
              ),
            if (guides.isNotEmpty)
              GuidesEntry(
                total: guides.length,
                fresh: guides
                    .where((g) =>
                        _unreadOnOpen.contains(MessageCenter.guideKey(g)))
                    .length,
                onTap: _openGuides,
              ),
            for (final m in messages) _messageTile(m),
          ];

          if (items.isEmpty) {
            return RefreshIndicator(
              onRefresh: _refresh,
              child: ListView(
                physics: const AlwaysScrollableScrollPhysics(),
                children: [
                  SizedBox(
                    height: MediaQuery.of(context).size.height * 0.6,
                    child: EmptyState(
                      icon: Icons.mark_email_read_outlined,
                      tone: StageTone.brand,
                      title: _refreshing ? 'Yangilanmoqda…' : 'Hozircha xabar yo\'q',
                      message: 'CSCRM\'dan yangilik, eslatma yoki taklif '
                          'kelganda shu yerda ko\'rinadi.',
                    ),
                  ),
                ],
              ),
            );
          }
          return RefreshIndicator(
            onRefresh: _refresh,
            child: ListView.separated(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: EdgeInsets.fromLTRB(Gap.page, 8, Gap.page,
                  24 + MediaQuery.of(context).padding.bottom),
              itemCount: items.length,
              separatorBuilder: (_, __) => const SizedBox(height: 10),
              itemBuilder: (context, i) => items[i],
            ),
          );
        },
      ),
    );
  }

  Widget _messageTile(SystemMessage m) {
    final fresh = _unreadOnOpen.contains(m.id);
    return m.isPromo
        ? PromoBanner(message: m, fresh: fresh)
        : MessageCard(message: m, fresh: fresh);
  }
}
