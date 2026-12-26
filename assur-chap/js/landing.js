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
  function switchLang() {
    I18N.toggle();
    renderDynamic();
    refreshToggleIcons();
    UI.toast(I18N.lang === "en" ? "English version" : "Version française", "info");
  }
  document.getElementById("langBtn").addEventListener("click", switchLang);

  // Menu mobile : les sections de la page, puis l'espace client mis en avant, la langue et l'accès de l'équipe
  var menuBtn = document.getElementById("menuBtn");
  if (menuBtn) {
    menuBtn.innerHTML = UI.icon("menu", 20);
    menuBtn.addEventListener("click", function () {
      var h = UI.escapeHtml;
      UI.modal({
        title: t("ui.menu"),
        body: '<div class="stack" style="--gap:6px">' +
          [["#features", "nav.features"], ["#how", "nav.how"], ["#pricing", "nav.pricing"], ["#faq", "nav.faq"], ["verify.html", "footer.verify"]]
            .map(function (x) { return '<a class="btn btn-ghost btn-block" href="' + x[0] + '" data-close>' + h(t(x[1])) + '</a>'; }).join("") +
          '<div class="menu-space"><div class="menu-space-t">' + UI.icon("user", 17) + h(t("nav.space")) + '</div>' +
            '<p class="menu-space-d">' + h(t("menu.spaceHint")) + '</p>' +
            '<div class="menu-space-row"><a class="btn btn-ghost" href="app.html#login" data-close>' + h(t("nav.login")) + '</a>' +
            '<a class="btn btn-primary" href="app.html#signup" data-close>' + h(t("footer.signup")) + '</a></div></div>' +
          '<div class="menu-foot"><button type="button" class="menu-foot-l" data-lang data-close title="' + h(t("ui.lang")) + '">' + UI.icon("globe", 17) + h(t("menu.lang")) + '</button>' +
            '<a class="menu-foot-l" href="gestion.html" data-close>' + UI.icon("briefcase", 17) + h(t("footer.team")) + '</a></div>' +
          '</div>',
        onMount: function (bd) { bd.querySelector("[data-lang]").addEventListener("click", switchLang); }
      });
    });
  }

  // Barre de navigation : ombre renforcée dès qu'on fait défiler
  var nav = document.querySelector(".nav");
  function onScroll() { if (nav) nav.classList.toggle("is-scrolled", (window.scrollY || 0) > 12); }
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();

  // Tarifs Amas par durée : « à partir de » = tranche la moins chère de la catégorie choisie
  var SHOW_MONTHS = [1, 3, 6, 12];
  var CAT_ICONS = { vp: "car", tpc: "truck", tpm: "truck", cyclo: "moto" };
  var curCat = "vp";
  function fromPrice(cat, m) {
    var i = cat.months.indexOf(m);
    return i < 0 ? null : Math.min.apply(null, cat.bands.map(function (b) { return b.rows.ttc[i]; }));
  }
  function renderCategories() {
    var box = document.getElementById("catSwitch");
    if (!box || !global.PRICING) return;
    box.innerHTML = PRICING.CATEGORIES.map(function (c) {
      return '<button type="button" class="cat-chip" data-cat="' + UI.escapeHtml(c.id) + '" aria-pressed="' + (c.id === curCat) + '">' +
        UI.icon(CAT_ICONS[c.id] || "car", 16) + "<span>" + UI.escapeHtml(t("cat." + c.id)) + "</span></button>";
    }).join("");
  }
  function renderDurations() {
    var grid = document.getElementById("durationGrid");
    if (!grid || !global.PRICING) return;
    renderCategories();
    var cat = PRICING.category(curCat) || PRICING.CATEGORIES[0];
    var nf = new Intl.NumberFormat(I18N.locale());
    var months = SHOW_MONTHS.filter(function (m) { return cat.months.indexOf(m) >= 0; });
    grid.classList.toggle("is-2", months.length === 2);
    grid.innerHTML = months.map(function (m) {
      var d = { months: m };
      var price = fromPrice(cat, m);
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

  var catBox = document.getElementById("catSwitch");
  if (catBox) catBox.addEventListener("click", function (e) {
    var b = e.target.closest ? e.target.closest("[data-cat]") : null;
    if (!b || b.getAttribute("data-cat") === curCat) return;
    curCat = b.getAttribute("data-cat");
    renderDurations();
    var nb = document.querySelector('#catSwitch [data-cat="' + curCat + '"]');
    if (nb) nb.focus();
  });

  // Exemples chiffrés de la page : toujours calculés depuis la grille Amas (aucun montant saisi à la main)
  var SAMPLES = { vp8: { category: "vp", power: 8, fuel: "Essence" }, moto125: { category: "cyclo", engineCc: 125 } };
  function sampleAmount(spec) {               // "vp8:12" (prime TTC) ou "vp8:12:dr+ipt" (somme de lignes)
    var p = String(spec).split(":"), q = global.PRICING && SAMPLES[p[0]] ? PRICING.quote(SAMPLES[p[0]], +p[1]) : null;
    if (!q || !q.ok) return null;
    return p[2] ? p[2].split("+").reduce(function (a, k) { return a + (q.rows[k] || 0); }, 0) : q.price;
  }
  function renderSamples() {
    var nf = new Intl.NumberFormat(I18N.locale());
    document.querySelectorAll("[data-amount]").forEach(function (el) {
      var v = sampleAmount(el.getAttribute("data-amount"));
      if (v == null) return;
      var key = el.getAttribute("data-i18n"), tpl = key ? t(key) : "";
      el.textContent = tpl.indexOf("{x}") >= 0 ? tpl.replace("{x}", nf.format(v)) : nf.format(v);
    });
    document.querySelectorAll("[data-bar]").forEach(function (el) {
      var spec = el.getAttribute("data-bar"), part = sampleAmount(spec), total = sampleAmount(spec.split(":").slice(0, 2).join(":"));
      if (part != null && total) el.style.width = Math.max(4, Math.round(part / total * 100)) + "%";
    });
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

  function renderDynamic() { renderDurations(); I18N.apply(); renderSamples(); }

  document.getElementById("year").textContent = new Date().getFullYear();
  renderDurations();
  renderQrs();
  fillIcons();
  refreshToggleIcons();
  I18N.apply();
  renderSamples();
  setupReveal();
})();
