/*
 * CSCRM veb-push ko'prigi: Dart (web_push_web.dart) shu obyektni chaqiradi.
 *
 * iPhone: iOS 16.4+ va ilova BOSH EKRANGA qo'shilgan bo'lishi shart —
 * Safari oddiy varag'ida bildirishnoma umuman yo'q.
 *
 * Ruxsat so'rovi FOYDALANUVCHI BOSGANDA va birinchi qadam bo'lib
 * chaqiriladi (Safari talabi). Shuning uchun service worker va server
 * kaliti oldindan tayyorlanadi (`prepare`), `enable` esa darhol so'raydi.
 *
 * Hamma natija matn (JSON) — Dart tomonida o'qish oson.
 */
(function () {
  'use strict';

  var state = { reg: null, key: null };

  function supported() {
    return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  }
  function isIos() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }
  function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  }
  function toBytes(b64u) {
    var s = b64u.replace(/-/g, '+').replace(/_/g, '/');
    s += '==='.slice((s.length + 3) % 4);
    var bin = atob(s);
    var out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function toJson(sub) {
    var j = sub.toJSON();
    return JSON.stringify({ endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth } });
  }
  /** Obuna eski server kaliti bilan qilinganmi (kalit almashgan bo'lsa — qayta obuna). */
  function sameKey(sub, key) {
    try {
      var a = new Uint8Array(sub.options.applicationServerKey);
      var b = toBytes(key);
      if (a.length !== b.length) return false;
      for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
      return true;
    } catch (_) {
      return true;
    }
  }
  function registration() {
    if (state.reg) return Promise.resolve(state.reg);
    return navigator.serviceWorker.getRegistration('/').then(function (reg) {
      state.reg = reg || null;
      return state.reg;
    });
  }

  window.cscrmPush = {
    /** 'install' | 'unsupported' | 'default' | 'granted' | 'denied' */
    status: function () {
      if (isIos() && !isStandalone()) return 'install';
      if (!supported()) return 'unsupported';
      return Notification.permission;
    },

    /** Service worker va server kaliti — ekran ochilganda, bosishdan OLDIN. */
    prepare: function (key) {
      state.key = key;
      if (!supported()) return Promise.resolve('unsupported');
      return navigator.serviceWorker
        .register('/push-sw.js', { scope: '/' })
        .then(function (reg) {
          state.reg = reg;
          return navigator.serviceWorker.ready;
        })
        .then(function () {
          return 'ok';
        });
    },

    /** Foydalanuvchi "Yoqish"ni bosganda. Natija — obuna (JSON). */
    enable: function () {
      if (!state.reg || !state.key) return Promise.reject(new Error('not-ready'));
      var reg = state.reg;
      var key = state.key;
      // Birinchi qadam — ruxsat so'rovi (bosish ichida, kutishsiz).
      var asked = Notification.permission === 'granted' ? Promise.resolve('granted') : Notification.requestPermission();
      return Promise.resolve(asked)
        .then(function (perm) {
          if (perm !== 'granted') throw new Error(perm === 'denied' ? 'denied' : 'dismissed');
          return reg.pushManager.getSubscription();
        })
        .then(function (old) {
          if (old && !sameKey(old, key)) {
            return old.unsubscribe().then(function () {
              return null;
            });
          }
          return old;
        })
        .then(function (old) {
          return old || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) });
        })
        .then(toJson);
    },

    /** Joriy obuna (JSON) yoki `null`. */
    current: function () {
      if (!supported()) return Promise.resolve(null);
      return registration()
        .then(function (reg) {
          return reg ? reg.pushManager.getSubscription() : null;
        })
        .then(function (sub) {
          if (!sub) return null;
          if (state.key && !sameKey(sub, state.key)) return null;
          return toJson(sub);
        });
    },

    /** Obunani bekor qiladi; natija — eski manzil (serverdan o'chirish uchun) yoki `null`. */
    disable: function () {
      if (!supported()) return Promise.resolve(null);
      return registration()
        .then(function (reg) {
          return reg ? reg.pushManager.getSubscription() : null;
        })
        .then(function (sub) {
          if (!sub) return null;
          var endpoint = sub.endpoint;
          return sub.unsubscribe().then(function () {
            return endpoint;
          });
        });
    },
  };
})();
