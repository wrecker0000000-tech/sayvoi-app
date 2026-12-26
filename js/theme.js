(function () {
  var KEY = 'sv_theme', root = document.documentElement;
  function get() { try { return localStorage.getItem(KEY) === 'light' ? 'light' : 'dark'; } catch (e) { return 'dark'; } }
  function apply(t) {
    root.setAttribute('data-theme', t);
    var b = document.getElementById('themebtn');
    if (b) b.textContent = t === 'dark' ? '\u2600' : '\u263E';
  }
  apply(get());
  document.addEventListener('DOMContentLoaded', function () {
    apply(get());
    var b = document.getElementById('themebtn');
    if (b) b.addEventListener('click', function () {
      var t = get() === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(KEY, t); } catch (e) {}
      apply(t);
    });
  });
})();
