(function () {
  var root = document.documentElement;
  var hd = document.querySelector('.hd');
  function onScroll() { hd.classList.toggle('is-scrolled', window.scrollY > 10); }
  addEventListener('scroll', onScroll, { passive: true }); onScroll();
  var burger = document.querySelector('.burger'), nav = document.getElementById('nav');
  burger.addEventListener('click', function () { var o = nav.classList.toggle('open'); burger.setAttribute('aria-expanded', o ? 'true' : 'false'); });

  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !window.gsap) return;
  root.classList.add('js-motion');
  gsap.registerPlugin(ScrollTrigger, SplitText);
  var fine = matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* 1. Logo : le contour se dessine, puis la couleur se remplit */
  var paths = document.querySelectorAll('.logo path');
  paths.forEach(function (p) { var L = p.getTotalLength(); p.style.strokeDasharray = L; p.style.strokeDashoffset = L; });
  gsap.timeline()
    .set(paths, { fillOpacity: 0, stroke: function (i) { return i ? '#EF963B' : '#FFFFFF'; }, strokeWidth: 5 })
    .to(paths, { strokeDashoffset: 0, duration: 1.6, ease: 'power2.inOut', stagger: .25 })
    .to(paths, { fillOpacity: 1, duration: .7, ease: 'power2.out' }, '-=.45')
    .to(paths, { strokeWidth: 0, duration: .5 }, '<.25');

  /* 2. Haut de page : le cadre de la vidéo s'ouvre comme un écran, puis recule doucement au défilement */
  var r = matchMedia('(max-width: 600px)').matches ? 22 : 30, rr = ' round ' + r + 'px ' + r + 'px 0px 0px)';
  gsap.fromTo('.hero-media', { clipPath: 'inset(46% 30% 46% 30%' + rr }, { clipPath: 'inset(0% 0% 0% 0%' + rr, duration: 1.6, ease: 'expo.inOut', delay: .15, clearProps: 'clipPath' });
  var hs = { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true };
  gsap.to('.ph-hero', { scale: 1.08, ease: 'none', scrollTrigger: hs });
  gsap.to('.hero-txt', { y: -80, opacity: .15, ease: 'none', scrollTrigger: hs });

  /* 3. Textes : lignes qui montent derrière un masque */
  document.fonts.ready.then(function () {
    var h1 = SplitText.create('.hero h1', { type: 'lines,words', mask: 'lines' });
    gsap.timeline({ delay: .5 })
      .from(h1.words, { yPercent: 115, duration: 1.1, stagger: .07, ease: 'expo.out' })
      .from('.hero .chip', { y: 14, opacity: 0, duration: .7, ease: 'power3.out' }, 0)
      .from('.hero .lead', { y: 18, opacity: 0, duration: .8, ease: 'power3.out' }, .35)
      .from('.hero .cta-row .btn', { y: 18, opacity: 0, duration: .7, stagger: .08, ease: 'power3.out' }, .5)
      .from('.promises li', { y: 12, opacity: 0, duration: .6, stagger: .07, ease: 'power3.out' }, .65)
      .from('.ph-hero > *', { y: 16, opacity: 0, duration: .8, stagger: .08, ease: 'power3.out' }, .4);

    gsap.utils.toArray('.h2, .final .statement').forEach(function (el) {
      var s = SplitText.create(el, { type: 'lines', mask: 'lines' });
      gsap.from(s.lines, { yPercent: 110, duration: 1.1, stagger: .1, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 85%' } });
    });

    /* 4. « Un atelier… » : les mots s'allument au fil du défilement */
    var st = SplitText.create('.atelier .statement', { type: 'words' });
    gsap.fromTo(st.words, { opacity: .26 }, { opacity: 1, stagger: .12, ease: 'none', scrollTrigger: { trigger: '.atelier .statement', start: 'top 78%', end: 'bottom 42%', scrub: true } });
    ScrollTrigger.refresh();
  });

  /* 5. Familles : défilement horizontal épinglé (ordinateur) */
  var mm = gsap.matchMedia();
  mm.add('(min-width: 1021px)', function () {
    var track = document.querySelector('.hx-track'), bar = document.querySelector('.hx-bar i');
    function dist() { return Math.max(0, track.scrollWidth - document.documentElement.clientWidth); }
    var move = gsap.to(track, {
      x: function () { return -dist(); }, ease: 'none',
      scrollTrigger: { trigger: '.hx', start: 'top top', end: function () { return '+=' + dist(); }, pin: true, scrub: 1, invalidateOnRefresh: true,
        onUpdate: function (self) { bar.style.transform = 'scaleX(' + (.2 + self.progress * .8) + ')'; } }
    });
    gsap.utils.toArray('.fam .ph').forEach(function (ph) {
      gsap.fromTo(ph, { scale: .9, opacity: .55 }, { scale: 1, opacity: 1, ease: 'none', scrollTrigger: { trigger: ph, containerAnimation: move, start: 'left right', end: 'center center', scrub: true } });
    });
  });

  /* 6. Cartes : entrée, puis reflet lumineux qui suit la souris */
  gsap.from('.card', { y: 50, opacity: 0, duration: .9, stagger: { each: .07, grid: 'auto' }, ease: 'power3.out', clearProps: 'transform', scrollTrigger: { trigger: '.grid', start: 'top 82%' } });
  if (fine) {
    document.querySelectorAll('.card').forEach(function (c) {
      c.addEventListener('pointermove', function (e) {
        var r = c.getBoundingClientRect();
        c.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100) + '%'); c.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100) + '%');
      });
    });
  }

  /* 7. Étapes : le faisceau descend et allume chaque étape */
  gsap.to('.tl-beam', { scaleY: 1, ease: 'none', scrollTrigger: { trigger: '.tl', start: 'top 62%', end: 'bottom 70%', scrub: .5 } });
  gsap.utils.toArray('.tl-step').forEach(function (s) {
    ScrollTrigger.create({ trigger: s, start: 'top 62%', onEnter: function () { s.classList.add('is-lit'); }, onLeaveBack: function () { s.classList.remove('is-lit'); } });
  });

  /* 8. Apparitions */
  gsap.from('.at-list li', { x: 26, opacity: 0, duration: .7, stagger: .08, ease: 'power3.out', scrollTrigger: { trigger: '.at-list', start: 'top 80%' } });
  gsap.fromTo('.at-frame .ph', { y: 50 }, { y: -20, ease: 'none', scrollTrigger: { trigger: '.at-frame', start: 'top bottom', end: 'bottom top', scrub: true } });
  gsap.from('.dv', { y: 40, opacity: 0, duration: .9, stagger: .1, ease: 'power3.out', scrollTrigger: { trigger: '.deliv', start: 'top 82%' } });
  gsap.from('.visit', { y: 30, opacity: 0, duration: .9, ease: 'power3.out', scrollTrigger: { trigger: '.visit', start: 'top 88%' } });
  gsap.from('.final .lead, .final .cta-row', { y: 24, opacity: 0, duration: .9, stagger: .12, ease: 'power3.out', scrollTrigger: { trigger: '.crest', start: 'bottom 88%' } });

  /* 9. L'éléphant se dessine (contour), puis se remplit, comme le logo */
  function drawEl(sel) {
    var body = document.querySelector(sel + ' .el-body');
    var rest = document.querySelectorAll(sel + ' .el-cuts, ' + sel + ' .el-eye, ' + sel + ' .el-tusk');
    var L = body.getTotalLength();
    gsap.set(body, { strokeDasharray: L, strokeDashoffset: L, stroke: '#fff', strokeWidth: 4, fillOpacity: 0 });
    gsap.set(rest, { opacity: 0 });
    return gsap.timeline()
      .to(body, { strokeDashoffset: 0, duration: 1.5, ease: 'power2.inOut' })
      .to(body, { fillOpacity: 1, duration: .6, ease: 'power2.out' }, '-=.4')
      .to(rest, { opacity: 1, duration: .5, stagger: .08 }, '-=.3')
      .set(body, { strokeWidth: 0 });
  }

  /* 10. Sceau du haut de page : il arrive en tournant ; ses rayons tournent ensuite très lentement */
  gsap.timeline({ delay: 1.2 })
    .from('.sceau', { scale: .4, rotate: -80, opacity: 0, duration: 1.3, ease: 'back.out(1.5)' })
    .add(drawEl('.sceau'), .3);

  /* 11. Armoiries : le soleil se lève, les palmiers poussent, l'éléphant se dessine, le ruban se déroule */
  var crestDraw = drawEl('.ecu-el');
  gsap.timeline({ scrollTrigger: { trigger: '.crest', start: 'top 70%' } })
    .from('.crest-sun', { yPercent: 45, opacity: 0, duration: 1.8, ease: 'power3.out' }, 0)
    .from('.ecu-wrap', { y: 50, opacity: 0, duration: 1.1, ease: 'power3.out' }, 0)
    .from('.crest-palm-l', { rotate: -14, scaleY: .45, opacity: 0, transformOrigin: '40% 100%', duration: 1.4, ease: 'expo.out' }, .2)
    .from('.crest-palm-r', { rotate: 14, scaleY: .45, opacity: 0, transformOrigin: '60% 100%', duration: 1.4, ease: 'expo.out' }, .2)
    .add(crestDraw, .45)
    .from('.ruban', { clipPath: 'inset(0% 50% 0% 50%)', duration: 1.2, ease: 'power3.inOut', clearProps: 'clipPath' }, .75);
})();
