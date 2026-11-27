// Before the game itself has come: a reload button for the notice, and a word if it does not come.
// Kept out of the page so that the page needs no script of its own (the security policy forbids it).
(function () {
  var boot = document.getElementById('boot');
  if (!boot) return;
  // The language, as the game itself will choose it (src/ui/lang.ts): the address, the remembered choice, the browser.
  var lang = null;
  var known = function (v) { return v === 'ru' || v === 'en'; };
  try { lang = new URLSearchParams(location.search).get('lang'); } catch (e) { /* no address */ }
  if (!known(lang)) { try { lang = localStorage.getItem('oplot.lang'); } catch (e) { /* no storage */ } }
  if (!known(lang)) {
    var list = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || ''];
    for (var i = 0; i < list.length && !known(lang); i += 1) lang = String(list[i]).toLowerCase().split('-')[0];
    if (!known(lang)) lang = 'en';
  }
  var en = lang === 'en';
  if (en) {
    document.documentElement.lang = 'en';
    document.title = 'Dawnhold';
    var name = boot.querySelector('b');
    if (name) name.textContent = 'Dawnhold';
    var first = document.getElementById('boot-note');
    if (first) first.textContent = 'Loading…';
    var button = boot.querySelector('button');
    if (button) button.textContent = 'Reload';
  }
  var again = boot.querySelector('button');
  if (again) again.addEventListener('click', function () { location.reload(); });
  setTimeout(function () {
    var still = document.getElementById('boot');
    if (!still) return;
    still.className = 'is-late';
    var note = document.getElementById('boot-note');
    if (note) note.textContent = en ? 'The game did not load. Check your connection and reload the page.' : 'Игра не загрузилась. Проверьте связь и перезагрузите страницу.';
  }, 25000);
})();
