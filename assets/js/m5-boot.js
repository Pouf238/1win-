/* Symo Print — modèle 5 : chargement des animations de l'accueil (GSAP, ScrollTrigger, SplitText, puis m5.js) APRÈS l'affichage de la page.
   Le haut de page s'anime en CSS (m5.css) ; les scripts ne servent qu'aux effets qui suivent le défilement : les charger une fois la page
   affichée (évènement « load », puis deux images d'écran et un moment calme) laisse passer d'abord le texte, les polices et les photos,
   ce qui accélère l'ouverture sur téléphone : mesuré le 22 déc. 2026, ces scripts exécutés avant le premier affichage le retardaient
   d'environ 0,5 s sur un téléphone lent.
   Liste des fichiers dans data-load (adresses du site, dans l'ordre d'exécution). Compatible CSP : aucun script en ligne. */
(function () {
  'use strict';
  var me = document.currentScript, list = ((me && me.getAttribute('data-load')) || '').split(' ').filter(Boolean);
  function go() {
    list.forEach(function (u) {
      if (!/^\/assets\//.test(u)) return;   // uniquement les fichiers du site
      var s = document.createElement('script'); s.src = u; s.async = false; document.body.appendChild(s);   // async = false : ordre respecté
    });
  }
  // après le premier affichage : deux images d'écran (la page est peinte), puis un moment calme du processeur
  function later() {
    requestAnimationFrame(function () { requestAnimationFrame(function () {
      if ('requestIdleCallback' in window) window.requestIdleCallback(go, { timeout: 1500 }); else setTimeout(go, 1);
    }); });
  }
  if (document.readyState === 'complete') later(); else window.addEventListener('load', later, { once: true });
})();
