/* ==========================================================================
   Amas Assurances — Application client (SPA)
   Chaque bouton déclenche une action réelle : appareil photo et lecture de la
   carte grise par l'IA, attestation PDF avec QR code, double authentification,
   photos de sinistre, reçus, parrainage, assistant IA…
   ========================================================================== */
(function () {
  "use strict";

  UI.Theme.init();
  var I = UI.icon, esc = UI.escapeHtml, fcfa = UI.fcfa, fdate = UI.fdate;
  var root = document.getElementById("root");

  var wiz = null;                       // souscription en cours
  var pending2fa = null;                // connexion en attente du code à 6 chiffres
  var afterLogin = null;                // page demandée avant la connexion
  var forgotPrefill = "";               // adresse déjà saisie à la connexion, reprise sur « Mot de passe oublié ? »
  var AUTH_HASH = /^#(access_token|refresh_token|error|error_code|error_description|type|code)=/;   // retour d'un lien reçu par e-mail
  var chat = { turns: [], busy: false, controller: null, aiOff: false, gen: 0 };

  var METHODS = [
    ["orange", "Orange Money", "#ff6600", "mm"], ["mtn", "MTN MoMo", "#ffcc00", "mm"], ["moov", "Moov Money", "#00a0e3", "mm"],
    ["wave", "Wave", "#1dc9ff", "mm"], ["visa", "Visa", "#1a1f71", "card"], ["mastercard", "Mastercard", "#eb001b", "card"]
  ];
  function method(id) { return METHODS.filter(function (m) { return m[0] === id; })[0] || METHODS[0]; }
  function newWiz() { return { step: 0, vehicleId: null, months: null, offer: null, payMethod: "orange", payNumber: null }; }
  function errMsg(e) { return (e && e.message) || "Une erreur est survenue. Réessayez."; }
  function fail(e) { UI.toast(errMsg(e), "error"); }
  function aiError(e) { return e && e.code === "cancelled" ? "" : errMsg(e); }
  function busy(btn, on, html) {
    if (!btn) return;
    if (on) { btn._html = btn.innerHTML; btn.classList.add("is-loading"); btn.disabled = true; if (html) btn.innerHTML = html; }
    else { btn.classList.remove("is-loading"); btn.disabled = false; if (btn._html != null) btn.innerHTML = btn._html; }
  }
  function spin(label) { return '<span class="spinner" aria-hidden="true"></span>' + (label ? " " + label : ""); }
  function firstName(u) { return String((u && u.name) || "").split(" ")[0]; }
  function initials(name) { return (name || "?").split(" ").filter(Boolean).map(function (w) { return w[0]; }).slice(0, 2).join("").toUpperCase(); }
  function digits(s) { return String(s || "").replace(/\D/g, ""); }
  function nfmt(n) { return Math.round(+n || 0).toLocaleString("fr-FR"); }

  /* ---- Tarif Amas Assurances (grilles officielles, js/pricing.js) ---- */
  var CAT_OPTIONS = [
    ["vp", "Voiture particulière"],
    ["tpc", "Utilitaire ou camion (TPC)"],
    ["tpm", "Transport de marchandises (TPM)"],
    ["cyclo", "Deux-roues (moto, scooter)"]
  ];
  function catIcon(v) { var c = (v && v.category) || "vp"; return c === "cyclo" ? "moto" : c === "vp" ? "car" : "truck"; }
  // Ce qui fixe le tarif : puissance et énergie, charge utile ou cylindrée
  function vehicleSpec(v) {
    var cat = PRICING.categoryOf(v), bits = [v.year];
    if (!cat || cat.basis === "fiscalPower") bits.push(v.fuel, v.power ? v.power + " CV" : null);
    else if (cat.basis === "payloadKg") { var kg = PRICING.payloadOf(v); bits.push(kg ? nfmt(kg) + " kg de charge utile" : null); }
    else bits.push(v.engineCc ? nfmt(v.engineCc) + " cm³" : null);
    return bits.filter(Boolean).join(" · ");
  }
  // Détail de la prime : les lignes de la fiche (IPT et CEDEAO seulement quand la fiche en compte)
  function breakdownTable(rows) {
    if (!rows) return "";
    return '<table class="prime-table"><tbody>' + PRICING.ROWS.filter(function (k) {
      return (k !== "ipt" && k !== "cedeao") || rows[k] > 0;
    }).map(function (k) {
      return '<tr' + (k === "ttc" ? ' class="is-total"' : k === "nette" ? ' class="is-sub"' : "") + '><th scope="row">' + esc(PRICING.ROW_LABELS[k]) + '</th><td>' + nfmt(rows[k]) + ' <span>FCFA</span></td></tr>';
    }).join("") + '</tbody></table>';
  }

  /* ---------------------------------------------------------------- Router */
  function parseHash() {
    var h = location.hash.replace(/^#/, ""), q = "", i = h.indexOf("?");
    if (i > -1) { q = h.slice(i + 1); h = h.slice(0, i); }
    var parts = h.split("/"), query = {};
    q.split("&").forEach(function (kv) {
      if (!kv) return;
      var p = kv.split("=");
      try { query[decodeURIComponent(p[0])] = decodeURIComponent((p[1] || "").replace(/\+/g, " ")); } catch (e) { /* ignoré */ }
    });
    var param = null;
    try { param = parts[1] ? decodeURIComponent(parts[1]) : null; } catch (e) { param = parts[1]; }
    return { route: parts[0] || "", param: param, query: query };
  }
  function nav(hash) { if (location.hash === hash) render(); else location.hash = hash; }
  // Lien reçu par e-mail ouvert dans l'onglet déjà affiché : seule la fin de l'adresse change. La page
  // est relue pour que la session portée par le lien soit prise en compte (jamais en démonstration).
  window.addEventListener("hashchange", function () {
    if (DB.mode !== "demo" && /^#(access_token|error|error_code|error_description)=/.test(location.hash)) return location.reload();
    render();
  });

  // Production : serveur injoignable. On l'annonce clairement, sans jamais montrer de données de démonstration.
  function viewOffline() {
    root.innerHTML = '<div class="offline-screen"><div class="card card-pad-lg offline-card">' + UI.logo("index.html") +
      '<span class="icon-tile lg">' + I("warning", 26) + '</span><h1>Service momentanément indisponible</h1>' +
      '<p class="muted">Impossible de joindre nos serveurs. Vérifiez votre connexion à Internet, puis réessayez. Vos contrats et vos données restent en sécurité.</p>' +
      '<button type="button" class="btn btn-primary btn-lg" id="retryBtn">' + I("refresh", 18) + ' Réessayer</button></div></div>';
    document.getElementById("retryBtn").addEventListener("click", function () { location.reload(); });
  }

  function render() {
    if (DB.offline) return viewOffline();
    // Lien « Mot de passe oublié ? » ouvert : le nouveau mot de passe d'abord, rien d'autre ne s'affiche
    var rec = DB.recovery();
    if (rec) return viewRecovery(rec);
    if (AUTH_HASH.test(location.hash)) { try { history.replaceState(null, "", location.pathname + location.search); } catch (e) { /* adresse laissée telle quelle */ } }
    var r = parseHash();
    var user = DB.currentUser();
    if (pending2fa && !user) return viewTwoFactor();
    if (r.route === "demo") return user ? nav("#dashboard") : DB.mode === "demo" ? startDemo() : nav("#login");
    if (r.route === "" || r.route === "login") return user ? nav("#dashboard") : viewAuth("login", r);
    if (r.route === "signup") return user ? nav("#dashboard") : viewAuth("signup", r);
    if (r.route === "forgot") return user ? nav("#dashboard") : viewForgot();
    if (r.route === "agent") { location.replace("gestion.html"); return; }   // l'équipe se connecte dans l'application de gestion
    if (!user) { afterLogin = location.hash; return viewAuth("login", r); }

    switch (r.route) {
      case "dashboard": return viewDashboard(user);
      case "vehicles": return viewVehicles();
      case "vehicle-add": return viewVehicleAdd();
      case "quote": return viewQuote();
      case "contracts": return viewContracts();
      case "contract": return viewContract(r.param, r.query);
      case "claims": return viewClaims();
      case "claim-new": return viewClaimNew(r.query);
      case "payments": return viewPayments();
      case "assistant": return viewAssistant(user);
      case "referral": return viewReferral(user);
      case "notifications": return viewNotifications();
      case "help": return viewHelp(user, r.query);
      case "profile": return viewProfile(user);
      default: return viewDashboard(user);
    }
  }

  // Résultat d'une connexion (mot de passe, démo, 2FA ou inscription)
  function handleLogin(r, welcome) {
    if (!r) return false;
    if (r.error) { UI.toast(r.error, "error"); return false; }
    if (r.confirmEmail) {   // adresse à confirmer : le compte s'ouvre après le clic sur le lien reçu
      viewMailSent("Confirmez votre adresse e-mail",
        '<p class="muted">Nous venons d\'envoyer un e-mail à <b>' + esc(r.confirmEmail) + '</b>. Ouvrez le lien qu\'il contient pour activer votre compte, puis connectez-vous.</p>' +
        '<p class="muted" style="font-size:.86rem">Rien reçu après quelques minutes ? Regardez dans les courriers indésirables. Vous avez déjà un compte avec cette adresse ? Connectez-vous, ou utilisez « Mot de passe oublié ? ».</p>');
      return true;
    }
    if (r.pending2fa) { pending2fa = r; render(); return true; }
    pending2fa = null;
    UI.toast(welcome || ("Bon retour, " + firstName(r.user || DB.currentUser()) + " !"), "success");
    var target = afterLogin && !/^#(login|signup|forgot|agent|demo)?(\?.*)?$/.test(afterLogin) ? afterLogin : "#dashboard";
    afterLogin = null;
    nav(target);
    return true;
  }
  function startDemo() {
    root.innerHTML = '<div class="boot">' + spin() + '<span>Ouverture du compte de démonstration…</span></div>';
    DB.loginDemo().then(function (r) { if (!handleLogin(r, "Bienvenue dans la démo, " + firstName(r && r.user) + " !")) nav("#login"); },
      function (e) { fail(e); nav("#login"); });
  }
  function logout() {
    DB.logout().then(function () {
      wiz = null; chat.turns = []; pending2fa = null;
      UI.toast("Vous êtes déconnecté", "info");
      nav("#login");
    }, fail);
  }

  /* ------------------------------------------------------------------ Shell */
  var NAVS = [
    { key: "dashboard", icon: "home", label: "Accueil" },
    { key: "vehicles", icon: "car", label: "Véhicules" },
    { key: "quote", icon: "plus", label: "Devis", pill: "3 min" },
    { key: "contracts", icon: "file", label: "Contrats" },
    { key: "claims", icon: "warning", label: "Sinistres" },
    { key: "payments", icon: "wallet", label: "Paiements" },
    { key: "assistant", icon: "robot", label: "Assistant IA" }
  ];
  var MORE = [{ key: "help", icon: "headset", label: "Aide et demandes" }, { key: "referral", icon: "gift", label: "Parrainage" }, { key: "profile", icon: "settings", label: "Profil" }];

  function sideLink(n, active) {
    return '<a class="side-link ' + (active === n.key ? "is-active" : "") + '" href="#' + n.key + '">' + I(n.icon, 20) + "<span>" + n.label + "</span>" +
      (n.pill ? '<span class="pill">' + n.pill + "</span>" : "") + "</a>";
  }
  function shell(opts) {
    var user = DB.currentUser();
    var active = opts.active;
    var unread = DB.notifications().filter(function (n) { return !n.read; }).length;
    var pro = user.role === "admin" || user.role === "agent";
    var bottomItems = [
      { key: "dashboard", icon: "home", label: "Accueil" }, { key: "contracts", icon: "file", label: "Contrats" }, { fab: true },
      { key: "claims", icon: "warning", label: "Sinistres" }, { key: "assistant", icon: "robot", label: "Assistant" }
    ];
    root.innerHTML =
      '<div class="app">' +
        '<aside class="sidebar">' + UI.logo("#dashboard") +
          NAVS.map(function (n) { return sideLink(n, active); }).join("") +
          '<div class="side-sep"></div>' + MORE.map(function (n) { return sideLink(n, active); }).join("") +
          (pro ? '<a class="side-link" href="gestion.html">' + I("briefcase", 20) + "<span>Espace équipe</span></a>" : "") +
          '<a class="side-link" href="index.html">' + I("globe", 20) + "<span>Site Amas Assurances</span></a>" +
          '<div class="side-foot"><div class="side-sep"></div>' +
            '<a class="side-user" href="#profile"><span class="avatar">' + esc(initials(user.name)) + '</span>' +
            '<span class="su-txt"><span class="su-name">' + esc(user.name) + '</span><span class="su-mail">' + esc(user.email) + '</span></span></a>' +
            '<button class="side-link" type="button" data-logout>' + I("logout", 20) + "<span>Déconnexion</span></button>" +
          '</div>' +
        '</aside>' +
        '<div class="main">' +
          '<header class="topbar">' +
            '<button class="icon-btn only-mobile" type="button" id="menuBtn" aria-label="Menu">' + I("menu", 22) + '</button>' +
            '<h1>' + esc(opts.title) + "</h1>" +
            '<div class="spacer"></div>' +
            '<button class="icon-btn" type="button" id="themeBtn" aria-label="Changer de thème" title="Thème clair / sombre">' + I(UI.Theme.get() === "dark" ? "sun" : "moon", 20) + '</button>' +
            '<a class="icon-btn" href="#notifications" aria-label="Notifications" title="Notifications">' + I("bell", 20) + (unread ? '<span class="ndot"></span>' : "") + '</a>' +
            '<a class="icon-btn" href="#profile" aria-label="Mon profil" title="Profil"><span class="avatar" style="width:32px;height:32px;font-size:.78rem">' + esc(initials(user.name)) + '</span></a>' +
          '</header>' +
          '<main class="page">' + opts.content + "</main>" +
        '</div>' +
      '</div>' +
      '<nav class="bottomnav">' + bottomItems.map(function (n) {
        if (n.fab) return '<span class="bn-gap" aria-hidden="true"></span>';
        return '<a class="' + (active === n.key ? "is-active" : "") + '" href="#' + n.key + '">' + I(n.icon, 22) + "<span>" + n.label + "</span></a>";
      }).join("") + "</nav>" +
      '<a class="fab" href="#quote" aria-label="Nouveau devis" title="Nouveau devis">' + I("plus", 26) + "</a>";

    root.querySelectorAll("[data-logout]").forEach(function (b) { b.addEventListener("click", logout); });
    document.getElementById("themeBtn").addEventListener("click", function () { UI.Theme.toggle(); render(); });
    document.getElementById("menuBtn").addEventListener("click", function () { mobileMenu(active, pro); });
    if (opts.onMount) opts.onMount();
    window.scrollTo(0, 0);
  }
  function mobileMenu(active, pro) {
    UI.modal({
      title: "Menu",
      body: '<nav class="menu-list">' + NAVS.concat(MORE).concat([{ key: "notifications", icon: "bell", label: "Notifications" }]).map(function (n) {
        return '<a class="side-link ' + (active === n.key ? "is-active" : "") + '" href="#' + n.key + '" data-close>' + I(n.icon, 20) + "<span>" + n.label + "</span></a>";
      }).join("") + (pro ? '<a class="side-link" href="gestion.html">' + I("briefcase", 20) + "<span>Espace équipe</span></a>" : "") +
        '<a class="side-link" href="index.html">' + I("globe", 20) + "<span>Site Amas Assurances</span></a>" +
        '<div class="side-sep"></div><button class="side-link" type="button" data-close data-logout>' + I("logout", 20) + "<span>Déconnexion</span></button></nav>",
      onMount: function (bd) { bd.querySelector("[data-logout]").addEventListener("click", logout); }
    });
  }

  /* --------------------------------------------------------------- Connexion */
  function authLayout(inner) {
    root.innerHTML =
      '<div class="auth-wrap">' +
        '<aside class="auth-aside">' +
          '<div class="a-top">' + UI.logo("index.html", true) + '</div>' +
          '<div class="a-mid"><h2>L\'assurance auto, <em>simple et instantanée.</em></h2>' +
            '<p>Souscrivez en moins de 3 minutes, payez par Mobile Money et recevez votre attestation immédiatement.</p>' +
            '<div class="auth-feat"><span class="ic-c">' + I("camera", 18) + '</span> Carte grise lue par l\'IA</div>' +
            '<div class="auth-feat"><span class="ic-c">' + I("wallet", 18) + '</span> Orange Money, Wave, MTN, carte…</div>' +
            '<div class="auth-feat"><span class="ic-c">' + I("file", 18) + '</span> Attestation PDF avec QR code vérifiable</div>' +
          '</div>' +
          authViz() +
          '<div class="a-bot" style="color:rgba(255,255,255,.7);font-size:.84rem">© ' + new Date().getFullYear() + ' Amas Assurances</div>' +
        '</aside>' +
        '<main class="auth-main"><div class="auth-card">' +
          '<div class="auth-logo">' + UI.logo("index.html") + '</div>' +
          '<div class="auth-space"><span class="badge badge-brand">' + I("user", 14) + ' Espace client</span></div>' + inner +
          '<nav class="auth-links" aria-label="Autres accès"><a href="index.html">' + I("home", 17) + 'Accueil du site</a>' +
            '<a href="gestion.html">' + I("briefcase", 17) + 'Espace équipe</a></nav>' +
        '</div></main>' +
      '</div>';
  }
  /* Illustration du panneau de connexion : une attestation vérifiable (décorative) */
  function authViz() {
    var qr = "";
    try { qr = (window.QR && window.QR.svg) ? window.QR.svg("AMAS-2026-412718", { margin: 1, ecl: "M", dark: "#0B1A3D", light: "#FFFFFF" }) : ""; } catch (e) { qr = ""; }
    return '<div class="auth-viz" aria-hidden="true">' +
      '<div class="av-head"><span class="av-title">Attestation d\'assurance</span><span class="av-num">AMAS-2026-412718</span></div>' +
      '<div class="av-body"><div class="av-lines"><i></i><i></i><i></i></div>' + (qr ? '<span class="av-qr">' + qr + '</span>' : "") + '</div>' +
      '<div class="av-ok">' + I("checkCircle", 15) + ' Contrat actif · vérifié</div>' +
    '</div>';
  }
  function field(label, inner, cls) { return '<label class="field ' + (cls || "") + '"><span class="label">' + label + "</span>" + inner + "</label>"; }
  function pwField(name, value, placeholder, autocomplete) {
    return '<div class="input-group pw-group"><input class="input" name="' + name + '" type="password" ' + (value ? 'value="' + esc(value) + '" ' : "") +
      'placeholder="' + (placeholder || "••••••••") + '" autocomplete="' + autocomplete + '" required />' +
      '<button type="button" class="pw-toggle" data-pw aria-label="Afficher le mot de passe" title="Afficher / masquer">' + I("eye", 18) + '</button></div>';
  }
  function bindPwToggles(scope) {
    scope.querySelectorAll("[data-pw]").forEach(function (b) {
      b.addEventListener("click", function () {
        var inp = b.parentNode.querySelector("input");
        var show = inp.type === "password";
        inp.type = show ? "text" : "password";
        b.setAttribute("aria-label", show ? "Masquer le mot de passe" : "Afficher le mot de passe");
        b.classList.toggle("is-on", show);
      });
    });
  }

  function viewAuth(mode, r) {
    var isSignup = mode === "signup";
    var ref = String((r && r.query && r.query.ref) || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    var note = isSignup ? null : DB.takeNotice();   // message à montrer une fois (mot de passe modifié, lien expiré…)
    authLayout(
      '<div class="auth-head"><h1>' + (isSignup ? "Créez votre compte" : "Bon retour parmi nous") + '</h1>' +
        '<p class="muted">' + (isSignup ? "Quelques informations suffisent pour obtenir votre premier devis." : "Connectez-vous pour gérer vos contrats et vos attestations.") + '</p></div>' +
      (note ? '<div class="note-card ' + (note.kind === "ok" ? "ok" : "warn") + '" role="status" style="margin-bottom:18px">' + I(note.kind === "ok" ? "checkCircle" : "warning", 18) + '<div>' + esc(note.text) + '</div></div>' : "") +
      '<div class="segment" style="margin-bottom:22px"><button type="button" data-m="login" class="' + (!isSignup ? "is-active" : "") + '">Se connecter</button>' +
      '<button type="button" data-m="signup" class="' + (isSignup ? "is-active" : "") + '">Créer un compte</button></div>' +
      (isSignup ? signupForm(ref) : loginForm()));

    root.querySelectorAll(".segment [data-m]").forEach(function (b) {
      b.addEventListener("click", function () { nav("#" + b.getAttribute("data-m") + (ref && b.getAttribute("data-m") === "signup" ? "?ref=" + ref : "")); });
    });
    bindPwToggles(root);
    root.querySelectorAll("[data-oauth]").forEach(function (b) {
      b.addEventListener("click", function () {
        busy(b, true);
        DB.signInWithProvider(b.getAttribute("data-oauth")).then(function (res) { busy(b, false); if (res && res.error) UI.toast(res.error, "error"); }, function (e) { busy(b, false); fail(e); });
      });
    });

    if (isSignup) {
      document.getElementById("suForm").addEventListener("submit", function (e) {
        e.preventDefault();
        var f = e.target, btn = f.querySelector("[type=submit]");
        busy(btn, true, spin("Création du compte…"));
        DB.register({ name: f.name.value.trim(), email: f.email.value.trim(), phone: f.phone.value.trim(), password: f.password.value, referredBy: f.ref.value.trim() })
          .then(function (res) { busy(btn, false); handleLogin(res, "Compte créé. Bienvenue " + firstName(res && res.user) + " ! Ajoutez votre véhicule pour commencer."); },
            function (err) { busy(btn, false); fail(err); });
      });
    } else {
      document.getElementById("liForm").addEventListener("submit", function (e) {
        e.preventDefault();
        var f = e.target, btn = f.querySelector("[type=submit]");
        busy(btn, true, spin("Connexion…"));
        DB.login(f.id.value.trim(), f.password.value).then(function (res) { busy(btn, false); handleLogin(res); }, function (err) { busy(btn, false); fail(err); });
      });
      document.getElementById("forgotLink").addEventListener("click", function () { forgotPrefill = document.getElementById("liForm").id.value.trim(); });
      var demoBtn = document.getElementById("demoBtn");
      if (demoBtn) demoBtn.addEventListener("click", startDemo);
    }
  }
  function socialButtons() {
    if (!DB.oauthAvailable) return "";
    return '<div class="divider">ou continuer avec</div><div class="social-btns">' +
      '<button type="button" class="btn btn-ghost" data-oauth="google">' + googleSvg() + ' Google</button>' +
      '<button type="button" class="btn btn-ghost" data-oauth="apple">' + appleSvg() + ' Apple</button></div>';
  }
  function loginForm() {
    // Le compte d'essai n'est proposé (et pré-rempli) qu'en démonstration, jamais sur le site en production
    var demo = DB.mode === "demo", id = demo ? "demo@amas-assurances.com" : "", pw = demo && Store.demoPasswordUntouched() ? "demo" : "";
    return '<form id="liForm" class="stack" style="--gap:14px" novalidate>' +
      field("E-mail ou téléphone", '<input class="input" name="id" autocomplete="username" placeholder="vous@email.com" value="' + id + '" required />') +
      field("Mot de passe", pwField("password", pw, "", "current-password")) +
      '<div class="auth-forgot"><a href="#forgot" class="link-btn" id="forgotLink">Mot de passe oublié ?</a></div>' +
      '<button type="submit" class="btn btn-primary btn-block btn-lg">Se connecter</button>' +
      (demo ? '<button type="button" class="btn btn-soft btn-block" id="demoBtn">' + I("bolt", 18) + ' Essayer la démo (compte pré-rempli)</button>' : "") +
      socialButtons() +
      '<p class="auth-note">' + I("lock", 14) + '<span>Protégez votre compte avec la double authentification (Profil › Sécurité).</span></p>' +
      '</form>';
  }
  function signupForm(ref) {
    return '<form id="suForm" class="stack" style="--gap:14px">' +
      field("Nom complet", '<input class="input" name="name" autocomplete="name" placeholder="Awa Traoré" required />') +
      field("E-mail", '<input class="input" name="email" type="email" autocomplete="email" placeholder="vous@email.com" required />') +
      field("Téléphone (WhatsApp)", '<input class="input" name="phone" type="tel" autocomplete="tel" placeholder="+225 07 00 00 00" />') +
      field("Mot de passe (8 caractères minimum)", pwField("password", "", "••••••••", "new-password")) +
      field("Code de parrainage (facultatif)", '<input class="input mono" name="ref" placeholder="AWA2048" value="' + esc(ref) + '" />') +
      (ref ? '<div class="note-card ok">' + I("gift", 18) + '<div>Code <b>' + esc(ref) + '</b> appliqué : votre parrain sera récompensé.</div></div>' : "") +
      '<button type="submit" class="btn btn-accent btn-block btn-lg">Créer mon compte</button>' +
      socialButtons() +
      '</form>';
  }
  function googleSvg() { return '<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M45 24c0-1.6-.1-2.8-.4-4H24v7.6h12c-.2 2-1.6 5-4.6 7l7 5.4C42.8 42 45 33.8 45 24z"/><path fill="#34A853" d="M24 46c6 0 11-2 14.6-5.4l-7-5.4c-2 1.4-4.6 2.2-7.6 2.2-5.8 0-10.8-3.9-12.6-9.2l-7.2 5.6C7.8 41 15.2 46 24 46z"/><path fill="#FBBC05" d="M11.4 28.2c-.5-1.4-.8-2.8-.8-4.2s.3-2.8.8-4.2l-7.2-5.6C2.8 17 2 20.4 2 24s.8 7 2.2 9.8l7.2-5.6z"/><path fill="#EA4335" d="M24 10.6c3.2 0 6.2 1.1 8.5 3.3l6.3-6.3C35 4 30 2 24 2 15.2 2 7.8 7 4.2 14.2l7.2 5.6C13.2 14.5 18.2 10.6 24 10.6z"/></svg>'; }
  function appleSvg() { return '<svg width="16" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M16.4 12.7c0-2.6 2.1-3.9 2.2-4-1.2-1.8-3.1-2-3.7-2-1.6-.2-3.1.9-3.9.9s-2-.9-3.3-.9C6 6.7 4.4 7.7 3.5 9.3c-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.3 2.5 1.3-.1 1.8-.8 3.4-.8s2 .8 3.4.8 2.3-1.2 3.2-2.4c1-1.4 1.4-2.8 1.4-2.9-.1 0-2.7-1-2.8-4.2zM14 4.4c.7-.9 1.2-2.1 1-3.4-1 .1-2.3.7-3 1.6-.7.8-1.3 2-1.1 3.2 1.2.1 2.4-.6 3.1-1.4z"/></svg>'; }

  /* ---------------------------------------------------- Mot de passe oublié */
  // Écran « consultez votre boîte de réception » (lien de récupération, confirmation d'adresse)
  function viewMailSent(title, html) {
    authLayout('<div class="otp-head"><span class="icon-tile lg">' + I("mail", 26) + '</span><h2>' + title + '</h2>' + html + '</div>' +
      '<button type="button" class="btn btn-primary btn-block btn-lg" id="mailBack">Revenir à la connexion</button>');
    document.getElementById("mailBack").addEventListener("click", function () { nav("#login"); });
  }
  function viewForgot() {
    var prefill = /@/.test(forgotPrefill) ? forgotPrefill : "";
    forgotPrefill = "";
    authLayout(
      '<div class="otp-head"><span class="icon-tile lg">' + I("mail", 26) + '</span><h2>Mot de passe oublié</h2>' +
      '<p class="muted">Saisissez l\'adresse e-mail de votre compte : vous recevrez un lien pour choisir un nouveau mot de passe.</p></div>' +
      '<form id="fgForm" class="stack" style="--gap:14px" novalidate>' +
        field("E-mail", '<input class="input" name="email" type="email" inputmode="email" autocomplete="username" placeholder="vous@email.com" value="' + esc(prefill) + '" required />') +
        '<button type="submit" class="btn btn-primary btn-block btn-lg">' + I("send", 18) + ' Recevoir le lien</button>' +
        '<a href="#login" class="btn btn-ghost btn-block">' + I("arrowLeft", 16) + ' Revenir à la connexion</a>' +
      '</form>');
    var form = document.getElementById("fgForm");
    form.email.focus();
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var btn = form.querySelector("[type=submit]"), email = form.email.value.trim();
      busy(btn, true, spin("Envoi…"));
      DB.requestPasswordReset(email).then(function (res) {
        busy(btn, false);
        if (res && res.error) { UI.toast(res.error, "error"); return form.email.focus(); }
        if (res && res.demo) return viewMailSent("Mode démonstration",
          '<p class="muted">Ici, aucun e-mail n\'est envoyé. Sur le site en ligne, vous recevez un lien par e-mail pour choisir un nouveau mot de passe.</p>');
        viewMailSent("Consultez votre boîte de réception",
          '<p class="muted">Si un compte correspond à <b>' + esc(email) + '</b>, un e-mail contenant un lien vient de lui être envoyé. Le lien est valable une heure et ne sert qu\'une fois.</p>' +
          '<p class="muted" style="font-size:.86rem">Rien reçu après quelques minutes ? Regardez dans les courriers indésirables, ou vérifiez l\'adresse saisie.</p>');
      }, function (err) { busy(btn, false); fail(err); });
    });
  }
  // Retour du lien reçu par e-mail : code de sécurité si le compte est protégé, puis nouveau mot de passe
  function viewRecovery(rec) {
    function leave() { if (location.hash === "#login") render(); else nav("#login"); }
    function bindCancel(form) {
      form.querySelector("[data-rc-cancel]").addEventListener("click", function (e) {
        busy(e.currentTarget, true);
        DB.recoveryCancel().then(leave, leave);
      });
    }
    if (rec.needsCode) {
      authLayout(
        '<div class="otp-head"><span class="icon-tile lg">' + I("lock", 26) + '</span><h2>Code de sécurité</h2>' +
        '<p class="muted">Ce compte est protégé : saisissez le code à 6 chiffres de votre application d\'authentification avant de choisir un nouveau mot de passe.</p></div>' +
        '<form id="rcCode" class="stack" style="--gap:14px" novalidate>' +
          '<input class="input otp-input" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="000000" aria-label="Code à 6 chiffres" required />' +
          '<button type="submit" class="btn btn-primary btn-block btn-lg">Valider</button>' +
          '<button type="button" class="btn btn-ghost btn-block" data-rc-cancel>Annuler</button>' +
        '</form>');
      var cf = document.getElementById("rcCode"), input = cf.code;
      input.focus();
      bindCancel(cf);
      input.addEventListener("input", function () { input.value = input.value.replace(/[^\d ]/g, ""); });
      cf.addEventListener("submit", function (e) {
        e.preventDefault();
        var btn = cf.querySelector("[type=submit]");
        if (digits(input.value).length !== 6) { UI.toast("Saisissez les 6 chiffres du code.", "error"); return input.focus(); }
        busy(btn, true, spin("Vérification…"));
        DB.recoveryVerify(input.value).then(function (res) {
          busy(btn, false);
          if (res && res.gone) return leave();
          if (res && res.error) { UI.toast(res.error, "error"); input.value = ""; return input.focus(); }
          render();
        }, function (err) { busy(btn, false); fail(err); });
      });
      return;
    }
    authLayout(
      '<div class="otp-head"><span class="icon-tile lg">' + I("lock", 26) + '</span><h2>Nouveau mot de passe</h2>' +
      '<p class="muted">' + (rec.email ? 'Compte <b>' + esc(rec.email) + '</b>. ' : "") + 'Choisissez un mot de passe que vous n\'utilisez nulle part ailleurs.</p></div>' +
      '<form id="rcForm" class="stack" style="--gap:14px" novalidate>' +
        '<input type="text" name="username" autocomplete="username" value="' + esc(rec.email || "") + '" hidden />' +
        field("Nouveau mot de passe (8 caractères minimum)", pwField("password", "", "••••••••", "new-password")) +
        field("Confirmez le mot de passe", pwField("again", "", "••••••••", "new-password")) +
        '<button type="submit" class="btn btn-primary btn-block btn-lg">' + I("lock", 18) + ' Enregistrer le mot de passe</button>' +
        '<button type="button" class="btn btn-ghost btn-block" data-rc-cancel>Annuler</button>' +
      '</form>');
    var form = document.getElementById("rcForm");
    bindPwToggles(form);
    bindCancel(form);
    form.password.focus();
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var btn = form.querySelector("[type=submit]");
      busy(btn, true, spin("Enregistrement…"));
      DB.recoveryFinish(form.password.value, form.again.value).then(function (res) {
        busy(btn, false);
        if (res && res.ok) return leave();
        if (res && res.gone) return leave();
        if (res && res.needsCode) { UI.toast(res.error, "error"); return render(); }
        UI.toast((res && res.error) || "Le mot de passe n'a pas pu être enregistré. Réessayez.", "error");
        (res && res.field === "again" ? form.again : form.password).focus();
      }, function (err) { busy(btn, false); fail(err); });
    });
  }

  // Étape 2 de la connexion : code de l'application d'authentification
  function viewTwoFactor() {
    var u = pending2fa.user || {};
    authLayout(
      '<div class="otp-head"><span class="icon-tile lg">' + I("lock", 26) + '</span>' +
      '<h2>Vérification en deux étapes</h2>' +
      '<p class="muted">Ouvrez votre application d\'authentification (Google Authenticator, Microsoft Authenticator…) et saisissez le code à 6 chiffres' +
      (u.email ? ' du compte <b>' + esc(u.email) + '</b>' : "") + '.</p></div>' +
      '<form id="otpForm" class="stack" style="--gap:14px">' +
        '<input class="input otp-input" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="000000" aria-label="Code à 6 chiffres" required />' +
        '<button type="submit" class="btn btn-primary btn-block btn-lg">Vérifier</button>' +
        '<button type="button" class="btn btn-ghost btn-block" id="otpCancel">' + I("arrowLeft", 16) + ' Revenir à la connexion</button>' +
        (DB.mode === "demo" ? '<p class="center muted" style="font-size:.84rem">Code perdu ? <button type="button" class="link-btn" id="otpReset">Réinitialiser la démo</button></p>' : "") +
      '</form>');
    var form = document.getElementById("otpForm"), input = form.code;
    input.focus();
    function submit() {
      var btn = form.querySelector("[type=submit]");
      if (digits(input.value).length !== 6) { UI.toast("Saisissez les 6 chiffres du code.", "error"); input.focus(); return; }
      busy(btn, true, spin("Vérification…"));
      DB.verifySecondFactor(pending2fa, input.value).then(function (res) {
        busy(btn, false);
        if (res && res.error) { UI.toast(res.error, "error"); input.value = ""; input.classList.add("shake"); setTimeout(function () { input.classList.remove("shake"); }, 500); input.focus(); return; }
        handleLogin(res);
      }, function (e) { busy(btn, false); fail(e); });
    }
    input.addEventListener("input", function () {
      input.value = input.value.replace(/[^\d ]/g, "");
      if (digits(input.value).length === 6) submit();
    });
    form.addEventListener("submit", function (e) { e.preventDefault(); submit(); });
    document.getElementById("otpCancel").addEventListener("click", function () {
      pending2fa = null;
      if (DB.mode !== "demo") DB.logout();
      nav("#login");
    });
    var reset = document.getElementById("otpReset");
    if (reset) reset.addEventListener("click", function () {
      UI.confirm({ title: "Réinitialiser la démo ?", body: "<p>Toutes les données de démonstration seront remises à zéro, double authentification comprise.</p>", okLabel: "Réinitialiser", danger: true })
        .then(function (ok) {
          if (!ok) return;
          DB.reset().then(function () { pending2fa = null; UI.toast("Démo réinitialisée : connectez-vous avec le compte démo.", "success"); nav("#login"); });
        });
    });
  }

  /* -------------------------------------------------------------- Accueil */
  function viewDashboard(user) {
    var vehicles = DB.vehicles(), contracts = DB.contracts(), claims = DB.claims(), payments = DB.payments();
    var active = contracts.filter(function (c) { return cState(c) === "active"; });
    var expiring = active.filter(function (c) { return UI.daysBetween(new Date(), c.endDate) <= 30 && canRenew(c); })
      .sort(function (a, b) { return new Date(a.endDate) - new Date(b.endDate); });
    var openClaims = claims.filter(function (c) { return !/indemnis|clôtur|rejet/i.test(c.status); });

    var content =
      dashHero(user, active, vehicles) +
      (expiring.length ? expiringBanner(expiring[0]) : "") +
      '<div class="kpi-grid">' +
        kpi("shield", active.length, "Contrats actifs", "#contracts") +
        kpi("car", vehicles.length, "Véhicules", "#vehicles") +
        kpi("warning", openClaims.length, "Sinistres en cours", "#claims") +
        kpi("wallet", payments.length, "Paiements", "#payments") +
      '</div>' +
      '<div class="dash-grid">' +
        '<div class="card card-pad-lg">' +
          '<div class="section-title"><h3>Vos contrats actifs</h3><a href="#contracts" class="btn btn-soft btn-sm">Tout voir</a></div>' +
          (active.length ? active.slice(0, 3).map(contractMini).join("") : emptyMini("Aucun contrat actif", "Demandez un devis pour assurer un véhicule.", "#quote", "Faire un devis")) +
        '</div>' +
        '<div class="card card-pad-lg">' +
          '<div class="section-title"><h3>Actions rapides</h3></div>' +
          quickAction("plus", "Souscrire une assurance", "#quote") +
          quickAction("camera", "Ajouter un véhicule (scan carte grise)", "#vehicle-add") +
          quickAction("warning", "Déclarer un sinistre", "#claim-new") +
          quickAction("headset", "Signaler un problème ou être rappelé", "#help") +
          quickAction("robot", "Parler à l'assistant IA", "#assistant") +
        '</div>' +
      '</div>';
    shell({ title: "Tableau de bord", active: "dashboard", content: content });
  }
  /* Bandeau d'accueil : salutation, actions et carte du contrat principal */
  function dashHero(user, active, vehicles) {
    var today = new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
    var summary = active.length
      ? active.length + " contrat" + (active.length > 1 ? "s" : "") + " actif" + (active.length > 1 ? "s" : "") + " · " + vehicles.length + " véhicule" + (vehicles.length > 1 ? "s" : "")
      : "Assurez votre véhicule en quelques minutes.";
    var main = active.slice().sort(function (a, b) { return new Date(b.endDate) - new Date(a.endDate); })[0];
    return '<section class="hello dash-hero">' +
      '<div class="dh-copy">' +
        '<span class="dh-date">' + esc(today) + '</span>' +
        '<h2>Bonjour ' + esc(firstName(user)) + '</h2>' +
        '<p>' + esc(summary) + '</p>' +
        '<div class="dh-actions">' +
          '<a href="#quote" class="btn btn-white">' + I("plus", 18) + ' Nouveau devis</a>' +
          '<a href="#vehicle-add" class="btn btn-glass">' + I("camera", 18) + ' Scanner une carte grise</a>' +
        '</div>' +
      '</div>' +
      (main ? policyCard(main) :
        '<a href="#quote" class="dh-policy dh-empty"><span class="dh-empty-ic">' + I("shield", 26) + '</span>' +
          '<b>Aucun contrat actif</b><span>Scannez votre carte grise : votre tarif Amas s\'affiche aussitôt.</span></a>') +
    '</section>';
  }
  function policyCard(c) {
    var v = DB.vehicle(c.vehicleId) || {};
    var start = new Date(c.startDate || c.endDate), end = new Date(c.endDate), now = new Date();
    var total = Math.max(1, end - start), elapsed = Math.min(1, Math.max(0, (now - start) / total));
    var days = UI.daysBetween(now, c.endDate);
    return '<a href="#contract/' + encodeURIComponent(c.id) + '" class="dh-policy" aria-label="Voir le contrat ' + esc(c.number) + '">' +
      '<span class="dp-top"><span class="dp-chip">' + esc(c.coverageName) + '</span><span class="dp-status"><span class="dp-dot"></span>Actif</span></span>' +
      '<span class="dp-car">' + esc(((v.brand || "") + " " + (v.model || "")).trim() || "Véhicule") + '</span>' +
      '<span class="dp-plate">' + esc(v.plate || c.number) + '</span>' +
      '<span class="dp-foot"><span><span class="dp-k">Prime payée</span><span class="dp-v">' + fcfa(c.price) + '</span></span>' +
        '<span class="dp-days"><b>' + Math.max(0, days) + '</b> j restants</span></span>' +
      '<span class="dp-bar" aria-hidden="true"><span style="width:' + Math.round(elapsed * 100) + '%"></span></span>' +
    '</a>';
  }
  function kpi(icon, value, label, href) {
    return '<a class="card kpi card-hover" href="' + href + '"><div class="top"><span class="icon-tile" style="width:40px;height:40px">' + I(icon, 20) + '</span>' + I("chevron", 16, "muted") + '</div>' +
      '<div class="v">' + value + '</div><div class="l">' + label + '</div></a>';
  }
  function expiringBanner(c) {
    var days = UI.daysBetween(new Date(), c.endDate);
    return '<div class="card banner-warn"><div class="row-between" style="flex-wrap:wrap;gap:12px">' +
      '<div class="row"><span class="icon-tile accent" style="background:#fff">' + I("clock", 20) + '</span><div><b>Le contrat ' + esc(c.number) + ' expire dans ' + days + ' jour' + (days > 1 ? "s" : "") + '</b>' +
      '<div class="muted" style="font-size:.86rem">Renouvelez en un clic pour rester couvert.</div></div></div>' +
      '<a href="#contract/' + encodeURIComponent(c.id) + '?renew=1" class="btn btn-accent btn-sm">' + I("refresh", 16) + ' Renouveler</a></div></div>';
  }
  function quickAction(icon, label, href) {
    return '<a href="' + href + '" class="list-row link-row"><span class="icon-tile" style="width:40px;height:40px">' + I(icon, 20) + '</span><span style="flex:1;font-weight:600;color:var(--text)">' + label + '</span>' + I("chevron", 18, "muted") + '</a>';
  }
  function emptyMini(t, d, href, cta) {
    return '<div class="empty" style="padding:26px 10px"><div style="font-weight:600">' + t + '</div><div class="muted" style="font-size:.85rem;margin-top:4px">' + d + '</div>' +
      (href ? '<a href="' + href + '" class="btn btn-soft btn-sm" style="margin-top:12px">' + cta + '</a>' : "") + '</div>';
  }
  function contractMini(c) {
    var v = DB.vehicle(c.vehicleId) || {};
    var days = UI.daysBetween(new Date(), c.endDate);
    return '<a href="#contract/' + encodeURIComponent(c.id) + '" class="list-row link-row">' +
      '<span class="icon-tile" style="width:42px;height:42px">' + I(catIcon(v), 20) + '</span>' +
      '<div style="flex:1;min-width:0"><div style="font-weight:700;color:var(--text)">' + esc(c.coverageName) + ' · ' + c.months + ' mois</div>' +
      '<div class="muted ellipsis" style="font-size:.84rem">' + esc((v.brand || "") + " " + (v.model || "")) + ' · ' + esc(v.plate || "") + '</div></div>' +
      '<div style="text-align:right">' + statusBadge(c) + '<div class="muted" style="font-size:.78rem;margin-top:3px">' + stateNote(c) + '</div></div></a>';
  }
  // État affiché d'un contrat : la garantie court de la date d'effet à l'échéance incluse
  var CSTATE = { active: ["Actif", "badge-success", "Valide"], upcoming: ["À venir", "badge-brand", "À venir"],
    expired: ["Expiré", "badge-danger", "Expiré"], cancelled: ["Annulé", "badge-danger", "Annulé"] };
  function cState(c) {
    if (c.status === "cancelled") return "cancelled";
    var now = new Date();
    if (c.startDate && new Date(c.startDate) > now) return "upcoming";
    return new Date(c.endDate) < now ? "expired" : "active";
  }
  function stateNote(c) {
    var st = cState(c), days = UI.daysBetween(new Date(), c.endDate);
    return st === "upcoming" ? "dès le " + fdate(c.startDate) : st === "cancelled" ? "annulé" : st === "expired" ? "expiré" : days > 0 ? days + " j restants" : "dernier jour";
  }
  function cap(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
  // Renouvelable : c'est le dernier contrat du véhicule et l'échéance est à 60 jours ou moins (ou dépassée)
  function canRenew(c) {
    if (c.status === "cancelled") return false;
    var info = DB.coverInfo(c.vehicleId);
    return !info.error && (!info.last || info.last.id === c.id);
  }
  function statusBadge(c) {
    var s = CSTATE[cState(c)];
    return '<span class="badge ' + s[1] + '"><span class="dot"></span>' + s[0] + '</span>';
  }

  /* ------------------------------------------------------------ Véhicules */
  function viewVehicles() {
    var vehicles = DB.vehicles();
    var content =
      '<div class="hello"><div><h2>Mes véhicules</h2><p class="muted">' + vehicles.length + ' véhicule(s) enregistré(s).</p></div>' +
      '<a href="#vehicle-add" class="btn btn-primary">' + I("plus", 18) + ' Ajouter</a></div>' +
      (vehicles.length ? '<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(280px,1fr))">' + vehicles.map(vehicleCard).join("") + '</div>'
        : emptyState("car", "Aucun véhicule", "Ajoutez votre premier véhicule pour obtenir un devis.", "#vehicle-add", "Ajouter un véhicule"));
    shell({ title: "Véhicules", active: "vehicles", content: content, onMount: function () {
      root.querySelectorAll("[data-del]").forEach(function (b) {
        b.addEventListener("click", function () {
          var v = DB.vehicle(b.getAttribute("data-del"));
          if (!v) return;
          var hasActive = DB.contracts().some(function (c) { return c.vehicleId === v.id && c.status === "active"; });
          if (hasActive) return UI.toast("Ce véhicule a un contrat actif : il ne peut pas être supprimé.", "error");
          UI.confirm({ title: "Supprimer ce véhicule ?", body: "<p><b>" + esc(v.brand + " " + v.model) + "</b> (" + esc(v.plate) + ") sera retiré de votre compte.</p>", okLabel: "Supprimer", danger: true })
            .then(function (ok) {
              if (!ok) return;
              DB.removeVehicle(v.id).then(function () { UI.toast("Véhicule supprimé", "info"); render(); }, fail);
            });
        });
      });
      root.querySelectorAll("[data-quote]").forEach(function (b) {
        b.addEventListener("click", function () { wiz = newWiz(); wiz.vehicleId = b.getAttribute("data-quote"); wiz.step = 1; nav("#quote"); });
      });
      root.querySelectorAll("[data-docphoto]").forEach(function (b) {
        b.addEventListener("click", function () {
          var v = DB.vehicle(b.getAttribute("data-docphoto"));
          var faces = v ? [["Recto", v.docPhoto], ["Verso", v.docPhotoBack]].filter(function (x) { return x[1]; }) : [];
          if (!faces.length) return;
          UI.modal({ title: "Carte grise · " + esc(v.plate), body: '<div class="face-gallery">' + faces.map(function (x) {
            return '<figure><figcaption>' + x[0] + '</figcaption><img class="photo-full" src="' + esc(x[1]) + '" alt="' + x[0] + ' de la carte grise" /></figure>';
          }).join("") + '</div>' });
        });
      });
    }});
  }
  function vehicleCard(v) {
    var photo = v.docPhoto || v.docPhotoBack, both = v.docPhoto && v.docPhotoBack;
    var cat = PRICING.categoryOf(v), q = PRICING.quote(v, PRICING.defaultMonths(v));
    return '<div class="card card-hover"><div class="vehicle-card">' +
      (photo ? '<button type="button" class="veh-ic veh-photo" data-docphoto="' + esc(v.id) + '" title="Voir la carte grise' + (both ? " (recto et verso)" : "") + '" aria-label="Voir la carte grise"><img src="' + esc(photo) + '" alt="" />' +
        (both ? '<span class="veh-faces">2</span>' : "") + '</button>' : '<span class="veh-ic">' + I(catIcon(v), 26) + '</span>') +
      '<div style="flex:1;min-width:0"><div style="font-weight:700;font-size:1.05rem">' + esc(v.brand + " " + v.model) + '</div>' +
      '<div class="muted" style="font-size:.86rem">' + esc(vehicleSpec(v)) + '</div></div>' +
      '<span class="badge badge-brand" title="' + esc(cat ? cat.label : "") + '">' + esc(cat ? cat.short : "—") + '</span></div>' +
      '<div class="cc-meta" style="grid-template-columns:1fr 1fr;margin-top:14px">' +
        '<div class="m"><div class="k">Immatriculation</div><div class="val mono">' + esc(v.plate) + '</div></div>' +
        '<div class="m"><div class="k">Tarif Amas · ' + esc(q.ok ? q.durationLabel : "12 mois") + '</div><div class="val">' + (q.ok ? fcfa(q.price) : "À compléter") + '</div></div>' +
      '</div>' +
      '<div class="row" style="margin-top:14px;gap:8px"><button type="button" class="btn btn-soft btn-sm" style="flex:1" data-quote="' + esc(v.id) + '">' + I("shield", 16) + ' Assurer</button>' +
      '<button type="button" class="btn btn-ghost btn-icon btn-sm" data-del="' + esc(v.id) + '" title="Supprimer le véhicule" aria-label="Supprimer le véhicule">' + I("trash", 16) + '</button></div></div>';
  }

  // Ajout d'un véhicule : photos du recto et du verso de la carte grise -> lecture par l'IA -> formulaire pré-rempli
  var FACES = {
    recto: { label: "Recto", of: "du recto", other: "verso" },
    verso: { label: "Verso", of: "du verso", other: "recto" }
  };
  function viewVehicleAdd() {
    // faces[side] = { blob (pour l'IA), big (aperçu agrandi), thumb (miniature gardée avec le véhicule) }
    // tier : niveau du modèle IA (« quick » = relecture plus légère après un refus « trop de demandes »)
    var draft = { faces: { recto: null, verso: null }, fseq: { recto: 0, verso: 0 }, busy: 0, dirty: false, seq: 0, ctl: null, source: null,
      reading: false, tier: "default", timer: null, wait: null };
    var touch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    var maxYear = new Date().getFullYear() + 1;
    var REQUIRED = ["brand", "model", "year", "plate"];
    var BASIS_FIELD = { fiscalPower: "power", payloadKg: "payloadKg", engineCc: "engineCc" };
    var LABELS = { brand: "marque", model: "modèle", year: "année", plate: "immatriculation", power: "puissance fiscale", payloadKg: "charge utile", engineCc: "cylindrée" };

    function slotHtml(side) {
      var F = FACES[side];
      return '<div class="face-slot" data-face="' + side + '">' +
        '<div class="face-head"><span class="face-tag">' + F.label + '</span><span class="face-state">À ajouter</span></div>' +
        '<div class="face-view"></div>' +
        '<div class="face-actions">' +
          (touch
            ? '<input type="file" id="cam-' + side + '" class="sr-only" accept="image/*" capture="environment" />' +
              '<label class="btn btn-primary btn-sm" for="cam-' + side + '" data-main>' + I("camera", 16) + ' <span>Photographier</span></label>' +
              '<input type="file" id="file-' + side + '" class="sr-only" accept="image/*" multiple />' +
              '<label class="btn btn-ghost btn-sm" for="file-' + side + '">' + I("image", 16) + ' <span>Galerie</span></label>'
            : '<input type="file" id="file-' + side + '" class="sr-only" accept="image/*" multiple />' +
              '<label class="btn btn-primary btn-sm" for="file-' + side + '" data-main>' + I("upload", 16) + ' <span>Choisir une photo</span></label>') +
        '</div></div>';
    }

    var content =
      '<a href="#vehicles" class="btn btn-ghost btn-sm" style="margin-bottom:16px">' + I("arrowLeft", 16) + ' Retour</a>' +
      '<div class="wizard-head"><h2>Ajouter un véhicule</h2><p class="muted">Photographiez le recto et le verso de votre carte grise : l\'IA lit les deux faces, remplit le formulaire et votre tarif Amas s\'affiche aussitôt.</p></div>' +
      '<div class="stack" style="--gap:18px;max-width:760px">' +
        '<div class="card scan-card" id="scanCard">' +
          '<div class="row" style="gap:14px;align-items:flex-start"><span class="icon-tile accent lg">' + I("camera", 26) + '</span>' +
            '<div style="flex:1;min-width:0"><div style="font-weight:700;font-size:1.05rem">Scanner la carte grise</div>' +
            '<div class="muted" style="font-size:.88rem;margin-top:3px">Ajoutez les 2 faces : le recto puis le verso. Carte bien à plat, sans reflet. Vous vérifiez tout avant d\'enregistrer.</div></div></div>' +
          '<div class="face-grid">' + slotHtml("recto") + slotHtml("verso") + '</div>' +
          (touch ? "" : '<div class="muted drop-hint">Astuce : glissez-déposez vos 2 photos d\'un coup (la 1re pour le recto, la 2e pour le verso).</div>') +
          '<div id="scanResult" aria-live="polite"></div>' +
        '</div>' +
        '<form id="vForm" class="card" novalidate><div class="form-grid">' +
          field("Catégorie du véhicule", '<select class="select" name="category">' + CAT_OPTIONS.map(function (o) { return '<option value="' + o[0] + '">' + esc(o[1]) + "</option>"; }).join("") + "</select>" +
            '<span class="hint" data-cat-hint></span>', "full") +
          field("Marque", '<input class="input" name="brand" placeholder="Toyota" required />') +
          field("Modèle", '<input class="input" name="model" placeholder="Corolla" required />') +
          field("Année de mise en circulation", '<input class="input" name="year" type="number" inputmode="numeric" min="1950" max="' + maxYear + '" placeholder="2019" required />') +
          field("Immatriculation", '<input class="input mono" name="plate" placeholder="AB-1234-CI" required />') +
          field("Numéro de châssis (VIN)", '<input class="input mono" name="vin" placeholder="JTDBR32E…" />') +
          basisField("fiscalPower", "Puissance fiscale (CV)", '<input class="input" name="power" type="number" inputmode="numeric" min="1" max="60" placeholder="8" />') +
          basisField("fiscalPower", "Énergie", select("fuel", ["Essence", "Diesel", "Hybride", "Électrique"]) + '<span class="hint">Hybride et électrique suivent la grille essence.</span>') +
          basisField("payloadKg", "Charge utile (kg)", '<input class="input" name="payloadKg" type="number" inputmode="numeric" min="50" max="80000" step="50" placeholder="1500" />' +
            '<span class="hint">Sur la carte grise : CU, ou PTAC moins poids à vide.</span>', "full") +
          basisField("engineCc", "Cylindrée (cm³)", '<input class="input" name="engineCc" type="number" inputmode="numeric" min="20" max="3000" placeholder="125" />' +
            '<span class="hint">Inscrite sur la carte grise du deux-roues.</span>', "full") +
          '<div class="tariff-live is-pending" id="tariffLive" aria-live="polite"></div>' +
        '</div><button type="submit" class="btn btn-primary btn-block btn-lg" style="margin-top:18px">' + I("check", 18) + ' Enregistrer et voir mon tarif</button></form>' +
      '</div>';

    shell({ title: "Nouveau véhicule", active: "vehicles", content: content, onMount: function () {
      var form = document.getElementById("vForm"), out = document.getElementById("scanResult"), card = document.getElementById("scanCard");
      var live = document.getElementById("tariffLive");

      /* ---- Tarif Amas en direct : catégorie -> champs utiles -> prix de la fiche ---- */
      function currentCat() { return PRICING.category(form.category.value) || PRICING.category("vp"); }
      function formVehicle() {
        return { category: currentCat().id, power: form.power.value, fuel: form.fuel.value, payloadKg: form.payloadKg.value, engineCc: form.engineCc.value };
      }
      function requiredFields() { return REQUIRED.concat(BASIS_FIELD[currentCat().basis]); }
      function syncCategory() {
        var cat = currentCat();
        form.querySelectorAll("[data-basis]").forEach(function (el) { el.hidden = el.getAttribute("data-basis") !== cat.basis; });
        form.querySelector("[data-cat-hint]").textContent = cat.description || "";
        updateTariff();
      }
      function updateTariff() {
        var v = formVehicle(), q = PRICING.quote(v, PRICING.defaultMonths(v));
        if (!q.ok) {
          live.className = "tariff-live is-pending";
          live.innerHTML = '<span class="tl-ic">' + I("shield", 20) + '</span><div style="min-width:0"><div class="tl-k">Tarif Amas</div><div class="tl-msg">' + esc(q.message) + '</div></div>';
          return;
        }
        var first = PRICING.quote(v, PRICING.category(q.category).months[0]);
        live.className = "tariff-live";
        live.innerHTML = '<span class="tl-ic">' + I("shield", 20) + '</span><div style="min-width:0"><div class="tl-k">Tarif Amas · ' + esc(q.durationLabel) + '</div>' +
          '<div class="tl-p">' + nfmt(q.price) + ' <span>FCFA TTC</span></div>' +
          '<div class="tl-band">' + esc(q.categoryLabel) + ' · ' + esc(q.bandLabel) + '</div>' +
          (first.ok && first.months !== q.months ? '<div class="tl-more">Dès ' + fcfa(first.price) + ' pour ' + esc(first.durationLabel) + ' : durée au choix à l\'étape suivante.</div>' : "") +
        '</div>';
      }
      form.category.addEventListener("change", syncCategory);
      ["power", "fuel", "payloadKg", "engineCc"].forEach(function (k) { form[k].addEventListener("input", updateTariff); form[k].addEventListener("change", updateTariff); });
      syncCategory();
      var slots = { recto: card.querySelector('[data-face="recto"]'), verso: card.querySelector('[data-face="verso"]') };

      /* ---- Affichage d'une face ---- */
      function setSlot(side, mode) {
        var F = FACES[side], el = slots[side], face = draft.faces[side];
        var view = el.querySelector(".face-view"), st = el.querySelector(".face-state"), main = el.querySelector("[data-main]");
        var ok = mode === "ok" && !!face;
        view.classList.toggle("has-img", ok);
        el.classList.toggle("has-photo", ok);
        if (mode === "loading") {
          view.innerHTML = '<div class="face-busy">' + spin() + '</div>';
          st.className = "face-state"; st.textContent = "Préparation…";
        } else if (ok) {
          view.innerHTML = '<button type="button" class="face-zoom" data-zoom aria-label="Agrandir la photo ' + F.of + '"><img src="' + face.thumb + '" alt="' + F.label + ' de la carte grise" /></button>' +
            '<button type="button" class="mt-del" data-remove aria-label="Retirer la photo ' + F.of + '" title="Retirer la photo">' + I("x", 14) + '</button>';
          st.className = "face-state ok"; st.innerHTML = I("checkCircle", 14) + " Ajoutée";
        } else {
          view.innerHTML = '<label class="face-ph" for="' + (touch ? "cam-" : "file-") + side + '">' + I(touch ? "camera" : "upload", 22) +
            '<span>' + (touch ? "Photographier le " : "Ajouter le ") + side + '</span></label>';
          st.className = "face-state"; st.textContent = "À ajouter";
        }
        main.classList.toggle("btn-primary", !ok);
        main.classList.toggle("btn-ghost", ok);
        main.querySelector("span").textContent = ok ? (touch ? "Reprendre" : "Changer la photo") : (touch ? "Photographier" : "Choisir une photo");
      }
      function setWarn(side, on) {
        slots[side].classList.toggle("has-warn", !!on);
        if (on && draft.faces[side]) {
          var st = slots[side].querySelector(".face-state");
          st.className = "face-state warn"; st.innerHTML = I("warning", 14) + " À reprendre";
        }
      }
      // Met en avant la face qui reste à ajouter
      function markNext() {
        var r = !!draft.faces.recto, v = !!draft.faces.verso;
        slots.recto.classList.toggle("is-next", !r && v);
        slots.verso.classList.toggle("is-next", r && !v);
      }
      // Boîte d'état sous les photos : icône (null = chargement), texte, boutons éventuels
      function statusBox(kind, icon, text, actions) {
        clearTimer();
        out.innerHTML = kind ? '<div class="scan-status ' + kind + '">' + (icon ? I(icon, 16) : spin()) +
          '<div class="scan-msg"><div>' + text + "</div>" + (actions ? '<div class="scan-do">' + actions + "</div>" : "") + "</div></div>" : "";
      }
      function clearTimer() { if (draft.timer) { clearInterval(draft.timer); draft.timer = null; } }
      function stopReading() {
        clearTimeout(draft.wait);
        if (draft.ctl) draft.ctl.abort();
        draft.ctl = null; draft.seq++; draft.reading = false;
      }
      setSlot("recto", "empty"); setSlot("verso", "empty");

      /* ---- Ajout des photos ---- */
      function isImage(f) { return /^image\//.test(f.type || "") || /\.(jpe?g|png|webp|heic|heif|gif|bmp)$/i.test(f.name || ""); }
      // Place une ou deux photos : 2 photos d'un coup = la 1re sur la face visée (ou le recto), la 2e sur l'autre
      function place(files, side) {
        files = Array.prototype.slice.call(files || []);
        if (!files.length) return;
        var imgs = files.filter(isImage);
        if (!imgs.length) return UI.toast("Ce fichier n'est pas une image. Choisissez une photo (JPEG, PNG…).", "error");
        if (imgs.length > 1) {
          var first = side || "recto";
          addFace(first, imgs[0]);
          addFace(FACES[first].other, imgs[1]);
          if (imgs.length > 2) UI.toast("Seules 2 photos sont utilisées : le recto et le verso.", "info");
          return;
        }
        side = side || (!draft.faces.recto ? "recto" : !draft.faces.verso ? "verso" : null);
        if (!side) return UI.toast("Déposez la photo sur « Recto » ou « Verso » pour la remplacer.", "info");
        addFace(side, imgs[0]);
      }
      function addFace(side, file) {
        var s = ++draft.fseq[side];
        draft.busy++;
        setSlot(side, "loading");
        Promise.all([UI.imageToJpeg(file, 1600, 0.86), UI.imageToJpeg(file, 480, 0.7)]).then(function (imgs) {
          if (s !== draft.fseq[side]) return;
          draft.faces[side] = { blob: imgs[0].blob, big: imgs[0].dataUrl, thumb: imgs[1].dataUrl };
          draft.dirty = true;
          setSlot(side, "ok");
          setWarn(side, false);
        }, function (e) {
          if (s !== draft.fseq[side]) return;
          setSlot(side, draft.faces[side] ? "ok" : "empty");
          UI.toast(errMsg(e), "error");
        }).then(function () {
          draft.busy--;
          markNext();
          if (!draft.busy && draft.dirty) afterPhotos();
        });
      }
      function removeFace(side) {
        draft.fseq[side]++;
        draft.faces[side] = null;
        stopReading();
        setSlot(side, "empty"); setWarn(side, false); markNext();
        var other = FACES[side].other;
        statusBox(draft.faces[other] ? "info" : null, "image", "Photo " + FACES[side].of + " retirée. Les champs déjà remplis restent modifiables.");
      }

      /* ---- Lecture par l'IA : UNE seule lecture pour les deux faces ---- */
      // L'IA est-elle disponible ici (aperçu Claude ou serveur) ? Vérifié une fois, sans rien consommer.
      var canRead = AI.imageAI().then(function (ai) { return !!ai || DB.mode === "supabase"; }, function () { return DB.mode === "supabase"; });
      function readBtn(label, disabled) {
        return '<button type="button" class="btn btn-ghost btn-sm" data-read' + (disabled ? " disabled" : "") + ">" + I("refresh", 15) + " <span>" + label + "</span></button>";
      }
      // Après l'ajout d'une photo : les 2 faces sont là -> une lecture ; sinon on attend l'autre face
      function afterPhotos() {
        var r = draft.faces.recto, v = draft.faces.verso;
        if (r && v) {
          clearTimeout(draft.wait);
          draft.wait = setTimeout(readFaces, 300); // deux photos arrivées coup sur coup = une seule lecture
          return;
        }
        draft.dirty = false;
        var side = r ? "recto" : "verso", other = FACES[side].other;
        canRead.then(function (ok) {
          if (!draft.faces[side] || draft.faces[other] || draft.reading) return;
          if (ok) statusBox("info", "camera", "Photo " + FACES[side].of + " ajoutée. <b>Ajoutez maintenant le " + other + "</b> : l'IA lira les deux faces en une seule fois.",
            readBtn("Lire seulement le " + side));
          else statusBox("info", "image", "Photo " + FACES[side].of + " ajoutée. La lecture automatique n'est pas disponible ici : complétez les champs en vous aidant de la photo. Vous pouvez aussi ajouter le " + other + ".");
        });
      }
      function readFaces() {
        clearTimeout(draft.wait);
        draft.dirty = false;
        stopReading();
        var seq = draft.seq;
        var list = ["recto", "verso"].filter(function (k) { return draft.faces[k]; }).map(function (k) { return { side: k, blob: draft.faces[k].blob }; });
        if (!list.length) return statusBox(null);
        var ctl = window.AbortController ? new AbortController() : null, o = { tier: draft.tier };
        if (ctl) o.signal = ctl.signal;
        draft.ctl = ctl; draft.reading = true;
        statusBox("pending", null, "Lecture " + (list.length > 1 ? "du recto et du verso" : FACES[list[0].side].of) + " par l'IA…");
        AI.readVehicleCard(list, o).then(function (res) {
          if (seq !== draft.seq) return;
          draft.ctl = null; draft.reading = false;
          draft.source = res.source;
          showResult(res, list.map(function (x) { return x.side; }));
        }).catch(function (e) {
          if (seq !== draft.seq) return;
          draft.ctl = null; draft.reading = false;
          readFailed(e);
        });
      }
      // Échec : message précis, photos gardées, relecture uniquement à la demande
      function readFailed(e) {
        if (e && e.code === "rate_limited") {
          draft.tier = "quick"; // la relecture demandera moins à la plateforme
          statusBox("warn", "warning", esc(e.message) + (e.reason === "usage_limit"
            ? " Remplissez les champs vous-même en attendant : vos photos sont gardées."
            : ' <span data-wait>Relecture possible dans <b data-left></b>.</span> Vous pouvez aussi remplir les champs vous-même.'),
            readBtn("Relire la carte grise", true));
          return countdown();
        }
        var msg = aiError(e);
        if (msg) statusBox("warn", "warning", esc(msg) + " Vous pouvez remplir le formulaire à la main.", readBtn("Relire la carte grise"));
        else statusBox("info", "image", "Lecture annulée. Complétez les champs à la main ou relancez la lecture.", readBtn("Relire la carte grise"));
      }
      // Compte à rebours : le bouton « Relire » ne s'active qu'une fois le délai passé
      function countdown() {
        function tick() {
          var ms = AI.cooldown(), b = out.querySelector("[data-read]"), w = out.querySelector("[data-wait]"), l = out.querySelector("[data-left]");
          if (ms > 0) { if (l) l.textContent = Math.ceil(ms / 1000) + " s"; return; }
          clearTimer();
          if (b) b.disabled = false;
          if (w) w.textContent = "Vous pouvez relancer la lecture.";
        }
        tick();
        if (AI.cooldown() > 0) draft.timer = setInterval(tick, 1000);
      }
      // Remplit les champs lus, sans toucher à ce que l'utilisateur a déjà saisi lui-même
      // Renvoie la catégorie tarifaire déduite de la carte grise ("tpv" = taxi, transport de personnes)
      function applyFields(f) {
        var cat = PRICING.categoryFromCard(f);
        var kg = f.payloadKg || (f.grossWeightKg && f.emptyWeightKg && f.grossWeightKg > f.emptyWeightKg ? f.grossWeightKg - f.emptyWeightKg : null);
        var map = { category: cat && cat !== "tpv" ? cat : null, brand: f.brand, model: f.model, year: f.year, plate: f.plate, vin: f.vin,
          power: f.power, fuel: f.fuel, payloadKg: kg, engineCc: f.engineCc };
        Object.keys(map).forEach(function (k) {
          var el = form[k];
          if (map[k] == null || map[k] === "" || el.dataset.user) return;
          el.value = map[k];
          el.classList.add("is-filled");
          el.closest(".field").classList.remove("has-error");
        });
        syncCategory();
        return cat;
      }
      function showResult(res, sides) {
        var missingFace = !draft.faces.recto ? "recto" : !draft.faces.verso ? "verso" : null;
        var several = sides.length > 1;
        if (!res.fields) {
          statusBox("info", "image", (several ? "Photos ajoutées." : "Photo " + FACES[sides[0]].of + " ajoutée.") +
            " La lecture automatique n'est pas disponible ici : complétez les champs en vous aidant des photos." +
            (missingFace ? " Vous pouvez aussi ajouter le " + missingFace + "." : ""));
          return;
        }
        var f = res.fields;
        ["recto", "verso"].forEach(function (k) { setWarn(k, f.notCard.indexOf(k) >= 0); });
        if (!f.isCard) {
          statusBox("warn", "warning", (several ? "Ces photos ne ressemblent pas à une carte grise" : "Cette photo ne ressemble pas à une carte grise") +
            (f.notes ? " (" + esc(f.notes) + ")" : "") + ". Reprenez la photo " + (several ? "du recto et du verso" : FACES[sides[0]].of) + " de la carte grise.");
          return;
        }
        var cardCat = applyFields(f);
        var filled = Array.prototype.filter.call(form.querySelectorAll(".is-filled"), function (el) { return !el.closest(".field").hidden; }).length;
        var missing = requiredFields().filter(function (k) { return !String(form[k].value).trim(); });
        var bad = f.notCard;
        var html = filled
          ? "<b>" + filled + " champ" + (filled > 1 ? "s" : "") + " rempli" + (filled > 1 ? "s" : "") + " par l'IA</b>" + (several ? " à partir du recto et du verso" : "") + " : vérifiez-les."
          : "<b>L'IA n'a rien pu lire.</b> Reprenez une photo plus nette, bien à plat et sans reflet, ou remplissez le formulaire.";
        if (filled && missing.length) html += " À compléter : " + missing.map(function (k) { return LABELS[k]; }).join(", ") + ".";
        if (bad.length) html += "<br>La photo " + FACES[bad[0]].of + " ne ressemble pas à une carte grise : reprenez-la.";
        else if (missingFace) html += "<br>Ajoutez maintenant le " + missingFace + " : l'IA complétera et vérifiera les informations.";
        if (cardCat === "tpv") html += "<br><b>Taxi ou transport de personnes :</b> ce véhicule n'a pas encore de tarif en ligne. Contactez Amas Assurances pour votre devis.";
        if (f.notes) html += '<br><span class="muted">' + esc(f.notes) + "</span>";
        statusBox(filled ? "ok" : "warn", filled ? "checkCircle" : "warning", html);
        UI.toast(filled ? (several ? "Recto et verso lus : formulaire pré-rempli" : "Carte grise lue : formulaire pré-rempli") : "Aucune information lisible sur la photo", filled ? "success" : "info");
        if (!touch && !missingFace && filled) (missing.length ? form[missing[0]] : form.querySelector("[type=submit]")).focus();
      }

      /* ---- Événements ---- */
      ["recto", "verso"].forEach(function (side) {
        var el = slots[side];
        el.querySelectorAll('input[type="file"]').forEach(function (inp) {
          inp.addEventListener("change", function () {
            var files = Array.prototype.slice.call(inp.files || []);
            inp.value = "";
            place(files, side);
          });
        });
        el.addEventListener("click", function (e) {
          var t = e.target.closest ? e.target.closest("[data-zoom],[data-remove]") : null;
          if (!t) return;
          var face = draft.faces[side];
          if (t.hasAttribute("data-remove")) return removeFace(side);
          if (face) UI.modal({ title: "Carte grise · " + FACES[side].label, body: '<img class="photo-full" src="' + face.big + '" alt="' + FACES[side].label + ' de la carte grise" />' });
        });
        el.addEventListener("dragover", function (e) { e.preventDefault(); el.classList.add("is-drag"); });
        el.addEventListener("dragleave", function (e) { if (!el.contains(e.relatedTarget)) el.classList.remove("is-drag"); });
      });
      card.addEventListener("dragover", function (e) { e.preventDefault(); card.classList.add("is-drag"); });
      card.addEventListener("dragleave", function (e) { if (!card.contains(e.relatedTarget)) card.classList.remove("is-drag"); });
      card.addEventListener("drop", function (e) {
        e.preventDefault();
        card.classList.remove("is-drag");
        var target = e.target.closest ? e.target.closest(".face-slot") : null;
        card.querySelectorAll(".face-slot.is-drag").forEach(function (x) { x.classList.remove("is-drag"); });
        place(e.dataTransfer && e.dataTransfer.files, target ? target.getAttribute("data-face") : null);
      });
      form.querySelectorAll(".input, .select").forEach(function (el) {
        function mine() { el.dataset.user = "1"; el.classList.remove("is-filled"); el.closest(".field").classList.remove("has-error"); }
        el.addEventListener("input", mine);
        el.addEventListener("change", mine);
      });
      out.addEventListener("click", function (e) {
        var b = e.target.closest ? e.target.closest("[data-read]") : null;
        if (b && !b.disabled) readFaces();
      });
      // En quittant l'écran, la lecture en cours et les minuteries sont arrêtées
      window.addEventListener("hashchange", function () { stopReading(); clearTimer(); }, { once: true });

      form.addEventListener("submit", function (e) {
        e.preventDefault();
        if (draft.busy) return UI.toast("Un instant : la photo est en cours de préparation.", "info");
        var cat = currentCat();
        var d = { category: cat.id, brand: form.brand.value.trim(), model: form.model.value.trim(), year: +form.year.value, plate: form.plate.value.trim().toUpperCase(),
          vin: form.vin.value.trim().toUpperCase() };
        if (cat.basis === "fiscalPower") { d.power = +form.power.value; d.fuel = form.fuel.value; }
        else if (cat.basis === "payloadKg") d.payloadKg = +form.payloadKg.value;
        else d.engineCc = +form.engineCc.value;
        var errors = [];
        if (!d.brand) errors.push(["brand", "Indiquez la marque."]);
        if (!d.model) errors.push(["model", "Indiquez le modèle."]);
        if (!(d.year >= 1950 && d.year <= maxYear)) errors.push(["year", "Année invalide (entre 1950 et " + maxYear + ")."]);
        if (d.plate.length < 4) errors.push(["plate", "Immatriculation invalide."]);
        if (cat.basis === "fiscalPower" && !(d.power >= 1 && d.power <= 60)) errors.push(["power", "Puissance fiscale invalide (1 à 60 CV)."]);
        if (cat.basis === "payloadKg" && !(d.payloadKg >= 50 && d.payloadKg <= 80000)) errors.push(["payloadKg", "Indiquez la charge utile en kg (PTAC moins poids à vide)."]);
        if (cat.basis === "engineCc" && !(d.engineCc >= 20 && d.engineCc <= 3000)) errors.push(["engineCc", "Indiquez la cylindrée en cm³ (20 à 3 000)."]);
        form.querySelectorAll(".field.has-error").forEach(function (x) { x.classList.remove("has-error"); });
        if (errors.length) {
          errors.forEach(function (er) { form[er[0]].closest(".field").classList.add("has-error"); });
          form[errors[0][0]].focus();
          return UI.toast(errors[0][1], "error");
        }
        if (DB.vehicles().some(function (v) { return String(v.plate).replace(/\W/g, "") === d.plate.replace(/\W/g, ""); })) {
          form.plate.closest(".field").classList.add("has-error");
          return UI.toast("Un véhicule avec cette immatriculation existe déjà.", "error");
        }
        stopReading();
        var fr = draft.faces.recto, bk = draft.faces.verso;
        if (fr || bk) { d.docPhoto = fr ? fr.thumb : null; d.docPhotoBack = bk ? bk.thumb : null; d.ocr = draft.source; }
        var btn = form.querySelector("[type=submit]");
        busy(btn, true, spin("Enregistrement…"));
        DB.addVehicle(d, { recto: fr ? fr.blob : null, verso: bk ? bk.blob : null }).then(function (v) {
          UI.toast("Véhicule enregistré : voici votre tarif Amas.", "success");
          wiz = newWiz(); wiz.vehicleId = v.id; wiz.step = 1; nav("#quote");
        }, function (er) { busy(btn, false); fail(er); });
      });
    }});
  }
  // Champ affiché seulement pour la catégorie dont la fiche utilise cette donnée
  function basisField(basis, label, inner, cls) {
    return '<label class="field ' + (cls || "") + '" data-basis="' + basis + '"><span class="label">' + label + "</span>" + inner + "</label>";
  }
  function select(name, opts) { return '<select class="select" name="' + name + '">' + opts.map(function (o) { return '<option value="' + esc(o) + '">' + esc(o) + "</option>"; }).join("") + "</select>"; }

  /* ---------------------------------------------------------------- Devis */
  // 3 étapes : véhicule -> durée et prix (fiche officielle Amas) -> paiement
  function viewQuote() {
    if (!wiz) wiz = newWiz();
    var vehicles = DB.vehicles();
    if (!vehicles.length) {
      return shell({ title: "Devis", active: "quote", content:
        emptyState("car", "Ajoutez d'abord un véhicule", "Photographiez le recto et le verso de votre carte grise : le formulaire se remplit et votre tarif Amas s'affiche.", "#vehicle-add", "Ajouter un véhicule") });
    }
    if (!wiz.vehicleId || !DB.vehicle(wiz.vehicleId)) { wiz.vehicleId = vehicles[0].id; wiz.step = Math.min(wiz.step, 1); }
    var v = DB.vehicle(wiz.vehicleId);
    var allowed = PRICING.durations(v).map(function (d) { return d.months; });
    if (allowed.indexOf(wiz.months) < 0) wiz.months = PRICING.defaultMonths(v);
    if (wiz.step === 2 && !(wiz.offer && wiz.offer.ok)) wiz.step = 1;
    var body = [quoteStepVehicle, quoteStepDuration, quoteStepPayment][wiz.step](vehicles);
    var content =
      '<div class="wizard-head"><h2>Souscrire une assurance</h2><p class="muted">Tarif officiel Amas Assurances calculé à partir de votre carte grise : choisissez la durée, payez, recevez votre attestation.</p></div>' +
      '<div style="max-width:780px">' + wizardSteps(wiz.step) + '<div style="margin-top:22px">' + body + '</div></div>';
    shell({ title: "Nouveau devis", active: "quote", content: content, onMount: quoteBindings });
  }
  function wizardSteps(step) {
    var labels = ["Véhicule", "Durée et prix", "Paiement"];
    return '<div class="steps">' + labels.map(function (l, i) {
      var cls = i < step ? "done" : i === step ? "active" : "";
      var inner = '<span class="dot">' + (i < step ? "✓" : (i + 1)) + '</span><span class="st-label" style="color:' + (i <= step ? "var(--text)" : "var(--text-muted)") + '">' + l + '</span>';
      return '<div class="step ' + cls + '">' + (i < step ? '<button type="button" class="step-btn" data-goto="' + i + '" title="Revenir à « ' + l + ' »">' + inner + '</button>' : inner) +
        (i < labels.length - 1 ? '<span class="line"></span>' : "") + "</div>";
    }).join("") + "</div>";
  }
  function quoteStepVehicle(vehicles) {
    return '<div class="card"><h3 style="margin-bottom:14px">Quel véhicule assurer ?</h3>' +
      '<div class="stack" style="--gap:10px">' + vehicles.map(function (v) {
        var on = v.id === wiz.vehicleId, q = PRICING.quote(v, PRICING.defaultMonths(v));
        return '<button type="button" class="cover-opt veh-opt ' + (on ? "is-active" : "") + '" data-veh="' + esc(v.id) + '">' +
          '<span class="veh-ic">' + I(catIcon(v), 24) + '</span><div style="flex:1;min-width:0"><div style="font-weight:700">' + esc(v.brand + " " + v.model) + '</div><div class="muted" style="font-size:.85rem">' + esc(v.plate) + ' · ' + esc(vehicleSpec(v)) + '</div></div>' +
          '<span class="veh-price">' + (q.ok ? '<b>' + fcfa(q.price) + '</b><span>' + esc(q.durationLabel) + '</span>' : '<span>À compléter</span>') + '</span>' +
          (on ? I("checkCircle", 22, "brand-blue") : "") + '</button>';
      }).join("") + '</div>' +
      '<a href="#vehicle-add" class="btn btn-ghost btn-sm" style="margin-top:14px">' + I("plus", 16) + ' Ajouter un autre véhicule</a>' +
      '<div class="row" style="justify-content:flex-end;margin-top:18px"><button type="button" class="btn btn-primary" data-next="1">Voir mon tarif ' + I("arrowRight", 16) + '</button></div></div>';
  }
  function quoteStepDuration() {
    var v = DB.vehicle(wiz.vehicleId), q = PRICING.quote(v, wiz.months);
    var recap = '<div class="card card-2 quote-recap">' + I(catIcon(v), 18) + '<span><b>' + esc(v.brand + " " + v.model) + '</b> · ' + esc(v.plate) + '</span><button type="button" class="link-btn" data-prev="0">Changer</button></div>';
    if (!q.ok) {
      return recap + '<div class="card"><div class="note-card">' + I("warning", 18) + '<div><b>Tarif impossible à calculer pour ce véhicule.</b><div style="margin-top:4px">' + esc(q.message) + '</div></div></div>' +
        '<div class="row" style="justify-content:space-between;margin-top:18px;flex-wrap:wrap;gap:8px"><button type="button" class="btn btn-ghost" data-prev="0">' + I("arrowLeft", 16) + ' Autre véhicule</button>' +
        '<a href="#vehicle-add" class="btn btn-primary">' + I("camera", 16) + ' Scanner la carte grise</a></div></div>';
    }
    var cov = DB.coverInfo(v.id);
    if (cov.error) {
      return recap + '<div class="card"><div class="note-card">' + I("shield", 18) + '<div><b>Ce véhicule est déjà assuré.</b><div style="margin-top:4px">' + esc(cov.error) + '</div></div></div>' +
        '<div class="row" style="justify-content:space-between;margin-top:18px;flex-wrap:wrap;gap:8px"><button type="button" class="btn btn-ghost" data-prev="0">' + I("arrowLeft", 16) + ' Autre véhicule</button>' +
        (cov.last && cov.last.userId === DB.currentUser().id ? '<a href="#contract/' + encodeURIComponent(cov.last.id) + '" class="btn btn-primary">' + I("file", 16) + ' Voir mon contrat</a>' : "") + '</div></div>';
    }
    var chips = PRICING.quotes(v).map(function (x) {
      var on = x.months === wiz.months;
      return '<button type="button" class="dur-opt' + (on ? " is-active" : "") + '" data-dur="' + x.months + '" aria-pressed="' + on + '"><b>' + esc(x.durationLabel) + '</b><span>' + nfmt(x.price) + ' F</span></button>';
    }).join("");
    return recap + '<div class="card">' +
      '<div class="tariff-head"><div style="min-width:0"><div class="muted" style="font-size:.84rem">' + esc(q.categoryLabel) + '</div><div class="tariff-band">' + esc(q.bandLabel) + '</div></div>' +
        '<span class="badge badge-brand">' + I("shield", 13) + ' Amas Assurances</span></div>' +
      '<h3 style="margin:18px 0 10px;font-size:1.05rem">Durée de couverture</h3>' +
      '<div class="dur-grid" id="durPick">' + chips + '</div>' +
      '<div class="price-hero"><div><div class="ph-k">Prime TTC · ' + esc(q.durationLabel) + '</div><div class="ph-p">' + nfmt(q.price) + ' <span>FCFA</span></div></div>' +
        '<div class="ph-guar">' + q.guarantees.map(function (g) { return '<span>' + I("check", 14) + esc(g) + '</span>'; }).join("") + '</div></div>' +
      (cov.continues ? '<div class="note-card" style="margin-top:14px">' + I("calendar", 18) + '<div>Ce véhicule est assuré jusqu\'au <b>' + esc(fdate(cov.until)) + '</b>. Le nouveau contrat prendra la suite le <b>' + esc(fdate(cov.start)) + '</b> : aucun jour perdu, aucun jour payé deux fois.</div></div>' : "") +
      '<details class="prime-detail"><summary>Détail de la prime (fiche officielle Amas)</summary>' + breakdownTable(q.rows) + '</details>' +
      '<div class="row" style="justify-content:space-between;margin-top:20px;gap:8px;flex-wrap:wrap"><button type="button" class="btn btn-ghost" data-prev="0">' + I("arrowLeft", 16) + ' Retour</button>' +
      '<button type="button" class="btn btn-primary" data-pay-step>Payer ' + fcfa(q.price) + ' ' + I("arrowRight", 16) + '</button></div></div>';
  }
  function quoteStepPayment() {
    var v = DB.vehicle(wiz.vehicleId), o = wiz.offer, m = method(wiz.payMethod);
    if (wiz.payNumber == null) wiz.payNumber = DB.currentUser().phone || "";
    return '<div class="pay-layout">' +
      '<div class="card"><h3 style="margin-bottom:14px">Mode de paiement</h3>' +
        '<div class="pay-grid">' + METHODS.map(function (x) {
          return '<button type="button" class="pay-opt ' + (x[0] === wiz.payMethod ? "is-active" : "") + '" data-pay="' + x[0] + '"><div class="pay-logo" style="background:' + x[2] + (x[0] === "mtn" ? ";color:#000" : "") + '">' + x[1].split(" ")[0] + '</div>' + x[1] + '</button>';
        }).join("") + '</div>' +
        (m[3] === "mm"
          ? '<div class="field" style="margin-top:16px"><span class="label">Numéro ' + esc(m[1]) + '</span><div class="input-group"><span class="ig-icon">' + I("phone", 18) + '</span><input class="input" id="payNumber" type="tel" inputmode="tel" autocomplete="tel" placeholder="+225 07 00 00 00" value="' + esc(wiz.payNumber) + '" /></div>' +
            '<span class="hint">Vous recevrez une demande de confirmation sur ce numéro.</span></div>'
          : '<div class="note-card" style="margin-top:16px">' + I("lock", 18) + '<div>Vous saisirez votre carte sur la page de paiement sécurisée (3-D Secure) de notre prestataire. Amas Assurances ne voit jamais votre numéro de carte.</div></div>') +
        '<button type="button" class="btn btn-primary btn-block btn-lg" id="payBtn" style="margin-top:18px">' + I("lock", 18) + ' Payer ' + fcfa(o.price) + '</button>' +
        '<p class="center muted" style="font-size:.8rem;margin-top:10px">' + I("lock", 13) + ' Paiement chiffré · ' + (DB.mode === "demo" ? "démo : aucun débit réel" : "CinetPay") + '</p>' +
      '</div>' +
      '<div class="card card-2"><h3 style="margin-bottom:12px;font-size:1.05rem">Récapitulatif</h3>' +
        summaryRow("Véhicule", esc(v.brand + " " + v.model)) + summaryRow("Immatriculation", esc(v.plate)) +
        summaryRow("Catégorie", esc(o.categoryLabel)) + summaryRow("Tranche", esc(o.bandLabel)) +
        summaryRow("Garantie", esc(o.coverageName)) + summaryRow("Durée", esc(o.durationLabel)) +
        (function () { var cv = DB.coverInfo(v.id); return cv.error ? "" : summaryRow("Prise d'effet", cv.continues ? esc(fdate(cv.start)) : "Dès le paiement"); })() +
        '<div class="side-sep" style="margin:12px 0"></div>' +
        '<div class="row-between"><b>Total à payer</b><b class="brand-blue" style="font-size:1.3rem">' + fcfa(o.price) + '</b></div>' +
        '<div class="muted" style="font-size:.8rem;margin-top:4px">Prime TTC de la fiche Amas : taxes, CEDEAO et FGA compris.</div>' +
        '<div class="row" style="margin-top:14px;gap:8px"><button type="button" class="btn btn-ghost btn-sm" data-prev="1">' + I("arrowLeft", 15) + ' Changer la durée</button></div>' +
      '</div></div>';
  }
  function summaryRow(k, v) { return '<div class="row-between" style="padding:6px 0;gap:10px"><span class="muted" style="font-size:.88rem">' + k + '</span><span style="font-weight:600;font-size:.92rem;text-align:right">' + v + '</span></div>'; }

  function quoteBindings() {
    function on(sel, fn) { root.querySelectorAll(sel).forEach(function (b) { b.addEventListener("click", function () { fn(b); }); }); }
    on("[data-veh]", function (b) { wiz.vehicleId = b.getAttribute("data-veh"); wiz.offer = null; wiz.months = null; render(); });
    on("[data-dur]", function (b) { wiz.months = +b.getAttribute("data-dur"); wiz.offer = null; render(); });
    on("[data-next]", function (b) { wiz.step = +b.getAttribute("data-next"); render(); });
    on("[data-prev]", function (b) { wiz.step = +b.getAttribute("data-prev"); render(); });
    on("[data-goto]", function (b) { wiz.step = +b.getAttribute("data-goto"); render(); });
    on("[data-pay-step]", function () {
      var q = PRICING.quote(DB.vehicle(wiz.vehicleId), wiz.months);
      if (!q.ok) return UI.toast(q.message, "error");
      wiz.offer = q; wiz.step = 2; render();
    });
    on("[data-pay]", function (b) {
      var num = document.getElementById("payNumber");
      if (num) wiz.payNumber = num.value;
      wiz.payMethod = b.getAttribute("data-pay"); render();
    });
    var num = document.getElementById("payNumber");
    if (num) num.addEventListener("input", function () { wiz.payNumber = num.value; num.closest(".field").classList.remove("has-error"); });
    var payBtn = document.getElementById("payBtn");
    if (payBtn) payBtn.addEventListener("click", processPayment);
  }
  function processPayment() {
    var btn = document.getElementById("payBtn"), m = method(wiz.payMethod);
    if (m[3] === "mm") {
      var n = digits(wiz.payNumber);
      if (n.length < 8 || n.length > 15) {
        var inp = document.getElementById("payNumber");
        inp.closest(".field").classList.add("has-error"); inp.focus();
        return UI.toast("Saisissez un numéro " + m[1] + " valide.", "error");
      }
    }
    busy(btn, true, spin(m[3] === "mm" ? "Validez le paiement sur votre téléphone…" : "Connexion à la page de paiement…"));
    var offer = wiz.offer, vehicleId = wiz.vehicleId;
    new Promise(function (r) { setTimeout(r, DB.mode === "demo" ? 1600 : 0); })
      .then(function () { return DB.createContract(offer, vehicleId, wiz.payMethod); })
      .then(function (c) {
        if (!c) return;                                   // redirection vers le prestataire de paiement
        wiz = null;
        UI.toast("Paiement confirmé — votre attestation est prête !", "success");
        nav("#contract/" + encodeURIComponent(c.id) + "?new=1");
      }, function (e) { busy(btn, false); fail(e); });
  }

  /* ------------------------------------------------------------ Contrats */
  function viewContracts() {
    var contracts = DB.contracts();
    var active = contracts.filter(function (c) { var s = cState(c); return s === "active" || s === "upcoming"; });
    var expired = contracts.filter(function (c) { var s = cState(c); return s === "expired" || s === "cancelled"; });
    var content =
      '<div class="hello"><div><h2>Mes contrats</h2><p class="muted">' + contracts.length + ' contrat(s) au total.</p></div>' +
      '<a href="#quote" class="btn btn-accent">' + I("plus", 18) + ' Nouveau</a></div>' +
      (contracts.length ? (
        '<h3 class="sub-title">En cours</h3>' +
        (active.length ? '<div class="stack" style="--gap:12px">' + active.map(contractFull).join("") + '</div>' : '<p class="muted">Aucun contrat actif.</p>') +
        (expired.length ? '<h3 class="sub-title" style="margin-top:24px">Terminés</h3><div class="stack" style="--gap:12px">' + expired.map(contractFull).join("") + '</div>' : "")
      ) : emptyState("file", "Aucun contrat", "Souscrivez une assurance pour voir vos contrats ici.", "#quote", "Demander un devis"));
    shell({ title: "Contrats", active: "contracts", content: content });
  }
  function contractFull(c) {
    var v = DB.vehicle(c.vehicleId) || {};
    var days = UI.daysBetween(new Date(), c.endDate);
    return '<a href="#contract/' + encodeURIComponent(c.id) + '" class="card card-hover link-card"><div class="contract-card">' +
      '<div class="cc-head"><span class="icon-tile">' + I(catIcon(v), 22) + '</span>' +
      '<div style="flex:1;min-width:0"><div style="font-weight:700">' + esc(c.coverageName) + ' · ' + c.months + ' mois</div>' +
      '<div class="muted ellipsis" style="font-size:.85rem">' + esc((v.brand || "") + " " + (v.model || "")) + ' · ' + esc(v.plate || "") + ' · N° ' + esc(c.number) + '</div></div>' +
      statusBadge(c) + '</div>' +
      '<div class="cc-meta"><div class="m"><div class="k">Prime</div><div class="val">' + fcfa(c.price) + '</div></div>' +
      '<div class="m"><div class="k">Échéance</div><div class="val">' + fdate(c.endDate) + '</div></div>' +
      '<div class="m"><div class="k">Statut</div><div class="val">' + esc(cap(stateNote(c))) + '</div></div></div>' +
      '</div></a>';
  }

  function viewContract(id, query) {
    var c = DB.contract(id);
    if (!c) return shell({ title: "Contrat", active: "contracts", content: emptyState("file", "Contrat introuvable", "Ce contrat n'existe pas ou a été renouvelé.", "#contracts", "Retour aux contrats") });
    var v = DB.vehicle(c.vehicleId) || {}, user = DB.currentUser();
    var days = UI.daysBetween(new Date(), c.endDate);
    var verifyUrl = Docs.verifyUrl(c), verifyPath = "verify.html?n=" + encodeURIComponent(c.number) + "&t=" + encodeURIComponent(c.verifyToken);
    var pays = DB.payments().filter(function (p) { return p.contractId === c.id; });
    var st = cState(c), renewable = canRenew(c), live = st !== "cancelled";

    var content =
      '<a href="#contracts" class="btn btn-ghost btn-sm" style="margin-bottom:16px">' + I("arrowLeft", 16) + ' Retour</a>' +
      (query.new ? '<div class="card banner-ok">' + I("checkCircle", 22) + '<div><b>Paiement confirmé, vous êtes assuré.</b><div style="font-size:.88rem">Téléchargez votre attestation PDF ou envoyez-la sur WhatsApp.</div></div></div>' : "") +
      (st === "active" && renewable && days <= 30 && !query.new ? expiringBanner(c) : "") +
      (st === "upcoming" ? '<div class="card banner-ok">' + I("calendar", 22) + '<div><b>Ce contrat prendra effet le ' + esc(fdate(c.startDate)) + '.</b><div style="font-size:.88rem">Il prend la suite de votre contrat en cours : vous restez couvert sans interruption.</div></div></div>' : "") +
      (st === "cancelled" ? '<div class="card banner-warn">' + I("ban", 22) + '<div><b>Ce contrat a été annulé.</b><div style="font-size:.88rem">Son attestation n\'est plus valable. Une question ? <a href="#help?contract=' + encodeURIComponent(c.id) + '">Écrivez-nous</a>.</div></div></div>' : "") +
      '<div class="doc"><div class="doc-head"><div class="row" style="gap:14px;min-width:0"><img class="doc-logo" src="assets/logo-white.png" alt="Amas Assurances" width="1214" height="476" />' +
        '<div style="min-width:0"><div style="font-size:.78rem;opacity:.85">Attestation d\'assurance</div><h3>' + esc(c.coverageName) + '</h3></div></div>' +
        '<span class="badge" style="background:rgba(255,255,255,.2);color:#fff"><span class="dot"></span>' + CSTATE[st][2] + '</span></div>' +
      '<div class="doc-body"><div class="doc-grid">' +
        di("N° de contrat", esc(c.number)) + di("Assureur", esc(c.insurer || "Amas Assurances")) +
        di("Assuré", esc(user.name)) + di("Véhicule", esc((v.brand || "") + " " + (v.model || "") + (v.year ? " (" + v.year + ")" : ""))) +
        di("Immatriculation", esc(v.plate || "—")) + di("Catégorie", c.tariff ? esc(c.tariff.categoryLabel) + " · " + esc(c.tariff.bandLabel) : "—") +
        di("Garantie", esc(c.coverageName)) + di("Durée", c.months + " mois") +
        di("Prise d'effet", fdate(c.startDate)) + di("Échéance", fdate(c.endDate)) +
        di("Prime payée (TTC)", fcfa(c.price)) +
      '</div>' +
      '<div class="doc-qr"><div id="qrSlot"></div><div style="flex:1;min-width:180px"><div style="font-weight:700">Vérification du contrat</div>' +
        '<p class="muted" style="font-size:.85rem;margin:4px 0 10px">Le QR code et le code ci-dessous permettent aux forces de l\'ordre de contrôler votre attestation en quelques secondes.</p>' +
        '<div class="row" style="gap:8px;flex-wrap:wrap"><button type="button" class="badge badge-brand mono code-btn" id="copyToken" title="Copier le code">' + esc(c.verifyToken) + ' ' + I("copy", 13) + '</button>' +
        '<a href="' + esc(verifyPath) + '" class="btn btn-ghost btn-sm">' + I("qr", 15) + ' Tester la vérification</a></div></div></div>' +
      '<div class="doc-actions">' +
        (live ? '<button type="button" class="btn btn-primary" id="dlBtn">' + I("download", 18) + ' Télécharger l\'attestation PDF</button>' +
        '<button type="button" class="btn btn-ghost" id="waBtn">' + I("whatsapp", 18) + ' Envoyer sur WhatsApp</button>' : "") +
        (renewable ? '<button type="button" class="btn btn-accent" id="renewBtn">' + I("refresh", 18) + ' Renouveler</button>' : "") +
        (live ? '<a href="#claim-new?contract=' + encodeURIComponent(c.id) + '" class="btn btn-ghost">' + I("warning", 18) + ' Déclarer un sinistre</a>' : "") +
        '<a href="#help?contract=' + encodeURIComponent(c.id) + '" class="btn btn-ghost">' + I("headset", 18) + ' Un problème ? Écrivez-nous</a>' +
      '</div></div></div>' +
      (c.tariff && c.tariff.rows ? '<div class="card" style="margin-top:18px"><div class="section-title"><h3>Détail de la prime</h3><span class="badge badge-brand">Fiche ' + esc(c.tariff.categoryLabel) + '</span></div>' + breakdownTable(c.tariff.rows) + '</div>' : "") +
      (pays.length ? '<div class="card" style="margin-top:18px"><div class="section-title"><h3>Paiements de ce contrat</h3><a href="#payments" class="btn btn-soft btn-sm">Tous les paiements</a></div>' + pays.map(paymentRow).join("") + '</div>' : "");

    shell({ title: "Contrat " + c.number, active: "contracts", content: content, onMount: function () {
      document.getElementById("qrSlot").appendChild(QR.render(verifyUrl, 150, c.verifyToken));
      document.getElementById("copyToken").addEventListener("click", function (e) { UI.copy(c.verifyToken, e.currentTarget); });
      var dl = document.getElementById("dlBtn"), wb = document.getElementById("waBtn");
      if (dl) dl.addEventListener("click", function (e) { downloadAttestation(c, v, e.currentTarget); });
      if (wb) wb.addEventListener("click", function (e) { shareContract(c, v, e.currentTarget); });
      var rb = document.getElementById("renewBtn");
      if (rb) rb.addEventListener("click", function () { renewModal(c); });
      bindReceipts();
      if (query.renew && renewable) renewModal(c);
    }});
  }
  function di(k, v) { return '<div class="di"><div class="k">' + k + '</div><div class="v">' + v + '</div></div>'; }

  function saveResult(res, filename) {
    if (res === "declined") UI.toast("Téléchargement annulé", "info");
    else if (res === "attempted") UI.toast("Téléchargement lancé. S'il ne démarre pas, ouvrez le site dans votre navigateur.", "info");
    else UI.toast("PDF enregistré : " + filename, "success");
  }
  function downloadAttestation(c, v, btn) {
    var filename = Docs.fileName("Attestation-Amas", c.number);
    busy(btn, true, spin("Création du PDF…"));
    Docs.attestation(c, v, DB.currentUser())
      .then(function (blob) { return UI.saveFile(blob, filename); })
      .then(function (res) { busy(btn, false); saveResult(res, filename); }, function (e) { busy(btn, false); fail(e); });
  }
  function shareContract(c, v, btn) {
    var msg = "Mon attestation d'assurance auto Amas Assurances\n" +
      "Contrat n° " + c.number + " · " + c.coverageName + " · " + (c.insurer || "Amas Assurances") + "\n" +
      "Véhicule : " + ((v.brand || "") + " " + (v.model || "")).trim() + " (" + (v.plate || "") + ")\n" +
      "Valable jusqu'au " + new Date(c.endDate).toLocaleDateString("fr-FR") + "\n" +
      "Vérifier : " + Docs.verifyUrl(c);
    var canShareFiles = navigator.share && navigator.canShare && UI.policyAllows("web-share");
    if (canShareFiles) {
      busy(btn, true, spin("Préparation…"));
      return Docs.attestation(c, v, DB.currentUser()).then(function (blob) {
        busy(btn, false);
        var file = new File([blob], Docs.fileName("Attestation-Amas", c.number), { type: "application/pdf" });
        var data = navigator.canShare({ files: [file] }) ? { files: [file], text: msg, title: "Attestation " + c.number } : { text: msg, title: "Attestation " + c.number };
        return navigator.share(data).catch(function (e) { if (!e || e.name !== "AbortError") whatsappFallback(msg); });
      }, function (e) { busy(btn, false); fail(e); });
    }
    whatsappFallback(msg);
  }
  function whatsappFallback(msg) {
    UI.openExternal("https://wa.me/?text=" + encodeURIComponent(msg), {
      title: "Envoyer sur WhatsApp", display: "WhatsApp · message pré-rempli",
      reason: "Scannez ce QR code avec votre téléphone : WhatsApp s'ouvre avec le message prêt à envoyer. Vous pouvez aussi copier le message.",
      copyText: msg, copyLabel: "Copier le message"
    });
  }
  function renewModal(c) {
    var chosen = "orange", info = DB.coverInfo(c.vehicleId);
    if (info.error) return UI.toast(info.error, "info");
    var q = PRICING.quote(DB.vehicle(c.vehicleId), c.months), amount = q.ok ? q.price : c.price;
    UI.modal({
      title: "Renouveler le contrat",
      body: '<p>Renouveler <b>' + esc(c.number) + '</b> (' + esc(c.coverageName) + ', Amas Assurances) pour <b>' + c.months + ' mois</b>.</p>' +
        '<div class="row-between" style="margin:12px 0"><span class="muted">Montant (tarif Amas en vigueur)</span><b class="brand-blue" style="font-size:1.2rem">' + fcfa(amount) + '</b></div>' +
        '<div class="label" style="margin-bottom:8px">Mode de paiement</div><div class="row" style="flex-wrap:wrap;gap:8px">' +
        METHODS.map(function (m) { return '<button type="button" class="chip ' + (m[0] === chosen ? "is-active" : "") + '" data-m="' + m[0] + '">' + m[1] + '</button>'; }).join("") + '</div>' +
        (info.continues ? '<p class="muted" style="font-size:.85rem;margin-top:12px">La nouvelle période commencera le ' + esc(fdate(info.start)) + ', à la fin de la période en cours : vous ne perdez aucun jour.</p>'
          : '<p class="muted" style="font-size:.85rem;margin-top:12px">La garantie reprend dès le paiement confirmé.</p>'),
      foot: '<button type="button" class="btn btn-ghost" data-close style="flex:1">Annuler</button><button type="button" class="btn btn-accent" id="doRenew" style="flex:1">' + I("lock", 16) + ' Payer et renouveler</button>',
      onMount: function (bd, close) {
        bd.querySelectorAll("[data-m]").forEach(function (b) {
          b.addEventListener("click", function () {
            chosen = b.getAttribute("data-m");
            bd.querySelectorAll("[data-m]").forEach(function (x) { x.classList.toggle("is-active", x === b); });
          });
        });
        var go = bd.querySelector("#doRenew");
        go.addEventListener("click", function () {
          busy(go, true, spin("Paiement…"));
          new Promise(function (r) { setTimeout(r, DB.mode === "demo" ? 1200 : 0); })
            .then(function () { return DB.renewContract(c.id, chosen); })
            .then(function (nc) {
              close();
              if (!nc) return;
              UI.toast("Contrat renouvelé jusqu'au " + new Date(nc.endDate).toLocaleDateString("fr-FR") + ".", "success");
              nav("#contract/" + encodeURIComponent(nc.id) + "?new=1");
            }, function (e) { busy(go, false); fail(e); });
        });
      }
    });
  }

  /* ------------------------------------------------------------ Paiements */
  function viewPayments() {
    var pays = DB.payments();
    var total = pays.reduce(function (s, p) { return s + (p.amount || 0); }, 0);
    var content =
      '<div class="hello"><div><h2>Mes paiements</h2><p class="muted">' + pays.length + ' paiement(s) · ' + fcfa(total) + ' au total.</p></div>' +
      '<a href="#quote" class="btn btn-accent">' + I("plus", 18) + ' Nouveau devis</a></div>' +
      (pays.length ? '<div class="card">' + pays.map(paymentRow).join("") + '</div>'
        : emptyState("wallet", "Aucun paiement", "Vos paiements et reçus apparaîtront ici.", "#quote", "Demander un devis"));
    shell({ title: "Paiements", active: "payments", content: content, onMount: bindReceipts });
  }
  function paymentRow(p) {
    var c = DB.contract(p.contractId) || {};
    var m = METHODS.filter(function (x) { return x[0] === p.method; })[0];
    return '<div class="list-row pay-row"><span class="pay-dot" style="background:' + (m ? m[2] : "var(--brand)") + (p.method === "mtn" ? ";color:#000" : "") + '">' + esc((m ? m[1] : String(p.method || "?")).slice(0, 2)) + '</span>' +
      '<div style="flex:1;min-width:0"><div style="font-weight:600">' + fcfa(p.amount) + ' <span class="muted" style="font-weight:400">· ' + esc(Docs.methodLabel(p.method)) + '</span></div>' +
      '<div class="muted ellipsis" style="font-size:.84rem">' + fdate(p.createdAt) + (c.number ? ' · Contrat ' + esc(c.number) : "") + '</div></div>' +
      '<span class="badge badge-success hide-xs"><span class="dot"></span>Payé</span>' +
      '<button type="button" class="btn btn-ghost btn-sm" data-receipt="' + esc(p.id) + '">' + I("download", 15) + ' Reçu</button></div>';
  }
  function bindReceipts() {
    root.querySelectorAll("[data-receipt]").forEach(function (b) {
      b.addEventListener("click", function () {
        var p = DB.payments().filter(function (x) { return x.id === b.getAttribute("data-receipt"); })[0];
        if (!p) return;
        var c = DB.contract(p.contractId) || {}, v = DB.vehicle(c.vehicleId) || {};
        var filename = Docs.fileName("Recu-Amas", (c.number || "paiement") + "-" + String(p.id).slice(-4));
        busy(b, true, spin());
        Docs.receipt(p, c, v, DB.currentUser())
          .then(function (blob) { return UI.saveFile(blob, filename); })
          .then(function (res) { busy(b, false); saveResult(res, filename); }, function (e) { busy(b, false); fail(e); });
      });
    });
  }

  /* ------------------------------------------------------------ Sinistres */
  function viewClaims() {
    var claims = DB.claims();
    var content =
      '<div class="hello"><div><h2>Sinistres</h2><p class="muted">Déclarez et suivez vos sinistres en temps réel.</p></div>' +
      '<a href="#claim-new" class="btn btn-accent">' + I("plus", 18) + ' Déclarer</a></div>' +
      (claims.length ? '<div class="stack" style="--gap:14px">' + claims.map(claimCard).join("") + '</div>'
        : emptyState("warning", "Aucun sinistre", "En cas d'accident, déclarez-le ici avec vos photos.", "#claim-new", "Déclarer un sinistre"));
    shell({ title: "Sinistres", active: "claims", content: content, onMount: function () {
      root.querySelectorAll("[data-photo]").forEach(function (b) {
        b.addEventListener("click", function () {
          var cl = DB.claims().filter(function (x) { return x.id === b.getAttribute("data-claim"); })[0];
          var m = cl && cl.media && cl.media[+b.getAttribute("data-photo")];
          if (m && m.thumb) UI.modal({ title: esc(cl.type) + " · photo " + (+b.getAttribute("data-photo") + 1), body: '<img class="photo-full" src="' + esc(m.thumb) + '" alt="Photo du sinistre" />' });
        });
      });
    }});
  }
  function claimCard(c) {
    var v = DB.vehicle(c.vehicleId) || {};
    var media = c.media || [];
    var a = c.analysis;
    return '<div class="card"><div class="row-between" style="flex-wrap:wrap;gap:10px"><div class="row"><span class="icon-tile accent">' + I("warning", 22) + '</span>' +
      '<div><div style="font-weight:700">' + esc(c.type) + ' · ' + esc(((v.brand || "") + " " + (v.model || "")).trim() || "Véhicule") + '</div><div class="muted" style="font-size:.85rem">' + fdate(c.occurredAt || c.createdAt) + ' · ' + esc(c.location || "Lieu non précisé") + '</div></div></div>' +
      '<span class="badge badge-warning"><span class="dot"></span>' + esc(c.status) + '</span></div>' +
      '<p class="soft" style="margin:12px 0;font-size:.92rem">' + esc(c.description) + '</p>' +
      (media.length ? '<div class="media-grid small">' + media.map(function (m, i) {
        return m.thumb ? '<button type="button" class="media-thumb" data-claim="' + esc(c.id) + '" data-photo="' + i + '" title="Agrandir"><img src="' + esc(m.thumb) + '" alt="Photo ' + (i + 1) + '" /></button>'
          : '<div class="media-thumb is-file">' + I(m.kind === "video" ? "video" : "image", 20) + '<span>' + esc(m.name || "Fichier") + '</span></div>';
      }).join("") + '</div>' : "") +
      (a ? '<div class="ai-note">' + I("sparkles", 16) + '<div><b>Analyse IA des photos :</b> ' + esc(a.summary) + (a.severity ? ' <span class="badge">' + esc(a.severity) + '</span>' : "") + '</div></div>' : "") +
      '<div class="timeline" style="margin-top:12px">' + (c.updates || []).map(function (u) {
        return '<div class="tl-item"><div style="font-weight:600;font-size:.9rem">' + esc(u.label) + '</div><div class="muted" style="font-size:.8rem">' + fdate(u.date, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) + '</div></div>';
      }).join("") + '</div></div>';
  }

  // Déclaration : photos / vidéos réelles, position GPS, analyse IA des dégâts
  function viewClaimNew(query) {
    var contracts = DB.contracts().filter(function (c) { return c.status === "active"; });
    var files = [];            // { kind, name, size, blob, thumb, ext }
    var analysis = null, geo = null;
    var canGeo = !!navigator.geolocation && UI.policyAllows("geolocation");
    var touch = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    var MAX = 8;
    var nowLocal = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);

    var content =
      '<a href="#claims" class="btn btn-ghost btn-sm" style="margin-bottom:16px">' + I("arrowLeft", 16) + ' Retour</a>' +
      '<div class="wizard-head"><h2>Déclarer un sinistre</h2><p class="muted">Décrivez l\'accident et ajoutez vos photos : votre dossier part immédiatement à l\'assureur.</p></div>' +
      (contracts.length ?
      '<form id="clForm" class="card" style="max-width:720px" novalidate><div class="form-grid">' +
        field("Contrat concerné", '<select class="select" name="contractId">' + contracts.map(function (c) {
          var v = DB.vehicle(c.vehicleId) || {};
          return '<option value="' + esc(c.id) + '"' + (query.contract === c.id ? " selected" : "") + '>' + esc(c.number + " · " + (v.brand || "") + " " + (v.model || "")) + '</option>';
        }).join("") + '</select>', "full") +
        field("Type de sinistre", select("type", ["Collision", "Vol", "Incendie", "Bris de glace", "Vandalisme", "Catastrophe naturelle"])) +
        field("Date et heure", '<input class="input" name="occurredAt" type="datetime-local" max="' + nowLocal + '" value="' + nowLocal + '" required />') +
        field("Lieu de l\'accident", '<div class="loc-row"><div class="input-group" style="flex:1"><span class="ig-icon">' + I("location", 18) + '</span><input class="input" name="location" placeholder="Abidjan, Cocody, Bd Latrille" /></div>' +
          (canGeo ? '<button type="button" class="btn btn-ghost" id="geoBtn" title="Utiliser ma position actuelle">' + I("location", 17) + ' Ma position</button>' : "") + '</div>', "full") +
        field("Description de l\'accident", '<textarea class="textarea" name="description" placeholder="Que s\'est-il passé ? Autre véhicule impliqué, dégâts constatés, blessés…" required></textarea>', "full") +
      '</div>' +
      '<div class="media-zone" id="mediaZone">' +
        '<div style="font-weight:700">Photos et vidéos</div><div class="muted" style="font-size:.86rem;margin-top:2px">Dégâts sous plusieurs angles, plaques des véhicules, constat amiable… (' + MAX + ' fichiers max.)</div>' +
        '<div class="scan-actions">' +
          '<label class="btn btn-primary" for="clCam">' + I("camera", 18) + (touch ? " Prendre une photo" : " Ajouter une photo") + '</label>' +
          '<label class="btn btn-ghost" for="clFiles">' + I("upload", 18) + ' Importer photos / vidéos</label>' +
        '</div>' +
        '<input type="file" id="clCam" class="sr-only" accept="image/*" capture="environment" />' +
        '<input type="file" id="clFiles" class="sr-only" accept="image/*,video/*" multiple />' +
        '<div class="media-grid" id="mediaGrid"></div>' +
        '<div id="aiBox"></div>' +
      '</div>' +
      '<button type="submit" class="btn btn-primary btn-block btn-lg" style="margin-top:18px">' + I("warning", 18) + ' Envoyer la déclaration</button></form>'
      : emptyState("file", "Aucun contrat actif", "Vous devez avoir un contrat actif pour déclarer un sinistre.", "#quote", "Souscrire une assurance"));

    shell({ title: "Nouveau sinistre", active: "claims", content: content, onMount: function () {
      var form = document.getElementById("clForm");
      if (!form) return;
      var grid = document.getElementById("mediaGrid"), aiBox = document.getElementById("aiBox"), zone = document.getElementById("mediaZone");
      var aiReady = false;
      AI.imageAI().then(function (ai) { aiReady = !!ai; drawAi(); });

      ["clCam", "clFiles"].forEach(function (id) {
        var inp = document.getElementById(id);
        inp.addEventListener("change", function () { var list = Array.prototype.slice.call(inp.files || []); inp.value = ""; addFiles(list); });
      });
      zone.addEventListener("dragover", function (e) { e.preventDefault(); zone.classList.add("is-drag"); });
      zone.addEventListener("dragleave", function () { zone.classList.remove("is-drag"); });
      zone.addEventListener("drop", function (e) { e.preventDefault(); zone.classList.remove("is-drag"); addFiles(Array.prototype.slice.call((e.dataTransfer && e.dataTransfer.files) || [])); });

      function addFiles(list) {
        var room = MAX - files.length;
        if (list.length > room) UI.toast("Maximum " + MAX + " fichiers : " + (list.length - room) + " fichier(s) ignoré(s).", "info");
        list.slice(0, Math.max(0, room)).forEach(function (f) {
          var isVideo = /^video\//.test(f.type || "");
          var isImage = /^image\//.test(f.type || "") || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name || "");
          if (!isVideo && !isImage) return UI.toast(f.name + " : format non pris en charge.", "error");
          var item = { kind: isVideo ? "video" : "image", name: f.name || (isVideo ? "video" : "photo"), size: f.size, blob: f, ext: (f.name || "").split(".").pop().toLowerCase() || (isVideo ? "mp4" : "jpg"), loading: !isVideo };
          files.push(item);
          if (isVideo) { if (f.size > 50 * 1048576) UI.toast("Vidéo volumineuse (" + UI.fileSize(f.size) + ") : l'envoi peut être long.", "info"); return; }
          Promise.all([UI.imageToJpeg(f, 1280, 0.82), UI.imageToJpeg(f, 560, 0.7)]).then(function (r) {
            item.blob = r[0].blob; item.ext = "jpg"; item.thumb = r[1].dataUrl; item.loading = false; analysis = null; draw();
          }, function (e) { files.splice(files.indexOf(item), 1); UI.toast(errMsg(e), "error"); draw(); });
        });
        analysis = null;
        draw();
      }
      function draw() {
        grid.innerHTML = files.map(function (f, i) {
          return '<div class="media-thumb' + (f.thumb ? "" : " is-file") + '">' +
            (f.loading ? spin() : f.thumb ? '<img src="' + f.thumb + '" alt="Photo ' + (i + 1) + '" />' : I("video", 22) + '<span>' + esc(f.name) + '<br>' + UI.fileSize(f.size) + '</span>') +
            '<button type="button" class="mt-del" data-rm="' + i + '" aria-label="Retirer ce fichier" title="Retirer">' + I("x", 14) + '</button></div>';
        }).join("");
        grid.querySelectorAll("[data-rm]").forEach(function (b) {
          b.addEventListener("click", function () { files.splice(+b.getAttribute("data-rm"), 1); analysis = null; draw(); });
        });
        drawAi();
      }
      function photos() { return files.filter(function (f) { return f.kind === "image" && f.thumb; }); }
      function drawAi() {
        var n = photos().length;
        if (!aiReady || !n) { aiBox.innerHTML = analysis ? aiResult(analysis) : ""; return; }
        aiBox.innerHTML = analysis ? aiResult(analysis) :
          '<button type="button" class="btn btn-soft btn-block" id="aiBtn" style="margin-top:12px">' + I("sparkles", 18) + ' Analyser les dégâts avec l\'IA (' + n + ' photo' + (n > 1 ? "s" : "") + ')</button>';
        var b = document.getElementById("aiBtn");
        if (b) b.addEventListener("click", function () {
          var ct = DB.contract(form.contractId.value) || {}, v = DB.vehicle(ct.vehicleId) || {};
          busy(b, true, spin("Analyse des photos…"));
          AI.analyzeDamage(photos().map(function (f) { return f.blob; }), { type: form.type.value, vehicle: (v.brand || "") + " " + (v.model || ""), description: form.description.value.trim() })
            .then(function (r) {
              if (!r) { busy(b, false); return UI.toast("L'IA n'est pas disponible dans cette vue.", "info"); }
              analysis = r; drawAi(); UI.toast("Analyse terminée", "success");
            }, function (e) { busy(b, false); var m = aiError(e); if (m) UI.toast(m, "error"); });
        });
      }

      var gb = document.getElementById("geoBtn");
      if (gb) gb.addEventListener("click", function () {
        busy(gb, true, spin("Localisation…"));
        navigator.geolocation.getCurrentPosition(function (pos) {
          busy(gb, false);
          geo = { lat: +pos.coords.latitude.toFixed(6), lng: +pos.coords.longitude.toFixed(6), acc: Math.round(pos.coords.accuracy) };
          form.location.value = "Position GPS " + geo.lat.toFixed(5) + ", " + geo.lng.toFixed(5) + " (±" + geo.acc + " m)";
          UI.toast("Position ajoutée à la déclaration", "success");
        }, function (err) {
          busy(gb, false);
          UI.toast(err && err.code === 1 ? "Accès à la position refusé : saisissez le lieu à la main." : "Position introuvable : saisissez le lieu à la main.", "error");
        }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
      });

      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var desc = form.description.value.trim();
        if (desc.length < 10) { form.description.closest(".field").classList.add("has-error"); form.description.focus(); return UI.toast("Décrivez l'accident en quelques mots (10 caractères minimum).", "error"); }
        if (files.some(function (f) { return f.loading; })) return UI.toast("Patientez : les photos sont en cours de préparation.", "info");
        var go = function () { sendClaim(form, files, analysis, geo); };
        if (!files.length) {
          UI.confirm({ title: "Envoyer sans photo ?", body: "<p>Les photos des dégâts accélèrent fortement l'indemnisation. Vous pourrez en envoyer plus tard à votre conseiller.</p>", okLabel: "Envoyer quand même", cancelLabel: "Ajouter des photos" })
            .then(function (ok) { if (ok) go(); });
        } else go();
      });
      form.description.addEventListener("input", function () { form.description.closest(".field").classList.remove("has-error"); analysis = null; });
    }});
  }
  function aiResult(a) {
    var sevCls = a.severity === "importante" ? "badge-danger" : a.severity === "moyenne" ? "badge-warning" : a.severity === "légère" ? "badge-success" : "";
    return '<div class="ai-card"><div class="row-between" style="gap:10px;flex-wrap:wrap"><b>' + I("sparkles", 16) + ' Analyse IA des dégâts</b>' +
      '<span class="badge ' + sevCls + '">Gravité : ' + esc(a.severity) + '</span></div>' +
      (a.vehicleVisible ? "" : '<p class="ai-warn">' + I("warning", 15) + ' Aucun véhicule clairement visible sur les photos.</p>') +
      '<p style="margin-top:8px">' + esc(a.summary) + '</p>' +
      (a.parts.length ? '<div class="row" style="flex-wrap:wrap;gap:6px;margin-top:8px">' + a.parts.map(function (p) { return '<span class="badge">' + esc(p) + '</span>'; }).join("") + '</div>' : "") +
      (a.consistent === false ? '<p class="ai-warn">' + I("warning", 15) + ' Les photos ne semblent pas correspondre à la description : vérifiez votre texte.</p>' : "") +
      (a.advice ? '<p class="muted" style="font-size:.86rem;margin-top:8px">💡 ' + esc(a.advice) + '</p>' : "") +
      '<p class="muted" style="font-size:.76rem;margin-top:8px">Analyse indicative jointe au dossier ; la décision finale revient à l\'expert.</p></div>';
  }
  function sendClaim(form, files, analysis, geo) {
    var btn = form.querySelector("[type=submit]");
    var ct = DB.contract(form.contractId.value) || {};
    var d = {
      contractId: form.contractId.value, vehicleId: ct.vehicleId || null, type: form.type.value,
      location: form.location.value.trim(), description: form.description.value.trim(),
      occurredAt: form.occurredAt.value ? new Date(form.occurredAt.value).toISOString() : new Date().toISOString(),
      lat: geo && geo.lat, lng: geo && geo.lng, analysis: analysis || null, photos: files.length,
      media: files.map(function (f) { return { kind: f.kind, name: f.name, size: f.size, thumb: f.thumb || null }; }),
      uploads: files.map(function (f) { return { kind: f.kind, name: f.name, blob: f.blob, ext: f.ext }; })
    };
    if (DB.mode === "demo") delete d.uploads;
    busy(btn, true, spin(DB.mode === "demo" ? "Envoi…" : "Envoi des photos…"));
    DB.addClaim(d).then(function () {
      UI.toast("Sinistre déclaré — vous serez notifié à chaque étape.", "success");
      nav("#claims");
    }, function (e) { busy(btn, false); fail(e); });
  }

  /* ------------------------------------------------------------ Assistant */
  function viewAssistant(user) {
    var content =
      '<div class="card chat-card"><div class="row chat-head" style="gap:12px;margin-bottom:8px"><span class="icon-tile accent lg">' + I("robot", 26) + '</span>' +
      '<div style="flex:1;min-width:0"><h3>Assistant Amas Assurances</h3><div class="muted" style="font-size:.86rem" id="aiStatus">' + spin("Connexion…") + '</div></div>' +
      '<button type="button" class="btn btn-ghost btn-sm" id="chatReset" title="Nouvelle conversation" aria-label="Effacer la conversation">' + I("refresh", 15) + '<span class="chat-reset-l">Effacer</span></button></div>' +
      '<div class="chat"><div class="chat-log" id="chatLog" aria-live="polite"></div>' +
      '<div class="chat-suggest" id="chatSuggest"></div>' +
      '<form class="chat-input" id="chatForm"><input class="input" id="chatInput" placeholder="Posez votre question…" autocomplete="off" maxlength="600" /><button type="submit" class="btn btn-primary btn-icon" aria-label="Envoyer">' + I("arrowRight", 20) + '</button></form></div></div>';
    shell({ title: "Assistant IA", active: "assistant", content: content, onMount: function () { initAssistant(user); } });
  }
  function userContext(user) {
    var lines = ["Nom : " + user.name + " (code parrainage " + (user.referralCode || "-") + ", " + DB.referredUsers().length + " filleul(s))"];
    DB.vehicles().forEach(function (v) {
      var q = PRICING.quote(v, PRICING.defaultMonths(v));
      lines.push("Véhicule : " + v.brand + " " + v.model + ", " + v.plate + ", " + vehicleSpec(v) +
        (q.ok ? ", tarif Amas " + q.categoryLabel + " (" + q.bandLabel + ") : " + q.price + " FCFA TTC pour " + q.durationLabel : ""));
    });
    DB.contracts().forEach(function (c) {
      var d = UI.daysBetween(new Date(), c.endDate);
      lines.push("Contrat " + c.number + " : " + c.coverageName + " Amas Assurances, " + c.months + " mois, " + (c.status === "active" ? "actif, expire le " + new Date(c.endDate).toLocaleDateString("fr-FR") + " (dans " + d + " jours)" : "expiré") + ", prime " + Math.round(c.price) + " FCFA");
    });
    DB.claims().forEach(function (c) { lines.push("Sinistre : " + c.type + " déclaré le " + new Date(c.createdAt).toLocaleDateString("fr-FR") + ", statut " + c.status); });
    lines.push("Paiements : " + DB.payments().length);
    return lines.join("\n");
  }
  function initAssistant(user) {
    var log = document.getElementById("chatLog"), statusEl = document.getElementById("aiStatus");
    var input = document.getElementById("chatInput"), sendBtn = document.querySelector("#chatForm [type=submit]");
    function bubble(who, text) {
      var m = document.createElement("div");
      m.className = "msg " + who;
      m.textContent = text;
      log.appendChild(m); log.scrollTop = log.scrollHeight;
      return m;
    }
    function addActions(m, actions) {
      if (!actions || !actions.length) return;
      var row = document.createElement("div");
      row.className = "msg-actions";
      actions.forEach(function (a) {
        var l = document.createElement("a");
        l.className = "chip"; l.href = a.href; l.textContent = a.label + " →";
        row.appendChild(l);
      });
      m.appendChild(row);
    }
    function setStatus(ai) {
      statusEl.innerHTML = ai && !chat.aiOff ? I("sparkles", 13) + " Propulsé par Claude · répond en français et en anglais" : I("checkCircle", 13) + " Réponses automatiques · disponible 24/7";
    }
    AI.textAI().then(setStatus);

    // historique de la session
    if (!chat.turns.length) bubble("bot", "Bonjour " + firstName(user) + " 👋 Je suis l'assistant Amas Assurances. Je connais vos contrats et vos véhicules : posez-moi vos questions sur vos garanties, un devis, un sinistre ou un renouvellement.");
    chat.turns.forEach(function (t) { bubble(t.role === "user" ? "me" : "bot", t.content); });

    var suggestions = ["Quand expire mon contrat ?", "Combien coûte mon assurance ?", "Comment déclarer un sinistre ?", "Quels modes de paiement ?"];
    document.getElementById("chatSuggest").innerHTML = suggestions.map(function (s) { return '<button type="button" class="chip" data-s="' + esc(s) + '">' + esc(s) + '</button>'; }).join("");
    root.querySelectorAll("[data-s]").forEach(function (b) { b.addEventListener("click", function () { ask(b.getAttribute("data-s")); }); });
    document.getElementById("chatForm").addEventListener("submit", function (e) { e.preventDefault(); ask(input.value); });
    document.getElementById("chatReset").addEventListener("click", function () {
      if (chat.controller) chat.controller.abort();
      chat.gen++; chat.turns = []; chat.busy = false; render();
    });

    function ask(q) {
      q = String(q || "").trim();
      if (!q || chat.busy) return;
      input.value = "";
      bubble("me", q);
      chat.turns.push({ role: "user", content: q });
      chat.busy = true; sendBtn.disabled = true;
      var gen = chat.gen;
      var m = bubble("bot typing", "");
      m.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
      function done(text, actions) {
        if (gen !== chat.gen) return;
        m.className = "msg bot"; m.textContent = text; addActions(m, actions);
        chat.turns.push({ role: "assistant", content: text });
        chat.busy = false; sendBtn.disabled = false; log.scrollTop = log.scrollHeight;
        if (document.activeElement === document.body) input.focus();
      }
      function offline(note) {
        var r = rulesReply(q);
        done((note ? note + "\n\n" : "") + r.text, r.actions);
      }
      if (chat.aiOff) return setTimeout(function () { offline(); }, 350);
      chat.controller = window.AbortController ? new AbortController() : null;
      AI.chat(chat.turns, userContext(user), function (p) {
        if (gen !== chat.gen) return;
        m.className = "msg bot";
        m.textContent = String(p.text || "").replace(/\n\s*ACT(I(O(N(S)?)?)?)?\s*:?[^\n]*$/, "").replace(/\*\*/g, "");
        log.scrollTop = log.scrollHeight;
      }, chat.controller && chat.controller.signal).then(function (text) {
        if (text == null) { chat.aiOff = true; setStatus(null); return offline(); }
        var s = AI.splitActions(text);
        done(s.text || "Je n'ai pas de réponse à cette question.", s.actions);
      }, function (e) {
        if (e && e.code === "cancelled") return;
        if (e && /^(not_granted|sampling_disabled|capability_disabled|capability_removed|not_declared)$/.test(e.code || "")) { chat.aiOff = true; setStatus(null); }
        var note = aiError(e);
        offline(note ? "(" + note + ")" : "");
      });
    }
  }
  // Réponses de secours, sans IA
  function rulesReply(q) {
    var t = q.toLowerCase(), contracts = DB.contracts();
    var active = contracts.filter(function (c) { return c.status === "active"; });
    if (/expir|échéan|echean|fin de (mon )?contrat|quand/.test(t) && active.length) {
      return { text: active.map(function (c) { return "Votre contrat " + c.number + " (" + c.coverageName + ", " + c.months + " mois) expire le " + new Date(c.endDate).toLocaleDateString("fr-FR") + ", dans " + UI.daysBetween(new Date(), c.endDate) + " jours."; }).join("\n") + "\nVous pouvez le renouveler en un clic depuis le contrat.", actions: [{ href: "#contracts", label: "Mes contrats" }] };
    }
    if (/sinistre|accident|déclar|declar|choc|accroch/.test(t)) return { text: "Pour déclarer un sinistre : choisissez le contrat, décrivez l'accident, ajoutez des photos des dégâts sous plusieurs angles et le lieu. Votre dossier est transmis immédiatement à Amas Assurances et vous suivez chaque étape.", actions: [{ href: "#claim-new", label: "Déclarer un sinistre" }] };
    if (/tous risques|tiers|formule|garantie|couverture|choisir/.test(t)) return { text: "Amas Assurances vous couvre en responsabilité civile automobile (l'assurance obligatoire), avec la défense et recours, et l'individuelle personnes transportées pour les voitures particulières. Le prix suit la fiche officielle Amas de votre catégorie de véhicule.", actions: [{ href: "#quote", label: "Voir mon tarif" }] };
    if (/prix|tarif|coût|cout|combien|cher/.test(t)) {
      var ex = PRICING.quote({ category: "vp", power: 8, fuel: "Essence" }, 12);
      return { text: "Le prix suit la fiche officielle Amas Assurances : voiture particulière selon la puissance fiscale et l'énergie, utilitaire selon la charge utile, deux-roues selon la cylindrée. Durée au choix de 1 à 12 mois (6 ou 12 mois pour les deux-roues)." +
        (ex.ok ? " Exemple : voiture de 8 CV essence, 12 mois = " + nfmt(ex.price) + " FCFA TTC." : "") + " Scannez votre carte grise : le montant s'affiche tout de suite.", actions: [{ href: "#quote", label: "Voir mon tarif" }] };
    }
    if (/paiement|payer|orange|wave|mtn|moov|carte|visa/.test(t)) return { text: "Vous pouvez payer par Orange Money, MTN MoMo, Moov Money, Wave, Visa ou Mastercard. L'attestation PDF est générée dès la confirmation du paiement, et chaque paiement a son reçu.", actions: [{ href: "#payments", label: "Mes paiements" }] };
    if (/renouvel/.test(t)) return { text: "Vous êtes prévenu 30, 15, 7 et 1 jour avant l'échéance. Le renouvellement se fait en un clic depuis le contrat, sans perdre de jours de couverture.", actions: [{ href: "#contracts", label: "Mes contrats" }] };
    if (/parrain|filleul|code|cashback/.test(t)) return { text: "Partagez votre code de parrainage : vous gagnez 2 500 FCFA de cashback par filleul inscrit, et une réduction tous les 2 filleuls.", actions: [{ href: "#referral", label: "Parrainage" }] };
    if (/attestation|pdf|document|qr/.test(t)) return { text: "Votre attestation PDF (avec QR code de vérification) se télécharge depuis la page de chaque contrat. Vous pouvez aussi l'envoyer sur WhatsApp.", actions: [{ href: "#contracts", label: "Mes contrats" }] };
    if (/carte grise|scanner|photo|véhicule|vehicule/.test(t)) return { text: "Pour ajouter un véhicule, prenez en photo le recto et le verso de votre carte grise : l'IA lit les deux faces et remplit le formulaire. Vous vérifiez puis enregistrez.", actions: [{ href: "#vehicle-add", label: "Ajouter un véhicule" }] };
    if (/bonjour|salut|hello|bonsoir|^hi\b/.test(t)) return { text: "Bonjour 👋 Je peux vous donner votre tarif Amas, faire un devis, déclarer un sinistre ou expliquer vos garanties.", actions: [] };
    return { text: "Je peux vous aider sur les garanties, les tarifs, le paiement, les sinistres, le renouvellement et le parrainage. Reformulez votre question avec l'un de ces mots, ou contactez le support sur WhatsApp.", actions: [{ href: "#quote", label: "Faire un devis" }] };
  }

  /* ------------------------------------------------------------ Parrainage */
  function viewReferral(user) {
    var base = location.href.split("#")[0].replace(/[^/]*$/, "");
    var link = base + "app.html#signup?ref=" + encodeURIComponent(user.referralCode);
    var friends = DB.referredUsers();
    var n = friends.length, goal = 10;
    var msg = "Assure ton véhicule en 3 minutes avec Amas Assurances 🚗 Inscris-toi avec mon code " + user.referralCode + " : " + link;
    var content =
      '<div class="hello"><div><h2>Parrainage</h2><p class="muted">Invitez vos proches : 2 500 FCFA de cashback pour chaque filleul inscrit.</p></div></div>' +
      '<div class="grid ref-grid">' +
      '<div class="card card-pad-lg"><h3 style="margin-bottom:14px">Votre code de parrainage</h3>' +
        '<div class="ref-code"><span class="code">' + esc(user.referralCode) + '</span><button type="button" class="btn btn-primary btn-sm" id="copyCode">' + I("copy", 15) + ' Copier</button></div>' +
        '<div class="field" style="margin-top:16px"><span class="label">Votre lien personnel</span><input class="input" id="refLink" readonly value="' + esc(link) + '" /></div>' +
        '<div class="row" style="gap:10px;margin-top:14px;flex-wrap:wrap"><button type="button" class="btn btn-soft" id="copyLink">' + I("copy", 16) + ' Copier le lien</button>' +
        '<button type="button" class="btn btn-ghost" id="shareWa">' + I("whatsapp", 16) + ' Partager sur WhatsApp</button>' +
        (navigator.share && UI.policyAllows("web-share") ? '<button type="button" class="btn btn-ghost" id="shareNative">' + I("share", 16) + ' Partager…</button>' : "") + '</div>' +
        '<div class="ref-qr"><div id="refQr"></div><div class="muted" style="font-size:.86rem">Faites scanner ce QR code à un proche : il arrive directement sur l\'inscription avec votre code.</div></div>' +
      '</div>' +
      '<div class="card card-pad-lg"><h3 style="margin-bottom:14px">Vos récompenses</h3>' +
        rewardRow("wallet", "Cashback gagné", fcfa(n * 2500)) +
        rewardRow("users", "Filleuls inscrits", String(n)) +
        rewardRow("gift", "Réductions disponibles", String(Math.floor(n / 2))) +
        '<div class="card card-2" style="margin-top:14px;text-align:center"><div class="muted" style="font-size:.85rem">Prochain palier</div><b>' + goal + ' filleuls → 1 mois offert</b>' +
        '<div class="progress" style="margin-top:10px"><span style="width:' + Math.min(100, n / goal * 100) + '%"></span></div>' +
        '<div class="muted" style="font-size:.8rem;margin-top:6px">' + Math.min(n, goal) + ' / ' + goal + '</div></div>' +
        (n ? '<h4 style="margin:18px 0 6px">Vos filleuls</h4>' + friends.slice(0, 8).map(function (f) {
          var nm = String(f.name || "Filleul").split(" ");
          return '<div class="list-row"><span class="avatar" style="width:32px;height:32px;font-size:.75rem">' + esc(initials(f.name)) + '</span><span style="flex:1">' + esc(nm[0] + (nm[1] ? " " + nm[1][0] + "." : "")) + '</span><span class="muted" style="font-size:.8rem">' + fdate(f.createdAt) + '</span></div>';
        }).join("") : '<p class="muted" style="font-size:.88rem;margin-top:14px">Aucun filleul pour l\'instant : partagez votre lien !</p>') +
      '</div></div>';
    shell({ title: "Parrainage", active: "referral", content: content, onMount: function () {
      document.getElementById("refQr").appendChild(QR.render(link, 132, user.referralCode));
      document.getElementById("copyCode").addEventListener("click", function (e) { UI.copy(user.referralCode, e.currentTarget); });
      document.getElementById("copyLink").addEventListener("click", function (e) { UI.copy(link, e.currentTarget); });
      document.getElementById("refLink").addEventListener("focus", function (e) { e.target.select(); });
      document.getElementById("shareWa").addEventListener("click", function () {
        UI.openExternal("https://wa.me/?text=" + encodeURIComponent(msg), { title: "Partager sur WhatsApp", display: "WhatsApp · invitation pré-remplie",
          reason: "Scannez ce QR code avec votre téléphone : WhatsApp s'ouvre avec votre invitation prête à envoyer.", copyText: msg, copyLabel: "Copier l'invitation" });
      });
      var sn = document.getElementById("shareNative");
      if (sn) sn.addEventListener("click", function () { navigator.share({ title: "Amas Assurances", text: msg }).catch(function () { /* partage annulé */ }); });
    }});
  }
  function rewardRow(icon, label, value) { return '<div class="list-row"><span class="icon-tile" style="width:40px;height:40px">' + I(icon, 20) + '</span><span style="flex:1;font-weight:500">' + label + '</span><b>' + value + '</b></div>'; }

  /* -------------------------------------------------------- Notifications */
  function viewNotifications() {
    var notifs = DB.notifications();
    var content =
      '<div class="hello"><div><h2>Notifications</h2><p class="muted">Paiements, contrats, sinistres, rappels d\'échéance.</p></div></div>' +
      (notifs.length ? '<div class="card">' + notifs.map(function (n) {
        var inner = '<span class="icon-tile" style="width:38px;height:38px">' + I(n.icon || "bell", 18) + '</span>' +
          '<div style="flex:1;min-width:0"><div class="notif-top"><span class="notif-title">' + esc(n.title) + '</span>' +
          '<span class="notif-date">' + fdate(n.createdAt, { day: "2-digit", month: "short" }) + '</span></div>' +
          '<div class="muted" style="font-size:.86rem">' + esc(n.body) + '</div></div>';
        return n.link ? '<a class="notif-item link-row ' + (n.read ? "" : "unread") + '" href="' + esc(n.link) + '">' + inner + I("chevron", 16, "muted") + '</a>'
          : '<div class="notif-item ' + (n.read ? "" : "unread") + '">' + inner + '</div>';
      }).join("") + '</div>' : emptyState("bell", "Aucune notification", "Vos alertes apparaîtront ici.", "#dashboard", "Retour à l'accueil"));
    shell({ title: "Notifications", active: "notifications", content: content, onMount: function () { DB.markAllRead(); } });
  }

  /* --------------------------------------------------------------- Profil */
  function viewProfile(user) {
    var prefs = user.prefs || {};
    var tfa = DB.twoFactorEnabled();
    var content =
      '<div class="hello"><div><h2>Profil</h2><p class="muted">Gérez votre compte, vos préférences et votre sécurité.</p></div></div>' +
      '<div class="grid profile-grid">' +
      '<div class="card card-pad-lg"><div class="row" style="gap:14px;margin-bottom:18px"><span class="avatar" style="width:56px;height:56px;font-size:1.2rem">' + esc(initials(user.name)) + '</span>' +
        '<div style="min-width:0"><div style="font-weight:700;font-size:1.1rem">' + esc(user.name) + '</div><div class="muted ellipsis">' + esc(user.email) + '</div><span class="badge badge-brand" style="margin-top:6px">' + esc(user.role) + '</span></div></div>' +
        '<form id="profForm" class="stack" style="--gap:14px" novalidate>' +
        field("Nom complet", '<input class="input" name="name" autocomplete="name" value="' + esc(user.name) + '" />') +
        field("E-mail", '<input class="input" name="email" type="email" autocomplete="email" value="' + esc(user.email) + '" />') +
        field("Téléphone (Mobile Money / WhatsApp)", '<input class="input" name="phone" type="tel" autocomplete="tel" value="' + esc(user.phone || "") + '" />') +
        '<button type="submit" class="btn btn-primary">' + I("check", 16) + ' Enregistrer</button></form></div>' +
      '<div class="stack" style="--gap:18px">' +
        '<div class="card"><h3 style="margin-bottom:12px;font-size:1.05rem">Préférences</h3>' +
          prefRow("Thème sombre", "Plus confortable la nuit", sw("prefTheme", UI.Theme.get() === "dark")) +
          prefRow("Notifications WhatsApp", "Contrat, paiements, rappels d'échéance", sw("prefWhatsapp", prefs.whatsapp !== false)) +
          prefRow("E-mails sur mes contrats", "Confirmation, rappels d'échéance, suivi de sinistre", sw("prefEmail", prefs.email !== false)) +
          prefRow("Informations et actualités", "Nouveautés et conseils, quelques messages par an", sw("prefNews", prefs.news !== false)) +
          prefRow("Rappels de renouvellement", "30, 15, 7 et 1 jour avant l'échéance", sw("prefAutoRenew", prefs.autoRenew !== false)) +
        '</div>' +
        '<div class="card"><h3 style="margin-bottom:12px;font-size:1.05rem">Sécurité</h3>' +
          '<div class="list-row"><span class="icon-tile" style="width:40px;height:40px">' + I("lock", 20) + '</span><div style="flex:1;min-width:0"><div class="sec-title"><span style="font-weight:600">Double authentification</span>' +
          (tfa ? '<span class="badge badge-success"><span class="dot"></span>Activée</span>' : '<span class="badge">Désactivée</span>') + '</div>' +
          '<div class="muted" style="font-size:.84rem">' + (tfa ? "Activée : un code est demandé à chaque connexion." : "Un code de votre téléphone en plus du mot de passe.") + '</div></div></div>' +
          '<button type="button" class="btn ' + (tfa ? "btn-ghost" : "btn-primary") + ' btn-block" id="tfaBtn" style="margin-top:10px">' + I("lock", 17) + (tfa ? " Désactiver la double authentification" : " Activer la double authentification") + '</button>' +
          (DB.passwordManaged()
            ? '<button type="button" class="btn btn-ghost btn-block" id="pwBtn" style="margin-top:8px">' + I("shield", 17) + ' Changer mon mot de passe</button>'
            : '<p class="muted" style="font-size:.84rem;margin-top:10px">Vous vous connectez avec Google ou Apple : aucun mot de passe à gérer ici.</p>') +
          (DB.mode === "demo" ? '<button type="button" class="btn btn-ghost btn-block" id="resetData" style="margin-top:8px">' + I("refresh", 17) + ' Réinitialiser les données de démo</button>' : "") +
          '<button type="button" class="btn btn-ghost btn-block" data-logout style="margin-top:8px">' + I("logout", 17) + ' Se déconnecter</button>' +
        '</div>' +
      '</div></div>';
    shell({ title: "Profil", active: "profile", content: content, onMount: function () {
      var form = document.getElementById("profForm");
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var btn = form.querySelector("[type=submit]");
        busy(btn, true, spin("Enregistrement…"));
        DB.updateProfile({ name: form.name.value, email: form.email.value, phone: form.phone.value }).then(function (res) {
          busy(btn, false);
          if (res && res.error) return UI.toast(res.error, "error");
          if (res && res.emailPending) UI.toast("Profil mis à jour. Confirmez la nouvelle adresse avec le lien envoyé à " + res.emailPending + ".", "success");
          else UI.toast("Profil mis à jour", "success");
          render();
        }, function (er) { busy(btn, false); fail(er); });
      });
      document.getElementById("prefTheme").addEventListener("change", function () { UI.Theme.toggle(); render(); });
      [["prefWhatsapp", "whatsapp", "Notifications WhatsApp"], ["prefEmail", "email", "E-mails sur mes contrats"], ["prefNews", "news", "Informations et actualités"], ["prefAutoRenew", "autoRenew", "Rappels de renouvellement"]].forEach(function (p) {
        var el = document.getElementById(p[0]);
        el.addEventListener("change", function () {
          var patch = {}; patch[p[1]] = el.checked;
          DB.updatePrefs(patch).then(function () { UI.toast(p[2] + " : " + (el.checked ? "activé" : "désactivé"), "success"); },
            function (er) { el.checked = !el.checked; fail(er); });
        });
      });
      document.getElementById("tfaBtn").addEventListener("click", function () { if (DB.twoFactorEnabled()) twoFactorDisable(); else twoFactorEnroll(user); });
      var pwBtn = document.getElementById("pwBtn");
      if (pwBtn) pwBtn.addEventListener("click", function () { changePasswordModal(user); });
      var rd = document.getElementById("resetData");
      if (rd) rd.addEventListener("click", function () {
        UI.confirm({ title: "Réinitialiser la démo ?", body: "<p>Véhicules, contrats, sinistres et préférences de démonstration seront remis à zéro. Vous serez déconnecté.</p>", okLabel: "Réinitialiser", danger: true })
          .then(function (ok) {
            if (!ok) return;
            DB.reset().then(function () { wiz = null; chat.turns = []; UI.toast("Données de démo réinitialisées", "success"); nav("#login"); });
          });
      });
    }});
  }
  /* ------------------------------------------------------ Aide et demandes */
  var REQ_STATUS = { nouvelle: ["Envoyée", "badge-warning"], encours: ["En cours", "badge-brand"], traitee: ["Traitée", "badge-success"] };
  function requestCard(r) {
    var st = REQ_STATUS[r.status] || REQ_STATUS.nouvelle, c = r.contractId ? DB.contract(r.contractId) : null;
    return '<article class="req-item"><div class="row-between" style="gap:10px;align-items:flex-start"><div style="min-width:0"><h4>' + esc(r.type) + '</h4>' +
      '<div class="muted" style="font-size:.82rem">Envoyée le ' + esc(fdate(r.createdAt)) + (c ? " · contrat " + esc(c.number) : "") + '</div></div>' +
      '<span class="badge ' + st[1] + '"><span class="dot"></span>' + st[0] + '</span></div>' +
      '<p class="req-msg">' + esc(r.message) + '</p>' +
      (r.reply ? '<div class="req-reply"><div class="k">' + I("headset", 15) + ' Réponse de notre équipe</div><p>' + esc(r.reply) + '</p></div>'
        : r.status === "encours" ? '<p class="muted" style="font-size:.84rem;margin-top:8px">' + I("clock", 14) + ' Un conseiller s\'occupe de votre demande.</p>' : "") + '</article>';
  }
  function contactRow(icon, label, value, attrs) {
    return '<button type="button" class="list-row contact-row" ' + attrs + '><span class="icon-tile" style="width:40px;height:40px">' + I(icon, 19) + '</span>' +
      '<span style="flex:1;min-width:0;text-align:left"><span style="display:block;font-weight:600">' + label + '</span><span class="muted ellipsis" style="display:block;font-size:.84rem">' + esc(value) + '</span></span>' + I("chevron", 16) + '</button>';
  }
  function viewHelp(user, query) {
    var list = DB.requests(), contracts = DB.contracts(), ag = DB.agency(), types = DB.requestTypes();
    var pre = String((query && query.contract) || ""), preType = String((query && query.type) || "");
    var open = list.filter(function (r) { return r.status !== "traitee"; }).length;
    var P = window.CI && window.CI.phone;
    var waNum = ag.whatsapp || ag.phone, hello = "Bonjour " + ag.name + ", je suis " + user.name + ". ";
    var waUrl = P && waNum ? P.wa(waNum, hello) : "", telUrl = P && ag.phone ? P.tel(ag.phone) : "";
    var contact =
      (telUrl ? contactRow("phone", "Appeler l'agence", P.format(ag.phone), 'data-ext="' + esc(telUrl) + '" data-ext-title="Appeler l\'agence"') : "") +
      (waUrl ? contactRow("whatsapp", "Écrire sur WhatsApp", P.format(waNum), 'data-ext="' + esc(waUrl) + '" data-ext-title="Écrire sur WhatsApp"') : "") +
      (ag.email ? contactRow("mail", "Envoyer un e-mail", ag.email, 'data-ext="mailto:' + esc(ag.email) + '" data-ext-title="Envoyer un e-mail"') : "");
    var content =
      '<div class="hello"><div><h2>Aide et demandes</h2><p class="muted">Un problème, une question, besoin d\'être rappelé ? Écrivez-nous : un conseiller vous répond.</p></div></div>' +
      '<div class="grid profile-grid">' +
        '<div class="card card-pad-lg"><div class="section-title"><h3>Nouvelle demande</h3></div>' +
          '<form id="reqForm" class="stack" style="--gap:14px" novalidate>' +
          field("Objet de votre demande", '<select class="select" name="type" required><option value="">Choisir…</option>' + types.map(function (t) {
            return '<option value="' + esc(t) + '"' + (t === preType ? " selected" : "") + ">" + esc(t) + "</option>"; }).join("") + "</select>") +
          (contracts.length ? field("Contrat concerné (facultatif)", '<select class="select" name="contractId"><option value="">Aucun contrat en particulier</option>' + contracts.map(function (c) {
            var v = DB.vehicle(c.vehicleId);
            return '<option value="' + esc(c.id) + '"' + (c.id === pre ? " selected" : "") + ">" + esc(c.number + (v ? " · " + v.brand + " " + (v.model || "") + (v.plate ? " · " + v.plate : "") : "")) + "</option>"; }).join("") + "</select>") : "") +
          field("Votre message", '<textarea class="textarea" name="message" maxlength="1500" placeholder="Expliquez votre demande en quelques phrases." required></textarea>') +
          field("Numéro pour vous joindre", '<input class="input" name="phone" type="tel" autocomplete="tel" inputmode="tel" value="' + esc(user.phone || "") + '" placeholder="07 00 00 00 00" />') +
          '<div class="form-error" id="reqErr" role="alert"></div>' +
          '<button type="submit" class="btn btn-primary btn-lg">' + I("send", 17) + ' Envoyer ma demande</button>' +
          '<p class="muted" style="font-size:.82rem">Pour un accident ou un vol, utilisez plutôt <a href="#claim-new">la déclaration de sinistre</a> : vous pourrez joindre des photos.</p>' +
          '</form></div>' +
        '<div class="stack" style="--gap:18px">' +
          (contact ? '<div class="card"><h3 style="margin-bottom:6px;font-size:1.05rem">Nous joindre directement</h3>' + contact +
            (ag.address ? '<p class="muted" style="font-size:.84rem;margin-top:10px">' + I("location", 14) + " " + esc(ag.address) + "</p>" : "") + '</div>' : "") +
          '<div class="card"><h3 style="margin-bottom:6px;font-size:1.05rem">Le plus demandé</h3>' +
            quickAction("refresh", "Renouveler mon assurance", "#contracts") +
            quickAction("download", "Retrouver mon attestation", "#contracts") +
            quickAction("warning", "Déclarer un sinistre", "#claim-new") +
            quickAction("settings", "Modifier mon téléphone ou mon e-mail", "#profile") +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="card card-pad-lg" style="margin-top:18px"><div class="section-title"><h3>Mes demandes</h3>' + (open ? '<span class="badge badge-brand">' + open + " en cours</span>" : "") + '</div>' +
        (list.length ? '<div class="req-list">' + list.map(requestCard).join("") + "</div>"
          : '<div class="empty" style="padding:30px 12px"><span class="icon-tile">' + I("headset", 22) + '</span><p style="font-weight:600;color:var(--text)">Aucune demande pour le moment</p><p style="font-size:.9rem">Vos échanges avec notre équipe apparaîtront ici, avec leurs réponses.</p></div>') +
      '</div>';
    shell({ title: "Aide et demandes", active: "help", content: content, onMount: function () {
      var form = document.getElementById("reqForm"), err = document.getElementById("reqErr");
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var btn = form.querySelector("[type=submit]"), type = form.type.value, msg = form.message.value.trim();
        err.textContent = "";
        if (!type) { err.textContent = "Choisissez l'objet de votre demande."; form.type.focus(); return; }
        if (msg.length < 10) { err.textContent = "Décrivez votre demande en une phrase au moins."; form.message.focus(); return; }
        busy(btn, true, spin("Envoi…"));
        DB.addRequest({ type: type, message: msg, contractId: form.contractId ? form.contractId.value : "", phone: form.phone.value.trim() }).then(function () {
          UI.toast("Demande envoyée. Notre équipe vous répond rapidement.", "success");
          nav("#help");
        }, function (er) { busy(btn, false); err.textContent = errMsg(er); });
      });
      root.querySelectorAll("[data-ext]").forEach(function (b) {
        b.addEventListener("click", function () { UI.openExternal(b.getAttribute("data-ext"), { title: b.getAttribute("data-ext-title") }); });
      });
    }});
  }

  function sw(id, on) { return '<label class="switch"><input type="checkbox" id="' + id + '" ' + (on ? "checked" : "") + '><span class="track"></span></label>'; }
  function prefRow(label, sub, control) { return '<div class="list-row"><div style="flex:1;min-width:0"><div style="font-weight:500">' + label + '</div><div class="muted" style="font-size:.8rem">' + sub + '</div></div>' + control + '</div>'; }

  function codeInput(id) { return '<input class="input otp-input" id="' + id + '" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="000000" aria-label="Code à 6 chiffres" />'; }
  function twoFactorEnroll(user) {
    if (DB.mode === "demo" && window.TOTP && !TOTP.available()) return UI.toast("Votre navigateur ne permet pas la double authentification ici.", "error");
    DB.twoFactorStart().then(function (state) {
      UI.modal({
        title: "Activer la double authentification",
        body:
          '<ol class="steps-list">' +
          '<li>Installez une application d\'authentification : <b>Google Authenticator</b>, <b>Microsoft Authenticator</b> ou Authy.</li>' +
          '<li>Dans l\'application, touchez <b>+</b> puis scannez ce QR code :</li></ol>' +
          '<div class="ext-qr">' + QR.svg(state.uri, { size: 196, margin: 2, ecl: "M", label: "QR code de configuration" }) + '</div>' +
          '<p class="muted" style="font-size:.85rem;text-align:center">Sur ce téléphone ? Choisissez « Saisir une clé » et collez la clé :</p>' +
          '<div class="secret-row"><code class="mono">' + esc(TOTP.pretty(state.secret)) + '</code><button type="button" class="btn btn-ghost btn-sm" id="copySecret">' + I("copy", 14) + ' Copier</button></div>' +
          '<ol class="steps-list" start="3"><li>Saisissez le code à 6 chiffres affiché par l\'application :</li></ol>' + codeInput("tfaCode"),
        foot: '<button type="button" class="btn btn-ghost" data-close style="flex:1">Annuler</button><button type="button" class="btn btn-primary" id="tfaConfirm" style="flex:1">Activer</button>',
        onMount: function (bd, close) {
          var inp = bd.querySelector("#tfaCode"), go = bd.querySelector("#tfaConfirm");
          bd.querySelector("#copySecret").addEventListener("click", function (e) { UI.copy(state.secret, e.currentTarget); });
          function confirm() {
            if (digits(inp.value).length !== 6) { UI.toast("Saisissez les 6 chiffres affichés par l'application.", "error"); return inp.focus(); }
            busy(go, true, spin());
            DB.twoFactorConfirm(state, inp.value).then(function (res) {
              busy(go, false);
              if (res && res.error) { inp.value = ""; inp.focus(); return UI.toast(res.error, "error"); }
              close(); UI.toast("Double authentification activée 🔒", "success"); render();
            }, function (e) { busy(go, false); fail(e); });
          }
          go.addEventListener("click", confirm);
          inp.addEventListener("input", function () { inp.value = inp.value.replace(/[^\d ]/g, ""); });
          inp.addEventListener("keydown", function (e) { if (e.key === "Enter") confirm(); });
        }
      });
    }, fail);
  }
  // Profil › Sécurité : le mot de passe actuel est exigé avant tout changement
  function changePasswordModal(user) {
    UI.modal({
      title: "Changer mon mot de passe",
      body: '<form id="pwForm" class="stack" style="--gap:14px" novalidate>' +
        '<input type="text" name="username" autocomplete="username" value="' + esc(user.email || "") + '" hidden />' +
        field("Mot de passe actuel", pwField("current", "", "••••••••", "current-password")) +
        field("Nouveau mot de passe (8 caractères minimum)", pwField("next", "", "••••••••", "new-password")) +
        field("Confirmez le nouveau mot de passe", pwField("again", "", "••••••••", "new-password")) +
        (DB.mode === "demo" ? "" : '<p class="muted" style="font-size:.84rem">Vos autres appareils devront se reconnecter avec le nouveau mot de passe.</p>') +
        '</form>',
      foot: '<button type="button" class="btn btn-ghost" data-close style="flex:1">Annuler</button><button type="submit" form="pwForm" class="btn btn-primary" style="flex:1">Enregistrer</button>',
      onMount: function (bd, close) {
        var form = bd.querySelector("#pwForm"), go = bd.querySelector("[type=submit]");
        bindPwToggles(bd);
        form.current.focus();
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          if (form.next.value !== form.again.value) { UI.toast("Les deux saisies du nouveau mot de passe ne sont pas identiques.", "error"); return form.again.focus(); }
          busy(go, true, spin());
          DB.changePassword(form.current.value, form.next.value).then(function (res) {
            busy(go, false);
            if (res && res.error) { UI.toast(res.error, "error"); return (res.field === "current" ? form.current : form.next).focus(); }
            close(); UI.toast("Mot de passe modifié", "success");
          }, function (err) { busy(go, false); fail(err); });
        });
      }
    });
  }
  function twoFactorDisable() {
    UI.modal({
      title: "Désactiver la double authentification",
      body: '<p>Pour confirmer, saisissez le code à 6 chiffres affiché par votre application d\'authentification.</p><div style="margin-top:12px">' + codeInput("tfaOff") + '</div>',
      foot: '<button type="button" class="btn btn-ghost" data-close style="flex:1">Annuler</button><button type="button" class="btn btn-danger" id="tfaOffBtn" style="flex:1">Désactiver</button>',
      onMount: function (bd, close) {
        var inp = bd.querySelector("#tfaOff"), go = bd.querySelector("#tfaOffBtn");
        inp.focus();
        function run() {
          if (digits(inp.value).length !== 6) { UI.toast("Saisissez les 6 chiffres du code.", "error"); return inp.focus(); }
          busy(go, true, spin());
          DB.twoFactorDisable(inp.value).then(function (res) {
            busy(go, false);
            if (res && res.error) { inp.value = ""; inp.focus(); return UI.toast(res.error, "error"); }
            close(); UI.toast("Double authentification désactivée", "info"); render();
          }, function (e) { busy(go, false); fail(e); });
        }
        go.addEventListener("click", run);
        inp.addEventListener("keydown", function (e) { if (e.key === "Enter") run(); });
      }
    });
  }

  /* ---------------------------------------------------------- État vide */
  function emptyState(icon, title, desc, href, cta) {
    return '<div class="card"><div class="empty"><span class="icon-tile lg">' + I(icon, 26) + '</span><h3>' + title + '</h3>' +
      (desc ? '<p class="muted" style="margin-top:6px;max-width:38ch;margin-inline:auto">' + desc + '</p>' : "") +
      (href ? '<a href="' + href + '" class="btn btn-primary" style="margin-top:16px">' + cta + '</a>' : "") + '</div></div>';
  }

  // Démarrage : chargement des données puis affichage
  root.innerHTML = '<div class="boot">' + spin() + '<span>Chargement…</span></div>';
  DB.bootstrap().then(render, function (e) { console.error(e); render(); });
})();
