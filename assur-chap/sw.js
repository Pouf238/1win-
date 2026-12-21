/* Amas Assurances — Service Worker (PWA, hors ligne)
   Réseau d'abord : la version en ligne est toujours servie quand elle est
   joignable ; le cache ne sert qu'en cas de coupure réseau. */
var CACHE = "amas-v5";
var ASSETS = [
  "index.html", "app.html", "verify.html", "admin.html",
  "css/theme.css", "css/components.css", "css/landing.css", "css/app.css",
  "js/i18n.js", "js/ui.js", "js/tarifs-data.js", "js/pricing.js", "js/store.js", "js/qr.js", "js/pdf.js", "js/docs.js", "js/totp.js",
  "config.js", "js/supabaseClient.js", "js/api.js", "js/ai.js",
  "js/landing.js", "js/app.js", "js/verify.js", "js/admin.js", "js/sw-register.js",
  "assets/logo.png", "assets/logo-white.png", "assets/favicon-32.png", "assets/icon-192.png", "assets/icon-512.png", "manifest.webmanifest"
];

self.addEventListener("install", function (e) {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return Promise.all(ASSETS.map(function (a) { return c.add(a).catch(function () {}); }));
  }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) { if (k !== CACHE) return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  var req = e.request;
  if (req.method !== "GET") return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return; // ni Supabase, ni polices, ni CDN
  e.respondWith(
    fetch(req).then(function (res) {
      if (res && res.status === 200 && res.type === "basic") {
        var copy = res.clone();
        caches.open(CACHE).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () {
      return caches.match(req, { ignoreSearch: req.mode === "navigate" }).then(function (cached) {
        return cached || Response.error();
      });
    })
  );
});
