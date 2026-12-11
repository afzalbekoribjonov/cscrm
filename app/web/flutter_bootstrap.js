{{flutter_js}}
{{flutter_build_config}}

// Service worker ATAYLAB ishlatilmaydi: u eski versiyani keshda ushlab
// qolishi mumkin edi — yangilanishdan keyin xodimlar bir muddat eski
// ilovani ko'rardi. Fayllar CDN orqali tez keladi, yangilanish esa sahifa
// qayta ochilishi bilan darhol (Cache-Control: no-cache, render.yaml).
_flutter.loader.load({
  onEntrypointLoaded: async function (engineInitializer) {
    const appRunner = await engineInitializer.initializeEngine();
    // Firebase JS SDK (firebase_loader.js) parallel yuklanadi — ilova
    // undan oldin ishga tushmasin.
    await window.cscrmFirebaseReady;
    await appRunner.runApp();
  },
});
