/* ==========================================================================
   Amas Assurances — Page d'accueil
   Thème, langue (FR / EN), menu mobile, fonctionnalités, tarifs, compteurs
   et liens de contact (e-mail, WhatsApp, téléphone).
   ========================================================================== */
(function () {
  "use strict";
  UI.Theme.init();
  document.documentElement.setAttribute("lang", I18N.lang);
  var t = function (k) { return I18N.t(k); };

  // Icônes déclarées dans le HTML (data-ic)
  function fillIcons() {
    document.querySelectorAll("[data-ic]").forEach(function (el) { el.innerHTML = UI.icon(el.getAttribute("data-ic"), el.classList.contains("tick") ? 15 : 16); });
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
          [["#features", "nav.features"], ["#how", "nav.how"], ["#pricing", "nav.pricing"], ["#partners", "nav.partners"], ["verify.html", "footer.verify"], ["app.html#login", "nav.login"]]
            .map(function (x) { return '<a class="btn btn-ghost btn-block" href="' + x[0] + '" data-close>' + UI.escapeHtml(t(x[1])) + '</a>'; }).join("") +
          '<a class="btn btn-accent btn-block" href="app.html#signup" data-close>' + UI.escapeHtml(t("nav.cta")) + '</a>' +
          '</div>'
      });
    });
  }

  // Fonctionnalités
  var FEATURES = ["camera", "grid", "wallet", "file", "whatsapp", "robot", "refresh", "gift", "lock"];
  function renderFeatures() {
    document.getElementById("featureGrid").innerHTML = FEATURES.map(function (icon, i) {
      var k = "f" + (i + 1);
      return '<article class="feature card card-hover"><span class="icon-tile">' + UI.icon(icon, 24) +
        '</span><h3>' + UI.escapeHtml(t(k + ".t")) + "</h3><p>" + UI.escapeHtml(t(k + ".d")) + "</p></article>";
    }).join("");
  }

  // Tarifs par durée (véhicule type : 8 CV, 7,5 M FCFA, usage personnel)
  var sample = { power: 8, value: 7500000, usage: "personnel", year: 2019 };
  function renderDurations() {
    var grid = document.getElementById("durationGrid");
    if (!grid) return;
    var nf = new Intl.NumberFormat(I18N.locale());
    grid.innerHTML = PRICING.DURATIONS.map(function (d) {
      var offers = PRICING.sortOffers(PRICING.computeQuotes(sample, "tiers_plus", d.months), "cheapest");
      var best = d.months === 12;
      return '<div class="card card-hover" style="text-align:center;' + (best ? "border-color:var(--brand)" : "") + '">' +
        (best ? '<span class="badge badge-brand" style="margin-bottom:10px">' + t("pricing.best") + '</span>' : '<div style="height:26px"></div>') +
        '<div style="font-weight:700;font-size:1.05rem">' + t("dur." + d.months) + '</div>' +
        '<div class="muted" style="font-size:.82rem;margin-top:2px">' + t("pricing.from") + '</div>' +
        '<div class="brand-blue" style="font-size:1.7rem;font-weight:800;letter-spacing:-.02em;margin-top:4px">' + nf.format(Math.round(offers[0].price)) + '</div>' +
        '<div class="muted" style="font-size:.78rem">' + t("pricing.unit") + '</div>' +
        '<a href="app.html#signup" class="btn btn-soft btn-block btn-sm" style="margin-top:14px">' + t("pricing.choose") + '</a></div>';
    }).join("");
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

  // Compteurs animés
  function animateCounters() {
    document.querySelectorAll("[data-count]").forEach(function (el) {
      var target = +el.getAttribute("data-count"); var suffix = el.getAttribute("data-suffix") || "";
      var dur = 1200, start = performance.now();
      function tick(now) {
        var p = Math.min((now - start) / dur, 1); var ease = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(target * ease).toLocaleString(I18N.locale()) + suffix;
        if (p < 1) requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    });
  }
  var statsEl = document.querySelector(".stats-grid");
  if (statsEl && "IntersectionObserver" in window) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { if (e.isIntersecting) { animateCounters(); io.disconnect(); } });
    }, { threshold: .4 });
    io.observe(statsEl);
  } else animateCounters();

  function renderDynamic() { renderFeatures(); renderDurations(); }

  document.getElementById("year").textContent = new Date().getFullYear();
  renderDynamic();
  fillIcons();
  refreshToggleIcons();
  I18N.apply();
})();
