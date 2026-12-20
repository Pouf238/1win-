/* ==========================================================================
   Amas Assurances — Page d'accueil
   Thème, langue (FR / EN), menu mobile, tarifs, QR codes de démonstration,
   apparition des sections au défilement et liens de contact.
   ========================================================================== */
(function () {
  "use strict";
  var global = window;
  UI.Theme.init();
  document.documentElement.setAttribute("lang", I18N.lang);
  var t = function (k) { return I18N.t(k); };

  // Icônes déclarées dans le HTML (data-ic)
  function fillIcons() {
    document.querySelectorAll("[data-ic]").forEach(function (el) {
      var size = el.classList.contains("tick") ? 14 : el.classList.contains("tile-ic") || el.classList.contains("lp-step-ic") ? 22 : el.classList.contains("fc-ic") ? 18 : 16;
      el.innerHTML = UI.icon(el.getAttribute("data-ic"), size);
    });
  }

  // Thème + langue
  function refreshToggleIcons() {
    document.getElementById("themeBtn").innerHTML = UI.icon(UI.Theme.get() === "dark" ? "sun" : "moon", 18);
    document.getElementById("langBtn").innerHTML = '<span style="font-size:.78rem;font-weight:700">' + (I18N.lang === "fr" ? "EN" : "FR") + "</span>";
  }
  document.getElementById("themeBtn").addEventListener("click", function () { UI.Theme.toggle(); refreshToggleIcons(); });
  document.getElementById("langBtn").addEventListener("click", function () {
    I18N.toggle();
    renderDynamic();
    refreshToggleIcons();
    UI.toast(I18N.lang === "en" ? "English version" : "Version française", "info");
  });

  // Menu mobile
  var menuBtn = document.getElementById("menuBtn");
  if (menuBtn) {
    menuBtn.innerHTML = UI.icon("menu", 20);
    menuBtn.addEventListener("click", function () {
      UI.modal({
        title: t("ui.menu"),
        body: '<div class="stack" style="--gap:6px">' +
          [["#features", "nav.features"], ["#how", "nav.how"], ["#pricing", "nav.pricing"], ["#faq", "nav.faq"], ["verify.html", "footer.verify"], ["app.html#login", "nav.login"]]
            .map(function (x) { return '<a class="btn btn-ghost btn-block" href="' + x[0] + '" data-close>' + UI.escapeHtml(t(x[1])) + '</a>'; }).join("") +
          '<a class="btn btn-primary btn-block" href="app.html#signup" data-close>' + UI.escapeHtml(t("nav.cta")) + '</a>' +
          '</div>'
      });
    });
  }

  // Barre de navigation : ombre renforcée dès qu'on fait défiler
  var nav = document.querySelector(".nav");
  function onScroll() { if (nav) nav.classList.toggle("is-scrolled", (window.scrollY || 0) > 12); }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // Tarifs par durée (véhicule type : 8 CV, 7,5 M FCFA, usage personnel)
  var sample = { power: 8, value: 7500000, usage: "personnel", year: 2019 };
  function renderDurations() {
    var grid = document.getElementById("durationGrid");
    if (!grid) return;
    var nf = new Intl.NumberFormat(I18N.locale());
    grid.innerHTML = PRICING.DURATIONS.map(function (d) {
      var offers = PRICING.sortOffers(PRICING.computeQuotes(sample, "tiers_plus", d.months), "cheapest");
      var price = Math.round(offers[0].price);
      var best = d.months === 12;
      var perMonth = d.months > 1 ? '<div class="pc-month">' + UI.escapeHtml(t("pricing.perMonth").replace("{x}", nf.format(Math.round(price / d.months)))) + "</div>" : '<div class="pc-month">&nbsp;</div>';
      return '<div class="price-card' + (best ? " best" : "") + '">' +
        (best ? '<span class="pc-badge">' + UI.escapeHtml(t("pricing.best")) + "</span>" : "") +
        '<div class="pc-dur">' + UI.escapeHtml(t("dur." + d.months)) + "</div>" +
        '<div class="pc-from">' + UI.escapeHtml(t("pricing.from")) + "</div>" +
        '<div class="pc-price">' + nf.format(price) + "</div>" +
        '<div class="pc-unit">' + UI.escapeHtml(t("pricing.unit")) + "</div>" + perMonth +
        '<a href="app.html#signup" class="btn ' + (best ? "btn-white" : "btn-soft") + ' btn-block btn-sm">' + UI.escapeHtml(t("pricing.choose")) + "</a></div>";
    }).join("");
  }

  // QR codes des illustrations (contenu fictif, rendu net à toute taille)
  function renderQrs() {
    if (!global.QR) return;
    var demo = "AMAS-2026-412718";
    [["heroQr", "#0B1A3D", "#FFFFFF"], ["certQr", "#0B1A3D", "#FFFFFF"], ["verifyQr", "#0B1A3D", "#FFFFFF"]].forEach(function (q) {
      var el = document.getElementById(q[0]);
      if (!el) return;
      try { el.innerHTML = global.QR.svg(demo, { margin: 1, ecl: "M", dark: q[1], light: q[2], label: "QR code de démonstration" }); } catch (e) { /* illustration facultative */ }
    });
  }

  // Liens de contact : ouverture directe, sinon QR code + copie (aperçu sécurisé)
  document.querySelectorAll("a[data-ext]").forEach(function (a) {
    a.addEventListener("click", function (e) {
      e.preventDefault();
      var kind = a.getAttribute("data-ext");
      UI.openExternal(a.getAttribute("href"), {
        title: t("ext." + kind),
        display: kind === "wa" ? "WhatsApp · +225 07 00 00 00" : a.textContent.trim(),
        reason: t("ext.reason"),
        urlLabel: kind === "mail" ? "Copier l'adresse" : kind === "tel" ? "Copier le numéro" : "Copier le lien",
        copyValue: kind === "wa" ? a.getAttribute("href") : a.textContent.trim()
      });
    });
  });

  // Apparition douce des blocs au défilement (aucun effet si l'animation est réduite).
  // Contrôle par position (pas d'IntersectionObserver) : fiable même dans un cadre.
  function setupReveal() {
    var reduce = global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce || !document.documentElement.getBoundingClientRect) return;
    var items = Array.prototype.slice.call(document.querySelectorAll(".sec-head, .tile, .lp-step, .price-grid, .verify-grid > *, .faq, .cta-band, .stats-grid"));
    document.documentElement.classList.add("has-reveal");
    items.forEach(function (el, i) {
      el.classList.add("reveal");
      if (el.classList.contains("tile") || el.classList.contains("lp-step")) el.style.transitionDelay = (i % 4) * 70 + "ms";
    });
    var pending = items.slice(), queued = false;
    function check() {
      var h = global.innerHeight || 800;
      pending = pending.filter(function (el) {
        if (el.getBoundingClientRect().top < h * 0.94) { el.classList.add("in"); return false; }
        return true;
      });
      if (!pending.length) { global.removeEventListener("scroll", onMove); global.removeEventListener("resize", onMove); }
    }
    function onMove() {
      if (queued) return;
      queued = true;
      (global.requestAnimationFrame || setTimeout)(function () { queued = false; check(); });
    }
    global.addEventListener("scroll", onMove, { passive: true });
    global.addEventListener("resize", onMove);
    check();
  }

  function renderDynamic() { renderDurations(); I18N.apply(); }

  document.getElementById("year").textContent = new Date().getFullYear();
  renderDurations();
  renderQrs();
  fillIcons();
  refreshToggleIcons();
  I18N.apply();
  setupReveal();
})();
