/* Amas Assurances : enregistrement du service worker (fichier séparé : aucune
   balise <script> en ligne, la politique CSP peut donc interdire le code en ligne).
   Dans un cadre (aperçu intégré), on désinscrit au contraire tout ancien worker. */
(function () {
  if (!("serviceWorker" in navigator)) return;
  var framed;
  try { framed = window.self !== window.top; } catch (e) { framed = true; }
  if (framed) {
    if (navigator.serviceWorker.getRegistrations) {
      navigator.serviceWorker.getRegistrations().then(function (rs) {
        rs.forEach(function (r) { r.unregister(); });
      }).catch(function () {});
    }
    return;
  }
  navigator.serviceWorker.register("sw.js").catch(function () {});
})();
