/* ==========================================================================
   Amas Assurances — Espace administrateur / agent
   Connexion obligatoire (rôle admin ou agent), puis : statistiques, contrats
   (attestation PDF), clients, assureurs (ajout / retrait), sinistres (suivi
   du dossier avec notification du client), commissions calculées.
   ========================================================================== */
(function () {
  "use strict";
  UI.Theme.init();
  Store.init();
  var I = UI.icon, esc = UI.escapeHtml, fcfa = UI.fcfa, fdate = UI.fdate;
  var root = document.getElementById("root");
  var tab = (location.hash.replace("#", "")) || "overview";
  window.addEventListener("hashchange", function () { tab = location.hash.replace("#", "") || "overview"; render(); });

  var TABS = [
    { key: "overview", icon: "chart", label: "Statistiques" },
    { key: "contracts", icon: "file", label: "Contrats" },
    { key: "clients", icon: "users", label: "Clients" },
    { key: "insurers", icon: "shield", label: "Assureurs" },
    { key: "claims", icon: "warning", label: "Sinistres" },
    { key: "commissions", icon: "wallet", label: "Commissions" }
  ];
  var CLAIM_STEPS = ["Déclaration reçue", "En cours d'expertise", "Expert mandaté", "Approuvé", "Indemnisé"];
  var CASHBACK = 2500, AGENT_RATE = 0.10;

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
    else if (tab === "insurers") body = insurersTab();
    else if (tab === "claims") body = claimsTab();
    else if (tab === "commissions") body = commissionsTab();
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
    var add = document.getElementById("addInsurer");
    if (add) add.addEventListener("click", insurerForm);
    root.querySelectorAll("[data-rm-ins]").forEach(function (b) {
      b.addEventListener("click", function () {
        var ins = PRICING.insurer(b.getAttribute("data-rm-ins"));
        if (!ins) return;
        UI.confirm({ title: "Retirer cet assureur ?", body: "<p><b>" + esc(ins.name) + "</b> ne sera plus proposé dans les nouveaux devis. Les contrats existants restent valables.</p>", okLabel: "Retirer", danger: true })
          .then(function (ok) { if (!ok) return; Store.removeInsurer(ins.id); UI.toast(ins.name + " retiré des devis", "info"); render(); });
      });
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
        akpi("star", "Revenus annuels", fcfa(s.revenueAll), "#commissions") +
        akpi("file", "Contrats", s.contracts.toLocaleString("fr-FR"), "#contracts") +
      '</div>' +
      '<div class="kpi-grid" style="margin-top:14px">' +
        akpi("users", "Clients", s.clients.toLocaleString("fr-FR"), "#clients") +
        akpi("shield", "Contrats actifs", s.active, "#contracts") +
        akpi("clock", "Expirent < 30 j", s.expiring, "#contracts") +
        akpi("warning", "Sinistres", s.claims, "#claims") +
      '</div>' +
      '<div class="dash-grid" style="margin-top:18px">' +
        '<div class="card card-pad-lg"><div class="section-title"><h3>Primes par assureur</h3><a class="btn btn-soft btn-sm" href="#insurers">Assureurs</a></div>' + insurerBars() + '</div>' +
        '<div class="card card-pad-lg"><div class="section-title"><h3>Répartition des formules</h3></div>' + coverageDist() + '</div>' +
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
  function insurerBars() {
    return bars(PRICING.allInsurers().map(function (i) {
      var val = Store.db.contracts.filter(function (c) { return c.insurerId === i.id; }).reduce(function (a, c) { return a + c.price; }, 0);
      return { name: i.name, accent: i.accent, val: val };
    }).filter(function (r) { return r.val > 0; }).sort(function (a, b) { return b.val - a.val; }));
  }
  function coverageDist() {
    var colors = { tiers: "var(--text-muted)", tiers_plus: "var(--accent)", tous_risques: "var(--brand)" };
    return bars(Object.keys(PRICING.COVERAGES).map(function (k) {
      var val = Store.db.contracts.filter(function (c) { return c.coverageId === k; }).reduce(function (a, c) { return a + c.price; }, 0);
      return { name: PRICING.COVERAGES[k].short, accent: colors[k] || "var(--brand)", val: val };
    }));
  }

  /* -------------------------------------------------------------- Onglets */
  function contractsTab() {
    var contracts = Store.db.contracts.slice().sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    return tableCard("Tous les contrats", ["N°", "Client", "Assureur", "Formule", "Prime", "Échéance", "Statut", ""],
      contracts.map(function (c) {
        var u = Store.userById(c.userId) || {};
        return [esc(c.number), esc(u.name || "—"), esc(c.insurer), esc(c.coverageName), fcfa(c.price), fdate(c.endDate),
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
  function insurersTab() {
    var list = PRICING.allInsurers();
    return '<div class="hello"><div><h2>Compagnies partenaires</h2><p class="muted">' + list.length + ' assureurs proposés dans le comparateur.</p></div>' +
      '<button class="btn btn-primary" type="button" id="addInsurer">' + I("plus", 18) + ' Ajouter un assureur</button></div>' +
      '<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(280px,1fr))">' +
      list.map(function (i) {
        var n = Store.db.contracts.filter(function (c) { return c.insurerId === i.id; }).length;
        return '<div class="card card-hover"><div class="row" style="gap:12px"><span class="cc-logo" style="background:' + esc(i.accent) + '">' + esc(i.name.slice(0, 1)) + '</span>' +
          '<div style="flex:1;min-width:0"><div style="font-weight:700">' + esc(i.name) + '</div><span class="rating" style="font-size:.85rem">' + I("star", 13) + Number(i.rating).toFixed(1) + '</span></div>' +
          (i.custom ? '<span class="badge badge-accent">Ajouté</span>' : '<span class="badge badge-success"><span class="dot"></span>API OK</span>') + '</div>' +
          '<p class="muted" style="font-size:.86rem;margin-top:10px">' + esc(i.desc) + '</p>' +
          '<div class="row-between" style="margin-top:12px;font-size:.84rem"><span class="muted">Indemnisation ~' + esc(i.claimDays) + ' j · coef. ' + Number(i.mult).toFixed(2) + '</span><span class="muted">' + n + ' contrat(s)</span></div>' +
          (i.custom ? '<button type="button" class="btn btn-ghost btn-sm btn-block" style="margin-top:12px" data-rm-ins="' + esc(i.id) + '">' + I("trash", 15) + ' Retirer des devis</button>' : "") +
          '</div>';
      }).join("") + '</div>';
  }
  function insurerForm() {
    UI.modal({
      title: "Ajouter un assureur",
      body: '<form id="insForm" class="stack" style="--gap:12px" novalidate>' +
        '<label class="field"><span class="label">Nom de la compagnie</span><input class="input" name="name" placeholder="Ex. Atlantique Assurances" required /></label>' +
        '<div class="form-grid" style="gap:12px">' +
          '<label class="field"><span class="label">Note clients (1 à 5)</span><input class="input" name="rating" type="number" min="1" max="5" step="0.1" value="4.3" /></label>' +
          '<label class="field"><span class="label">Délai d\'indemnisation (jours)</span><input class="input" name="claimDays" type="number" min="1" max="90" value="8" /></label>' +
          '<label class="field"><span class="label">Coefficient de prix</span><input class="input" name="mult" type="number" min="0.7" max="1.5" step="0.01" value="1.00" /><span class="hint">1,00 = prix moyen du marché</span></label>' +
          '<label class="field"><span class="label">Couleur</span><input class="input" name="accent" type="color" value="#1B42A1" style="padding:6px;height:48px" /></label>' +
        '</div>' +
        '<label class="field"><span class="label">Description</span><textarea class="textarea" name="desc" style="min-height:80px" placeholder="Points forts, réseau de garages, assistance…"></textarea></label>' +
        '</form>',
      foot: '<button type="button" class="btn btn-ghost" data-close style="flex:1">Annuler</button><button type="button" class="btn btn-primary" id="insSave" style="flex:1">' + I("check", 16) + ' Ajouter</button>',
      onMount: function (bd, close) {
        var f = bd.querySelector("#insForm");
        f.name.focus();
        function save() {
          var r = Store.addInsurer({ name: f.name.value, rating: f.rating.value, claimDays: f.claimDays.value, mult: f.mult.value, accent: f.accent.value, desc: f.desc.value });
          if (r.error) { UI.toast(r.error, "error"); f.name.focus(); return; }
          close(); UI.toast(r.insurer.name + " ajouté : il apparaît déjà dans les devis.", "success"); render();
        }
        bd.querySelector("#insSave").addEventListener("click", save);
        f.addEventListener("submit", function (e) { e.preventDefault(); save(); });
      }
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

  function commissionsTab() {
    var byInsurer = PRICING.allInsurers().map(function (i) {
      var cs = Store.db.contracts.filter(function (c) { return c.insurerId === i.id; });
      var premium = cs.reduce(function (a, c) { return a + c.price; }, 0);
      return { name: i.name, count: cs.length, premium: premium, commission: Math.round(premium * AGENT_RATE) };
    }).filter(function (r) { return r.count; });
    var sponsors = Store.db.users.map(function (u) {
      return { name: u.name, code: u.referralCode, n: Store.referredUsers(u.referralCode).length };
    }).filter(function (r) { return r.n; });
    var totalCommission = byInsurer.reduce(function (a, r) { return a + r.commission; }, 0);
    var totalPremium = byInsurer.reduce(function (a, r) { return a + r.premium; }, 0);
    var totalCashback = sponsors.reduce(function (a, r) { return a + r.n * CASHBACK; }, 0);
    return '<div class="hello"><div><h2>Commissions</h2><p class="muted">Calculées sur les contrats et parrainages enregistrés (taux de commission ' + Math.round(AGENT_RATE * 100) + ' %, cashback ' + fcfa(CASHBACK) + ' par filleul).</p></div></div>' +
      '<div class="kpi-grid" style="margin-bottom:18px">' +
        akpi("wallet", "Commissions assureurs", fcfa(totalCommission), "#commissions") +
        akpi("chart", "Primes encaissées", fcfa(totalPremium), "#contracts") +
        akpi("gift", "Cashback parrainage", fcfa(totalCashback), "#clients") +
        akpi("users", "Parrains actifs", String(sponsors.length), "#clients") +
      '</div>' +
      tableCard("Par assureur", ["Assureur", "Contrats", "Primes", "Commission"], byInsurer.map(function (r) {
        return [esc(r.name), String(r.count), fcfa(r.premium), '<b>' + fcfa(r.commission) + '</b>'];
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
