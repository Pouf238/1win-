/* Symo Print — refonte « Atelier » (déc. 2026) — APERÇU.
   Un seul moment animé : l'arrivée sur la page (la photo de l'atelier se pose, une « tête d'impression » balaie l'image,
   le titre monte ligne par ligne). GSAP + ScrollTrigger hébergés sur le site (assets/vendor/gsap).
   Rien ne bouge si l'utilisateur demande moins d'animations ou si GSAP n'est pas chargé : la page reste dans son état final. */
(function () {
  'use strict';
  var d = document, root = d.documentElement;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var G = window.gsap, ST = window.ScrollTrigger;
  var hero = d.querySelector('.ik-hero');
  if (reduce || !G || !hero) return;
  if (ST) G.registerPlugin(ST);
  root.classList.add('ik-js');

  var media = hero.querySelector('.ik-hero-media'), scan = hero.querySelector('.ik-scan');
  var tl = G.timeline({defaults: {ease: 'power3.out'}});
  tl.fromTo(media, {scale: 1.08}, {scale: 1, duration: 2.4, ease: 'power2.out'}, 0)
    .fromTo(hero.querySelectorAll('.ik-crop'), {opacity: 0, scale: 1.6}, {opacity: 1, scale: 1, duration: .8, stagger: .06}, .15)
    .fromTo(hero.querySelectorAll('.ik-l>span'), {y: '105%'}, {y: '0%', duration: 1.05, ease: 'power4.out', stagger: .12}, .25)
    .fromTo(hero.querySelectorAll('[data-ik="up"]'), {opacity: 0, y: 18}, {opacity: 1, y: 0, duration: .9, stagger: .1}, .55);
  if (scan) tl.fromTo(scan, {top: '0%', opacity: 0}, {top: '100%', opacity: 1, duration: 1.8, ease: 'power1.inOut'}, .2).to(scan, {opacity: 0, duration: .35}, '-=.3');

  /* Au défilement (grand écran) : la photo de l'atelier glisse un peu moins vite que le texte. */
  if (ST && window.matchMedia('(min-width: 761px)').matches) {
    G.to(media, {yPercent: 10, ease: 'none', scrollTrigger: {trigger: hero, start: 'top top', end: 'bottom top', scrub: true}});
  }
})();
