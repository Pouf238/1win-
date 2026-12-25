/* ==========================================================================
   Amas Assurances — Gestion : clients
   Liste filtrable, fiche client (véhicules, contrats, paiements, historique),
   formulaires client et véhicule, notes et rappels.
   ========================================================================== */
(function (global) {
  "use strict";
  var G = global.G, UI = global.UI, CI = global.CI, GDB = global.GDB, GSel = global.GSel, GConf = global.GConf, P = global.PRICING;
  var esc = G.esc, icon = G.icon;

  var FILTERS = [["", "Tous les clients"], ["assures", "Assurés"], ["bientot", "Échéance sous 30 jours"], ["expires", "Expirés à relancer"], ["perdus", "Perdus"], ["prospects", "Sans contrat"]];
  var SORTS = [["nom", "Trier par nom"], ["echeance", "Échéance la plus proche"], ["recent", "Ajoutés récemment"]];
  var MATCH = { assures: ["ok", "soon", "upcoming"], bientot: ["soon"], expires: ["expired"], perdus: ["lost"], prospects: ["none"] };
  var PAGE = 40;
  var view = { q: "", e: "", g: "", c: "", s: "nom", n: PAGE };

  function select(id, options, value, label) {
    return '<select class="g-select" id="' + id + '" aria-label="' + esc(label) + '">' + options.map(function (o) {
      return '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(value) ? " selected" : "") + ">" + esc(o[1]) + "</option>";
    }).join("") + "</select>";
  }
  function plural(n, one, many) { return n + " " + (n > 1 ? (many || one + "s") : one); }

  /* ------------------------------------------------------------------- Liste */
  function listRows(me) {
    return GSel.clients(me).map(function (c) {
      var vs = GSel.vehiclesOf(c.id);
      return { c: c, st: GSel.clientState(c.id), vs: vs,
        key: CI.fold([c.name, c.firstName, c.lastName, c.company, c.commune, c.email].join(" ")),
        digits: String(c.phone || "") + " " + String(c.phone2 || "") + " " + String(c.whatsapp || ""),
        plates: vs.map(function (v) { return CI.plateKey(v.plate); }).join(" ") };
    });
  }
  function filterRows(rows) {
    var q = CI.fold(view.q).trim(), qd = q.replace(/\D/g, ""), qp = CI.plateKey(view.q);
    var out = rows.filter(function (r) {
      if (view.e && MATCH[view.e] && MATCH[view.e].indexOf(r.st.state) < 0) return false;
      if (view.g && r.c.agentId !== view.g) return false;
      if (view.c && r.c.commune !== view.c) return false;
      if (!q) return true;
      return r.key.indexOf(q) >= 0 || (qd.length >= 3 && r.digits.indexOf(qd) >= 0) || (qp.length >= 3 && r.plates.indexOf(qp) >= 0);
    });
    if (view.s === "echeance") out.sort(function (a, b) { return (a.st.days == null ? 1e9 : a.st.days) - (b.st.days == null ? 1e9 : b.st.days); });
    else if (view.s === "recent") out.sort(function (a, b) { return new Date(b.c.createdAt) - new Date(a.c.createdAt); });
    else out.sort(function (a, b) { return CI.fold(a.c.name).localeCompare(CI.fold(b.c.name)); });
    return out;
  }
  function rowHtml(r, admin) {
    var c = r.c, v = r.st.vehicle || r.vs[0], more = r.vs.length - 1;
    return '<tr class="is-link" tabindex="0" data-go="' + G.href("clients", [c.id]) + '">' +
      '<td class="c-main"><div class="g-who">' + G.avatar(c.name) + '<div class="t"><span class="n">' + esc(c.name) + '</span><span class="d">' + esc(CI.phone.format(c.phone)) + (c.commune ? " · " + esc(c.commune) : "") + "</span></div></div></td>" +
      '<td class="c-main">' + (v ? '<div class="g-who">' + G.vehThumb(v, "s") + '<div class="t"><span class="n" style="font-weight:600">' + esc(GSel.vehicleLabel(v)) + (more > 0 ? ' <span class="muted g-tiny">+' + more + "</span>" : "") +
        '</span><span class="d">' + esc(v.plate || "Sans immatriculation") + "</span></div></div>" : '<span class="muted g-small">Aucun véhicule enregistré</span>') + "</td>" +
      '<td data-l="Échéance" class="g-nowrap">' + (r.st.contract ? '<span class="g-num">' + esc(CI.fdate(r.st.contract.endDate)) + "</span>" : '<span class="muted">—</span>') + "</td>" +
      '<td class="c-end">' + G.statePill(r.st) + "</td>" +
      (admin ? '<td class="c-hide g-small g-soft">' + esc(GSel.staffName(c.agentId)) + "</td>" : "") +
      '<td class="c-hide g-right muted">' + icon("chevron", 17) + "</td></tr>";
  }
  function exportRows(rows) {
    return rows.map(function (r) {
      var c = r.c, last = r.st.contract;
      return [c.name, c.type === "entreprise" ? "Entreprise" : "Particulier", CI.phone.format(c.phone), CI.phone.format(c.whatsapp || ""), c.email || "", c.commune || "", c.address || "",
        r.vs.map(GSel.vehicleLabel).join(" | "), r.vs.map(function (v) { return v.plate; }).filter(Boolean).join(" | "),
        ({ ok: "Assuré", soon: "Échéance proche", expired: "Expiré", upcoming: "À venir", lost: "Perdu", none: "Sans contrat" })[r.st.state],
        last ? CI.fdate(last.endDate) : "", last ? last.price : "", GSel.staffName(c.agentId), CI.fdate(c.createdAt)];
    });
  }
  function renderList(host, args, query) {
    var me = GDB.me, admin = me.role === "admin", rows = listRows(me), shown = [];
    if (query && query.e != null && MATCH[query.e]) { view.e = query.e; view.n = PAGE; }
    var counts = { ok: 0, due: 0 }; rows.forEach(function (r) { if (MATCH.assures.indexOf(r.st.state) >= 0) counts.ok++; if (r.st.state === "expired") counts.due++; });
    var communes = {}; rows.forEach(function (r) { if (r.c.commune) communes[r.c.commune] = 1; });
    host.innerHTML = G.head({
      photo: "poignee", pos: "50% 42%", title: "Clients",
      sub: "<b>" + rows.length + "</b> client" + (rows.length > 1 ? "s" : "") + " · <b>" + counts.ok + "</b> assuré" + (counts.ok > 1 ? "s" : "") + (counts.due ? " · <b>" + counts.due + "</b> expiré" + (counts.due > 1 ? "s" : "") + " à relancer" : ""),
      actions: '<a class="btn btn-primary" href="#clients/nouveau">' + icon("userPlus", 18) + "Nouveau client</a>" +
        (G.can("export") ? '<button type="button" class="btn btn-ghost" data-act="export">' + icon("download", 18) + "Exporter</button>" : "")
    }) +
      '<div class="g-toolbar"><div class="g-filter">' + icon("search", 18) + '<input type="search" id="cl-q" placeholder="Nom, téléphone, immatriculation…" value="' + esc(view.q) + '" aria-label="Filtrer les clients" autocomplete="off" /></div>' +
      select("cl-e", FILTERS, view.e, "Filtrer par état") +
      select("cl-c", [["", "Toutes les communes"]].concat(Object.keys(communes).sort().map(function (x) { return [x, x]; })), view.c, "Filtrer par commune") +
      (admin ? select("cl-g", [["", "Tous les gestionnaires"]].concat(GSel.team().map(function (u) { return [u.id, u.name]; })), view.g, "Filtrer par gestionnaire") : "") +
      select("cl-s", SORTS, view.s, "Ordre de tri") + "</div>" +
      '<div class="g-card"><div class="g-table-wrap"><table class="g-table is-cards"><thead><tr><th>Client</th><th>Véhicule</th><th>Échéance</th><th>État</th>' + (admin ? "<th>Gestionnaire</th>" : "") + '<th></th></tr></thead><tbody id="cl-body"></tbody></table></div><div id="cl-more"></div></div>' +
      '<p class="g-tiny muted" id="cl-count" style="margin-top:10px" aria-live="polite"></p>';
    var body = host.querySelector("#cl-body"), more = host.querySelector("#cl-more"), count = host.querySelector("#cl-count");
    function draw() {
      shown = filterRows(rows);
      var part = shown.slice(0, view.n);
      body.innerHTML = part.map(function (r) { return rowHtml(r, admin); }).join("");
      if (!shown.length) body.innerHTML = '<tr><td colspan="' + (admin ? 6 : 5) + '">' + (rows.length
        ? G.empty("search", "Aucun client ne correspond", "Modifiez la recherche ou les filtres.", '<button type="button" class="btn btn-ghost btn-sm" data-act="clear">Effacer les filtres</button>')
        : G.empty("users", "Aucun client pour le moment", "Créez votre premier client pour commencer le suivi des échéances.", '<a class="btn btn-primary" href="#clients/nouveau">Nouveau client</a>')) + "</td></tr>";
      more.innerHTML = shown.length > part.length ? '<div class="g-more"><button type="button" class="btn btn-ghost btn-sm" data-act="more">Afficher ' + Math.min(PAGE, shown.length - part.length) + " clients de plus</button></div>" : "";
      count.textContent = shown.length === rows.length ? plural(rows.length, "client") + " dans le portefeuille." : shown.length + " sur " + plural(rows.length, "client") + ".";
    }
    function bind(id, key) { var el = host.querySelector("#" + id); if (el) el.addEventListener("change", function () { view[key] = el.value; view.n = PAGE; draw(); }); }
    host.querySelector("#cl-q").addEventListener("input", function (e) { view.q = e.target.value; view.n = PAGE; draw(); });
    bind("cl-e", "e"); bind("cl-c", "c"); bind("cl-g", "g"); bind("cl-s", "s");
    listActions.more = function () { view.n += PAGE; draw(); };
    listActions.clear = function () { view.q = ""; view.e = ""; view.g = ""; view.c = ""; view.n = PAGE; G.render(); };
    listActions["export"] = function (el) {
      G.busy(el, null, function () {
        return G.exportCsv("clients", ["Client", "Type", "Téléphone", "WhatsApp", "E-mail", "Commune", "Adresse", "Véhicules", "Immatriculations", "État", "Échéance", "Dernière prime (FCFA)", "Gestionnaire", "Client depuis"], exportRows(shown));
      });
    };
    draw();
  }
  var listActions = {};

  /* ------------------------------------------------------------------- Fiche */
  function extBtn(cls, ic, label, url, title, display) {
    return '<button type="button" class="g-qbtn ' + cls + '" data-act="ext" data-url="' + esc(url) + '" data-title="' + esc(title) + '"' + (display ? ' data-display="' + esc(display) + '"' : "") + (url ? "" : " disabled") + ">" + icon(ic, 18) + label + "</button>";
  }
  // Même immatriculation sur une autre fiche : doublon de saisie à corriger, ou véhicule vendu d'un client à un autre
  function twinNote(v) {
    var twins = v.plate ? GSel.plateTwins(v.plate, v.id) : [];
    if (!twins.length) return "";
    var seen = twins.filter(function (t) { return t.client && GSel.canSeeClient(GDB.me, t.client); })[0];
    return '<div class="g-small" style="margin-top:6px;color:var(--warning)">' + icon("warning", 14) + " Même immatriculation " +
      (seen ? 'sur la fiche de <a href="' + G.href("clients", [seen.client.id]) + '">' + esc(seen.client.name) + "</a>" : "sur une autre fiche") + ".</div>";
  }
  function coverLine(cv) {
    var c = cv.contract;
    if (!c) return '<span class="g-small g-soft">Aucun contrat enregistré pour ce véhicule.</span>';
    var t = cv.state === "upcoming" ? "Contrat à effet du " + CI.fdate(c.startDate)
      : cv.state === "lost" ? "Expiré le " + CI.fdate(c.endDate) + (c.lost && c.lost.reason ? " · " + c.lost.reason : "")
      : cv.days < 0 ? "Expiré le " + CI.fdate(c.endDate) : "Assuré jusqu'au " + CI.fdate(c.endDate) + " inclus";
    return G.statePill(cv) + '<span class="g-small g-soft">' + esc(t) + "</span>";
  }
  function vehicleBlock(v) {
    var cv = GSel.cover(v.id), c = cv.contract, btns = "", hasContracts = GSel.contractsOfVehicle(v.id).length > 0;
    if (G.can("sale")) {
      if (cv.state === "none") btns += '<a class="btn btn-primary btn-sm" href="' + G.href("vente", [], { c: v.clientId, v: v.id }) + '">' + icon("shield", 16) + "Assurer</a>";
      else if (cv.days != null && cv.days <= GDB.RENEW_WINDOW) btns += '<a class="btn btn-primary btn-sm" href="' + G.href("vente", [], { c: v.clientId, v: v.id }) + '">' + icon("refresh", 16) + "Renouveler</a>";
    }
    if (c && (cv.state === "soon" || cv.state === "expired") && G.can("relance")) btns += '<button type="button" class="btn btn-soft btn-sm" data-act="relance" data-id="' + esc(c.id) + '">' + icon("send", 15) + "Relancer</button>";
    btns += '<button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="veh-edit" data-id="' + esc(v.id) + '" aria-label="Modifier ' + esc(GSel.vehicleLabel(v)) + '">' + icon("edit", 16) + "</button>";
    if (!hasContracts) btns += '<button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="veh-del" data-id="' + esc(v.id) + '" aria-label="Supprimer ' + esc(GSel.vehicleLabel(v)) + '">' + icon("trash", 16) + "</button>";
    return '<div class="g-veh">' + G.vehThumb(v, "m") + '<div class="t"><div class="row" style="gap:8px 10px;flex-wrap:wrap;align-items:center"><span class="g-strong">' + esc(GSel.vehicleLabel(v)) + "</span>" + G.plate(v.plate) + "</div>" +
      '<div class="g-small g-soft" style="margin-top:3px">' + esc(G.vehSpec(v)) + (v.vin ? " · châssis " + esc(v.vin) : "") + "</div>" + twinNote(v) +
      '<div class="row" style="gap:8px;margin-top:9px;flex-wrap:wrap;align-items:center">' + coverLine(cv) + "</div></div>" +
      '<div class="g-quick">' + btns + "</div></div>";
  }
  function contractsTable(list) {
    if (!list.length) return G.empty("file", "Aucun contrat", "Les contrats souscrits apparaîtront ici.");
    return '<div class="g-table-wrap"><table class="g-table is-cards"><thead><tr><th>Contrat</th><th>Véhicule</th><th>Période</th><th class="g-right">Prime TTC</th><th>État</th></tr></thead><tbody>' +
      list.map(function (c) {
        var v = GSel.vehicle(c.vehicleId);
        return '<tr class="is-link" tabindex="0" data-go="' + G.href("contrats", [c.id]) + '"><td class="c-main"><span class="g-strong g-num">' + esc(c.number) + '</span><div class="g-tiny muted">' + esc(GConf.CHANNEL_LABELS[c.channel] || "En ligne") + " · " + c.months + " mois</div></td>" +
          '<td class="c-main g-small">' + esc(GSel.vehicleLabel(v)) + (v && v.plate ? " · " + esc(v.plate) : "") + "</td>" +
          '<td data-l="Période" class="g-small g-num">' + esc(CI.fdate(c.startDate)) + " → " + esc(CI.fdate(c.endDate)) + "</td>" +
          '<td data-l="Prime" class="g-right">' + (c.channel === "reprise" && !GSel.paymentOfContract(c.id) ? '<span class="muted g-small">souscrit ailleurs</span>' : G.money(c.price)) + "</td>" +
          '<td class="c-end">' + G.contractPill(c) + "</td></tr>";
      }).join("") + "</tbody></table></div>";
  }
  function paymentsList(list) {
    if (!list.length) return G.empty("wallet", "Aucun encaissement", "");
    return '<div class="g-list">' + list.map(function (p) {
      var m = CI.payMethod(p.method), ct = GSel.contract(p.contractId), ok = GSel.paid(p);
      return '<div class="g-row"><span class="g-ph s" style="background:color-mix(in srgb,' + esc(m.tone) + ' 14%,var(--surface));color:' + esc(m.tone) + '">' + icon(p.method === "especes" ? "cash" : p.method === "cheque" || p.method === "virement" ? "bank" : "phone", 18) + "</span>" +
        '<span class="t"><span class="n">' + G.money(p.amount) + (ok ? "" : ' <span class="g-pill is-late plain">' + esc(p.status) + "</span>") + '</span><span class="d">' + esc(m.label) + (p.reference ? " · réf. " + esc(p.reference) : "") + (ct ? " · " + esc(ct.number) : "") + "</span></span>" +
        '<span class="e g-tiny muted">' + esc(CI.fdate(p.createdAt)) + "<br>" + esc(GSel.staffName(p.receivedBy)) + "</span>" +
        (ok ? '<button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="receipt" data-id="' + esc(p.id) + '" aria-label="Télécharger le reçu">' + icon("receipt", 17) + "</button>" : "") + "</div>";
    }).join("") + "</div>";
  }
  function eventHtml(e) {
    var cls = "", ic = "note", h = "", x = "", who = "";
    if (e.type === "contract") {
      var c = e.contract, v = GSel.vehicle(c.vehicleId);
      cls = "ok"; ic = "shieldCheck"; who = GSel.staffName(c.soldBy);
      h = (c.channel === "reprise" ? "Contrat repris pour suivi" : c.renewedFrom ? "Renouvellement" : "Nouveau contrat") + " · " + c.number;
      x = GSel.vehicleLabel(v) + (v && v.plate ? " (" + v.plate + ")" : "") + " · " + c.months + " mois · du " + CI.fdate(c.startDate) + " au " + CI.fdate(c.endDate) + (c.channel === "reprise" ? "" : " · " + CI.fcfa(c.price));
    } else if (e.type === "cancel") { cls = "bad"; ic = "ban"; h = "Contrat annulé · " + e.contract.number; x = e.contract.cancelReason || ""; who = GSel.staffName(e.contract.cancelledBy); }
    else if (e.type === "lost") { cls = "warn"; ic = "x"; h = "Contrat non renouvelé · " + e.contract.number; x = (e.contract.lost && e.contract.lost.reason) || ""; who = e.contract.lost ? GSel.staffName(e.contract.lost.by) : ""; }
    else if (e.type === "payment") { var p = e.payment, m = CI.payMethod(p.method); cls = "sky"; ic = "cash"; h = "Encaissement de " + CI.fcfa(p.amount); x = m.label + (p.reference ? " · réf. " + p.reference : ""); who = GSel.staffName(p.receivedBy); }
    else if (e.type === "interaction") {
      var i = e.interaction, out = i.outcome && GConf.OUTCOMES[i.outcome];
      ic = i.kind === "relance" ? (i.channel === "whatsapp" ? "whatsapp" : i.channel === "appel" ? "phone" : i.channel === "sms" ? "sms" : "send") : i.kind === "devis" ? "tag" : i.kind === "appel_entrant" ? "phone" : i.kind === "visite" ? "building" : "note";
      cls = out && out.tone === "success" ? "ok" : out && out.tone === "danger" ? "bad" : out && out.tone === "warning" ? "warn" : i.kind === "relance" ? "sky" : "";
      h = (GConf.KINDS[i.kind] || "Note") + (i.channel ? " · " + (GConf.CHANNELS[i.channel] || i.channel) : "") + (out ? " · " + out.label : "");
      x = (i.note || "") + (i.followUpAt ? (i.note ? "\n" : "") + (i.doneAt ? "Rappel du " + CI.fdate(i.followUpAt) + " traité." : "Rappel prévu le " + CI.fdate(i.followUpAt) + ".") : "");
      who = GSel.staffName(i.createdBy);
    } else if (e.type === "email") {
      var em = e.email, kd = (global.GMsg.KINDS[em.kind] || {});
      cls = kd.group === "echeance" ? "sky" : ""; ic = "mail"; h = "E-mail · " + (kd.label || "Message"); x = em.subject; who = em.auto ? "Automatique" : GSel.staffName(em.sentBy);
      return '<div class="g-tl-i ' + cls + '"><span class="b">' + icon(ic, 13) + '</span><div class="h">' + esc(h) + '</div><div class="w">' + esc(CI.fstamp(e.at)) + " · " + esc(who) + '</div><div class="x"><button type="button" class="g-link-btn" data-act="email-open" data-id="' + esc(em.id) + '">' + esc(x) + "</button></div></div>";
    } else if (e.type === "request") {
      var rq = e.request, rs = global.GMsg.REQUEST_STATUS[rq.status] || {};
      cls = rq.status === "traitee" ? "ok" : "warn"; ic = "headset"; h = "Demande du client · " + rq.type + (rs.label ? " · " + rs.label : ""); x = rq.message + (rq.reply ? "\nRéponse : " + rq.reply : ""); who = "Espace client";
    } else if (e.type === "claim") { cls = "warn"; ic = "warning"; h = "Sinistre déclaré · " + (e.claim.type || ""); x = e.claim.status || ""; who = e.claim.declaredBy ? GSel.staffName(e.claim.declaredBy) : "Espace client"; }
    else { ic = "userPlus"; h = "Fiche client créée"; x = e.client.origin === "import" ? "Import du portefeuille" : e.client.origin === "en_ligne" ? "Inscription en ligne" : ""; who = e.client.createdBy ? GSel.staffName(e.client.createdBy) : ""; }
    return '<div class="g-tl-i ' + cls + '"><span class="b">' + icon(ic, 13) + '</span><div class="h">' + esc(h) + '</div><div class="w">' + esc(CI.fstamp(e.at)) + (who ? " · " + esc(who) : "") + "</div>" + (x ? '<div class="x">' + esc(x) + "</div>" : "") + "</div>";
  }
  var TL_PAGE = 12, tlShown = TL_PAGE, tlFor = null;
  function renderFile(host, id) {
    var me = GDB.me, c = GSel.client(id);
    if (!c || !GSel.canSeeClient(me, c)) {
      host.innerHTML = G.empty("users", "Client introuvable", "Cette fiche n'existe pas ou ne fait pas partie de votre portefeuille.", '<a class="btn btn-primary" href="#clients">Retour aux clients</a>');
      return;
    }
    if (tlFor !== id) { tlFor = id; tlShown = TL_PAGE; }
    var st = GSel.clientState(c.id), vs = GSel.vehiclesOf(c.id), cts = GSel.contractsOf(c.id), pays = GSel.paymentsOf(c.id), tl = GSel.timeline(c.id);
    var op = CI.phone.operator(c.phone), wa = c.whatsapp || c.phone, idt = CI.ID_TYPES.filter(function (t) { return t.id === c.idType; })[0];
    var follow = GSel.interactionsOf(c.id).filter(function (i) { return i.followUpAt && !i.doneAt; }).sort(function (a, b) { return new Date(a.followUpAt) - new Date(b.followUpAt); });
    var paidTotal = pays.filter(GSel.paid).reduce(function (a, p) { return a + p.amount; }, 0);
    var html = '<a class="g-back" href="#clients">' + icon("chevronLeft", 16) + "Clients</a>";
    html += '<div class="g-card"><div class="g-hero">' + G.avatar(c.name, "lg") + '<div class="t"><h2>' + esc(c.name) + '</h2><div class="m">' + G.statePill(st) +
      "<span>" + (c.type === "entreprise" ? "Entreprise" : "Particulier") + "</span><span>" + esc(CI.phone.format(c.phone)) + (op ? " · " + esc(op.name) : "") + "</span>" +
      (c.commune ? "<span>" + esc(c.commune) + "</span>" : "") + "<span>Client depuis " + esc(CI.fdate(c.createdAt)) + "</span></div></div>" +
      '<div class="g-quick">' + extBtn("call", "phone", "Appeler", CI.phone.tel(c.phone), "Appeler " + c.name, CI.phone.format(c.phone)) +
      extBtn("wa", "whatsapp", "WhatsApp", CI.phone.wa(wa), "WhatsApp — " + c.name, CI.phone.format(wa)) +
      extBtn("", "sms", "SMS", CI.phone.sms(c.phone), "SMS — " + c.name, CI.phone.format(c.phone)) +
      (G.can("emails") && global.GMsg && global.GMsg.emailOf(c) ? '<button type="button" class="g-qbtn" data-act="email" data-id="' + esc(c.id) + '">' + icon("mail", 18) + "E-mail</button>" : "") +
      (G.can("sale") ? '<a class="g-qbtn" href="' + G.href("vente", [], { c: c.id }) + '">' + icon("plus", 18) + "Nouvelle vente</a>" : "") +
      '<a class="g-qbtn" href="' + G.href("clients", [c.id, "modifier"]) + '">' + icon("edit", 18) + "Modifier</a></div></div></div>";

    if (c.noReminder) html += '<div style="margin-top:14px">' + G.alert("warn", "<b>Ne plus relancer ce client.</b> Ses échéances n'apparaissent plus dans les relances à faire.", "ban") + "</div>";
    follow.forEach(function (i) {
      var late = CI.daysLeft(i.followUpAt) < 0;
      html += '<div style="margin-top:14px"><div class="g-alert ' + (late ? "bad" : "warn") + '">' + icon("clock", 19) + '<div style="flex:1"><b>Rappel prévu le ' + esc(CI.fdate(i.followUpAt)) + (late ? " (en retard)" : "") + ".</b> " + esc(i.note || "") +
        '</div><button type="button" class="btn btn-soft btn-sm" data-act="followup-done" data-id="' + esc(i.id) + '">Fait</button></div></div>';
    });

    html += '<div class="g-kpis" style="margin-top:16px">' +
      '<div class="g-kpi is-month"><div class="k">' + icon("car", 16) + '<span>Véhicules</span></div><div class="v">' + vs.length + '</div><div class="s">' + vs.filter(function (v) { return GSel.inForce(v.id); }).length + " couvert(s) aujourd'hui</div></div>" +
      '<div class="g-kpi is-ok"><div class="k">' + icon("file", 16) + '<span>Contrats</span></div><div class="v">' + cts.length + '</div><div class="s">' + (cts.length ? "premier contrat le " + esc(CI.fdate(cts[cts.length - 1].startDate)) : "aucun contrat") + "</div></div>" +
      '<div class="g-kpi is-sky"><div class="k">' + icon("cash", 16) + '<span>Total encaissé</span></div><div class="v">' + esc(CI.num(paidTotal)) + '<small>FCFA</small></div><div class="s">' + plural(pays.filter(GSel.paid).length, "encaissement") + "</div></div>" +
      '<div class="g-kpi ' + (st.days != null && st.days < 0 ? "is-late" : st.days != null && st.days <= 30 ? "is-week" : "") + '"><div class="k">' + icon("alarm", 16) + '<span>Prochaine échéance</span></div><div class="v" style="font-size:1.35rem">' +
        (st.contract ? esc(CI.fdate(st.contract.endDate)) : "—") + '</div><div class="s">' + (st.contract ? esc(st.days < 0 ? "expiré depuis " + plural(-st.days, "jour") : st.days === 0 ? "expire aujourd'hui" : "dans " + plural(st.days, "jour")) : "aucun contrat en cours") + "</div></div></div>";

    var left = '<div class="g-card"><div class="g-card-h"><h3>Véhicules</h3><button type="button" class="btn btn-soft btn-sm" data-act="veh-add">' + icon("plus", 16) + 'Ajouter</button></div><div class="g-card-b flush">' +
      (vs.length ? '<div class="g-list">' + vs.map(vehicleBlock).join("") + '</div><p class="g-ph-note" style="padding:10px 18px 14px">Photos d\'illustration : elles ne représentent pas le véhicule du client.</p>'
        : G.empty("car", "Aucun véhicule", "Ajoutez le véhicule du client pour calculer sa prime.", '<button type="button" class="btn btn-primary btn-sm" data-act="veh-add">Ajouter un véhicule</button>')) + "</div></div>" +
      '<div class="g-card"><div class="g-card-h"><h3>Contrats</h3><span class="g-small g-soft">' + cts.length + '</span></div><div class="g-card-b flush">' + contractsTable(cts) + "</div></div>" +
      '<div class="g-card"><div class="g-card-h"><h3>Encaissements</h3><span class="g-small g-soft">' + pays.length + '</span></div><div class="g-card-b flush">' + paymentsList(pays) + "</div></div>";

    var right = '<div class="g-card"><div class="g-card-h"><h3>Coordonnées</h3></div><div class="g-card-b">' + G.dl([
        ["Téléphone", CI.phone.format(c.phone) + (op ? " (" + op.name + ")" : "")], c.phone2 ? ["Second numéro", CI.phone.format(c.phone2)] : null,
        ["WhatsApp", c.whatsapp ? CI.phone.format(c.whatsapp) : "Même numéro"], ["E-mail", c.email], ["Commune", c.commune], ["Adresse", c.address],
        c.type === "entreprise" ? ["Interlocuteur", [c.civility, CI.cap(c.firstName), CI.upper(c.lastName)].filter(Boolean).join(" ")] : ["Profession", c.profession],
        c.type === "entreprise" ? ["RCCM", c.rccm] : ["Pièce d'identité", idt ? idt.label.replace(/\s*\(.*\)/, "") + (c.idNumber ? " n° " + c.idNumber : "") : c.idNumber],
        c.type === "entreprise" ? ["N° compte contribuable", c.ncc] : null,
        ["Origine", c.source], ["Gestionnaire", GSel.staffName(c.agentId)]
      ]) + (c.notes ? '<div style="margin-top:16px"><div class="g-over" style="margin-bottom:6px">Notes</div><p class="g-small" style="white-space:pre-line;overflow-wrap:anywhere">' + esc(c.notes) + "</p></div>" : "") + "</div></div>" +
      '<div class="g-card"><div class="g-card-h"><h3>Historique</h3><button type="button" class="btn btn-soft btn-sm" data-act="note">' + icon("note", 16) + 'Ajouter une note</button></div><div class="g-card-b"><div class="g-tl">' +
        tl.slice(0, tlShown).map(eventHtml).join("") + "</div>" + (tl.length > tlShown ? '<div style="margin-top:14px"><button type="button" class="btn btn-ghost btn-sm" data-act="tl-more">Voir la suite (' + (tl.length - tlShown) + ")</button></div>" : "") + "</div></div>" +
      '<div class="g-card"><div class="g-card-b"><div class="row-between" style="gap:12px;flex-wrap:wrap"><div><div class="g-strong">Relances automatiques</div><div class="g-small g-soft">' + (c.noReminder ? "Ce client n'est plus relancé." : "Ce client apparaît dans les échéances à relancer.") + "</div></div>" +
        '<button type="button" class="btn btn-ghost btn-sm" data-act="toggle-reminder">' + (c.noReminder ? "Relancer à nouveau" : "Ne plus relancer") + "</button></div>" +
        (G.can("clients.delete") && !cts.length ? '<div class="row-between" style="gap:12px;flex-wrap:wrap;margin-top:14px;padding-top:14px;border-top:1px solid var(--border)"><div><div class="g-strong">Supprimer la fiche</div><div class="g-small g-soft">Possible tant que le client n\'a aucun contrat.</div></div><button type="button" class="btn btn-danger btn-sm" data-act="client-del">' + icon("trash", 16) + "Supprimer</button></div>" : "") + "</div></div>";
    html += '<div class="g-grid c2" style="margin-top:16px;align-items:start"><div class="g-stack">' + left + '</div><div class="g-stack">' + right + "</div></div>";
    host.innerHTML = html;
  }

  /* ------------------------------------------------------- Formulaire client */
  function clientForm(host, id, query) {
    var me = GDB.me, admin = me.role === "admin", cur = id ? GSel.client(id) : null;
    if (id && (!cur || !GSel.canSeeClient(me, cur))) { host.innerHTML = G.empty("users", "Client introuvable", "", '<a class="btn btn-primary" href="#clients">Retour aux clients</a>'); return; }
    var c = cur || { type: "particulier", phone: (query && query.tel) || "", lastName: (query && query.nom) || "" }, F = G.field;
    var back = cur ? [G.href("clients", [cur.id]), cur.name] : ["#clients", "Clients"];
    host.innerHTML = G.head({ back: back, title: cur ? "Modifier la fiche" : "Nouveau client", sub: cur ? esc(cur.name) : "Les champs marqués facultatifs peuvent être complétés plus tard." }) +
      '<form class="g-card" id="cf" novalidate><div class="g-card-b g-stack">' +
      '<div><div class="g-label" style="margin-bottom:8px">Type de client</div><div class="g-chips" role="radiogroup" aria-label="Type de client"><button type="button" class="g-chip" data-type="particulier" role="radio">' + icon("user", 16) + ' Particulier</button><button type="button" class="g-chip" data-type="entreprise" role="radio">' + icon("building", 16) + ' Entreprise</button></div><input type="hidden" name="type" value="' + esc(c.type) + '" /></div>' +
      '<div class="g-form" data-only="entreprise">' + F({ name: "company", label: "Raison sociale", value: c.company, max: 120, full: true, ph: "Ex. : Akwaba Livraison Express" }) +
        F({ name: "rccm", label: "RCCM", value: c.rccm, opt: true, max: 40, ph: "CI-ABJ-…" }) + F({ name: "ncc", label: "N° compte contribuable", value: c.ncc, opt: true, max: 40 }) + "</div>" +
      '<div><div class="g-over" data-only="entreprise" style="margin-bottom:10px">Interlocuteur</div><div class="g-form c3">' +
        F({ name: "civility", label: "Civilité", type: "select", value: c.civility, options: [["", "—"], ["M.", "M."], ["Mme", "Mme"], ["Mlle", "Mlle"]] }) +
        F({ name: "lastName", label: "Nom", value: c.lastName, max: 60, auto: "off", ph: "Ex. : KOUASSI" }) + F({ name: "firstName", label: "Prénoms", value: c.firstName, max: 80, opt: true, ph: "Ex. : Yao Serge" }) + "</div></div>" +
      '<div class="g-form">' + F({ name: "phone", label: "Téléphone", type: "tel", mode: "tel", value: CI.phone.format(c.phone), max: 20, ph: "07 00 00 00 00", hint: "10 chiffres : 07 Orange, 05 MTN, 01 Moov." }) +
        F({ name: "whatsapp", label: "WhatsApp", type: "tel", mode: "tel", value: CI.phone.format(c.whatsapp), max: 20, opt: true, ph: "Si différent du téléphone" }) +
        F({ name: "phone2", label: "Second numéro", type: "tel", mode: "tel", value: CI.phone.format(c.phone2), max: 20, opt: true }) +
        F({ name: "email", label: "E-mail", type: "email", mode: "email", value: c.email, max: 120, opt: true }) + '<div class="full" id="cf-dup"></div>' +
        F({ name: "commune", label: "Commune", type: "select", value: c.commune, options: [["", "— Choisir —"]].concat(CI.COMMUNES.map(function (x) { return [x, x]; })).concat(c.commune && CI.COMMUNES.indexOf(c.commune) < 0 ? [[c.commune, c.commune]] : []) }) +
        F({ name: "address", label: "Adresse / quartier", value: c.address, max: 160, opt: true, ph: "Ex. : Riviera Palmeraie, près de la pharmacie" }) + "</div>" +
      '<div class="g-form" data-only="particulier">' + F({ name: "idType", label: "Pièce d'identité", type: "select", value: c.idType, options: [["", "— Aucune —"]].concat(CI.ID_TYPES.map(function (t) { return [t.id, t.label]; })) }) +
        F({ name: "idNumber", label: "Numéro de la pièce", value: c.idNumber, max: 40, opt: true }) + F({ name: "profession", label: "Profession", value: c.profession, max: 80, opt: true }) + "</div>" +
      '<div class="g-form">' + F({ name: "source", label: "Comment nous a-t-il connus ?", type: "select", value: c.source, options: [["", "— Non précisé —"]].concat(CI.SOURCES.map(function (x) { return [x, x]; })) }) +
        (admin ? F({ name: "agentId", label: "Gestionnaire du client", type: "select", value: c.agentId || me.id, options: GSel.team().filter(function (u) { return u.active !== false; }).map(function (u) { return [u.id, u.name + " (" + GConf.ROLES[u.role] + ")"]; }) }) : "") +
        F({ name: "notes", label: "Notes", type: "textarea", value: c.notes, max: 2000, full: true, opt: true, rows: 3, ph: "Informations utiles pour le suivi du client." }) + "</div>" +
      '<label class="row" style="gap:10px;cursor:pointer;align-items:flex-start"><input type="checkbox" name="noReminder"' + (c.noReminder ? " checked" : "") + ' style="width:20px;height:20px;margin-top:2px;accent-color:var(--brand)" /><span><span class="g-strong">Ne plus relancer ce client</span><br><span class="g-small g-soft">À cocher s\'il a demandé à ne plus être contacté.</span></span></label>' +
      '<label class="row" style="gap:10px;cursor:pointer;align-items:flex-start"><input type="checkbox" name="noEmail"' + (c.noEmail ? " checked" : "") + ' style="width:20px;height:20px;margin-top:2px;accent-color:var(--brand)" /><span><span class="g-strong">Ne pas lui envoyer d\'e-mails</span><br><span class="g-small g-soft">Ni rappel automatique ni message d\'information. Il reste joignable par téléphone.</span></span></label>' +
      G.formError() + '<div class="row" style="gap:10px;flex-wrap:wrap"><button type="submit" class="btn btn-primary btn-lg">' + icon("check", 18) + (cur ? "Enregistrer" : "Créer le client") + '</button><a class="btn btn-ghost btn-lg" href="' + esc(back[0]) + '">Annuler</a></div>' +
      "</div></form>";
    var form = host.querySelector("#cf"), type = form.elements.type, dup = form.querySelector("#cf-dup");
    function setType(t) {
      type.value = t;
      Array.prototype.forEach.call(form.querySelectorAll("[data-type]"), function (b) { var on = b.getAttribute("data-type") === t; b.classList.toggle("is-active", on); b.setAttribute("aria-checked", on ? "true" : "false"); });
      Array.prototype.forEach.call(form.querySelectorAll("[data-only]"), function (el) { el.hidden = el.getAttribute("data-only") !== t; });
    }
    Array.prototype.forEach.call(form.querySelectorAll("[data-type]"), function (b) { b.addEventListener("click", function () { setType(b.getAttribute("data-type")); }); });
    setType(c.type === "entreprise" ? "entreprise" : "particulier");
    function checkPhone() {
      var raw = form.elements.phone.value, list = GSel.duplicates(raw, cur ? cur.id : null).filter(function (x) { return GSel.canSeeClient(me, x); }), up = CI.phone.upgrade8(raw), html = "";
      if (up) html += G.alert("", "Ancien numéro à 8 chiffres ? Nouveau format : <b>" + esc(CI.phone.format(up)) + '</b>. <button type="button" class="g-link-btn" data-up="' + esc(up) + '">Utiliser ce numéro</button>');
      if (list.length) html += G.alert("warn", "Ce numéro est déjà enregistré pour " + list.slice(0, 3).map(function (x) { return '<a href="' + G.href("clients", [x.id]) + '"><b>' + esc(x.name) + "</b></a>"; }).join(", ") + ". Vérifiez qu'il ne s'agit pas du même client.");
      dup.innerHTML = html;
      var b = dup.querySelector("[data-up]"); if (b) b.addEventListener("click", function () { form.elements.phone.value = CI.phone.format(b.getAttribute("data-up")); checkPhone(); });
    }
    form.elements.phone.addEventListener("input", checkPhone); checkPhone();
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var d = G.readForm(form); if (cur) d.id = cur.id;
      G.busy(form.querySelector("button[type=submit]"), form, function () {
        return GDB.saveClient(d).then(function (saved) {
          UI.toast(cur ? "Fiche enregistrée." : "Client créé.", "success");
          G.go(query && query.suite === "vente" && G.can("sale") ? G.href("vente", [], { c: saved.id }) : G.href("clients", [saved.id]));
        });
      });
    });
  }

  /* ----------------------------------------------------- Formulaire véhicule
     Fenêtre partagée avec la vente au guichet. o : { clientId, vehicle, done(véhicule) } */
  var CAT_NOTE = { vp: "Voiture, 4x4, SUV", tpc: "Marchandises du propriétaire", tpm: "Transport pour des clients", cyclo: "Moto, scooter, tricycle" };
  function vehicleForm(o) {
    var v = o.vehicle || { category: "vp", fuel: "Essence" }, F = G.field, faces = {}, reading = false;
    function catCards(sel) {
      return '<div class="g-cats" style="grid-template-columns:repeat(2,minmax(0,1fr))">' + P.CATEGORIES.map(function (c) {
        return '<button type="button" class="g-catcard' + (c.id === sel ? " is-active" : "") + '" data-cat="' + c.id + '" style="min-height:96px" aria-pressed="' + (c.id === sel) + '"><img src="' + G.photo(G.catPhoto(c.id), true) + '" alt="" loading="lazy" width="320" height="240" />' +
          '<span class="ck">' + icon("check", 15) + '</span><span class="a">' + esc(c.short || c.label) + '</span><span class="b">' + esc(CAT_NOTE[c.id] || "") + "</span></button>";
      }).join("") + "</div>";
    }
    var body = '<div class="g-sheet-h" style="flex-wrap:wrap">' + icon("camera", 22) + '<div style="flex:1;min-width:180px"><div class="g-strong">Lire la carte grise</div><div class="g-small g-soft">Photographiez le recto (et le verso) : les champs se remplissent, vous vérifiez.</div></div>' +
        '<div class="row" style="gap:8px;flex-wrap:wrap"><label class="btn btn-ghost btn-sm" style="cursor:pointer">' + icon("image", 16) + '<span data-face-label="recto">Recto</span><input type="file" accept="image/*" capture="environment" data-face="recto" hidden /></label>' +
        '<label class="btn btn-ghost btn-sm" style="cursor:pointer">' + icon("image", 16) + '<span data-face-label="verso">Verso</span><input type="file" accept="image/*" capture="environment" data-face="verso" hidden /></label>' +
        '<button type="button" class="btn btn-soft btn-sm" data-read disabled>' + icon("sparkles", 16) + "Lire</button></div></div>" +
      '<div id="vf-scan" aria-live="polite"></div>' +
      '<div><div class="g-label" style="margin-bottom:8px">Catégorie du véhicule</div>' + catCards(v.category || "vp") + '<input type="hidden" name="category" value="' + esc(v.category || "vp") + '" /><div class="g-field" data-f="category"><span class="err" role="alert"></span></div></div>' +
      '<div class="g-form">' + F({ name: "brand", label: "Marque", value: v.brand, max: 40, ph: "Ex. : Toyota" }) + F({ name: "model", label: "Modèle", value: v.model, max: 40, opt: true, ph: "Ex. : Corolla" }) +
        F({ name: "plate", label: "Immatriculation", value: v.plate, max: 20, ph: "Ex. : 1234 AB 01", attrs: ' style="text-transform:uppercase"' }) + F({ name: "year", label: "Année de mise en circulation", value: v.year, mode: "numeric", max: 4, opt: true, ph: "Ex. : 2018" }) +
        '<div class="g-form full" data-basis="fiscalPower" style="gap:14px 16px">' + F({ name: "power", label: "Puissance fiscale (CV)", value: v.power, mode: "numeric", max: 2, ph: "Ex. : 8", hint: "Rubrique P.6 de la carte grise." }) +
          F({ name: "fuel", label: "Énergie", type: "select", value: v.fuel || "Essence", options: GDB.FUELS.map(function (f) { return [f, f]; }) }) + "</div>" +
        '<div class="g-form c3 full" data-basis="payloadKg" style="gap:14px 16px">' + F({ name: "payloadKg", label: "Charge utile (kg)", value: v.payloadKg, mode: "numeric", max: 6, ph: "Ex. : 1 000", hint: "CU de la carte grise." }) +
          F({ name: "grossWeightKg", label: "PTAC (kg)", value: "", mode: "numeric", max: 6, opt: true, hint: "Si la CU n'est pas indiquée." }) + F({ name: "emptyWeightKg", label: "Poids à vide (kg)", value: "", mode: "numeric", max: 6, opt: true }) + "</div>" +
        '<div class="g-form full" data-basis="engineCc" style="gap:14px 16px">' + F({ name: "engineCc", label: "Cylindrée (cm³)", value: v.engineCc, mode: "numeric", max: 5, ph: "Ex. : 125", hint: "Rubrique P.1 de la carte grise." }) + "<div></div></div>" +
        F({ name: "vin", label: "Numéro de châssis (VIN)", value: v.vin, max: 30, opt: true, full: true, hint: "Obligatoire pour un véhicule neuf sans immatriculation." }) + "</div>" +
      '<div id="vf-price"></div>';
    return G.formModal({
      title: o.vehicle ? "Modifier le véhicule" : "Ajouter un véhicule", wide: true, body: body, ok: o.vehicle ? "Enregistrer" : "Ajouter le véhicule", icon: "check", noFocus: true,
      onMount: function (form) {
        var scan = form.querySelector("#vf-scan"), price = form.querySelector("#vf-price"), readBtn = form.querySelector("[data-read]");
        function setCat(id) {
          form.elements.category.value = id;
          Array.prototype.forEach.call(form.querySelectorAll("[data-cat]"), function (b) { var on = b.getAttribute("data-cat") === id; b.classList.toggle("is-active", on); b.setAttribute("aria-pressed", on ? "true" : "false"); });
          var cat = P.category(id);
          Array.prototype.forEach.call(form.querySelectorAll("[data-basis]"), function (el) { el.hidden = !cat || el.getAttribute("data-basis") !== cat.basis; });
          preview();
        }
        function preview() {
          var d = G.readForm(form), b = P.band(d);
          if (!b.ok) { price.innerHTML = G.alert("", esc(b.message || "Complétez les informations de la carte grise pour connaître la prime.")); return; }
          var q = P.quote(d, P.defaultMonths(d));
          price.innerHTML = '<div class="g-total"><div><div class="l">Tarif ' + esc(P.INSURER && P.INSURER.name ? P.INSURER.name : "Amas") + " · " + esc(q.bandLabel) + '</div><div class="g-small" style="color:var(--ink-soft);margin-top:4px">' + esc(q.categoryLabel) + " · " + q.months + ' mois, responsabilité civile</div></div><div class="p">' + esc(CI.num(q.price)) + ' <small style="font-size:.8rem;font-weight:600">FCFA</small></div></div>';
        }
        Array.prototype.forEach.call(form.querySelectorAll("[data-cat]"), function (b) { b.addEventListener("click", function () { setCat(b.getAttribute("data-cat")); }); });
        form.addEventListener("input", preview); form.addEventListener("change", preview);
        setCat(v.category || "vp");
        // Lecture de la carte grise
        function note(kind, text) { scan.innerHTML = text ? G.alert(kind, text) : ""; }
        Array.prototype.forEach.call(form.querySelectorAll("[data-face]"), function (inp) {
          inp.addEventListener("change", function () {
            var f = inp.files && inp.files[0], side = inp.getAttribute("data-face"); if (!f) return;
            UI.imageToJpeg(f, 1600, 0.82).then(function (im) {
              faces[side] = im; form.querySelector('[data-face-label="' + side + '"]').textContent = (side === "recto" ? "Recto" : "Verso") + " ✓";
              readBtn.disabled = false; note("", "Photo du " + side + " prête. Ajoutez l'autre face si besoin, puis touchez <b>Lire</b>.");
            }, function () { note("warn", "Cette image n'a pas pu être ouverte. Reprenez la photo."); });
            inp.value = "";
          });
        });
        readBtn.addEventListener("click", function () {
          if (reading) return;
          var list = ["recto", "verso"].filter(function (k) { return faces[k]; }).map(function (k) { return { side: k, blob: faces[k].blob }; });
          if (!list.length || !global.AI) return;
          reading = true; readBtn.disabled = true; note("", '<span class="spinner"></span> Lecture de la carte grise…');
          global.AI.readVehicleCard(list, {}).then(function (res) {
            reading = false; readBtn.disabled = false;
            if (!res || res.source === "none" || !res.fields) return note("warn", "La lecture automatique n'est pas disponible ici. Saisissez les informations de la carte grise.");
            var f = res.fields, cat = P.categoryFromCard(f), filled = 0;
            if (cat === "tpv") note("warn", "Carte lue : véhicule de transport de personnes (taxi, minibus). Cette catégorie n'a pas de grille dans l'application : contactez la compagnie.");
            else if (cat && P.category(cat)) setCat(cat);
            ["brand", "model", "plate", "year", "vin", "power", "payloadKg", "grossWeightKg", "emptyWeightKg", "engineCc"].forEach(function (k) {
              if (f[k] != null && f[k] !== "" && form.elements[k]) { form.elements[k].value = f[k]; filled++; }
            });
            if (f.fuel && form.elements.fuel) form.elements.fuel.value = P.fuelKey(f.fuel) === "diesel" ? "Diesel" : (GDB.FUELS.indexOf(f.fuel) >= 0 ? f.fuel : "Essence");
            preview();
            if (cat !== "tpv") note(filled ? "ok" : "warn", filled ? "<b>Carte lue.</b> Vérifiez chaque champ avant d'enregistrer : la lecture automatique peut se tromper." : "Aucune information lisible sur la photo. Reprenez-la bien à plat et sans reflet, ou saisissez les champs.");
          }, function (e) { reading = false; readBtn.disabled = false; note("warn", esc((e && e.message) || "La lecture a échoué.") + " Vous pouvez remplir les champs à la main."); });
        });
      },
      submit: function (d) { if (o.vehicle) d.id = o.vehicle.id; return GDB.saveVehicle(o.clientId, d); },
      done: function (saved) { UI.toast(o.vehicle ? "Véhicule enregistré." : "Véhicule ajouté.", "success"); if (o.done) o.done(saved); else G.refresh(); }
    });
  }

  /* ------------------------------------------------------------ Note / rappel */
  function noteForm(clientId, opts) {
    opts = opts || {};
    var kinds = Object.keys(GConf.KINDS).filter(function (k) { return k !== "relance"; }).map(function (k) { return [k, GConf.KINDS[k]]; });
    return G.formModal({
      title: "Ajouter à l'historique", ok: "Enregistrer", icon: "check",
      body: G.field({ name: "kind", label: "Nature", type: "select", value: opts.kind || "note", options: kinds }) +
        G.field({ name: "note", label: "Note", type: "textarea", rows: 4, max: 2000, ph: "Ce qui a été dit ou fait, ce qu'il reste à faire." }) +
        G.field({ name: "followUpAt", label: "Me le rappeler le", type: "date", opt: true, attrs: ' min="' + CI.dayKey(new Date()) + '"', hint: "Le rappel apparaîtra sur le tableau de bord ce jour-là." }),
      submit: function (d) { return GDB.addInteraction({ clientId: clientId, contractId: opts.contractId || null, kind: d.kind, note: d.note, followUpAt: d.followUpAt || null }); },
      done: function () { UI.toast("Ajouté à l'historique.", "success"); G.refresh(); }
    });
  }

  /* --------------------------------------------------------------------- Vue */
  var fileActions = {
    "veh-add": function () { vehicleForm({ clientId: G.route().args[0] }); },
    "veh-edit": function (el) { var v = GSel.vehicle(el.getAttribute("data-id")); if (v) vehicleForm({ clientId: v.clientId, vehicle: v }); },
    "veh-del": function (el) {
      var v = GSel.vehicle(el.getAttribute("data-id")); if (!v) return;
      UI.confirm({ title: "Supprimer ce véhicule ?", body: "<p>" + esc(GSel.vehicleLabel(v)) + (v.plate ? " · " + esc(v.plate) : "") + " sera retiré de la fiche.</p>", okLabel: "Supprimer", danger: true }).then(function (ok) {
        if (ok) GDB.deleteVehicle(v.id).then(function () { UI.toast("Véhicule supprimé.", "success"); G.refresh(); }, function (e) { G.showError(null, e); });
      });
    },
    note: function () { noteForm(G.route().args[0]); },
    "tl-more": function () { tlShown += 20; G.refresh(); },
    "email-open": function (el) { G.showEmail(el.getAttribute("data-id")); },
    "followup-done": function (el) { G.busy(el, null, function () { return GDB.doneFollowUp(el.getAttribute("data-id")).then(function () { UI.toast("Rappel classé.", "success"); G.refresh(); }); }); },
    "toggle-reminder": function (el) {
      var c = GSel.client(G.route().args[0]); if (!c) return;
      var d = {}; Object.keys(c).forEach(function (k) { d[k] = c[k]; }); d.noReminder = !c.noReminder;
      G.busy(el, null, function () { return GDB.saveClient(d).then(function () { UI.toast(d.noReminder ? "Ce client ne sera plus relancé." : "Ce client sera de nouveau relancé.", "success"); G.refresh(); }); });
    },
    "client-del": function () {
      var c = GSel.client(G.route().args[0]); if (!c) return;
      UI.confirm({ title: "Supprimer la fiche ?", body: "<p>La fiche de <b>" + esc(c.name) + "</b>, ses véhicules et son historique seront supprimés. Cette action est définitive.</p>", okLabel: "Supprimer la fiche", danger: true }).then(function (ok) {
        if (ok) GDB.deleteClient(c.id).then(function () { UI.toast("Fiche supprimée.", "success"); G.go("#clients"); }, function (e) { G.showError(null, e); });
      });
    },
    receipt: function (el) { if (G.docReceipt) G.docReceipt(el.getAttribute("data-id"), el); }
  };
  G.views.clients = {
    title: function (args) {
      if (args[0] === "nouveau") return "Nouveau client";
      var c = args[0] ? GSel.client(args[0]) : null;
      return c && GSel.canSeeClient(GDB.me, c) ? c.name : "Clients";
    },
    render: function (host, args, query) {
      G.views.clients.actions = args[0] && args[0] !== "nouveau" && args[1] !== "modifier" ? fileActions : listActions;
      if (args[0] === "nouveau") return clientForm(host, null, query);
      if (args[0] && args[1] === "modifier") return clientForm(host, args[0], query);
      if (args[0]) return renderFile(host, args[0]);
      renderList(host, args, query);
    },
    actions: listActions
  };
  G.vehicleForm = vehicleForm; G.noteForm = noteForm; G.plural = plural; G.select = select;
})(window);
