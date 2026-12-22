/* Symo Print — modèle 5 « Néon Couleurs + Emblème » : animations de l'accueil (GSAP + ScrollTrigger + SplitText hébergés sur le site).
   L'arrivée sur la page (logo qui se dessine, écran qui s'ouvre, titres, tirages photo, sceau) est faite en CSS (m5.css) : rien ne clignote au chargement.
   Ici, seulement ce qui suit le défilement :
   1. le haut de page recule doucement ; 2. les titres montent ligne par ligne ; 3. « Un atelier… » s'allume mot à mot ;
   4. les familles défilent à l'horizontale (ordinateur) ; 5. cartes : entrée et reflet qui suit la souris ;
   6. le faisceau des étapes descend et allume chaque étape ; 7. apparitions ; 8. armoiries : soleil, palmiers, éléphant, ruban.
   Rien ne bouge si l'utilisateur demande moins d'animations ou si GSAP n'est pas chargé : la page reste dans son état final. */
(function () {
  'use strict';
  var d = document, root = d.documentElement;
  var mm = function (q) { return window.matchMedia && window.matchMedia(q).matches; };
  var G = window.gsap, ST = window.ScrollTrigger, SP = window.SplitText;
  var home = d.querySelector('.n5');
  if (!home || mm('(prefers-reduced-motion: reduce)') || !G || !ST) return;
  G.registerPlugin(ST); if (SP) G.registerPlugin(SP);
  root.classList.add('js-motion');
  var $ = function (s, c) { return (c || d).querySelector(s); }, $$ = function (s, c) { return Array.prototype.slice.call((c || d).querySelectorAll(s)); };
  var header = $('.header');
  function headH() { return header ? Math.round(header.getBoundingClientRect().height) : 0; }
  function setHead() { root.style.setProperty('--n5-hh', headH() + 'px'); }
  setHead(); window.addEventListener('resize', setHead, { passive: true });

  /* 1. Haut de page : la lumière s'approche, le texte s'efface doucement */
  var hero = $('.n5-hero');
  if (hero) {
    var hs = { trigger: hero, start: 'top top', end: 'bottom top', scrub: true };
    G.to($('.n5-hero-glow', hero), { scale: 1.08, ease: 'none', scrollTrigger: hs });
    G.to($('.n5-hero-txt', hero), { y: -70, opacity: .2, ease: 'none', scrollTrigger: hs });
    G.to($('.n5-prints', hero), { y: -40, ease: 'none', scrollTrigger: hs });
  }

  /* 2 et 3. Titres : lignes qui montent derrière un masque ; « Un atelier… » mot à mot */
  function texts() {
    if (!SP) return;
    $$('.n5-h2, .n5-final .n5-statement').forEach(function (el) {
      var s = SP.create(el, { type: 'lines', mask: 'lines' });
      G.from(s.lines, { yPercent: 110, duration: 1.1, stagger: .1, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 86%' } });
    });
    var at = $('.n5-atelier .n5-statement');
    if (at) {
      var w = SP.create(at, { type: 'words' });
      G.fromTo(w.words, { opacity: .62 }, { opacity: 1, stagger: .12, ease: 'none', scrollTrigger: { trigger: at, start: 'top 80%', end: 'bottom 45%', scrub: true } });
    }
    ST.refresh();
  }
  if (d.fonts && d.fonts.ready) d.fonts.ready.then(texts); else texts();

  /* 4. Familles : défilement horizontal épinglé (ordinateur), sous l'en-tête qui reste en haut */
  var hx = $('.n5-hx'), track = $('.n5-hx-track'), bar = $('.n5-hx-bar i');
  if (hx && track) {
    G.matchMedia().add('(min-width: 1021px)', function () {
      function dist() { return Math.max(0, track.scrollWidth - root.clientWidth); }
      var move = G.to(track, {
        x: function () { return -dist(); }, ease: 'none',
        scrollTrigger: { trigger: hx, start: function () { return 'top ' + headH() + 'px'; }, end: function () { return '+=' + dist(); }, pin: true, scrub: 1, invalidateOnRefresh: true, anticipatePin: 1,
          onUpdate: function (self) { if (bar) bar.style.transform = 'scaleX(' + (.2 + self.progress * .8) + ')'; } }
      });
      $$('.n5-fam-ph', track).forEach(function (ph) {
        G.fromTo(ph, { scale: .9, opacity: .55 }, { scale: 1, opacity: 1, ease: 'none', scrollTrigger: { trigger: ph, containerAnimation: move, start: 'left right', end: 'center center', scrub: true } });
      });
    });
  }

  /* 5. Cartes : entrée, puis reflet orange qui suit la souris */
  var grid = $('.n5-grid');
  if (grid) G.from($$('.n5-card', grid), { y: 50, opacity: 0, duration: .9, stagger: { each: .07, grid: 'auto' }, ease: 'power3.out', clearProps: 'transform,opacity', scrollTrigger: { trigger: grid, start: 'top 84%' } });
  if (mm('(hover: hover) and (pointer: fine)')) {
    $$('.n5-card').forEach(function (c) {
      c.addEventListener('pointermove', function (e) {
        var r = c.getBoundingClientRect();
        c.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100).toFixed(1) + '%'); c.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100).toFixed(1) + '%');
      });
    });
  }

  /* 6. Étapes : le faisceau descend et allume chaque étape */
  var tl = $('.n5-tl');
  if (tl) {
    G.fromTo(tl, { '--beam': 0 }, { '--beam': 1, ease: 'none', scrollTrigger: { trigger: tl, start: 'top 62%', end: 'bottom 70%', scrub: .5 } });
    $$('.n5-tl-step', tl).forEach(function (s) {
      ST.create({ trigger: s, start: 'top 64%', onEnter: function () { s.classList.add('is-lit'); }, onLeaveBack: function () { s.classList.remove('is-lit'); } });
    });
  }

  /* 7. Apparitions */
  function rise(sel, trig, o) {
    var els = $$(sel); if (!els.length) return;
    G.from(els, Object.assign({ y: 36, opacity: 0, duration: .9, stagger: .1, ease: 'power3.out', clearProps: 'transform,opacity', scrollTrigger: { trigger: $(trig) || els[0], start: 'top 84%' } }, o || {}));
  }
  rise('.n5-at-list li', '.n5-at-list', { x: 26, y: 0, stagger: .08, duration: .7 });
  var frame = $('.n5-at-photos');
  if (frame && mm('(min-width: 761px)')) G.fromTo(frame, { y: 50 }, { y: -20, ease: 'none', scrollTrigger: { trigger: frame, start: 'top bottom', end: 'bottom top', scrub: true } });
  rise('.n5-dv', '.n5-dvs');
  rise('.n5-visit', '.n5-visit', { y: 30, stagger: 0 });

  /* 8. Armoiries : le soleil se lève, les palmiers poussent, l'éléphant se dessine, le ruban se déroule */
  var crest = $('.n5-crest');
  if (crest) {
    var body = $('.ecu-el .el-body', crest), rest = $$('.ecu-el .el-cuts, .ecu-el .el-eye, .ecu-el .el-tusk', crest);
    var t = G.timeline({ scrollTrigger: { trigger: crest, start: 'top 72%' } })
      .from($('.crest-sun', crest), { yPercent: 45, opacity: 0, duration: 1.8, ease: 'power3.out' }, 0)
      .from($('.ecu-wrap', crest), { y: 50, opacity: 0, duration: 1.1, ease: 'power3.out' }, 0)
      .from($('.crest-palm-l', crest), { rotate: -14, scaleY: .45, opacity: 0, transformOrigin: '40% 100%', duration: 1.4, ease: 'expo.out' }, .2)
      .from($('.crest-palm-r', crest), { rotate: 14, scaleY: .45, opacity: 0, transformOrigin: '60% 100%', duration: 1.4, ease: 'expo.out' }, .2)
      .from($('.ruban', crest), { clipPath: 'inset(0% 50% 0% 50%)', duration: 1.2, ease: 'power3.inOut', clearProps: 'clipPath' }, .75);
    if (body) {
      G.set(body, { strokeDasharray: 1, strokeDashoffset: 1, stroke: '#fff', strokeWidth: 4, fillOpacity: 0 });
      G.set(rest, { opacity: 0 });
      t.to(body, { strokeDashoffset: 0, duration: 1.5, ease: 'power2.inOut' }, .45)
        .to(body, { fillOpacity: 1, duration: .6, ease: 'power2.out' }, '-=.4')
        .to(rest, { opacity: 1, duration: .5, stagger: .08 }, '-=.3')
        .set(body, { strokeWidth: 0 });
    }
    rise('.n5-final .n5-lead, .n5-final .n5-cta', '.n5-final .n5-lead', { y: 24, stagger: .12 });
  }

  /* filet de sécurité : après le chargement des images, on recalcule les positions (ce fichier est chargé après l'affichage : js/m5-boot.js) */
  if (d.readyState === 'complete') ST.refresh(); else window.addEventListener('load', function () { ST.refresh(); });
})();
