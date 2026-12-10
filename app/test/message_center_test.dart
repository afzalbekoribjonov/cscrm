import 'package:cscrm/l10n/script.dart';
import 'package:cscrm/models/system_message.dart';
import 'package:cscrm/screens/notifications/notifications_screen.dart';
import 'package:cscrm/screens/notifications/promo_sheet.dart';
import 'package:cscrm/services/message_center.dart';
import 'package:cscrm/theme/app_theme.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Qo'ng'iroq (2026-12-10): reklama banneri, tugmali xabarlar, qo'llanma
/// videolari va yangi versiya. Kim nimani ko'rishini server hal qiladi —
/// bu yerda ilova kelgan javobni to'g'ri o'qishi, sanashi va ko'rsatishi.
void main() {
  const bot = 'https://t.me/cscrm_bot';

  Map<String, dynamic> response() => {
        'messages': [
          {
            'id': 'm1',
            'title': 'Eski yangilik',
            'body': 'Matn',
            'kind': 'yangilik',
            'createdAt': 100,
            'expiresAt': null,
          },
          {
            'id': 'm2',
            'title': 'Yangi qo\'llanma',
            'body': 'Video',
            'kind': 'yangilik',
            'createdAt': 300,
            'style': 'promo',
            'action': {
              'type': 'video',
              'label': 'Videoni ko\'rish',
              'url': '$bot?start=v_v1',
            },
          },
          {
            'id': 'm3',
            'title': 'Xavfli havola',
            'body': 'x',
            'kind': 'taklif',
            'createdAt': 200,
            'action': {'type': 'link', 'label': 'Bos', 'url': 'intent://x'},
          },
        ],
        'guides': [
          {
            'id': 'v1',
            'title': 'Buyurtma qabul qilish',
            'url': '$bot?start=v_v1',
            'duration': 154,
            'publishedAt': 300,
          },
          {
            'id': 'v2',
            'title': 'Yuvish',
            'url': '$bot?start=v_v2',
            'duration': null,
            'publishedAt': 250,
          },
          {'id': 'v3', 'title': 'Havolasiz', 'url': 'http://x'},
        ],
        'release': {
          'id': 'r1',
          'version': '1.1.0',
          'build': 261210143,
          'notes': 'Tezroq ishlaydi',
          'url': '$bot?start=apk',
          'publishedAt': 280,
        },
      };

  setUp(() {
    SharedPreferences.setMockInitialValues({});
    MessageCenter.instance.debugReset();
  });

  group('javobni o\'qish', () {
    test('xabarlar, ko\'rinish, tugma', () {
      final center = MessageCenter.instance;
      expect(center.apply(response()), isTrue);

      expect(center.messages.map((m) => m.id), ['m2', 'm3', 'm1']);
      final promo = center.messages.first;
      expect(promo.isPromo, isTrue);
      expect(promo.action?.type, 'video');
      expect(promo.action?.url, '$bot?start=v_v1');

      // `https` bo'lmagan havola tugma bo'lmaydi.
      expect(center.messages[1].action, isNull);
      expect(center.messages[2].isPromo, isFalse);
    });

    test('qo\'llanma va yangi versiya', () {
      final center = MessageCenter.instance..apply(response());
      expect(center.guides.map((g) => g.id), ['v1', 'v2']);
      expect(center.guides.first.durationLabel, '2:34');
      expect(center.guides[1].durationLabel, isNull);
      expect(center.release?.version, '1.1.0');
      expect(center.release?.build, 261210143);
    });

    test('eski server (guides/release yo\'q) — bo\'sh', () {
      final center = MessageCenter.instance
        ..apply({
          'messages': [
            {'id': 'a', 'title': 't', 'body': 'b', 'createdAt': 1},
          ],
        });
      expect(center.messages.single.style, 'normal');
      expect(center.messages.single.action, isNull);
      expect(center.guides, isEmpty);
      expect(center.release, isNull);
    });

    test('noto\'g\'ri javob holatni buzmaydi', () {
      final center = MessageCenter.instance..apply(response());
      expect(center.apply({'xato': true}), isFalse);
      expect(center.messages, hasLength(3));
    });

    test('davomiylik yorlig\'i', () {
      GuideVideo g(int? d) =>
          GuideVideo(id: 'x', title: 't', url: bot, publishedAt: 0, duration: d);
      expect(g(5).durationLabel, '0:05');
      expect(g(3725).durationLabel, '1:02:05');
      expect(g(0).durationLabel, isNull);
    });
  });

  group('o\'qilmaganlar', () {
    test('xabar + video + versiya; e\'lon qilingan video ikki marta sanalmaydi',
        () {
      final center = MessageCenter.instance..apply(response());
      // 3 xabar + v2 (v1 — m2 xabari bilan e'lon qilingan) + versiya.
      expect(center.unreadCount, 5);
    });

    test('hammasi ko\'rildi — raqam 0, qurilmada saqlanadi', () async {
      final center = MessageCenter.instance..apply(response());
      await center.markAllSeen();
      expect(center.unreadCount, 0);

      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getStringList('seen_message_ids'),
          containsAll(['m1', 'm2', 'm3', 'g:v1', 'g:v2', 'r:r1']));
    });

    test('bot vaqtincha javob bermasa ham videolar "yangi" bo\'lib qaytmaydi',
        () async {
      final center = MessageCenter.instance..apply(response());
      await center.markAllSeen();

      // Videolarsiz javob keldi va ko'rildi.
      center.apply({'messages': response()['messages']});
      await center.markAllSeen();

      center.apply(response());
      expect(center.unreadCount, 0);
    });

    test('ko\'rilgan, keyin yangi video qo\'shildi', () async {
      final center = MessageCenter.instance..apply(response());
      await center.markAllSeen();
      final next = response();
      (next['guides'] as List).insert(0, {
        'id': 'v9',
        'title': 'Yangi',
        'url': '$bot?start=v_v9',
        'publishedAt': 400,
      });
      center.apply(next);
      expect(center.unreadCount, 1);
      expect(center.unreadKeys, {'g:v9'});
    });
  });

  group('reklama oynasi', () {
    test('eng yangi ko\'rsatilmagan reklama, bir marta', () async {
      final center = MessageCenter.instance..apply(response());
      expect(center.pendingPromo?.id, 'm2');

      await center.markPromoShown(center.pendingPromo!);
      expect(center.pendingPromo, isNull);
      // Oynada ko'rilgan xabar o'qilgan hisoblanadi.
      expect(center.isUnread(center.messages.first), isFalse);

      final prefs = await SharedPreferences.getInstance();
      expect(prefs.getStringList('promo_shown_ids'), ['m2']);
    });

    test('o\'qib bo\'lingan reklama oynada chiqmaydi', () async {
      final center = MessageCenter.instance..apply(response());
      await center.markAllSeen();
      expect(center.pendingPromo, isNull);
    });
  });

  group('ekran', () {
    Future<void> pump(WidgetTester tester, Widget home) async {
      tester.view.physicalSize = const Size(1080, 4200);
      tester.view.devicePixelRatio = 2.6;
      addTearDown(tester.view.reset);
      await tester.pumpWidget(MaterialApp(theme: AppTheme.light(), home: home));
      await tester.pump();
    }

    testWidgets('versiya, qo\'llanma, reklama va tugmalar', (tester) async {
      MessageCenter.instance.apply(response());
      await pump(tester, const NotificationsScreen());

      expect(find.text(t('CSCRM 1.1.0')), findsOneWidget);
      expect(find.text(t('Yuklab olish')), findsOneWidget);
      expect(find.text(t('Qo\'llanma videolari')), findsOneWidget);
      // v2 — yangi (v1 ham yangi: qo'ng'iroqda e'lon bilan birga).
      expect(find.text(t('2 ta yangi')), findsOneWidget);
      expect(find.text(t('Yangi qo\'llanma')), findsOneWidget);
      expect(find.text(t('Videoni ko\'rish')), findsOneWidget);
      // Xavfli havolali xabar — matni bor, tugmasi yo'q.
      expect(find.text(t('Xavfli havola')), findsOneWidget);
      expect(find.text(t('Bos')), findsNothing);

      // Ochilishi bilan hammasi ko'rildi.
      await tester.pump();
      expect(MessageCenter.instance.unreadCount, 0);
    });

    testWidgets('qo\'llanma ro\'yxati', (tester) async {
      MessageCenter.instance.apply(response());
      await pump(tester, const NotificationsScreen());

      await tester.tap(find.text(t('Qo\'llanma videolari')));
      await tester.pumpAndSettle();

      expect(find.text(t('Buyurtma qabul qilish')), findsOneWidget);
      expect(find.text(t('Yuvish')), findsOneWidget);
      expect(find.text(t('Videoni ko\'rish')), findsNWidgets(2));
      expect(find.text(t('Yangi')), findsNWidgets(2));
    });

    testWidgets('bo\'sh holat', (tester) async {
      MessageCenter.instance.apply({'messages': <Object>[]});
      await pump(tester, const NotificationsScreen());
      expect(find.text(t('Hozircha xabar yo\'q')), findsOneWidget);
    });

    testWidgets('reklama ilova ochilganda bir marta chiqadi', (tester) async {
      MessageCenter.instance.apply(response());
      await pump(
        tester,
        Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () => showPendingPromo(context),
              child: const Text('ochish'),
            ),
          ),
        ),
      );

      await tester.tap(find.text('ochish'));
      await tester.pumpAndSettle();
      expect(find.text(t('Yangi qo\'llanma')), findsOneWidget);
      expect(find.text(t('Videoni ko\'rish')), findsOneWidget);

      await tester.tap(find.text(t('Yopish')));
      await tester.pumpAndSettle();
      expect(find.text(t('Yangi qo\'llanma')), findsNothing);

      // Ikkinchi marta — chiqmaydi.
      await tester.tap(find.text('ochish'));
      await tester.pumpAndSettle();
      expect(find.text(t('Yangi qo\'llanma')), findsNothing);
    });
  });
}
