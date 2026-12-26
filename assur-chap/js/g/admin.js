/* ==========================================================================
   Amas Assurances — Gestion : administration
   Équipe (comptes et droits), journal d'activité, paramètres de l'agence,
   import d'un portefeuille de clients, et « Mon compte » (mot de passe,
   double authentification, session).
   ========================================================================== */
(function (global) {
  "use strict";
  var G = global.G, UI = global.UI, CI = global.CI, GDB = global.GDB, GSel = global.GSel, GConf = global.GConf, P = global.PRICING;
  var esc = G.esc, icon = G.icon;
  function check(name, on, title, text, disabled) {
    return '<label class="row" style="gap:10px;cursor:pointer;align-items:flex-start"><input type="checkbox" name="' + name + '"' + (on ? " checked" : "") + (disabled ? " disabled" : "") + ' style="width:20px;height:20px;margin-top:2px;accent-color:var(--brand)" /><span><span class="g-strong">' + esc(title) + "</span>" + (text ? '<br><span class="g-small g-soft">' + esc(text) + "</span>" : "") + "</span></label>";
  }
  function randomPassword() {
    var abc = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ", num = "23456789", buf = new Uint32Array(14), out = "";
    global.crypto.getRandomValues(buf);
    for (var i = 0; i < 14; i++) out += i % 4 === 3 ? num[buf[i] % num.length] : abc[buf[i] % abc.length];
    return out;
  }

  /* ----------------------------------------------------------------- Équipe */
  // Dernière connexion : la date tenue par le service de connexion quand elle existe, sinon (ou si elle est plus récente) celle du journal
  function lastLogin(id) {
    var u = GSel.staff(id), best = u && u.lastSignInAt ? u.lastSignInAt : null, a = GDB.data.audit;
    for (var i = a.length - 1; i >= 0; i--) if (a[i].action === "connexion" && a[i].actor === id) { if (!best || +new Date(a[i].at) > +new Date(best)) best = a[i].at; break; }
    return best;
  }
  function renderTeam(host) {
    var me = GDB.me, team = GSel.team().slice().sort(function (a, b) { return (a.role === b.role ? 0 : a.role === "admin" ? -1 : 1) || a.name.localeCompare(b.name); });
    var active = team.filter(function (u) { return u.active !== false; }).length, with2fa = team.filter(function (u) { return u.twoFactor && u.twoFactor.enabled; }).length;
    var prod = GSel.productionByAgent(GSel.monthRange(new Date())), max = prod.reduce(function (m, p) { return Math.max(m, p.ttc); }, 0) || 1, caps = GDB.caps();
    host.innerHTML = G.head({ title: "Équipe", sub: "<b>" + active + "</b> compte" + (active > 1 ? "s" : "") + " actif" + (active > 1 ? "s" : "") + " · double authentification activée sur <b>" + with2fa + "</b> compte" + (with2fa > 1 ? "s" : ""),
        actions: '<button type="button" class="btn btn-primary" data-act="add">' + icon("userPlus", 18) + (caps.createStaff ? "Ajouter un collaborateur" : "Donner un accès") + "</button>" }) +
      '<div class="g-card"><div class="g-table-wrap"><table class="g-table is-cards"><thead><tr><th>Collaborateur</th><th>Rôle</th><th>Téléphone</th><th>Sécurité</th><th>Dernière connexion</th><th class="g-right">État</th><th></th></tr></thead><tbody>' +
      team.map(function (u) {
        var ll = lastLogin(u.id), on = u.active !== false, tf = u.twoFactor && u.twoFactor.enabled;
        return "<tr><td class=\"c-main\"><div class=\"g-who\">" + G.avatar(u.name) + '<div class="t"><span class="n">' + esc(u.name) + (u.id === me.id ? ' <span class="muted" style="font-weight:500">(vous)</span>' : "") + '</span><span class="d">' + esc(u.email) + "</span></div></div></td>" +
          '<td data-l="Rôle">' + G.pill(GConf.ROLES[u.role] || u.role, u.role === "admin" ? "brand" : "") + "</td>" +
          '<td data-l="Téléphone" class="g-small g-nowrap">' + (u.phone ? esc(CI.phone.format(u.phone)) : '<span class="muted">—</span>') + "</td>" +
          '<td data-l="Sécurité">' + G.pill(tf ? "Double authentification" : "Mot de passe seul", tf ? "success" : "warning") + (u.mustChange ? '<div class="g-tiny muted" style="margin-top:4px">Mot de passe provisoire</div>' : "") + "</td>" +
          '<td data-l="Dernière connexion" class="g-small g-nowrap">' + (ll ? esc(CI.fstamp(ll)) : '<span class="muted">Jamais</span>') + "</td>" +
          '<td data-l="État" class="c-end">' + G.pill(on ? "Actif" : "Suspendu", on ? "success" : "danger") + "</td>" +
          '<td class="c-end"><div class="g-acts"><button type="button" class="btn btn-ghost btn-sm" data-act="edit" data-id="' + esc(u.id) + '">' + icon("edit", 15) + "Modifier</button>" +
          (caps.demo && u.id !== me.id ? '<button type="button" class="g-iconbtn" data-act="reset" data-id="' + esc(u.id) + '" title="Donner un nouveau mot de passe provisoire" aria-label="Donner un nouveau mot de passe provisoire à ' + esc(u.name) + '">' + icon("key", 16) + "</button>" : "") + "</div></td></tr>";
      }).join("") + "</tbody></table></div></div>" +
      '<div class="g-grid c2" style="margin-top:16px;align-items:start"><div class="g-card"><div class="g-card-h"><h3>Ventes du mois par collaborateur</h3></div><div class="g-card-b">' +
        (prod.length ? '<div class="g-stack" style="gap:14px">' + prod.map(function (p) {
          return '<div><div class="row-between g-small"><span class="g-strong">' + esc(p.name) + '</span><span><b class="g-num">' + esc(CI.num(p.ttc)) + "</b> FCFA · " + G.plural(p.count, "contrat") + '</span></div><div class="g-meter" style="margin-top:6px"><i style="width:' + Math.max(3, Math.round(p.ttc / max * 100)) + '%"></i></div></div>';
        }).join("") + "</div>" : G.empty("chart", "Aucune vente ce mois", "")) + "</div></div>" +
      '<div class="g-card"><div class="g-card-h"><h3>Qui peut faire quoi&nbsp;?</h3></div><div class="g-card-b"><p class="g-small"><b>Agent</b> : clients, ventes, renouvellements, relances, e-mails à un client, demandes, sinistres, sa propre caisse, tarifs.</p>' +
        '<p class="g-small" style="margin-top:10px"><b>Gérant</b> : tout ce que fait un agent, et en plus :</p><ul class="g-ul">' + Object.keys(GConf.ADMIN_ONLY).map(function (k) { return "<li>" + esc(GConf.ADMIN_ONLY[k]) + "</li>"; }).join("") + "</ul>" +
        '<p class="g-tiny muted" style="margin-top:10px">Chaque action sensible est inscrite au journal d\'activité avec le nom de son auteur.</p></div></div></div>';
  }
  function staffSheet(id) {
    var u = id ? GSel.staff(id) : null, caps = GDB.caps(), me = GDB.me;
    if (!u && !caps.createStaff) {
      return G.formModal({ title: "Donner un accès", ok: "Donner l'accès", icon: "check",
        body: '<p class="g-small g-soft">Le collaborateur crée d\'abord son compte avec son adresse e-mail. Indiquez ensuite cette adresse ici pour lui ouvrir l\'espace de gestion.</p>' +
          G.field({ name: "email", label: "Adresse e-mail du compte", type: "email", mode: "email" }) + G.field({ name: "role", label: "Rôle", type: "select", options: [["agent", "Agent"], ["admin", "Gérant"]], value: "agent" }),
        submit: function (d) { return GDB.grantStaff(d.email, d.role, true); },
        done: function () { UI.toast("Accès donné.", "success"); G.refresh(); } });
    }
    var pw = u ? "" : randomPassword();
    G.formModal({
      title: u ? "Modifier " + u.name : "Ajouter un collaborateur", ok: u ? "Enregistrer" : "Créer le compte", icon: "check",
      body: '<div class="g-form">' + G.field({ name: "name", label: "Nom et prénoms", value: u ? u.name : "", max: 80, full: true }) +
          (u ? '<div class="g-field full"><label>Adresse e-mail</label><div class="g-small g-soft" style="padding:10px 0">' + esc(u.email) + "</div></div>" : G.field({ name: "email", label: "Adresse e-mail (identifiant)", type: "email", mode: "email", full: true })) +
          G.field({ name: "phone", label: "Téléphone", opt: true, value: u ? CI.phone.format(u.phone) : "", mode: "tel" }) +
          G.field({ name: "role", label: "Rôle", type: "select", options: [["agent", "Agent"], ["admin", "Gérant"]], value: u ? u.role : "agent" }) +
          (u ? "" : G.field({ name: "password", label: "Mot de passe provisoire", value: pw, full: true, hint: "Communiquez-le au collaborateur : il devra le changer à sa première connexion." })) + "</div>" +
        (u ? check("active", u.active !== false, "Compte actif", "Décochez pour suspendre l'accès sans supprimer l'historique.", u.id === me.id) : ""),
      submit: function (d) {
        return GDB.saveStaff(u ? { id: u.id, name: d.name, phone: d.phone, role: d.role, active: u.id === me.id ? true : !!d.active } : { name: d.name, email: d.email, phone: d.phone, role: d.role, password: d.password });
      },
      done: function () { UI.toast(u ? "Compte mis à jour." : "Compte créé : transmettez le mot de passe provisoire.", "success"); G.refresh(); }
    });
  }
  var teamActions = {
    add: function () { staffSheet(null); },
    edit: function (el) { staffSheet(el.getAttribute("data-id")); },
    reset: function (el) {
      var u = GSel.staff(el.getAttribute("data-id")); if (!u) return;
      G.formModal({ title: "Nouveau mot de passe pour " + u.name, ok: "Enregistrer", icon: "key",
        body: G.field({ name: "password", label: "Mot de passe provisoire", value: randomPassword(), hint: "Communiquez-le au collaborateur : il devra le changer à sa prochaine connexion." }),
        submit: function (d) { return GDB.resetStaffPassword(u.id, d.password); },
        done: function () { UI.toast("Mot de passe provisoire enregistré.", "success"); G.refresh(); } });
    }
  };

  /* ------------------------------------------------------ Journal d'activité */
  var jv = { group: "", by: "", q: "", days: "30", limit: 80 };
  function journalRows() {
    var since = jv.days ? CI.startOfDay(CI.addDays(new Date(), -(+jv.days - 1))) : null, q = CI.fold(jv.q).trim();
    return GDB.data.audit.filter(function (a) {
      if (since && new Date(a.at) < since) return false;
      if (jv.group && GConf.auditGroup(a.action) !== jv.group) return false;
      if (jv.by && (a.actor || "auto") !== jv.by) return false;
      return !q || CI.fold((GConf.AUDIT[a.action] || a.action) + " " + GConf.auditText(a) + " " + (a.actorName || "")).indexOf(q) >= 0;
    }).sort(function (a, b) { return new Date(b.at) - new Date(a.at); });
  }
  function journalTable() {
    var list = journalRows();
    return '<div class="g-card"><div class="g-table-wrap"><table class="g-table is-cards"><thead><tr><th>Date</th><th>Qui</th><th>Action</th><th>Détail</th></tr></thead><tbody>' +
      (list.slice(0, jv.limit).map(function (a) {
        return '<tr><td data-l="Date" class="g-small g-nowrap"><span class="g-num">' + esc(CI.fstamp(a.at)) + '</span></td><td data-l="Qui" class="g-small">' + esc(a.actorName || (a.actor ? GSel.staffName(a.actor) : "Automatique")) + "</td>" +
          '<td class="c-main"><span class="g-strong" style="font-weight:600">' + esc(GConf.AUDIT[a.action] || a.action) + '</span></td><td data-l="Détail" class="c-wide c-text g-small g-soft" style="overflow-wrap:anywhere">' + esc(GConf.auditText(a)) + "</td></tr>";
      }).join("") || '<tr><td colspan="4">' + G.empty("history", "Aucune action sur cette période", "Modifiez les filtres pour élargir la recherche.") + "</td></tr>") + "</tbody></table></div>" +
      (list.length > jv.limit ? '<div class="g-more"><button type="button" class="btn btn-ghost btn-sm" data-act="more">Afficher plus (' + (list.length - jv.limit) + " restantes)</button></div>" : "") + "</div>" +
      '<p class="g-tiny muted" style="margin-top:10px">' + G.plural(list.length, "action") + ". Le journal ne peut être ni modifié ni effacé depuis l'application.</p>";
  }
  function renderJournal(host) {
    var staff = [["", "Toute l'équipe"]].concat(GSel.team().map(function (u) { return [u.id, u.name]; })).concat([["auto", "Automatique"]]);
    host.innerHTML = G.head({ title: "Journal d'activité", sub: "Qui a fait quoi, et quand : connexions, ventes, annulations, exports, changements de paramètres.",
        actions: '<button type="button" class="btn btn-ghost" data-act="export">' + icon("download", 18) + "Exporter</button>" }) +
      '<div class="g-toolbar"><div class="g-filter">' + icon("search", 18) + '<input type="search" id="jr-q" placeholder="Client, contrat, action…" value="' + esc(jv.q) + '" aria-label="Chercher dans le journal" autocomplete="off" /></div>' +
        G.select("jr-group", GConf.AUDIT_GROUPS, jv.group, "Type d'action") + G.select("jr-by", staff, jv.by, "Auteur") +
        G.select("jr-days", [["1", "Aujourd'hui"], ["7", "7 jours"], ["30", "30 jours"], ["90", "90 jours"], ["", "Tout l'historique"]], jv.days, "Période") + '</div><div id="jr-body">' + journalTable() + "</div>";
    var body = host.querySelector("#jr-body"), q = host.querySelector("#jr-q");
    function redraw() { jv.limit = 80; body.innerHTML = journalTable(); }
    q.addEventListener("input", function () { jv.q = q.value; clearTimeout(renderJournal.t); renderJournal.t = setTimeout(redraw, 220); });
    [["jr-group", "group"], ["jr-by", "by"], ["jr-days", "days"]].forEach(function (p) { var el = host.querySelector("#" + p[0]); el.addEventListener("change", function () { jv[p[1]] = el.value; redraw(); }); });
  }
  var journalActions = {
    more: function () { jv.limit += 80; var b = document.getElementById("jr-body"); if (b) b.innerHTML = journalTable(); },
    "export": function () {
      G.exportCsv("journal", ["Date", "Heure", "Qui", "Action", "Détail"], journalRows().map(function (a) { return [CI.fdateShort(a.at), CI.ftime(a.at), a.actorName || "Automatique", GConf.AUDIT[a.action] || a.action, GConf.auditText(a)]; }), { objet: "journal" });
    }
  };

  /* -------------------------------------------------------------- Paramètres */
  var PTABS = [["agence", "Agence"], ["vente", "Vente et relances"], ["securite", "Sécurité"], ["donnees", "Données"], ["apropos", "À propos"]];
  function saveBar(label) { return G.formError() + '<div><button type="submit" class="btn btn-primary">' + icon("check", 18) + (label || "Enregistrer") + "</button></div>"; }
  function tabAgency(s) {
    var a = s.agency, F = G.field;
    return '<form class="g-stack" id="pf" data-form="agency" novalidate><div class="g-card"><div class="g-card-h"><h3>Coordonnées de l\'agence</h3></div><div class="g-card-b"><p class="g-small g-soft" style="margin-bottom:14px">Elles figurent sur les attestations, les reçus, les e-mails et les messages de relance.</p><div class="g-form">' +
        F({ name: "name", label: "Nom affiché", value: a.name, max: 120 }) + F({ name: "tagline", label: "Activité", value: a.tagline, max: 120, opt: true }) +
        F({ name: "phone", label: "Téléphone", value: CI.phone.format(a.phone), mode: "tel", opt: true }) + F({ name: "whatsapp", label: "WhatsApp", value: CI.phone.format(a.whatsapp), mode: "tel", opt: true }) +
        F({ name: "email", label: "E-mail", type: "email", value: a.email, mode: "email", opt: true }) + F({ name: "address", label: "Adresse", value: a.address, max: 200, opt: true }) +
        F({ name: "rccm", label: "RCCM", value: a.rccm, max: 120, opt: true }) + F({ name: "ncc", label: "N° de compte contribuable", value: a.ncc, max: 120, opt: true }) +
        F({ name: "agrement", label: "N° d'agrément", value: a.agrement, max: 120, opt: true, full: true }) + "</div></div></div>" +
      '<div class="g-card"><div class="g-card-h"><h3>Compagnie partenaire</h3>' + G.pill("Réglage interne", "") + '</div><div class="g-card-b"><p class="g-small g-soft" style="margin-bottom:14px">La compagnie d\'assurance auprès de laquelle les contrats sont souscrits. Son nom sert aux bordereaux de reversement. Vos clients voient « ' + esc(a.name || "Amas Assurances") + " » partout ailleurs.</p>" +
        '<div class="g-form">' + F({ name: "company", label: "Nom de la compagnie", value: s.company.name, max: 120, opt: true, full: true, ph: "Ex. : nom de l'assureur partenaire" }) + "</div>" +
        '<div style="margin-top:12px">' + check("showOnDocs", s.company.showOnDocs, "Afficher la compagnie sur les attestations remises aux clients", "Décoché par défaut : seul le nom de l'agence apparaît sur les documents.") + "</div></div></div>" + saveBar() + "</form>";
  }
  function tabSale(s) {
    var F = G.field;
    return '<form class="g-stack" id="pf" data-form="sale" novalidate><div class="g-card"><div class="g-card-h"><h3>Commission et reversements</h3></div><div class="g-card-b"><div class="g-form">' +
        F({ name: "commission", label: "Commission (% de la prime nette)", type: "number", value: Math.round(s.commissionRate * 1000) / 10, mode: "decimal", attrs: ' min="0" max="50" step="0.5"', hint: "Sert au calcul du montant à reverser à la compagnie." }) +
        F({ name: "remitDays", label: "Délai de reversement (jours)", type: "number", value: s.remitDays, mode: "numeric", attrs: ' min="1" max="120"', hint: "Au-delà, le tableau de bord signale les primes en attente." }) + "</div></div></div>" +
      '<div class="g-card"><div class="g-card-h"><h3>Relances de l\'équipe</h3></div><div class="g-card-b"><div class="g-form">' +
        F({ name: "reminderDays", label: "Jours de relance avant l'échéance", value: s.reminderDays.join(", "), mode: "numeric", hint: "Un contrat apparaît dans « À relancer » à chacun de ces seuils. Ex. : 30, 15, 7, 3, 1" }) +
        F({ name: "agentScope", label: "Portefeuille des agents", type: "select", value: s.agentScope, options: [["all", "Chaque agent voit tous les clients de l'agence"], ["own", "Chaque agent ne voit que ses propres clients"]] }) + "</div></div></div>" + saveBar() + "</form>" +
      '<div class="g-card" style="margin-top:16px"><div class="g-card-h"><h3>Messages de relance (WhatsApp et SMS)</h3></div><div class="g-card-b flush"><div class="g-list">' + Object.keys(GConf.TEMPLATE_LABELS).map(function (k) {
        return '<div class="g-row"><span class="t"><span class="n">' + esc(GConf.TEMPLATE_LABELS[k]) + (s.templates[k] && s.templates[k] !== GConf.TEMPLATES[k] ? ' <span class="g-pill is-month" style="margin-left:6px">Personnalisé</span>' : "") + '</span><span class="d">' + esc(String(s.templates[k] || GConf.TEMPLATES[k]).replace(/\s+/g, " ")) + "</span></span>" +
          '<button type="button" class="btn btn-soft btn-sm" data-act="tpl" data-id="' + k + '">' + icon("edit", 15) + "Modifier</button></div>";
      }).join("") + '</div></div></div><p class="g-tiny muted" style="margin-top:10px">Les modèles des e-mails se règlent dans <a href="' + G.href("emails", [], { t: "modeles" }) + '">E-mails › Modèles</a>.</p>';
  }
  function tabSecurity(s) {
    var team = GSel.team().filter(function (u) { return u.active !== false; }), no2fa = team.filter(function (u) { return !(u.twoFactor && u.twoFactor.enabled); });
    return '<form class="g-stack" id="pf" data-form="security" novalidate><div class="g-card"><div class="g-card-h"><h3>Verrouillage automatique</h3></div><div class="g-card-b"><div class="g-form">' +
        G.field({ name: "lockMinutes", label: "Verrouiller l'application après", type: "select", value: s.lockMinutes, options: [[2, "2 minutes sans activité"], [5, "5 minutes sans activité"], [10, "10 minutes sans activité"], [15, "15 minutes sans activité"], [30, "30 minutes sans activité"], [60, "1 heure sans activité"]].concat([2, 5, 10, 15, 30, 60].indexOf(+s.lockMinutes) < 0 ? [[s.lockMinutes, s.lockMinutes + " minutes sans activité"]] : []),
          hint: "Le mot de passe est redemandé pour reprendre. Utile sur un ordinateur partagé au guichet." }) + "</div></div></div>" + saveBar() + "</form>" +
      '<div class="g-card" style="margin-top:16px"><div class="g-card-h"><h3>Protections en place</h3></div><div class="g-card-b"><ul class="g-ul">' +
        "<li>Compte bloqué temporairement après 5 mots de passe erronés (1, 5, 15 puis 60 minutes).</li><li>Session fermée automatiquement au bout de 12 heures.</li><li>Mot de passe de 10 caractères au moins, avec lettres et chiffres.</li>" +
        "<li>Double authentification par application (code à 6 chiffres) pour chaque compte.</li><li>Droits séparés : seul le gérant annule un contrat, exporte des données ou modifie les paramètres.</li><li>Journal d'activité de toutes les actions sensibles.</li></ul>" +
        (no2fa.length ? '<div style="margin-top:14px">' + G.alert("warn", "<b>" + G.plural(no2fa.length, "compte") + "</b> sans double authentification : " + esc(no2fa.map(function (u) { return u.name; }).join(", ")) + '. Chacun l\'active depuis « Mon compte ».', "warning") + "</div>"
          : '<div style="margin-top:14px">' + G.alert("ok", "Tous les comptes actifs utilisent la double authentification.", "shieldCheck") + "</div>") + "</div></div>";
  }
  function tabData() {
    var n = GSel.clients(GDB.me).length;
    return '<div class="g-card"><div class="g-card-h"><h3>Importer un portefeuille de clients</h3></div><div class="g-card-b"><p class="g-small g-soft">Reprenez vos clients depuis un fichier Excel enregistré au format CSV : une ligne par véhicule, avec le client, son téléphone et, si vous la connaissez, la date d\'échéance du contrat en cours. Les échéances reprises alimentent aussitôt les relances.</p>' +
        '<div class="row" style="gap:10px;flex-wrap:wrap;margin-top:14px"><label class="btn btn-primary" style="cursor:pointer">' + icon("upload", 18) + 'Choisir un fichier CSV<input type="file" id="imp-file" accept=".csv,text/csv,text/plain" hidden /></label>' +
        '<button type="button" class="btn btn-ghost" data-act="imp-model">' + icon("download", 18) + 'Télécharger le modèle</button></div><div id="imp-out" style="margin-top:14px" aria-live="polite"></div></div></div>' +
      '<div class="g-card" style="margin-top:16px"><div class="g-card-h"><h3>Exporter</h3></div><div class="g-card-b"><p class="g-small g-soft">Liste complète des clients (' + n + ") avec leurs coordonnées et l'état de leur assurance. Chaque export est inscrit au journal.</p>" +
        '<button type="button" class="btn btn-ghost" data-act="exp-clients" style="margin-top:12px">' + icon("download", 18) + "Exporter les clients (CSV)</button></div></div>" +
      (GDB.caps().reset ? '<div class="g-card" style="margin-top:16px"><div class="g-card-h"><h3>Données de démonstration</h3></div><div class="g-card-b"><p class="g-small g-soft">Vous utilisez l\'application avec des données fictives enregistrées dans ce navigateur. Vous pouvez les remettre à zéro à tout moment.</p>' +
        '<button type="button" class="btn btn-ghost" data-act="reset-demo" style="margin-top:12px">' + icon("refresh", 18) + "Réinitialiser la démonstration</button></div></div>" : "");
  }
  function tabAbout(s) {
    return '<div class="g-card"><div class="g-card-b">' + G.dl([["Application", "Amas Assurances — Espace de gestion"], ["Fonctionnement", GDB.mode === "demo" ? "Démonstration (données fictives, dans ce navigateur)" : "Production (base de données sécurisée)"],
        ["Grille tarifaire", P.VERSION || "—"], ["Assureur affiché", s.agency.name], ["Compagnie partenaire", s.company.name || ""], ["Commission", (Math.round(s.commissionRate * 1000) / 10 + " %").replace(".", ",")]], "c3") + "</div></div>" +
      '<div class="g-card" style="margin-top:16px"><div class="g-card-h"><h3>Données personnelles</h3></div><div class="g-card-b"><p class="g-small g-soft">Les coordonnées de vos clients sont des données personnelles protégées par la loi ivoirienne n° 2013-450 : n\'exportez que le nécessaire, ne partagez pas vos identifiants et respectez les clients qui demandent à ne plus être contactés (cases « Ne plus relancer » et « Ne pas lui envoyer d\'e-mails » de leur fiche).</p></div></div>' +
      '<div class="g-card" style="margin-top:16px"><div class="g-card-h"><h3>Photographies</h3></div><div class="g-card-b"><p class="g-small g-soft">' + esc(G.PHOTO_CREDIT || "") + "</p></div></div>";
  }
  function renderSettings(host, args, query) {
    var s = GSel.settings(), tab = PTABS.some(function (t) { return t[0] === (query && query.t); }) ? query.t : "agence";
    host.innerHTML = G.head({ title: "Paramètres", sub: "Réglages de l'agence. Réservés au gérant, chaque modification est inscrite au journal." }) +
      '<div class="g-tabs" role="tablist">' + PTABS.map(function (t) { return '<a class="g-tab' + (t[0] === tab ? " is-active" : "") + '" role="tab" aria-selected="' + (t[0] === tab) + '" href="' + G.href("parametres", [], { t: t[0] }) + '">' + esc(t[1]) + "</a>"; }).join("") + "</div>" +
      (tab === "vente" ? tabSale(s) : tab === "securite" ? tabSecurity(s) : tab === "donnees" ? tabData() : tab === "apropos" ? tabAbout(s) : tabAgency(s));
    var form = host.querySelector("#pf");
    if (form) form.addEventListener("submit", function (e) {
      e.preventDefault();
      var d = G.readForm(form), kind = form.getAttribute("data-form"), patch;
      if (kind === "agency") patch = { agency: { name: d.name, tagline: d.tagline, phone: d.phone, whatsapp: d.whatsapp, email: d.email, address: d.address, rccm: d.rccm, ncc: d.ncc, agrement: d.agrement }, company: { name: d.company, showOnDocs: !!d.showOnDocs } };
      else if (kind === "sale") patch = { commissionRate: parseFloat(String(d.commission).replace(",", ".")) / 100, remitDays: +d.remitDays, reminderDays: String(d.reminderDays || "").split(/[^0-9]+/).filter(Boolean).map(Number), agentScope: d.agentScope };
      else patch = { lockMinutes: +d.lockMinutes };
      G.busy(form.querySelector("button[type=submit]"), form, function () {
        return GDB.saveSettings(patch).then(function () { UI.toast("Paramètres enregistrés.", "success"); G.refresh(); });
      });
    });
    var file = host.querySelector("#imp-file");
    if (file) file.addEventListener("change", function () { if (file.files && file.files[0]) readImport(file.files[0]); file.value = ""; });
  }

  /* ----------------------------------------------------- Import de clients */
  var COLS = { company: ["raison sociale", "entreprise", "societe"], lastName: ["nom", "nom du client", "client"], firstName: ["prenom", "prenoms"], phone: ["telephone", "tel", "mobile", "numero", "contact"], whatsapp: ["whatsapp"],
    email: ["email", "e-mail", "mail", "adresse e-mail"], commune: ["commune", "ville", "quartier"], plate: ["immatriculation", "immat", "plaque", "matricule"], brand: ["marque"], model: ["modele"], category: ["categorie", "usage"],
    power: ["puissance", "cv", "puissance fiscale", "puissance (cv)"], fuel: ["energie", "carburant"], payloadKg: ["charge utile", "charge utile (kg)"], engineCc: ["cylindree", "cylindree (cm3)"], year: ["annee"],
    endDate: ["echeance", "date d'echeance", "date echeance", "fin", "expiration"], months: ["duree", "duree (mois)", "mois"], premium: ["prime", "prime ttc", "montant"] };
  var MODEL = ["Nom", "Prénoms", "Raison sociale", "Téléphone", "E-mail", "Commune", "Immatriculation", "Marque", "Modèle", "Catégorie", "Puissance (CV)", "Énergie", "Charge utile (kg)", "Cylindrée (cm3)", "Échéance", "Durée (mois)", "Prime TTC"];
  var pending = null;
  function catOf(v) {
    var s = CI.fold(v).trim();
    if (!s || /^(vp|voiture|particulier|tourisme|promenade)/.test(s)) return "vp";
    if (/tpc|propre compte|utilitaire|camionnette|pick/.test(s)) return "tpc";
    if (/tpm|marchandise|camion/.test(s)) return "tpm";
    if (/moto|cyclo|scooter|2 ?roues|deux/.test(s)) return "cyclo";
    return s;
  }
  function parseImport(text) {
    var rows = CI.parseCsv(text), out = { rows: [], errors: [], total: 0 };
    if (rows.length < 2) { out.fatal = "Le fichier ne contient aucune ligne de données."; return out; }
    if (rows.length > 2001) { out.fatal = "Fichier trop long : 2 000 lignes au maximum par import."; return out; }
    var head = rows[0].map(function (h) { return CI.fold(h).trim(); }), idx = {};
    Object.keys(COLS).forEach(function (k) { for (var i = 0; i < head.length; i++) if (COLS[k].indexOf(head[i]) >= 0) { idx[k] = i; break; } });
    if (idx.phone == null || (idx.lastName == null && idx.company == null)) { out.fatal = "Colonnes introuvables : le fichier doit au moins contenir « Nom » (ou « Raison sociale ») et « Téléphone ». Partez du modèle."; return out; }
    function cell(r, k) { return idx[k] == null ? "" : String(r[idx[k]] == null ? "" : r[idx[k]]).trim(); }
    rows.slice(1).forEach(function (r, i) {
      var ln = i + 2; out.total++;
      try {
        var company = cell(r, "company"), client = { type: company ? "entreprise" : "particulier", company: company, lastName: cell(r, "lastName"), firstName: cell(r, "firstName"), phone: cell(r, "phone"), whatsapp: cell(r, "whatsapp"), email: cell(r, "email"), commune: cell(r, "commune"), source: "Import" };
        GDB.normClient(client);
        var row = { line: ln, client: client, vehicle: null, contract: null };
        if (cell(r, "plate") || cell(r, "brand")) {
          row.vehicle = { category: catOf(cell(r, "category")), plate: cell(r, "plate"), brand: cell(r, "brand"), model: cell(r, "model"), power: cell(r, "power"), fuel: cell(r, "fuel") || "Essence", payloadKg: cell(r, "payloadKg"), engineCc: cell(r, "engineCc"), year: cell(r, "year") };
          GDB.normVehicle(row.vehicle);
          var end = cell(r, "endDate");
          if (end) {
            var d = CI.parseDate(end);
            if (!d) throw GDB.fail("date d'échéance illisible (« " + end + " ») : utilisez jj/mm/aaaa");
            var m = parseInt(cell(r, "months"), 10) || 12;
            row.contract = { endDate: d, months: m, premium: cell(r, "premium").replace(/[^\d]/g, "") || null };
          }
        }
        out.rows.push(row);
      } catch (e) { out.errors.push({ line: ln, reason: e && e.message ? e.message : "ligne illisible" }); }
    });
    return out;
  }
  function readImport(file) {
    var box = document.getElementById("imp-out"); if (!box) return;
    if (file.size > 2 * 1024 * 1024) { box.innerHTML = G.alert("bad", "Fichier trop volumineux (2 Mo au maximum).", "warning"); return; }
    var fr = new FileReader();
    fr.onerror = function () { box.innerHTML = G.alert("bad", "Le fichier n'a pas pu être lu.", "warning"); };
    fr.onload = function () {
      var buf = fr.result, text = new TextDecoder("utf-8").decode(buf);
      if (text.indexOf("\ufffd") >= 0) { try { text = new TextDecoder("windows-1252").decode(buf); } catch (e) { /* on garde l'UTF-8 */ } }
      var res = parseImport(text);
      if (res.fatal) { pending = null; box.innerHTML = G.alert("bad", esc(res.fatal), "warning"); return; }
      pending = res.rows;
      var withV = res.rows.filter(function (r) { return r.vehicle; }).length, withC = res.rows.filter(function (r) { return r.contract; }).length;
      box.innerHTML = '<div class="g-sheet-h"><div style="flex:1;min-width:0"><div class="g-strong">' + esc(file.name) + '</div><div class="g-small g-soft">' + G.plural(res.rows.length, "ligne") + " prête" + (res.rows.length > 1 ? "s" : "") + " sur " + res.total + " · " + G.plural(withV, "véhicule") + " · " + G.plural(withC, "échéance") + "</div></div></div>" +
        (res.errors.length ? '<div style="margin-top:12px">' + G.alert("warn", "<b>" + G.plural(res.errors.length, "ligne") + " à corriger</b> (elles ne seront pas importées) :<br>" + res.errors.slice(0, 6).map(function (e) { return "Ligne " + e.line + " : " + esc(e.reason); }).join("<br>") + (res.errors.length > 6 ? "<br>… et " + (res.errors.length - 6) + " autres." : ""), "warning") + "</div>" : "") +
        (res.rows.length ? '<button type="button" class="btn btn-primary" data-act="imp-run" style="margin-top:14px">' + icon("check", 18) + "Importer " + G.plural(res.rows.length, "ligne") + "</button>" : "");
    };
    fr.readAsArrayBuffer(file);
  }
  var settingsActions = {
    tpl: function (el) {
      var k = el.getAttribute("data-id"), s = GSel.settings(), r = GSel.renewals(GDB.me, { from: -30, to: 60 })[0];
      var ctx = r ? { client: r.client, vehicle: r.vehicle, contract: r.contract, days: r.days, settings: s, agent: GDB.me } : { client: { type: "particulier", lastName: "Kouassi", firstName: "Yao", name: "KOUASSI Yao" }, vehicle: { brand: "Toyota", model: "Corolla", plate: "1234 AB 01" }, contract: { endDate: CI.addDays(new Date(), 7), months: 12 }, days: 7, settings: s, agent: GDB.me };
      G.formModal({ title: "Message : " + GConf.TEMPLATE_LABELS[k], wide: true, ok: "Enregistrer le message",
        body: G.field({ name: "body", label: "Message", type: "textarea", rows: 7, max: 1000, value: s.templates[k] || GConf.TEMPLATES[k] }) +
          '<div><div class="g-label" style="margin-bottom:6px">Champs remplis automatiquement (touchez pour insérer)</div><div class="g-vars">' + GConf.VARIABLES.map(function (v) { return '<button type="button" class="g-var" data-var="' + v + '">' + v + "</button>"; }).join("") + "</div></div>" +
          '<div><div class="g-label" style="margin-bottom:6px">Aperçu</div><div class="g-msg" data-preview></div></div><button type="button" class="g-link-btn g-small" data-reset>Rétablir le message d\'origine</button>',
        onMount: function (form) {
          var body = form.elements.body, prev = form.querySelector("[data-preview]");
          function draw() { prev.textContent = GConf.fill(body.value, ctx); }
          body.addEventListener("input", draw);
          form.addEventListener("click", function (e) {
            var v = e.target.closest("[data-var]");
            if (v) { var a = body.selectionStart == null ? body.value.length : body.selectionStart, b = body.selectionEnd == null ? a : body.selectionEnd, ins = v.getAttribute("data-var"); body.value = body.value.slice(0, a) + ins + body.value.slice(b); body.focus(); try { body.setSelectionRange(a + ins.length, a + ins.length); } catch (x) { /* rien */ } draw(); }
            if (e.target.closest("[data-reset]")) { body.value = GConf.TEMPLATES[k]; draw(); }
          });
          draw();
        },
        submit: function (d) {
          if (String(d.body).trim().length < 20) throw GDB.fail("Le message est trop court.", "body");
          var t = {}; t[k] = d.body; return GDB.saveSettings({ templates: t });
        },
        done: function () { UI.toast("Message enregistré.", "success"); G.refresh(); } });
    },
    "imp-model": function () {
      var end = CI.addDays(new Date(), 45), f = function (d) { return ("0" + d.getDate()).slice(-2) + "/" + ("0" + (d.getMonth() + 1)).slice(-2) + "/" + d.getFullYear(); };
      var blob = new Blob([CI.csv(MODEL, [["Kouassi", "Yao Serge", "", "07 00 00 00 00", "", "Cocody", "1234 AB 01", "Toyota", "Corolla", "VP", "8", "Essence", "", "", f(end), "12", ""],
        ["", "", "Transports du Sud", "05 00 00 00 00", "", "Yopougon", "5678 CD 01", "Isuzu", "NPR", "TPC", "", "Diesel", "3500", "", f(CI.addDays(end, 20)), "6", ""],
        ["Traoré", "Awa", "", "01 00 00 00 00", "", "Abobo", "910 EF 01", "Yamaha", "Crypton", "Moto", "", "", "", "110", "", "", ""]])], { type: "text/csv;charset=utf-8" });
      UI.saveFile(blob, "modele-import-clients.csv").then(function (r) { if (r === "saved") UI.toast("Modèle enregistré : remplacez les trois exemples par vos clients.", "success"); });
    },
    "imp-run": function (el) {
      if (!pending || !pending.length) return;
      var rows = pending;
      UI.confirm({ title: "Importer " + G.plural(rows.length, "ligne") + " ?", body: "Les clients déjà enregistrés (même nom et même téléphone) ne sont pas créés une seconde fois. Les échéances reprises n'entrent pas en caisse.", okLabel: "Importer" }).then(function (yes) {
        if (!yes) return;
        G.busy(el, null, function () {
          return GDB.importRows(rows).then(function (out) {
            pending = null;
            var box = document.getElementById("imp-out"), pb = out.skipped.concat(out.warnings);
            UI.toast("Import terminé : " + G.plural(out.clients, "client") + " créé" + (out.clients > 1 ? "s" : "") + ".", "success");
            G.refresh();
            box = document.getElementById("imp-out");
            if (box) box.innerHTML = G.alert("ok", "<b>Import terminé.</b> " + G.plural(out.clients, "client") + ", " + G.plural(out.vehicles, "véhicule") + " et " + G.plural(out.contracts, "échéance") + " enregistrés.", "check") +
              (pb.length ? '<div style="margin-top:10px">' + G.alert("warn", pb.slice(0, 8).map(function (e) { return "Ligne " + e.line + " : " + esc(e.reason); }).join("<br>") + (pb.length > 8 ? "<br>… et " + (pb.length - 8) + " autres." : ""), "warning") + "</div>" : "");
          });
        });
      });
    },
    "exp-clients": function () {
      var me = GDB.me;
      G.exportCsv("clients", ["Client", "Type", "Téléphone", "WhatsApp", "E-mail", "Commune", "Gestionnaire", "Véhicules", "État", "Échéance", "Client depuis"], GSel.clients(me).map(function (c) {
        var st = GSel.clientState(c.id), lab = { ok: "Assuré", soon: "Échéance proche", expired: "Expiré", upcoming: "À venir", lost: "Non renouvelé", none: "Sans contrat" }[st.state] || "";
        return [c.name, c.type === "entreprise" ? "Entreprise" : "Particulier", CI.phone.format(c.phone), CI.phone.format(c.whatsapp || ""), c.email || "", c.commune || "", GSel.staffName(c.agentId), GSel.vehiclesOf(c.id).length, lab, st.contract ? CI.fdateShort(st.contract.endDate) : "", CI.fdateShort(c.createdAt)];
      }), { objet: "clients" });
    }
  };

  /* ---------------------------------------------------------------- Mon compte */
  function renderAccount(host) {
    var me = GDB.me, s = GSel.settings(), tf = GDB.hasTotp(), ll = lastLogin(me.id);
    host.innerHTML = G.head({ title: "Mon compte", sub: esc(me.email) + " · " + esc(GConf.ROLES[me.role] || "") }) +
      (me.mustChange ? G.alert("warn", "<b>Choisissez votre mot de passe personnel.</b> Celui que vous utilisez est provisoire : remplacez-le avant de continuer.", "key") : "") +
      '<div class="g-grid c2" style="align-items:start;margin-top:14px"><div class="g-stack">' +
        '<div class="g-card"><div class="g-card-h"><h3>Mot de passe</h3></div><div class="g-card-b"><form class="g-stack" id="pw-form" novalidate>' + G.passField("current", "Mot de passe actuel", "current-password") + G.passField("next", "Nouveau mot de passe", "new-password") + G.passField("again", "Confirmez le nouveau mot de passe", "new-password") +
          '<p class="g-tiny muted">10 caractères au moins, avec des lettres et des chiffres.</p>' + G.formError() + '<div><button type="submit" class="btn btn-primary">' + icon("check", 18) + "Changer le mot de passe</button></div></form></div></div>" +
      '</div><div class="g-stack">' +
        '<div class="g-card"><div class="g-card-h"><h3>Double authentification</h3>' + G.pill(tf ? "Activée" : "Désactivée", tf ? "success" : "warning") + '</div><div class="g-card-b"><p class="g-small g-soft">' +
          (tf ? "À chaque connexion, un code à 6 chiffres de votre application d'authentification est demandé en plus du mot de passe." : "Ajoutez un code à 6 chiffres à votre connexion : même si quelqu'un devine votre mot de passe, il ne pourra pas entrer. Fonctionne avec Google Authenticator, Microsoft Authenticator ou Authy.") + "</p>" +
          (GDB.totpAvailable() || GDB.mode !== "demo" ? '<button type="button" class="btn ' + (tf ? "btn-ghost" : "btn-primary") + '" data-act="' + (tf ? "totp-off" : "totp-on") + '" style="margin-top:12px">' + icon(tf ? "x" : "shieldCheck", 18) + (tf ? "Désactiver" : "Activer la double authentification") + "</button>" : '<p class="g-tiny muted" style="margin-top:10px">Indisponible dans ce navigateur.</p>') + "</div></div>" +
        '<div class="g-card"><div class="g-card-h"><h3>Session</h3></div><div class="g-card-b">' + G.dl([["Nom", me.name], ["Rôle", GConf.ROLES[me.role] || ""], ["Dernière connexion", ll ? CI.fstamp(ll) : ""], ["Verrouillage automatique", "après " + s.lockMinutes + " min sans activité"]]) +
          '<div class="row" style="gap:8px;flex-wrap:wrap;margin-top:14px"><button type="button" class="btn btn-ghost" data-act="lock">' + icon("lock", 17) + 'Verrouiller</button><button type="button" class="btn btn-ghost" data-act="theme">' + icon("moon", 17) + 'Thème clair / sombre</button><button type="button" class="btn btn-ghost" data-act="logout" style="color:var(--g-late)">' + icon("logout", 17) + "Se déconnecter</button></div></div></div>" +
      "</div></div>";
    var form = host.querySelector("#pw-form");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var d = G.readForm(form);
      G.busy(form.querySelector("button[type=submit]"), form, function () {
        if (d.next !== d.again) throw GDB.fail("Les deux mots de passe ne sont pas identiques.", "again");
        return GDB.changePassword(d.current, d.next).then(function () { UI.toast("Mot de passe changé.", "success"); G.go("accueil"); });
      });
    });
  }
  var accountActions = {
    "totp-on": function () {
      GDB.newTotp().then(function (setup) {
        var qr = "";
        try { qr = global.QR.svg(setup.uri, { size: 196, margin: 2, ecl: "M", label: "QR code de configuration" }); } catch (e) { qr = ""; }
        G.formModal({ title: "Activer la double authentification", ok: "Activer", icon: "shieldCheck",
          body: '<ol class="g-ul" style="list-style:decimal"><li>Ouvrez votre application d\'authentification (Google Authenticator, Microsoft Authenticator, Authy…).</li><li>Scannez ce QR code, ou saisissez la clé ci-dessous.</li><li>Recopiez le code à 6 chiffres affiché.</li></ol>' +
            '<div class="g-qr">' + qr + '</div><div class="g-secret"><code>' + esc(global.TOTP ? global.TOTP.pretty(setup.secret || "") : setup.secret || "") + '</code><button type="button" class="btn btn-ghost btn-sm" data-copy>' + icon("copy", 14) + "Copier</button></div>" +
            G.field({ name: "code", label: "Code à 6 chiffres", mode: "numeric", max: 7, auto: "one-time-code", ph: "000 000" }),
          onMount: function (form) { var b = form.querySelector("[data-copy]"); if (b) b.addEventListener("click", function () { UI.copy(setup.secret || "", b); }); },
          submit: function (d) { return GDB.enableTotp(setup, d.code); },
          done: function () { UI.toast("Double authentification activée.", "success"); G.refresh(); } });
      }, function (e) { UI.toast((e && e.user && e.message) || "Configuration impossible pour le moment.", "error"); });
    },
    "totp-off": function () {
      G.formModal({ title: "Désactiver la double authentification", ok: "Désactiver", danger: true,
        body: G.alert("warn", "Votre compte ne sera plus protégé que par son mot de passe.", "warning") + G.passField("password", "Votre mot de passe", "current-password"),
        submit: function (d) { return GDB.disableTotp(d.password); },
        done: function () { UI.toast("Double authentification désactivée.", "info"); G.refresh(); } });
    }
  };

  G.views.equipe = { title: "Équipe", perm: "team", render: renderTeam, actions: teamActions };
  G.views.journal = { title: "Journal d'activité", perm: "audit", render: renderJournal, actions: journalActions };
  G.views.parametres = { title: "Paramètres", perm: "settings", render: renderSettings, actions: settingsActions };
  G.views.compte = { title: "Mon compte", render: renderAccount, actions: accountActions };
})(window);
