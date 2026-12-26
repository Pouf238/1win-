/* Symo Print — scripts communs (sans dépendance, sans traceur) */
(function () {
  'use strict';
  var d = document, $ = function (s, r) { return (r || d).querySelector(s); }, $$ = function (s, r) { return [].slice.call((r || d).querySelectorAll(s)); };
  var csrf = d.body.getAttribute('data-csrf') || '';
  function api(url, data) {
    return fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'X-Requested-With': 'fetch', 'X-CSRF-Token': csrf }, body: JSON.stringify(data || {}) })
      .then(function (r) { return r.json().catch(function () { return { ok: false, error: 'Réponse inattendue.' }; }); }).catch(function () { return { ok: false, error: 'Connexion impossible. Vérifiez votre réseau.' }; });
  }
  window.SP = { $: $, $$: $$, api: api, csrf: csrf };

  // statistiques anonymes du site (aucun service extérieur) : deux signaux envoyés par les pages publiques, sans rien retarder
  var pub = location.pathname.indexOf('/admin') !== 0;   // l'espace d'administration n'est jamais mesuré
  function ping(u) { try { fetch(u, { credentials: 'same-origin', keepalive: true }).catch(function () {}); } catch (e) {} }
  // 1. clic sur un numéro de téléphone : le lien « tel: » reste direct (il marche partout), le clic est seulement compté
  if (pub) d.addEventListener('click', function (e) { var a = e.target.closest ? e.target.closest('a[href^="tel:"]') : null; if (a) ping('/go/appel'); });
  // 2. « une personne est là » : au premier geste sur la page (toucher, défilement, clavier, souris). Rien n'est gardé dans le navigateur :
  //    le serveur ne retient qu'une ligne par visiteur et par jour. Sert à ne pas prendre les robots pour des visiteurs.
  if (pub) (function () {
    var sent = false, evs = ['pointerdown', 'touchstart', 'wheel', 'scroll', 'keydown', 'mousemove'];
    function go() { if (sent) return; sent = true; evs.forEach(function (n) { window.removeEventListener(n, go, true); }); ping('/go/vu'); }
    evs.forEach(function (n) { window.addEventListener(n, go, { capture: true, passive: true }); });
  })();

  // menu mobile : tiroir à gauche (croix, fond assombri, Échap, clic extérieur, focus piégé, sous-catégories dépliables)
  var burger = $('[data-burger]'), nav = $('#navbar');
  if (burger && nav) {
    var root = d.documentElement, back = null, mq = window.matchMedia ? window.matchMedia('(min-width: 1201px)') : null;
    var isOpen = function () { return nav.classList.contains('open'); };
    var setOpen = function (o) {
      nav.classList.toggle('open', o); burger.setAttribute('aria-expanded', o ? 'true' : 'false'); root.classList.toggle('nav-lock', o);
      if (o) { back = d.activeElement; var c = nav.querySelector('[data-nav-close]'); if (c) c.focus(); }
      else if (back && back.focus) { back.focus(); back = null; }
    };
    burger.addEventListener('click', function () { setOpen(!isOpen()); });
    d.addEventListener('click', function (e) {
      if (!isOpen()) return; var t = e.target;
      if (t.closest('[data-nav-close]') || (!nav.contains(t) && !burger.contains(t))) setOpen(false);
    });
    nav.addEventListener('click', function (e) {
      var g = e.target.closest('[data-sub]'); if (!g) return;
      var item = g.parentNode, o = !item.classList.contains('sub-open'); item.classList.toggle('sub-open', o); g.setAttribute('aria-expanded', o ? 'true' : 'false');
    });
    d.addEventListener('keydown', function (e) {
      if (!isOpen()) return;
      if (e.key === 'Escape') { setOpen(false); return; }
      if (e.key !== 'Tab') return;
      var f = [].slice.call(nav.querySelectorAll('a[href],button')).filter(function (x) { return x.offsetParent !== null; }); if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && d.activeElement === first) { last.focus(); e.preventDefault(); } else if (!e.shiftKey && d.activeElement === last) { first.focus(); e.preventDefault(); }
    });
    if (mq && mq.addEventListener) mq.addEventListener('change', function (e) { if (e.matches && isOpen()) setOpen(false); });
  }

  // diaporama d'accueil
  var slides = $$('.slide'), dots = $$('[data-slide]'), cur = 0, timer;
  function show(i) { cur = (i + slides.length) % slides.length; slides.forEach(function (s, k) { s.classList.toggle('on', k === cur); }); dots.forEach(function (b, k) { b.classList.toggle('on', k === cur); }); }
  if (slides.length > 1) { dots.forEach(function (b) { b.addEventListener('click', function () { show(+b.getAttribute('data-slide')); reset(); }); });
    var reset = function () { clearInterval(timer); if (!matchMedia('(prefers-reduced-motion: reduce)').matches) timer = setInterval(function () { show(cur + 1); }, 6500); }; reset(); }

  // suggestions de recherche
  var q = $('[data-suggest]'), box = $('#suggest'), t;
  if (q && box) {
    q.addEventListener('input', function () { clearTimeout(t); var v = q.value.trim(); if (v.length < 2) { box.classList.remove('open'); return; }
      t = setTimeout(function () { fetch('/api/suggest?q=' + encodeURIComponent(v), { headers: { 'Accept': 'application/json' } }).then(function (r) { return r.json(); }).then(function (rows) {
        box.innerHTML = ''; rows.forEach(function (r) { var a = d.createElement('a'); a.href = r.url; a.textContent = r.name; var s = d.createElement('small'); s.textContent = r.price; a.appendChild(s); box.appendChild(a); });
        box.classList.toggle('open', rows.length > 0); }).catch(function () {}); }, 200); });
    d.addEventListener('click', function (e) { if (!box.contains(e.target) && e.target !== q) box.classList.remove('open'); });
  }

  // favoris
  // Favoris. Avec un compte : enregistrés dans l'espace client. Sans compte : gardés dans ce navigateur (30 au plus), page /favoris — rien n'est envoyé au site.
  var FK = 'sp_favs', logged = d.body.hasAttribute('data-u'), favPage = $('[data-favpage]');
  function favGet() { try { var a = JSON.parse(localStorage.getItem(FK) || '[]'); return Array.isArray(a) ? a.map(Number).filter(function (n, i, t) { return n > 0 && n === Math.floor(n) && t.indexOf(n) === i; }).slice(0, 30) : []; } catch (e) { return []; } }
  function favSet(a) { try { localStorage.setItem(FK, JSON.stringify(a.slice(0, 30))); } catch (e) {} }
  function favMark(id, on) { $$('[data-fav="' + id + '"]').forEach(function (x) { x.classList.toggle('on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); x.setAttribute('aria-label', on ? 'Retirer des favoris' : 'Ajouter aux favoris'); }); }
  function favUrl(a) { return '/favoris' + (a.length ? '?ids=' + a.join(',') : ''); }
  function favShow(a) { $$('[data-favn]').forEach(function (x) { x.textContent = a.length || ''; }); $$('a[data-favlink]').forEach(function (x) { x.setAttribute('href', favUrl(a)); }); }
  if (!logged) {
    var mine = favGet(); mine.forEach(function (id) { favMark(id, true); }); favShow(mine);
    if (favPage) {
      var shown = (favPage.getAttribute('data-ids') || '').split(',').filter(Boolean).map(Number), same = shown.length === mine.length && shown.every(function (n) { return mine.indexOf(n) >= 0; });
      if (!/[?&]ids=/.test(location.search) && mine.length) location.replace(favUrl(mine));            // « Mes favoris » ouvert sans liste : on affiche celle de cet appareil
      else if (!same && shown.length) { var sh = $('[data-favshared]', favPage); if (sh) sh.hidden = false; favPage = null; }   // sélection reçue de quelqu'un d'autre : on ne la remplace pas
    }
  }
  d.addEventListener('click', function (e) {
    var b = e.target.closest('[data-fav]'); if (!b) return; e.preventDefault(); var id = +b.getAttribute('data-fav');
    b.classList.add('pop'); setTimeout(function () { b.classList.remove('pop'); }, 180);
    if (logged) { api('/api/favori', { id: id }).then(function (r) { if (r.login) { location.href = '/compte/connexion'; return; } if (r.ok) favMark(id, r.on); }); return; }
    var a = favGet(), i = a.indexOf(id), on = i < 0; if (on) a.unshift(id); else a.splice(i, 1);
    favSet(a); a = favGet(); favMark(id, on); favShow(a);
    if (favPage && !on) location.replace(favUrl(a));   // retiré depuis « Mes favoris » : la page, le message WhatsApp et le lien de devis se remettent à jour
  });

  // filtres et tri : envoi automatique
  $$('[data-autosubmit]').forEach(function (s) { s.addEventListener('change', function () { s.form.submit(); }); });
  $$('#filters input, #filters select').forEach(function (i) { i.addEventListener('change', function () { i.form.submit(); }); });

  // onglets
  $$('[data-tab]').forEach(function (b) { b.addEventListener('click', function () { $$('[data-tab]').forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b ? 'true' : 'false'); }); $$('.tabp').forEach(function (p) { p.classList.toggle('on', p.id === b.getAttribute('data-tab')); }); }); });
  // confirmation avant suppression
  d.addEventListener('submit', function (e) { var m = e.target.getAttribute('data-confirm'); if (m && !confirm(m)) e.preventDefault(); });
  // compteur panier
  window.SP.setCart = function (n) { $$('[data-cart-count]').forEach(function (c) { c.textContent = n || ''; c.setAttribute('data-n', n); }); };
})();
