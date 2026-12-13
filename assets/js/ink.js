/* Symo Print — refonte « Atelier » (déc. 2026) — PUBLIQUE depuis le 13 déc. 2026.
   Animations (GSAP + ScrollTrigger hébergés sur le site, assets/vendor/gsap) :
   1. arrivée sur la page : la photo de l'atelier se pose, une « tête d'impression » balaie l'image, le titre monte ligne par ligne ;
   2. photo « Votre logo, sur tous vos supports » : elle s'incline en 3D au défilement et suit la souris ;
   3. cartes « Ce que nous imprimons » : léger relief qui suit la souris (ordinateur seulement) ;
   4. « De votre fichier à l'impression » : la ligne des étapes se remplit au défilement.
   Rien ne bouge si l'utilisateur demande moins d'animations ou si GSAP n'est pas chargé : la page reste dans son état final. */
(function () {
  'use strict';
  var d = document, root = d.documentElement;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var G = window.gsap, ST = window.ScrollTrigger;
  if (reduce || !G || !d.querySelector('.ik-home')) return;
  if (ST) G.registerPlugin(ST);
  root.classList.add('ik-js');
  var finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  var wide = window.matchMedia('(min-width: 761px)').matches;

  /* 1. Arrivée sur la page */
  var hero = d.querySelector('.ik-hero');
  if (hero) {
    var media = hero.querySelector('.ik-hero-media'), scan = hero.querySelector('.ik-scan');
    var tl = G.timeline({defaults: {ease: 'power3.out'}});
    tl.fromTo(media, {scale: 1.08}, {scale: 1, duration: 2.4, ease: 'power2.out'}, 0)
      .fromTo(hero.querySelectorAll('.ik-crop'), {opacity: 0, scale: 1.6}, {opacity: 1, scale: 1, duration: .8, stagger: .06}, .15)
      .fromTo(hero.querySelectorAll('.ik-l>span'), {y: '105%'}, {y: '0%', duration: 1.05, ease: 'power4.out', stagger: .12}, .25)
      .fromTo(hero.querySelectorAll('[data-ik="up"]'), {opacity: 0, y: 18}, {opacity: 1, y: 0, duration: .9, stagger: .1}, .55);
    if (scan) tl.fromTo(scan, {top: '0%', opacity: 0}, {top: '100%', opacity: 1, duration: 1.8, ease: 'power1.inOut'}, .2).to(scan, {opacity: 0, duration: .35}, '-=.3');
    if (ST && wide) G.to(media, {yPercent: 10, ease: 'none', scrollTrigger: {trigger: hero, start: 'top top', end: 'bottom top', scrub: true}});
  }

  /* 2. Photo en relief (CSS 3D) */
  var stage = d.querySelector('.ik-stage');
  if (stage) {
    var s3d = stage.querySelector('.ik-3d'), tilt = stage.querySelector('.ik-3d-tilt'), wrap = stage.querySelector('.ik-3d-wrap');
    if (ST && s3d) G.fromTo(s3d, {rotationX: 14, rotationY: -16}, {rotationX: -2, rotationY: 6, ease: 'none',
      scrollTrigger: {trigger: stage, start: 'top bottom', end: 'bottom top', scrub: 1}});
    if (finePointer && tilt && wrap) {
      var rx = G.quickTo(tilt, 'rotationX', {duration: .9, ease: 'power3.out'}), ry = G.quickTo(tilt, 'rotationY', {duration: .9, ease: 'power3.out'});
      wrap.addEventListener('pointermove', function (e) {
        var r = wrap.getBoundingClientRect();
        ry(((e.clientX - r.left) / r.width - .5) * 10); rx((.5 - (e.clientY - r.top) / r.height) * 8);
      });
      wrap.addEventListener('pointerleave', function () { rx(0); ry(0); });
    }
  }

  /* 3. Relief des cartes « Ce que nous imprimons » */
  if (finePointer) {
    d.querySelectorAll('.ik-metier').forEach(function (card) {
      var img = card.querySelector('.ik-mimg');
      card.addEventListener('pointermove', function (e) {
        var r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        G.to(card, {rotationY: (x - .5) * 9, rotationX: (.5 - y) * 7, y: -5, transformPerspective: 900, duration: .5, ease: 'power2.out', overwrite: 'auto'});
        if (img) { img.style.setProperty('--gx', (x * 100).toFixed(1) + '%'); img.style.setProperty('--gy', (y * 100).toFixed(1) + '%'); }
      });
      card.addEventListener('pointerleave', function () { G.to(card, {rotationY: 0, rotationX: 0, y: 0, duration: .7, ease: 'power3.out', overwrite: 'auto'}); });
    });
  }

  /* 4. Étapes : la ligne se remplit, chaque étape s'allume à son tour */
  var steps = d.querySelector('.ik-steps');
  if (steps) {
    var items = steps.querySelectorAll('li');
    if (ST) {
      var best = 0;   /* une fois vue, la ligne reste remplie et les étapes restent allumées (même en remontant) */
      ST.create({trigger: steps, start: 'top 72%', end: 'bottom 62%',
        onUpdate: function (self) { if (self.progress > best) { best = self.progress; G.to(steps, {'--ik-prog': best, duration: .5, overwrite: true}); } }});
      items.forEach(function (li) { ST.create({trigger: li, start: 'top 74%', once: true, onEnter: function () { li.classList.add('is-on'); }}); });
    } else {
      steps.style.setProperty('--ik-prog', '1'); items.forEach(function (li) { li.classList.add('is-on'); });
    }
  }
})();
