/* Symo Print — refonte « Encre et lumière » (déc. 2026) — APERÇU.
   GSAP + ScrollTrigger hébergés sur le site (assets/vendor/gsap). Rien ne bouge si l'utilisateur demande moins d'animations,
   ou si GSAP n'est pas chargé : la page reste alors dans son état final, lisible. */
(function () {
  'use strict';
  var d = document, root = d.documentElement;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var G = window.gsap, ST = window.ScrollTrigger;
  if (reduce || !G) return;
  if (ST) G.registerPlugin(ST);
  root.classList.add('ik-js');

  /* 1. logo : les lettres se tracent, puis PRINT arrive comme un passage d'encre */
  var logo = d.querySelector('.ink header .logo svg');
  if (logo) {
    logo.querySelectorAll('path').forEach(function (p, i) {
      var len = 0; try { len = p.getTotalLength(); } catch (e) {}
      if (!len) return;
      var fill = p.getAttribute('fill') || '#fff';
      p.style.stroke = fill; p.style.strokeWidth = '2'; p.style.strokeDasharray = len; p.style.strokeDashoffset = len; p.style.fillOpacity = '0';
      G.timeline({delay: .15 + i * .35})
        .to(p, {strokeDashoffset: 0, duration: i === 0 ? 1.6 : .9, ease: 'power2.inOut'})
        .to(p, {fillOpacity: 1, duration: .6, ease: 'power1.out'}, '-=.35')
        .set(p, {strokeWidth: 0});
    });
  }

  /* 2. titres : découpe en lignes, apparition ligne par ligne */
  function splitLines(el) {
    if (el.dataset.ikSplit) return el.querySelectorAll('.ik-l>span');
    var words = el.textContent.trim().split(/\s+/); el.textContent = '';
    var spans = words.map(function (w, i) { var s = d.createElement('span'); s.textContent = w + (i < words.length - 1 ? ' ' : ''); el.appendChild(s); return s; });
    var lines = [], top = null, cur = null;
    spans.forEach(function (s) { var t = s.offsetTop; if (t !== top) { cur = []; lines.push(cur); top = t; } cur.push(s.textContent); });
    el.textContent = '';
    lines.forEach(function (l) { var o = d.createElement('span'); o.className = 'ik-l'; var i = d.createElement('span'); i.textContent = l.join(''); o.appendChild(i); el.appendChild(o); });
    el.dataset.ikSplit = '1';
    return el.querySelectorAll('.ik-l>span');
  }
  d.querySelectorAll('[data-ik="lines"]').forEach(function (h) {
    var inner = splitLines(h), inHero = !!h.closest('.ik-hero');
    var tw = {y: 0, duration: 1.05, ease: 'power4.out', stagger: .09, delay: inHero ? .35 : 0};
    if (!inHero && ST) tw.scrollTrigger = {trigger: h, start: 'top 85%', once: true};
    G.fromTo(inner, {y: '105%'}, tw);
  });

  /* 3. textes et blocs qui apparaissent au défilement */
  function reveal(sel, from, opts) {
    var els = d.querySelectorAll(sel); if (!els.length) return;
    if (!ST) { G.set(els, {opacity: 1}); return; }
    ST.batch(els, {start: 'top 88%', once: true, onEnter: function (b) {
      G.fromTo(b, from, Object.assign({opacity: 1, y: 0, x: 0, scale: 1, duration: .9, ease: 'power3.out', stagger: .08}, opts || {}));
    }});
  }
  G.fromTo(d.querySelectorAll('.ik-hero [data-ik="fade"]'), {opacity: 0, y: 18}, {opacity: 1, y: 0, duration: .9, ease: 'power3.out', stagger: .12, delay: .55});
  reveal('.ik-home section:not(.ik-hero) [data-ik="fade"]', {opacity: 0, y: 16});
  reveal('[data-ik="rise"]', {opacity: 0, y: 40});
  reveal('[data-ik="chip"]', {opacity: 0, y: 12, scale: .96}, {duration: .5, stagger: .025});

  /* 4. hero « la presse » : la tête d'impression passe et révèle les couleurs */
  var sheet = d.querySelector('.ik-sheet'), head = d.querySelector('.ik-head'), press = d.querySelector('.ik-press-in');
  if (sheet && head) {
    var st = {pp: 0};
    sheet.style.setProperty('--pp', '0');
    G.set(head, {opacity: 1});
    G.timeline({delay: .6})
      .fromTo(st, {pp: 0}, {pp: 1, duration: 3.2, ease: 'power1.inOut', onUpdate: function () { sheet.style.setProperty('--pp', st.pp.toFixed(4)); }})
      .to(head, {opacity: 0, duration: .5}, '-=.2');
    G.from('.ik-press', {opacity: 0, y: 60, duration: 1.2, ease: 'power3.out', delay: .2});
    if (ST && press && window.matchMedia('(min-width: 901px)').matches) {
      G.to(press, {rotateX: 0, rotateZ: 0, y: -30, ease: 'none', scrollTrigger: {trigger: '.ik-hero', start: 'top top', end: 'bottom top', scrub: .6}});
      G.to('.ik-hero-copy', {y: 90, opacity: .2, ease: 'none', scrollTrigger: {trigger: '.ik-hero', start: 'top top', end: 'bottom top', scrub: .6}});
      G.to('.ik-aur1', {yPercent: 30, ease: 'none', scrollTrigger: {trigger: '.ik-hero', start: 'top top', end: 'bottom top', scrub: true}});
      var hero = d.querySelector('.ik-hero');
      hero && hero.addEventListener('pointermove', function (e) {
        var r = hero.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
        G.to('.ik-press', {x: x * 22, y: y * 16, duration: 1, ease: 'power2.out', overwrite: 'auto'});
      });
    }
  }

  /* 5. métiers : défilement horizontal épinglé sur grand écran */
  var mt = d.querySelector('.ik-metiers'), track = d.querySelector('.ik-track');
  if (mt && track && ST) {
    G.matchMedia().add('(min-width: 901px)', function () {
      mt.classList.add('is-pinned');
      var dist = function () { return Math.max(0, track.scrollWidth - window.innerWidth + 40); };
      var tw = G.to(track, {x: function () { return -dist(); }, ease: 'none',
        scrollTrigger: {trigger: mt, start: 'top top', end: function () { return '+=' + dist(); }, pin: true, scrub: .8, invalidateOnRefresh: true, anticipatePin: 1}});
      G.utils.toArray('.ik-mcard').forEach(function (c) {
        G.fromTo(c, {y: 50, rotate: 2, opacity: .3}, {y: 0, rotate: 0, opacity: 1, ease: 'power2.out',
          scrollTrigger: {trigger: c, containerAnimation: tw, start: 'left 95%', end: 'left 60%', scrub: true}});
      });
      return function () { mt.classList.remove('is-pinned'); G.set(track, {x: 0}); };
    });
  }

  /* 6. étapes : ligne de progression */
  var line = d.querySelector('.ik-line span');
  if (line && ST && window.matchMedia('(min-width: 901px)').matches) {
    line.parentNode.style.display = 'block';
    G.fromTo(line, {scaleX: 0}, {scaleX: 1, ease: 'none', scrollTrigger: {trigger: '.ik-steps', start: 'top 80%', end: 'bottom 50%', scrub: true}});
  }

  /* 7. section sombre : la feuille s'ouvre */
  var whyBg = d.querySelector('.ik-why-bg');
  if (whyBg && ST) G.fromTo(whyBg, {clipPath: 'inset(8% 6% 8% 6% round 40px)'}, {clipPath: 'inset(0% 0% 0% 0% round 40px)', ease: 'none',
    scrollTrigger: {trigger: '.ik-why', start: 'top 90%', end: 'top 30%', scrub: true}});

  /* 8. tuiles : encre qui suit la souris + légère profondeur */
  d.querySelectorAll('[data-tilt]').forEach(function (t) {
    t.addEventListener('pointermove', function (e) {
      var r = t.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      t.style.setProperty('--mx', x + 'px'); t.style.setProperty('--my', y + 'px');
      G.to(t, {rotateY: (x / r.width - .5) * 6, rotateX: -(y / r.height - .5) * 6, transformPerspective: 900, duration: .6, ease: 'power2.out'});
    });
    t.addEventListener('pointerleave', function () { G.to(t, {rotateY: 0, rotateX: 0, duration: .8, ease: 'power3.out'}); });
  });

  /* 9. boutons magnétiques (souris uniquement) */
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    d.querySelectorAll('[data-mag]').forEach(function (b) {
      b.addEventListener('pointermove', function (e) { var r = b.getBoundingClientRect();
        G.to(b, {x: (e.clientX - r.left - r.width / 2) * .25, y: (e.clientY - r.top - r.height / 2) * .35, duration: .5, ease: 'power3.out'}); });
      b.addEventListener('pointerleave', function () { G.to(b, {x: 0, y: 0, duration: .7, ease: 'elastic.out(1,.45)'}); });
    });
  }

  if (ST) window.addEventListener('load', function () { ST.refresh(); });
})();
