/* SYMO PRINT — profondeur 3D du bandeau d'accueil et apparitions au défilement (déc. 2026) */
(function () {
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hero = document.querySelector('.sx-hero');
  if (hero && !reduce) {
    var stage = hero.querySelector('.sx-stage'), img = hero.querySelector('.sx-img');
    var fine = window.matchMedia('(pointer: fine)').matches, ticking = false, mx = 0, my = 0;
    function render() {
      ticking = false;
      var r = hero.getBoundingClientRect(), vh = window.innerHeight || 800;
      var p = Math.max(-1, Math.min(1, (r.top + r.height / 2 - vh / 2) / vh));
      img.style.translate = '0 ' + (p * -28).toFixed(1) + 'px';
      stage.style.transform = 'rotateX(' + (my * -3.2).toFixed(2) + 'deg) rotateY(' + (mx * 4).toFixed(2) + 'deg)';
    }
    function ask() { if (!ticking) { ticking = true; requestAnimationFrame(render); } }
    window.addEventListener('scroll', ask, { passive: true });
    if (fine) {
      hero.addEventListener('mousemove', function (e) { var r = hero.getBoundingClientRect(); mx = (e.clientX - r.left) / r.width - 0.5; my = (e.clientY - r.top) / r.height - 0.5; ask(); });
      hero.addEventListener('mouseleave', function () { mx = 0; my = 0; ask(); });
    }
    render();
  }
  if (reduce || !('IntersectionObserver' in window)) return;
  var els = document.querySelectorAll('.px-bst,.px-cat,.px-tile,.pcard,.px-sv,.px-find li');
  var io = new IntersectionObserver(function (en) {
    en.forEach(function (x) { if (x.isIntersecting) { var t = x.target; t.classList.add('sx-on'); io.unobserve(t);
      setTimeout(function () { t.classList.remove('sx-rv', 'sx-on'); t.style.transitionDelay = ''; }, 1200); } });
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  Array.prototype.forEach.call(els, function (el, i) {
    var r = el.getBoundingClientRect();
    if (r.top < (window.innerHeight || 800)) return;
    el.classList.add('sx-rv'); el.style.transitionDelay = (i % 4) * 70 + 'ms'; io.observe(el);
  });
  if (window.matchMedia('(pointer: fine)').matches) {
    Array.prototype.forEach.call(document.querySelectorAll('.px-bst,.px-tile,.pcard'), function (el) {
      el.classList.add('sx-tilt');
      el.addEventListener('mousemove', function (e) { var r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        el.style.transform = 'perspective(900px) rotateX(' + (y * -5).toFixed(2) + 'deg) rotateY(' + (x * 6).toFixed(2) + 'deg) translateY(-3px)'; });
      el.addEventListener('mouseleave', function () { el.style.transform = ''; });
    });
  }
})();
