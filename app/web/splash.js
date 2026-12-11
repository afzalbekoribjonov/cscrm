// Yuklanish ekrani: Flutter birinchi kadrni chizgach olib tashlanadi.
// Uzoq cho'zilsa (sekin internet, juda eski brauzer) — tushuntirish.
(function () {
  var splash = document.getElementById('splash');
  if (!splash) return;
  var slow = setTimeout(function () {
    var note = document.createElement('p');
    note.textContent = 'Yuklanish odatdagidan uzoq davom etmoqda. Internetni tekshirib, ' +
      'sahifani yangilang. iPhone’da iOS 16 yoki undan yangi versiya kerak.';
    note.style.maxWidth = '320px';
    note.style.margin = '0';
    splash.appendChild(note);
  }, 25000);
  window.addEventListener('flutter-first-frame', function () {
    clearTimeout(slow);
    splash.classList.add('hidden');
    setTimeout(function () { splash.remove(); }, 300);
  }, { once: true });
})();
