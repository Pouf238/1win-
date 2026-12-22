/* Symo Print — modèle 5 : chargement des animations de l'accueil (GSAP, ScrollTrigger, SplitText, puis m5.js) APRÈS l'affichage de la page.
   Le haut de page s'anime en CSS (m5.css) ; les scripts ne servent qu'aux effets qui suivent le défilement : les charger une fois la page
   affichée (évènement « load ») laisse passer d'abord le texte, les polices et les photos, ce qui accélère l'ouverture sur téléphone.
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
  if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
})();
