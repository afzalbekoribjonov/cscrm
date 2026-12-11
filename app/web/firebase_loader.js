// Firebase JS SDK'ni FlutterFire o'rniga O'ZIMIZ yuklaymiz.
//
// FlutterFire odatda sahifaga ICHKI (inline) skript qo'shib yuklaydi —
// work.cscrm.uz'ning qat'iy xavfsizlik siyosati (CSP) esa ichki skriptni
// to'sadi. `window.firebase_core` oldindan bo'lsa, FlutterFire hech narsa
// qo'shmaydi (firebase_core_web → _initializeCore). Flutter bu yuklash
// tugagach ishga tushadi (flutter_bootstrap.js).
//
// Versiya yig'ishda qo'yiladi (tool/build_web.sh) — FlutterFire sinagan
// versiya bilan aynan bir xil. `flutter run` da qo'yilmaydi: u holda
// FlutterFire o'zi yuklaydi (mahalliy, CSP'siz).
(function () {
  var version = '__FIREBASE_JS_SDK_VERSION__';
  if (version.charAt(0) === '_') return;
  var base = 'https://www.gstatic.com/firebasejs/' + version + '/firebase-';
  // window.firebase_<nom>  ←  firebase-<fayl>.js
  var modules = [['core', 'app'], ['auth', 'auth'], ['database', 'database'], ['messaging', 'messaging']];
  window.cscrmFirebaseReady = Promise.all(modules.map(function (m) {
    return import(base + m[1] + '.js');
  })).then(function (loaded) {
    // Hammasi yoki hech biri: chala yuklansa FlutterFire xato holatni
    // aniq ko'rsatadi ("Firebase'ga ulanib bo'lmadi" ekrani).
    modules.forEach(function (m, i) { window['firebase_' + m[0]] = loaded[i]; });
  }).catch(function (e) {
    console.error('Firebase yuklanmadi:', e);
  });
})();
