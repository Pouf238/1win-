/* ==========================================================================
   Amas Assurances — Espace administrateur / agent
   Connexion obligatoire (rôle admin ou agent), puis : statistiques, contrats
   (attestation PDF), clients, tarifs Amas (grilles officielles et simulateur),
   sinistres (suivi du dossier avec notification du client), encaissements.
   ========================================================================== */
(function () {
  "use strict";
  UI.Theme.init();
  Store.init();
  var I = UI.icon, esc = UI.escapeHtml, fcfa = UI.fcfa, fdate = UI.fdate;
  var root = document.getElementById("root");
  // Anciens liens (comparateur multi-assureurs) redirigés vers les nouveaux onglets
  var ALIAS = { insurers: "tarifs", commissions: "payments" };
  function readTab() { var t = location.hash.replace("#", "") || "overview"; return ALIAS[t] || t; }
  var tab = readTab();
  window.addEventListener("hashchange", function () { tab = readTab(); render(); });

  var TABS = [
    { key: "overview", icon: "chart", label: "Statistiques" },
    { key: "contracts", icon: "file", label: "Contrats" },
    { key: "clients", icon: "users", label: "Clients" },
    { key: "tarifs", icon: "grid", label: "Tarifs" },
    { key: "claims", icon: "warning", label: "Sinistres" },
    { key: "payments", icon: "wallet", label: "Encaissements" }
  ];
  var CLAIM_STEPS = ["Déclaration reçue", "En cours d'expertise", "Expert mandaté", "Approuvé", "Indemnisé"];
  var CASHBACK = 2500;
  var CAT_COLORS = { vp: "var(--brand)", tpc: "var(--accent)", tpm: "var(--brand-700)", cyclo: "var(--warning)" };
  function nfmt(n) { return Math.round(n || 0).toLocaleString("fr-FR"); }
  // Catégorie tarifaire d'un contrat : instantané du tarif, sinon catégorie du véhicule
  function contractCat(c) {
    var id = (c.tariff && c.tariff.category) || (Store.vehicle(c.vehicleId) || {}).category || "vp";
    return PRICING.category(id) || { id: id, label: id, short: id };
  }

  function staff() { var u = Store.currentUser(); return u && (u.role === "admin" || u.role === "agent") ? u : null; }
  function initials(n) { return String(n || "?").split(" ").filter(Boolean).map(function (w) { return w[0]; }).slice(0, 2).join("").toUpperCase(); }
  function spin(t) { return '<span class="spinner" aria-hidden="true"></span>' + (t ? " " + t : ""); }

  /* ------------------------------------------------------------ Connexion */
  function gate() {
    var u = Store.currentUser();
    root.innerHTML =
      '<div class="auth-main adm-gate" style="min-height:100vh"><div class="auth-card card card-pad-lg">' +
        '<div style="margin-bottom:18px">' + UI.logo("index.html") + '</div>' +
        '<span class="badge badge-accent">' + I("lock", 13) + ' Espace réservé</span>' +
        '<h2 style="font-size:1.45rem;margin-top:12px">Administration</h2>' +
        '<p class="muted" style="font-size:.9rem;margin:6px 0 18px">' + (u ? "Le compte « " + esc(u.name) + " » n'a pas accès à l'administration. " : "") +
        'Connectez-vous avec un compte administrateur ou agent. Démo : identifiants pré-remplis.</p>' +
        '<form id="admForm" class="stack" style="--gap:12px">' +
          '<label class="field"><span class="label">E-mail</span><input class="input" name="id" autocomplete="username" value="admin@amas-assurances.com" required /></label>' +
          '<label class="field"><span class="label">Mot de passe</span><input class="input" name="pw" type="password" autocomplete="current-password" value="admin" required /></label>' +
          '<button class="btn btn-primary btn-block btn-lg" type="submit">Se connecter</button>' +
          '<a class="btn btn-ghost btn-block" href="app.html">' + I("arrowLeft", 16) + ' Retour à l\'espace client</a>' +
        '</form></div></div>';
    document.getElementById("admForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var f = e.target, r = Store.login(f.id.value, f.pw.value);
      if (r.error) return UI.toast(r.error, "error");
      if (r.pending2fa) return UI.toast("Ce compte utilise la double authentification : connectez-vous d'abord dans l'espace client.", "info");
      if (r.user.role !== "admin" && r.user.role !== "agent") { Store.logout(); return UI.toast("Ce compte n'a pas accès à l'administration.", "error"); }
      UI.toast("Bienvenue " + r.user.name.split(" ")[0], "success");
      render();
    });
  }

  /* ---------------------------------------------------------------- Shell */
  function render() {
    var me = staff();
    if (!me) return gate();
    var s = Store.adminStats();
    var side = TABS.map(function (t) {
      return '<a class="side-link ' + (tab === t.key ? "is-active" : "") + '" href="#' + t.key + '">' + I(t.icon, 20) + "<span>" + t.label + "</span></a>";
    }).join("");
    var body = "";
    if (tab === "contracts") body = contractsTab();
    else if (tab === "clients") body = clientsTab();
    else if (tab === "tarifs") body = tarifsTab();
    else if (tab === "claims") body = claimsTab();
    else if (tab === "payments") body = paymentsTab();
    else body = overview(s);

    root.innerHTML =
      '<div class="app"><aside class="sidebar">' +
        UI.logo("index.html") +
        '<span class="badge badge-accent" style="margin:0 8px 10px">' + I("lock", 13) + (me.role === "admin" ? " Administrateur" : " Agent") + '</span>' +
        side +
        '<div class="side-foot"><div class="side-sep"></div>' +
          '<a class="side-link" href="app.html">' + I("home", 20) + '<span>Espace client</span></a>' +
          '<button class="side-link" type="button" data-logout>' + I("logout", 20) + '<span>Déconnexion</span></button></div>' +
      '</aside><div class="main">' +
        '<header class="topbar"><button class="icon-btn only-mobile" type="button" id="menuBtn" aria-label="Menu">' + I("menu", 22) + '</button>' +
        '<h1>Administration</h1><div class="spacer"></div>' +
        '<button class="icon-btn" type="button" id="themeBtn" aria-label="Changer de thème">' + I(UI.Theme.get() === "dark" ? "sun" : "moon", 20) + '</button>' +
        '<span class="avatar" style="width:34px;height:34px;font-size:.8rem" title="' + esc(me.name) + '">' + esc(initials(me.name)) + '</span></header>' +
        '<main class="page">' + body + '</main>' +
      '</div></div>';
    document.getElementById("themeBtn").addEventListener("click", function () { UI.Theme.toggle(); render(); });
    document.getElementById("menuBtn").addEventListener("click", function () {
      UI.modal({ title: "Menu", body: '<nav class="menu-list">' + TABS.map(function (t) {
        return '<a class="side-link ' + (tab === t.key ? "is-active" : "") + '" href="#' + t.key + '" data-close>' + I(t.icon, 20) + "<span>" + t.label + "</span></a>";
      }).join("") + '<div class="side-sep"></div><a class="side-link" href="app.html">' + I("home", 20) + '<span>Espace client</span></a>' +
        '<button class="side-link" type="button" data-close data-logout>' + I("logout", 20) + '<span>Déconnexion</span></button></nav>',
        onMount: function (bd) { bd.querySelector("[data-logout]").addEventListener("click", logout); } });
    });
    root.querySelectorAll("[data-logout]").forEach(function (b) { b.addEventListener("click", logout); });
    bind();
    window.scrollTo(0, 0);
  }
  function logout() { Store.logout(); UI.toast("Vous êtes déconnecté", "info"); render(); }

  function bind() {
    var sim = document.getElementById("simForm");
    if (sim) bindSimulator(sim);
    root.querySelectorAll("[data-band]").forEach(function (b) {
      b.addEventListener("click", function () { var p = b.getAttribute("data-band").split(":"); bandSheet(p[0], p[1]); });
    });
    root.querySelectorAll("[data-advance]").forEach(function (b) { b.addEventListener("click", function () { advanceClaim(b.getAttribute("data-advance")); }); });
    root.querySelectorAll("[data-reject]").forEach(function (b) { b.addEventListener("click", function () { rejectClaim(b.getAttribute("data-reject")); }); });
    root.querySelectorAll("[data-pdf]").forEach(function (b) {
      b.addEventListener("click", function () {
        var c = Store.db.contracts.filter(function (x) { return x.id === b.getAttribute("data-pdf"); })[0];
        if (!c) return;
        var v = Store.vehicle(c.vehicleId) || {}, u = Store.userById(c.userId) || {};
        var name = Docs.fileName("Attestation-Amas", c.number), prev = b.innerHTML;
        b.disabled = true; b.innerHTML = spin();
        Docs.attestation(c, v, u).then(function (blob) { return UI.saveFile(blob, name); }).then(function (res) {
          b.disabled = false; b.innerHTML = prev;
          if (res === "declined") UI.toast("Téléchargement annulé", "info");
          else if (res === "attempted") UI.toast("Téléchargement lancé. S'il ne démarre pas, ouvrez le site dans votre navigateur.", "info");
          else UI.toast("PDF enregistré : " + name, "success");
        }, function (e) { b.disabled = false; b.innerHTML = prev; UI.toast((e && e.message) || "Échec du PDF", "error"); });
      });
    });
    root.querySelectorAll("[data-claim-photo]").forEach(function (b) {
      b.addEventListener("click", function () {
        var p = b.getAttribute("data-claim-photo").split(":");
        var cl = Store.db.claims.filter(function (x) { return x.id === p[0]; })[0];
        var m = cl && cl.media && cl.media[+p[1]];
        if (m && m.thumb) UI.modal({ title: esc(cl.type) + " · photo " + (+p[1] + 1), body: '<img class="photo-full" src="' + esc(m.thumb) + '" alt="Photo du sinistre" />' });
      });
    });
  }

  /* ------------------------------------------------------ Vue d'ensemble */
  function overview(s) {
    return '<div class="hello"><div><h2>Vue d\'ensemble</h2><p class="muted">Performance de la plateforme en temps réel.</p></div>' +
      '<span class="badge badge-success"><span class="dot"></span>Système opérationnel</span></div>' +
      '<div class="kpi-grid">' +
        akpi("wallet", "Revenus du jour", fcfa(s.revenueDay), "#contracts") +
        akpi("chart", "Revenus du mois", fcfa(s.revenueMonth), "#contracts") +
        akpi("star", "Revenus cumulés", fcfa(s.revenueAll), "#commissions") +
        akpi("file", "Contrats", s.contracts.toLocaleString("fr-FR"), "#contracts") +
      '</div>' +
      '<div class="kpi-grid" style="margin-top:14px">' +
        akpi("users", "Clients", s.clients.toLocaleString("fr-FR"), "#clients") +
        akpi("shield", "Contrats actifs", s.active, "#contracts") +
        akpi("clock", "Expirent < 30 j", s.expiring, "#contracts") +
        akpi("warning", "Sinistres", s.claims, "#claims") +
      '</div>' +
      '<div class="dash-grid" style="margin-top:18px">' +
        '<div class="card card-pad-lg"><div class="section-title"><h3>Primes par catégorie</h3><a class="btn btn-soft btn-sm" href="#tarifs">Tarifs</a></div>' + categoryBars() + '</div>' +
        '<div class="card card-pad-lg"><div class="section-title"><h3>Primes par durée</h3></div>' + durationBars() + '</div>' +
      '</div>';
  }
  function akpi(icon, label, value, href) {
    return '<a class="card kpi card-hover" href="' + href + '"><div class="top"><span class="icon-tile" style="width:40px;height:40px">' + I(icon, 20) + '</span>' + I("chevron", 16, "muted") + '</div>' +
      '<div class="v" style="font-size:1.35rem">' + value + '</div><div class="l">' + label + '</div></a>';
  }
  function bars(rows) {
    var total = rows.reduce(function (a, r) { return a + r.val; }, 0);
    if (!total) return '<p class="muted">Aucune donnée pour le moment.</p>';
    return rows.map(function (d) {
      var pct = Math.round(d.val / total * 100);
      return '<div style="margin-bottom:12px"><div class="row-between" style="font-size:.86rem"><span style="font-weight:600">' + esc(d.name) + '</span><span class="muted">' + pct + ' % · ' + fcfa(d.val) + '</span></div>' +
        '<div class="progress" style="margin-top:5px"><span style="width:' + pct + '%;background:' + esc(d.accent) + '"></span></div></div>';
    }).join("");
  }
  function categoryBars() {
    return bars(PRICING.CATEGORIES.map(function (cat) {
      var val = Store.db.contracts.filter(function (c) { return contractCat(c).id === cat.id; }).reduce(function (a, c) { return a + c.price; }, 0);
      return { name: cat.label, accent: CAT_COLORS[cat.id] || "var(--brand)", val: val };
    }).filter(function (r) { return r.val > 0; }).sort(function (a, b) { return b.val - a.val; }));
  }
  function durationBars() {
    var by = {};
    Store.db.contracts.forEach(function (c) { by[c.months] = (by[c.months] || 0) + c.price; });
    return bars(Object.keys(by).map(Number).sort(function (a, b) { return b - a; }).map(function (m) {
      return { name: PRICING.durationLabel(m), accent: m === 12 ? "var(--brand)" : "var(--accent)", val: by[m] };
    }));
  }

  /* -------------------------------------------------------------- Onglets */
  function contractsTab() {
    var contracts = Store.db.contracts.slice().sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    return tableCard("Tous les contrats", ["N°", "Client", "Catégorie", "Durée", "Prime TTC", "Échéance", "Statut", ""],
      contracts.map(function (c) {
        var u = Store.userById(c.userId) || {}, cat = contractCat(c);
        return [esc(c.number), esc(u.name || "—"), '<span class="badge badge-brand" title="' + esc(cat.label) + '">' + esc(cat.short) + '</span>',
          esc(PRICING.durationLabel(c.months)), fcfa(c.price), fdate(c.endDate),
          '<span class="badge ' + (c.status === "active" ? "badge-success" : "badge-danger") + '"><span class="dot"></span>' + (c.status === "active" ? "Actif" : "Expiré") + '</span>',
          '<button type="button" class="btn btn-ghost btn-sm" data-pdf="' + esc(c.id) + '" title="Attestation PDF">' + I("download", 15) + ' PDF</button>'];
      }));
  }
  function clientsTab() {
    var clients = Store.db.users.filter(function (u) { return u.role === "client"; });
    return tableCard("Clients", ["Nom", "E-mail", "Téléphone", "Contrats", "Parrainage", "Inscrit le"],
      clients.map(function (u) {
        var n = Store.db.contracts.filter(function (c) { return c.userId === u.id; }).length;
        return ['<b>' + esc(u.name) + '</b>', esc(u.email), esc(u.phone || "—"), String(n), '<span class="badge badge-brand mono">' + esc(u.referralCode) + '</span>', fdate(u.createdAt)];
      }));
  }
  /* --------------------------------------------------------------- Tarifs */
  function tarifsTab() {
    var cats = PRICING.CATEGORIES;
    var nb = cats.reduce(function (a, c) { return a + c.bands.length; }, 0);
    return '<div class="hello"><div><h2>Tarifs Amas Assurances</h2><p class="muted">Grilles officielles en vigueur' +
      (PRICING.VERSION ? " (version " + esc(PRICING.VERSION) + ")" : "") + '. Le client obtient son prix automatiquement à partir de sa carte grise.</p></div>' +
      '<span class="badge badge-brand">' + cats.length + ' catégories · ' + nb + ' tranches</span></div>' +
      simulator() + cats.map(gridCard).join("");
  }
  function simulator() {
    return '<div class="card card-pad-lg"><div class="section-title"><h3>Simulateur de prime</h3><span class="muted" style="font-size:.85rem">Même calcul que l\'espace client</span></div>' +
      '<form id="simForm" class="form-grid sim-form" novalidate>' +
        '<label class="field"><span class="label">Catégorie</span><select class="select" name="category">' +
          PRICING.CATEGORIES.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.label) + '</option>'; }).join("") + '</select></label>' +
        '<label class="field"><span class="label">Durée</span><select class="select" name="months"></select></label>' +
        '<label class="field" data-basis="fiscalPower"><span class="label">Puissance fiscale (CV)</span><input class="input" name="power" type="number" inputmode="numeric" min="1" max="60" value="8" /></label>' +
        '<label class="field" data-basis="fiscalPower"><span class="label">Énergie</span><select class="select" name="fuel"><option>Essence</option><option>Diesel</option></select></label>' +
        '<label class="field" data-basis="payloadKg" hidden><span class="label">Charge utile (kg)</span><input class="input" name="payloadKg" type="number" inputmode="numeric" min="50" max="80000" value="2500" /></label>' +
        '<label class="field" data-basis="engineCc" hidden><span class="label">Cylindrée (cm³)</span><input class="input" name="engineCc" type="number" inputmode="numeric" min="20" max="3000" value="125" /></label>' +
      '</form><div id="simOut" aria-live="polite"></div></div>';
  }
  function primeTable(rows) {
    return '<table class="prime-table"><tbody>' + PRICING.ROWS.filter(function (k) { return (k !== "ipt" && k !== "cedeao") || rows[k] > 0; }).map(function (k) {
      return '<tr' + (k === "ttc" ? ' class="is-total"' : k === "nette" ? ' class="is-sub"' : "") + '><th scope="row">' + esc(PRICING.ROW_LABELS[k]) + '</th><td>' + nfmt(rows[k]) + ' <span>FCFA</span></td></tr>';
    }).join("") + '</tbody></table>';
  }
  function bindSimulator(f) {
    var out = document.getElementById("simOut");
    function syncCategory() {
      var cat = PRICING.category(f.category.value), cur = +f.months.value || 12;
      f.querySelectorAll("[data-basis]").forEach(function (el) { el.hidden = el.getAttribute("data-basis") !== cat.basis; });
      if (cat.months.indexOf(cur) < 0) cur = PRICING.defaultMonths({ category: cat.id });
      f.months.innerHTML = cat.months.map(function (m) { return '<option value="' + m + '"' + (m === cur ? " selected" : "") + '>' + esc(PRICING.durationLabel(m)) + '</option>'; }).join("");
    }
    function update() {
      var q = PRICING.quote({ category: f.category.value, power: f.power.value, fuel: f.fuel.value, payloadKg: f.payloadKg.value, engineCc: f.engineCc.value }, +f.months.value);
      if (!q.ok) { out.innerHTML = '<p class="muted" style="margin-top:14px">' + esc(q.message || "Complétez les informations du véhicule.") + '</p>'; return; }
      out.innerHTML = '<div class="price-hero"><div><div class="ph-k">Prime TTC · ' + esc(q.durationLabel) + '</div><div class="ph-p">' + nfmt(q.price) + ' <span>FCFA</span></div></div>' +
        '<div class="ph-guar"><span>' + I("check", 15) + esc(q.categoryShort + " · " + q.bandLabel) + '</span><span>' + I("shield", 15) + esc(q.guarantees.join(", ")) + '</span></div></div>' +
        '<details class="prime-detail"><summary>Détail de la prime</summary>' + primeTable(q.rows) + '</details>';
    }
    f.category.addEventListener("change", syncCategory);
    f.addEventListener("input", update);
    f.addEventListener("change", update);
    f.addEventListener("submit", function (e) { e.preventDefault(); });
    syncCategory(); update();
  }
  function monthHeads(cat) { return cat.months.map(function (m) { return '<th scope="col" class="num">' + m + ' mois</th>'; }).join(""); }
  function gridCard(cat) {
    return '<div class="card card-pad-lg" style="margin-top:18px"><div class="section-title"><h3>' + esc(cat.label) + ' <span class="badge badge-brand">' + esc(cat.short) + '</span></h3></div>' +
      '<p class="muted" style="font-size:.88rem;margin:-4px 0 12px">' + esc(cat.description) + '. Critère : ' + esc(PRICING.BASIS_HINT[cat.basis] || "") + '. Primes TTC en FCFA.</p>' +
      '<div class="table-wrap"><table class="tbl tbl-tarif"><thead><tr><th scope="col">Tranche <span class="muted" style="text-transform:none;letter-spacing:0;font-weight:500">(touchez pour la fiche)</span></th>' + monthHeads(cat) + '</tr></thead><tbody>' +
      cat.bands.map(function (b) {
        return '<tr><th scope="row"><button type="button" class="band-link" data-band="' + esc(cat.id + ":" + b.id) + '" title="Voir la fiche complète">' + esc(b.label) + I("eye", 14) + '</button></th>' +
          b.rows.ttc.map(function (v) { return '<td class="num">' + nfmt(v) + '</td>'; }).join("") + '</tr>';
      }).join("") + '</tbody></table></div></div>';
  }
  // Fiche complète d'une tranche, ligne par ligne comme la fiche papier
  function bandSheet(catId, bandId) {
    var cat = PRICING.category(catId), b = cat && cat.bands.filter(function (x) { return x.id === bandId; })[0];
    if (!b) return;
    var keys = PRICING.ROWS.filter(function (k) { return b.rows[k].some(function (v) { return v > 0; }); });
    UI.modal({
      wide: true,
      title: esc(cat.short + " · " + b.label),
      body: '<p class="muted" style="font-size:.86rem;margin-bottom:12px">' + esc(cat.label) + '. Montants en FCFA selon la durée du contrat.</p>' +
        '<div class="table-wrap"><table class="tbl tbl-tarif"><thead><tr><th scope="col">Ligne</th>' + monthHeads(cat) + '</tr></thead><tbody>' +
        keys.map(function (k) {
          return '<tr' + (k === "ttc" ? ' class="is-total"' : "") + '><th scope="row">' + esc(PRICING.ROW_LABELS[k]) + '</th>' + b.rows[k].map(function (v) { return '<td class="num">' + nfmt(v) + '</td>'; }).join("") + '</tr>';
        }).join("") + '</tbody></table></div>'
    });
  }

  function claimsTab() {
    var claims = Store.db.claims.slice().sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    if (!claims.length) return '<div class="card"><div class="empty"><span class="icon-tile lg">' + I("warning", 26) + '</span><h3>Aucun sinistre</h3></div></div>';
    return '<div class="hello"><div><h2>Sinistres déclarés</h2><p class="muted">' + claims.length + ' dossier(s). Chaque étape est notifiée au client.</p></div></div>' +
      '<div class="stack" style="--gap:14px">' + claims.map(function (c) {
        var v = Store.vehicle(c.vehicleId) || {}, u = Store.userById(c.userId) || {};
        var idx = CLAIM_STEPS.indexOf(c.status), closed = idx === CLAIM_STEPS.length - 1 || c.status === "Rejeté";
        var next = idx >= 0 && !closed ? CLAIM_STEPS[idx + 1] : null;
        var media = c.media || [];
        return '<div class="card"><div class="row-between" style="flex-wrap:wrap;gap:10px"><div><b>' + esc(c.type) + '</b> · ' + esc(((v.brand || "") + " " + (v.model || "")).trim() || "Véhicule") +
          '<div class="muted" style="font-size:.85rem">' + esc(u.name || "Client") + ' · ' + fdate(c.createdAt) + ' · ' + esc(c.location || "Lieu non précisé") + '</div></div>' +
          '<span class="badge ' + (c.status === "Rejeté" ? "badge-danger" : closed ? "badge-success" : "badge-warning") + '"><span class="dot"></span>' + esc(c.status) + '</span></div>' +
          '<p class="soft" style="font-size:.9rem;margin:10px 0">' + esc(c.description || "") + '</p>' +
          (media.length ? '<div class="media-grid small">' + media.map(function (m, i) {
            return m.thumb ? '<button type="button" class="media-thumb" data-claim-photo="' + esc(c.id) + ':' + i + '"><img src="' + esc(m.thumb) + '" alt="Photo ' + (i + 1) + '" /></button>'
              : '<div class="media-thumb is-file">' + I(m.kind === "video" ? "video" : "image", 18) + '<span>' + esc(m.name || "Fichier") + '</span></div>';
          }).join("") + '</div>' : "") +
          (c.analysis ? '<div class="ai-note">' + I("sparkles", 16) + '<div><b>Analyse IA :</b> ' + esc(c.analysis.summary) + ' <span class="badge">' + esc(c.analysis.severity) + '</span></div></div>' : "") +
          (next ? '<div class="row" style="gap:8px;margin-top:12px;flex-wrap:wrap"><button type="button" class="btn btn-primary btn-sm" data-advance="' + esc(c.id) + '">' + I("arrowRight", 15) + ' Passer à « ' + esc(next) + ' »</button>' +
            '<button type="button" class="btn btn-ghost btn-sm" data-reject="' + esc(c.id) + '">' + I("x", 15) + ' Rejeter</button></div>' : "") +
          '</div>';
      }).join("") + '</div>';
  }
  function claimById(id) { return Store.db.claims.filter(function (x) { return x.id === id; })[0]; }
  function setClaimStatus(c, status, body) {
    c.status = status;
    c.updates = (c.updates || []).concat([{ date: new Date().toISOString(), label: status }]);
    Store._save();
    Store.notify(c.userId, "Sinistre : " + status, body, "warning", "#claims");
  }
  function advanceClaim(id) {
    var c = claimById(id);
    if (!c) return;
    var next = CLAIM_STEPS[CLAIM_STEPS.indexOf(c.status) + 1];
    if (!next) return;
    var bodies = {
      "En cours d'expertise": "Votre dossier « " + c.type + " » est en cours d'analyse par l'assureur.",
      "Expert mandaté": "Un expert a été mandaté : il vous contactera pour fixer un rendez-vous.",
      "Approuvé": "Bonne nouvelle : votre sinistre est approuvé. L'indemnisation est en préparation.",
      "Indemnisé": "Votre indemnisation a été versée. Le dossier est clôturé."
    };
    setClaimStatus(c, next, bodies[next] || "Votre dossier a avancé.");
    UI.toast("Dossier passé à « " + next + " » — client notifié", "success");
    render();
  }
  function rejectClaim(id) {
    var c = claimById(id);
    if (!c) return;
    UI.confirm({ title: "Rejeter ce sinistre ?", body: "<p>Le client sera notifié du rejet de son dossier « " + esc(c.type) + " ».</p>", okLabel: "Rejeter", danger: true })
      .then(function (ok) {
        if (!ok) return;
        setClaimStatus(c, "Rejeté", "Votre dossier « " + c.type + " » n'a pas pu être pris en charge. Contactez le support pour plus d'informations.");
        UI.toast("Dossier rejeté — client notifié", "info");
        render();
      });
  }

  function paymentsTab() {
    var pays = Store.db.payments.filter(function (p) { return !/échou|fail|annul|refus/i.test(p.status || ""); });
    var total = pays.reduce(function (a, p) { return a + p.amount; }, 0);
    var byCat = PRICING.CATEGORIES.map(function (cat) {
      var cs = Store.db.contracts.filter(function (c) { return contractCat(c).id === cat.id; });
      var r = { cat: cat, count: cs.length, ttc: 0, net: 0, tax: 0 };
      cs.forEach(function (c) {
        var t = c.tariff && c.tariff.rows;
        r.ttc += c.price;
        if (t) { r.net += t.nette + t.acc; r.tax += t.taxe + t.cedeao + t.fga; }
      });
      return r;
    }).filter(function (r) { return r.count; });
    var byMethod = {};
    pays.forEach(function (p) { var k = p.method || "autre"; byMethod[k] = byMethod[k] || { n: 0, amount: 0 }; byMethod[k].n++; byMethod[k].amount += p.amount; });
    var sponsors = Store.db.users.map(function (u) {
      return { name: u.name, code: u.referralCode, n: Store.referredUsers(u.referralCode).length };
    }).filter(function (r) { return r.n; });
    var totalTax = byCat.reduce(function (a, r) { return a + r.tax; }, 0);
    var totalCashback = sponsors.reduce(function (a, r) { return a + r.n * CASHBACK; }, 0);
    return '<div class="hello"><div><h2>Encaissements</h2><p class="muted">Primes payées par les clients d\'Amas Assurances, au tarif officiel (cashback parrainage ' + fcfa(CASHBACK) + ' par filleul).</p></div></div>' +
      '<div class="kpi-grid" style="margin-bottom:18px">' +
        akpi("wallet", "Primes encaissées", fcfa(total), "#contracts") +
        akpi("file", "Taxes, CEDEAO et FGA", fcfa(totalTax), "#tarifs") +
        akpi("chart", "Paiements", String(pays.length), "#payments") +
        akpi("gift", "Cashback parrainage", fcfa(totalCashback), "#clients") +
      '</div>' +
      tableCard("Par catégorie", ["Catégorie", "Contrats", "Prime nette et accessoires", "Taxes, CEDEAO, FGA", "Prime TTC"], byCat.map(function (r) {
        return [esc(r.cat.label), String(r.count), fcfa(r.net), fcfa(r.tax), '<b>' + fcfa(r.ttc) + '</b>'];
      })) +
      '<div style="height:18px"></div>' +
      tableCard("Par moyen de paiement", ["Moyen", "Paiements", "Montant"], Object.keys(byMethod).sort(function (a, b) { return byMethod[b].amount - byMethod[a].amount; }).map(function (k) {
        return [esc(Docs.methodLabel(k)), String(byMethod[k].n), '<b>' + fcfa(byMethod[k].amount) + '</b>'];
      })) +
      '<div style="height:18px"></div>' +
      tableCard("Parrainage", ["Parrain", "Code", "Filleuls", "Cashback"], sponsors.map(function (r) {
        return [esc(r.name), '<span class="badge badge-brand mono">' + esc(r.code) + '</span>', String(r.n), '<b>' + fcfa(r.n * CASHBACK) + '</b>'];
      }));
  }

  function tableCard(title, headers, rows) {
    return '<div class="hello"><div><h2>' + title + '</h2><p class="muted">' + rows.length + ' résultat(s).</p></div></div>' +
      (rows.length ? '<div class="table-wrap"><table class="tbl"><thead><tr>' + headers.map(function (h) { return "<th>" + h + "</th>"; }).join("") + '</tr></thead><tbody>' +
      rows.map(function (r) { return "<tr>" + r.map(function (c) { return "<td>" + c + "</td>"; }).join("") + "</tr>"; }).join("") +
      '</tbody></table></div>' : '<div class="card"><p class="muted">Aucune donnée pour le moment.</p></div>');
  }

  render();
})();
