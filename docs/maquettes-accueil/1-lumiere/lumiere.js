(function () {
  var hd = document.querySelector('.hd');
  function onScroll() { hd.classList.toggle('is-scrolled', window.scrollY > 10); }
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  var burger = document.querySelector('.burger'), nav = document.getElementById('nav');
  burger.addEventListener('click', function () { var o = nav.classList.toggle('open'); burger.setAttribute('aria-expanded', o ? 'true' : 'false'); });

  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !window.gsap) return;
  gsap.registerPlugin(ScrollTrigger, SplitText);

  /* 1. Logo : le mot SYMO apparaît de gauche à droite, puis PRINT monte */
  var intro = gsap.timeline({ defaults: { ease: 'power3.out' } });
  intro.fromTo('.logo .lg-clip', { attr: { width: 0 } }, { attr: { width: 619 }, duration: 1.1, ease: 'power2.inOut' })
       .from('.logo .lg-print', { y: 40, opacity: 0, duration: .6 }, '-=.35');

  /* 2. La feuille « sort de l'imprimante », les traits de coupe se tracent */
  intro.fromTo('.sheet .ph-tall', { clipPath: 'inset(0 0 100% 0)' }, { clipPath: 'inset(0 0 0% 0)', duration: 1.5, ease: 'power3.inOut' }, .15)
       .from('.sheet .cm', { scale: 0, opacity: 0, duration: .6, stagger: .08 }, .9)
       .from('.sheet .bar i', { scaleY: 0, transformOrigin: 'bottom', duration: .4, stagger: .05 }, 1.2)
       .from('.sheet .bar span', { opacity: 0, x: -8, duration: .5 }, 1.5);

  /* 3. Titres : lignes qui montent derrière un masque */
  document.fonts.ready.then(function () {
    var h1 = SplitText.create('.hero h1', { type: 'lines', mask: 'lines' });
    intro.from(h1.lines, { yPercent: 105, duration: 1.15, stagger: .12, ease: 'expo.out' }, .25)
         .from('.hero .loc, .hero .lead', { y: 18, opacity: 0, duration: .8, stagger: .1 }, .55)
         .from('.hero .cta-row .btn', { y: 18, opacity: 0, duration: .7, stagger: .08 }, .75)
         .from('.promises li', { y: 12, opacity: 0, duration: .6, stagger: .08 }, .95);

    gsap.utils.toArray('.split').forEach(function (el) {
      var s = SplitText.create(el, { type: 'lines', mask: 'lines' });
      gsap.from(s.lines, { yPercent: 105, duration: 1.1, stagger: .1, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 85%' } });
    });
    ScrollTrigger.refresh();
  });

  /* 4. Apparitions au défilement */
  gsap.utils.toArray('.reveal').forEach(function (el) {
    gsap.from(el, { y: 26, opacity: 0, duration: .9, ease: 'power3.out', scrollTrigger: { trigger: el, start: 'top 88%' } });
  });
  gsap.from('.index li', { y: 30, opacity: 0, duration: .8, stagger: .08, ease: 'power3.out', scrollTrigger: { trigger: '.index', start: 'top 82%' } });
  gsap.from('.card', { y: 40, opacity: 0, duration: .9, stagger: { each: .07, grid: 'auto' }, ease: 'power3.out', scrollTrigger: { trigger: '.grid', start: 'top 82%' } });
  gsap.from('.at-list li', { x: 24, opacity: 0, duration: .7, stagger: .08, ease: 'power3.out', scrollTrigger: { trigger: '.at-list', start: 'top 80%' } });

  /* 5. La ligne des étapes se trace pendant le défilement */
  gsap.fromTo('.st-line', { scaleX: 0 }, { scaleX: 1, ease: 'none', scrollTrigger: { trigger: '.steps', start: 'top 75%', end: 'bottom 55%', scrub: .6 } });
  gsap.from('.steps li', { y: 30, opacity: 0, duration: .8, stagger: .15, ease: 'power3.out', scrollTrigger: { trigger: '.steps', start: 'top 78%' } });

  /* 6. Profondeur : la grande photo de l'atelier glisse légèrement */
  gsap.fromTo('.at-frame .ph', { yPercent: 6, scale: 1.06 }, { yPercent: -6, scale: 1, ease: 'none', scrollTrigger: { trigger: '.at-frame', start: 'top bottom', end: 'bottom top', scrub: true } });
  gsap.to('.sheet', { yPercent: -10, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });

  /* 7. Boutons « aimantés » (souris seulement) */
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.querySelectorAll('.mag').forEach(function (b) {
      var xTo = gsap.quickTo(b, 'x', { duration: .5, ease: 'power3' }), yTo = gsap.quickTo(b, 'y', { duration: .5, ease: 'power3' });
      b.addEventListener('mousemove', function (e) { var r = b.getBoundingClientRect(); xTo((e.clientX - r.left - r.width / 2) * .22); yTo((e.clientY - r.top - r.height / 2) * .3); });
      b.addEventListener('mouseleave', function () { xTo(0); yTo(0); });
    });
  }
})();
