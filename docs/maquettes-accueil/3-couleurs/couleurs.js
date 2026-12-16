(function () {
  var hd = document.querySelector('.hd');
  function onScroll() { hd.classList.toggle('is-scrolled', window.scrollY > 10); }
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  var burger = document.querySelector('.burger'), nav = document.getElementById('nav');
  burger.addEventListener('click', function () { var o = nav.classList.toggle('open'); burger.setAttribute('aria-expanded', o ? 'true' : 'false'); });

  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !window.gsap) return;
  gsap.registerPlugin(ScrollTrigger, SplitText);
  var fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* 1. Logo : posé comme un coup de tampon */
  gsap.from('.logo svg', { scale: 1.4, rotation: -8, opacity: 0, duration: .75, ease: 'back.out(2.2)', delay: .1 });

  /* 2. Titre : « mise en registre ». Cyan, magenta et jaune arrivent décalés, puis s'alignent */
  var rg = gsap.utils.toArray('.rg');
  gsap.set('.rh-base', { opacity: 0 }); gsap.set(rg, { opacity: 1 });
  gsap.timeline({ delay: .35 })
    .from('.rg-c', { x: -28, y: -12, duration: 1.4, ease: 'expo.out' }, 0)
    .from('.rg-m', { x: 24, y: 12, duration: 1.4, ease: 'expo.out' }, .06)
    .from('.rg-y', { x: -10, y: 24, duration: 1.4, ease: 'expo.out' }, .12)
    .to('.rh-base', { opacity: 1, duration: .5 }, .95)
    .to(rg, { opacity: 0, duration: .6 }, 1.1)
    .from('.hero .loc', { y: 14, opacity: 0, duration: .7, ease: 'power3.out' }, 0)
    .from('.hero .lead', { y: 18, opacity: 0, duration: .8, ease: 'power3.out' }, .55)
    .from('.hero .cta-row .btn', { y: 18, opacity: 0, duration: .7, stagger: .08, ease: 'power3.out', clearProps: 'transform' }, .7);
  /* à la souris, les couleurs se décalent légèrement, comme sur une machine mal réglée */
  if (fine) {
    var rh = document.querySelector('.rh');
    var mv = rg.map(function (el, i) { return { x: gsap.quickTo(el, 'x', { duration: .4, ease: 'power3' }), y: gsap.quickTo(el, 'y', { duration: .4, ease: 'power3' }), k: [[-1, -.6], [1, .5], [-.4, 1]][i] }; });
    rh.addEventListener('pointermove', function (e) {
      var r = rh.getBoundingClientRect(), nx = (e.clientX - r.left) / r.width - .5, ny = (e.clientY - r.top) / r.height - .5;
      gsap.to(rg, { opacity: .9, duration: .3, overwrite: 'auto' });
      mv.forEach(function (m) { m.x(m.k[0] * 7 * (nx + .2)); m.y(m.k[1] * 6 * (ny + .2)); });
    });
    rh.addEventListener('pointerleave', function () { mv.forEach(function (m) { m.x(0); m.y(0); }); gsap.to(rg, { opacity: 0, duration: .5, delay: .2, overwrite: 'auto' }); });
  }

  /* 3. L'épreuve (bon à tirer) se pose sur le bloc pétrole, le badge tourne au défilement */
  gsap.timeline({ delay: .3 })
    .from('.block', { scaleX: 0, transformOrigin: '100% 50%', duration: 1.1, ease: 'expo.inOut' })
    .from('.proof', { y: -90, rotation: -15, opacity: 0, duration: 1.3, ease: 'power3.out' }, .35)
    .from('.proof .cm', { scale: 0, opacity: 0, duration: .5, stagger: .07 }, 1.1)
    .from('.proof-bar i', { scaleY: 0, transformOrigin: 'bottom', duration: .4, stagger: .06 }, 1.25)
    .from('.badge', { scale: 0, rotation: -140, duration: 1, ease: 'back.out(1.7)', clearProps: 'transform' }, 1);
  gsap.to('.badge-ring', { rotation: 200, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: .5 } });
  gsap.to('.proof', { y: -40, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });

  /* 4. Le bandeau des produits avance quand on fait défiler */
  gsap.fromTo('.mq-track', { xPercent: 0 }, { xPercent: -28, ease: 'none', scrollTrigger: { trigger: '.marquee', start: 'top bottom', end: 'bottom top', scrub: .5 } });

  /* 5. Titres : les mots arrivent comme posés au tampon */
  document.fonts.ready.then(function () {
    gsap.utils.toArray('.h2, .statement').forEach(function (el) {
      var s = SplitText.create(el, { type: 'words', mask: 'words' });
      gsap.from(s.words, { yPercent: 105, rotation: 5, duration: .9, stagger: .06, ease: 'back.out(1.4)', scrollTrigger: { trigger: el, start: 'top 85%' } });
    });
    ScrollTrigger.refresh();
  });

  /* 6. Familles : chaque tuile « s'imprime » de bas en haut */
  gsap.from('.tile', { clipPath: 'inset(100% 0% 0% 0% round 28px)', duration: 1.1, stagger: .12, ease: 'power3.inOut', clearProps: 'clipPath', scrollTrigger: { trigger: '.bento', start: 'top 80%' } });

  /* 7. Autocollants : collés un par un */
  gsap.from('.stk', { scale: 1.25, opacity: 0, rotation: function (i) { return [-12, 9, -6, 11, -9, 7][i % 6]; }, duration: .7, stagger: .07, ease: 'back.out(1.6)', clearProps: 'transform,opacity', scrollTrigger: { trigger: '.stickers', start: 'top 80%' } });

  /* 8. Étapes : le chemin se trace et allume les numéros */
  var line = document.querySelector('.road-line'), L = line.getTotalLength();
  gsap.set(line, { strokeDasharray: L, strokeDashoffset: L });
  gsap.timeline({ scrollTrigger: { trigger: '.road', start: 'top 78%', end: 'bottom 40%', scrub: .6 } })
    .to(line, { strokeDashoffset: 0, ease: 'none', duration: 1 }, 0)
    .from('.rn1', { scale: 0, duration: .07, ease: 'back.out(3)' }, .09)
    .from('.rn2', { scale: 0, duration: .07, ease: 'back.out(3)' }, .35)
    .from('.rn3', { scale: 0, duration: .07, ease: 'back.out(3)' }, .6)
    .from('.rn4', { scale: 0, duration: .07, ease: 'back.out(3)' }, .85);
  gsap.from('.road-txt li', { y: 26, opacity: 0, duration: .8, stagger: .12, ease: 'power3.out', scrollTrigger: { trigger: '.road-txt', start: 'top 85%' } });

  /* 9. Atelier : les tirages photo s'étalent sur la table */
  var ps = { trigger: '.prints', start: 'top bottom', end: 'center center', scrub: .8 };
  gsap.from('.pr1', { x: 80, y: 120, rotation: 4, ease: 'none', scrollTrigger: ps });
  gsap.from('.pr2', { x: -60, y: 160, rotation: -6, ease: 'none', scrollTrigger: ps });
  gsap.from('.pr3', { y: 200, rotation: 6, ease: 'none', scrollTrigger: ps });
  gsap.from('.at-list li', { x: -24, opacity: 0, duration: .7, stagger: .08, ease: 'power3.out', scrollTrigger: { trigger: '.at-list', start: 'top 80%' } });

  /* 10. Livraison et dernier appel */
  gsap.from('.dv', { y: 40, opacity: 0, duration: .9, stagger: .1, ease: 'power3.out', scrollTrigger: { trigger: '.deliv', start: 'top 82%' } });
  gsap.from('.visit', { y: 40, opacity: 0, duration: .9, ease: 'power3.out', scrollTrigger: { trigger: '.visit', start: 'top 88%' } });
  gsap.from('.final .lead, .final .cta-row', { y: 24, opacity: 0, duration: .9, stagger: .12, ease: 'power3.out', scrollTrigger: { trigger: '.final', start: 'top 70%' } });
})();
