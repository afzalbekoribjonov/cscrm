/*
 * CSCRM veb-push service worker (2026-12-14).
 *
 * FAQAT bildirishnoma: `fetch` hodisasi ATAYLAB tinglanmaydi — sahifa va
 * fayllar keshlanmaydi, ilova avvalgidek har ochilishda serverdan yangi
 * versiyani oladi (flutter_bootstrap.js dagi izohga qarang).
 *
 * Xabar backenddan shifrlangan keladi (RFC 8291); brauzer uni o'zi ochib
 * `event.data` ga beradi: { title, body, url, tag, data }.
 */
self.addEventListener('install', function () {
  self.skipWaiting();
});

self.addEventListener('activate', function (event) {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', function (event) {
  var msg = {};
  try {
    msg = event.data ? event.data.json() : {};
  } catch (_) {
    msg = { body: event.data ? event.data.text() : '' };
  }
  var options = {
    body: msg.body || '',
    icon: '/icons/Icon-192.png',
    badge: '/icons/Icon-maskable-192.png',
    lang: 'uz',
    data: { url: msg.url || '/' },
  };
  // Bir xil xabar qayta kelsa — eski bildirishnoma almashadi, ikkitasi chiqmaydi.
  if (msg.tag) options.tag = msg.tag;
  // iPhone talabi: har bir push ko'rinadigan bildirishnoma bilan tugashi shart.
  event.waitUntil(self.registration.showNotification(msg.title || 'CSCRM', options));
});

self.addEventListener('notificationclick', function (event) {
  event.notification.close();
  var target = new URL((event.notification.data && event.notification.data.url) || '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
      // Ilova ochiq bo'lsa — o'shanga o'tamiz (yangi oyna ochmasdan).
      for (var i = 0; i < list.length; i++) {
        if ('focus' in list[i]) return list[i].focus();
      }
      return self.clients.openWindow ? self.clients.openWindow(target) : undefined;
    }),
  );
});
