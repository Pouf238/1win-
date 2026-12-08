/* Couche « Futur » : lueur qui suit le pointeur, traits de coupe sur les cartes, apparition douce au défilement.
   Aucune dépendance. Respecte « réduire les animations » ; sans JavaScript, tout reste visible et utilisable. */
(function () {
  'use strict';
  var d = document, de = d.documentElement, mm = function (q) { return window.matchMedia && window.matchMedia(q).matches; };
  var reduce = mm('(prefers-reduced-motion: reduce)');
  var CARDS = '.pcard,.px-cat,.px-find a,.cats .cat-tile,.px-bst,.px-tile,.px-sv';
  Array.prototype.forEach.call(d.querySelectorAll(CARDS), function (c) {
    c.classList.add('fx-spot', 'fx-crop');
    if (!c.querySelector(':scope > .fx-cm')) { var m = d.createElement('span'); m.className = 'fx-cm'; m.setAttribute('aria-hidden', 'true'); c.appendChild(m); }
  });
  if (!reduce && mm('(hover: hover)')) {
    d.addEventListener('pointermove', function (e) {
      var c = e.target && e.target.closest ? e.target.closest('.fx-spot') : null; if (!c) return;
      var r = c.getBoundingClientRect(); c.style.setProperty('--mx', (e.clientX - r.left) + 'px'); c.style.setProperty('--my', (e.clientY - r.top) + 'px');
    }, { passive: true });
  }
  if (reduce || !('IntersectionObserver' in window)) return;
  var els = d.querySelectorAll('.px-head,.pcard,.px-cat,.px-find li,.px-bst,.px-sv,.px-rev,.cg-formats,.cg-papers,.hc-card,.az-g,.pf-in');
  if (!els.length) return;
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (en) { if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); } });
  }, { rootMargin: '0px 0px -6% 0px', threshold: 0.06 });
  Array.prototype.forEach.call(els, function (el) {
    var i = 0, s = el; while ((s = s.previousElementSibling) && i < 8) i++;
    el.style.setProperty('--d', (i % 6) * 70 + 'ms'); el.classList.add('rv'); io.observe(el);
  });
  de.classList.add('fx');
  // filet de sécurité : si un élément n'a pas été révélé (onglet en arrière-plan, impression…), tout s'affiche après 4 s
  setTimeout(function () { Array.prototype.forEach.call(d.querySelectorAll('.rv:not(.in)'), function (el) { if (el.getBoundingClientRect().top < window.innerHeight) el.classList.add('in'); }); }, 4000);
  window.addEventListener('beforeprint', function () { Array.prototype.forEach.call(d.querySelectorAll('.rv'), function (el) { el.classList.add('in'); }); });
})();

/* Animations 3D de l'accueil : petites vidéos muettes posées sur les photos (<video class="fx-vid" data-webm data-mp4>).
   Chargées seulement après l'affichage complet de la page, lues uniquement quand elles sont à l'écran, en pause sinon.
   Rien n'est chargé avec « réduire les animations », l'économiseur de données ou une connexion 2G : la photo reste seule. */
(function () {
  'use strict';
  var d = document, vids = d.querySelectorAll('video.fx-vid');
  if (!vids.length || !('IntersectionObserver' in window)) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  var nc = navigator.connection;
  if (nc && (nc.saveData || /2g/.test(nc.effectiveType || ''))) return;
  var each = function (f) { Array.prototype.forEach.call(vids, f); };
  function load(v) {
    if (v.getAttribute('data-ok')) return;
    v.setAttribute('data-ok', '1');
    [['webm', 'video/webm'], ['mp4', 'video/mp4']].forEach(function (t) {
      var u = v.getAttribute('data-' + t[0]); if (!u) return;
      var s = d.createElement('source'); s.src = u; s.type = t[1]; v.appendChild(s);
    });
    v.muted = true;
    v.addEventListener('playing', function () {
      if (v.classList.contains('on')) return;
      v.classList.add('on');
      // fondu terminé : on masque la photo dessous pour qu'elle ne transparaisse pas
      setTimeout(function () { v.parentNode.classList.add('fx-vid-on'); }, 1000);
    });
    v.load();
  }
  function play(v) { var p = v.play(); if (p && p.catch) p.catch(function () {}); }
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (en) {
      var v = en.target; v.setAttribute('data-vis', en.isIntersecting ? '1' : '');
      if (en.isIntersecting) { load(v); if (!d.hidden) play(v); } else if (!v.paused) v.pause();
    });
  }, { threshold: 0.25 });
  function start() { setTimeout(function () { each(function (v) { io.observe(v); }); }, 400); }
  if (d.readyState === 'complete') start(); else window.addEventListener('load', start);
  d.addEventListener('visibilitychange', function () {
    each(function (v) { if (d.hidden) v.pause(); else if (v.getAttribute('data-vis') && v.getAttribute('data-ok')) play(v); });
  });
})();
