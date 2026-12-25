/* ==========================================================================
   Amas Assurances — Gestion : contrats
   Liste filtrable et fiche d'un contrat (documents, références de la
   compagnie, annulation, historique des relances).
   ========================================================================== */
(function (global) {
  "use strict";
  var G = global.G, UI = global.UI, CI = global.CI, GDB = global.GDB, GSel = global.GSel, GConf = global.GConf, P = global.PRICING;
  var esc = G.esc, icon = G.icon;
  var STATES = [["", "Tous les états"], ["active", "En cours"], ["upcoming", "À venir"], ["expired", "Terminés"], ["cancelled", "Annulés"]];
  var PERIODS = [["", "Toutes les dates"], ["mois", "Émis ce mois-ci"], ["30", "Émis depuis 30 jours"], ["90", "Émis depuis 90 jours"], ["an", "Émis cette année"]];
  var PAGE = 40, view = { q: "", s: "", ch: "", by: "", p: "", n: PAGE };

  function scoped() { return GSel.inScope(GDB.me, GDB.data.contracts); }
  function rowsOf() {
    return scoped().map(function (c) {
      var cl = GSel.client(c.clientId), v = GSel.vehicle(c.vehicleId);
      return { c: c, cl: cl, v: v, st: GSel.contractState(c), key: CI.fold(c.number + " " + (cl ? cl.name : "") + " " + (c.policyNumber || "") + " " + (c.attestationNumber || "")), plate: CI.plateKey(v && v.plate) };
    }).filter(function (r) { return r.cl; });
  }
  function filtered(rows) {
    var q = CI.fold(view.q).trim(), qp = CI.plateKey(view.q), now = new Date(), from = null;
    if (view.p === "mois") from = new Date(now.getFullYear(), now.getMonth(), 1);
    else if (view.p === "an") from = new Date(now.getFullYear(), 0, 1);
    else if (view.p) from = CI.addDays(CI.startOfDay(now), -(+view.p));
    return rows.filter(function (r) {
      if (view.s && r.st !== view.s) return false;
      if (view.ch && (r.c.channel || "en_ligne") !== view.ch) return false;
      if (view.by && (r.c.soldBy || "online") !== view.by) return false;
      if (from && new Date(r.c.createdAt) < from) return false;
      return !q || r.key.indexOf(q) >= 0 || (qp.length >= 3 && r.plate.indexOf(qp) >= 0);
    }).sort(function (a, b) { return new Date(b.c.createdAt) - new Date(a.c.createdAt); });
  }
  function rowHtml(r) {
    var c = r.c;
    return '<tr class="is-link" tabindex="0" data-go="' + G.href("contrats", [c.id]) + '"><td class="c-main"><span class="g-strong g-num">' + esc(c.number) + '</span><div class="g-tiny muted">' + esc(GConf.CHANNEL_LABELS[c.channel] || "En ligne") + " · émis le " + esc(CI.fdate(c.createdAt)) + "</div></td>" +
      '<td class="c-main"><div class="g-who">' + G.avatar(r.cl.name, "sm") + '<div class="t"><span class="n">' + esc(r.cl.name) + '</span><span class="d">' + esc(GSel.vehicleLabel(r.v)) + (r.v && r.v.plate ? " · " + esc(r.v.plate) : "") + "</span></div></div></td>" +
      '<td data-l="Période" class="g-small g-num g-nowrap">' + esc(CI.fdate(c.startDate)) + " → " + esc(CI.fdate(c.endDate)) + '<div class="g-tiny muted">' + c.months + " mois</div></td>" +
      '<td data-l="Prime TTC" class="g-right">' + (c.channel === "reprise" ? '<span class="muted g-small">souscrit ailleurs</span>' : G.money(c.price)) + "</td>" +
      '<td class="c-end">' + G.contractPill(c) + "</td></tr>";
  }
  function renderList(host) {
    var admin = GDB.me.role === "admin", rows = rowsOf(), shown = [];
    var active = rows.filter(function (r) { return r.st === "active"; }).length;
    host.innerHTML = G.head({ photo: "signature", pos: "50% 55%", title: "Contrats",
        sub: "<b>" + rows.length + "</b> contrat" + (rows.length > 1 ? "s" : "") + " · <b>" + active + "</b> en cours de garantie",
        actions: (G.can("sale") ? '<a class="btn btn-primary" href="#vente">' + icon("plus", 18) + "Nouvelle vente</a>" : "") +
          (G.can("export") ? '<button type="button" class="btn btn-ghost" data-act="export">' + icon("download", 18) + "Exporter</button>" : "") }) +
      '<div class="g-toolbar"><div class="g-filter">' + icon("search", 18) + '<input type="search" id="ct-q" placeholder="N° de contrat, client, immatriculation…" value="' + esc(view.q) + '" aria-label="Filtrer les contrats" autocomplete="off" /></div>' +
      G.select("ct-s", STATES, view.s, "Filtrer par état") +
      G.select("ct-ch", [["", "Tous les canaux"], ["guichet", "Agence"], ["en_ligne", "En ligne"], ["reprise", "Reprises"]], view.ch, "Filtrer par canal") +
      G.select("ct-p", PERIODS, view.p, "Filtrer par date d'émission") +
      (admin ? G.select("ct-by", [["", "Tous les vendeurs"]].concat(GSel.team().map(function (u) { return [u.id, u.name]; })).concat([["online", "Souscriptions en ligne"]]), view.by, "Filtrer par vendeur") : "") + "</div>" +
      '<div class="g-card"><div class="g-table-wrap"><table class="g-table is-cards"><thead><tr><th>Contrat</th><th>Client et véhicule</th><th>Période</th><th class="g-right">Prime TTC</th><th>État</th></tr></thead><tbody id="ct-body"></tbody></table></div><div id="ct-more"></div></div>' +
      '<p class="g-tiny muted" id="ct-count" style="margin-top:10px" aria-live="polite"></p>';
    var body = host.querySelector("#ct-body"), more = host.querySelector("#ct-more"), count = host.querySelector("#ct-count");
    function draw() {
      shown = filtered(rows);
      var part = shown.slice(0, view.n), total = 0;
      shown.forEach(function (r) { if (r.c.channel !== "reprise" && r.st !== "cancelled") total += r.c.price; });
      body.innerHTML = part.length ? part.map(rowHtml).join("") : '<tr><td colspan="5">' + (rows.length
        ? G.empty("search", "Aucun contrat ne correspond", "Modifiez la recherche ou les filtres.", '<button type="button" class="btn btn-ghost btn-sm" data-act="clear">Effacer les filtres</button>')
        : G.empty("file", "Aucun contrat pour le moment", "La première vente apparaîtra ici.", G.can("sale") ? '<a class="btn btn-primary" href="#vente">Nouvelle vente</a>' : "")) + "</td></tr>";
      more.innerHTML = shown.length > part.length ? '<div class="g-more"><button type="button" class="btn btn-ghost btn-sm" data-act="more">Afficher ' + Math.min(PAGE, shown.length - part.length) + " contrats de plus</button></div>" : "";
      count.textContent = G.plural(shown.length, "contrat") + (shown.length !== rows.length ? " sur " + rows.length : "") + " · " + CI.fcfa(total) + " de primes TTC (hors reprises et annulations).";
    }
    function bind(id, key) { var el = host.querySelector("#" + id); if (el) el.addEventListener("change", function () { view[key] = el.value; view.n = PAGE; draw(); }); }
    host.querySelector("#ct-q").addEventListener("input", function (e) { view.q = e.target.value; view.n = PAGE; draw(); });
    bind("ct-s", "s"); bind("ct-ch", "ch"); bind("ct-by", "by"); bind("ct-p", "p");
    listActions.more = function () { view.n += PAGE; draw(); };
    listActions.clear = function () { view = { q: "", s: "", ch: "", by: "", p: "", n: PAGE }; G.render(); };
    listActions["export"] = function (el) {
      G.busy(el, null, function () {
        return G.exportCsv("contrats", ["Contrat", "Client", "Téléphone", "Véhicule", "Immatriculation", "Catégorie", "Durée (mois)", "Effet", "Échéance", "Prime nette", "Prime TTC", "Canal", "Vendeur", "État", "Émis le", "Police n°", "Attestation n°"],
          shown.map(function (r) {
            var c = r.c, rw = GSel.rowsOf(c);
            return [c.number, r.cl.name, CI.phone.format(r.cl.phone), GSel.vehicleLabel(r.v), r.v ? r.v.plate : "", (c.tariff && c.tariff.categoryLabel) || "", c.months, CI.fdate(c.startDate), CI.fdate(c.endDate), rw.nette, c.price,
              GConf.CHANNEL_LABELS[c.channel] || "En ligne", GSel.staffName(c.soldBy), ({ active: "En cours", upcoming: "À venir", expired: "Terminé", cancelled: "Annulé" })[r.st], CI.fdate(c.createdAt), c.policyNumber || "", c.attestationNumber || ""];
          }));
      });
    };
    draw();
  }
  var listActions = {};

  /* ------------------------------------------------------------------- Fiche */
  function linesHtml(c) {
    var r = GSel.rowsOf(c), L = P.ROW_LABELS, out = "";
    [["rc", L.rc], ["dr", L.dr], ["ipt", L.ipt], ["nette", L.nette], ["acc", L.acc], ["taxe", L.taxe], ["cedeao", L.cedeao], ["fga", L.fga]].forEach(function (k) {
      if (r[k[0]]) out += "<div><span>" + esc(k[1]) + '</span><span class="g-num">' + esc(CI.num(r[k[0]])) + "</span></div>";
    });
    return '<div class="g-lines">' + out + '<div class="tot"><span>Prime TTC</span><span class="g-num">' + esc(CI.num(c.price)) + " FCFA</span></div></div>";
  }
  function renderFile(host, id) {
    var me = GDB.me, c = GSel.contract(id), cl = c ? GSel.client(c.clientId) : null;
    if (!c || !cl || !GSel.canSeeClient(me, cl)) { host.innerHTML = G.empty("file", "Contrat introuvable", "Ce contrat n'existe pas ou ne fait pas partie de votre portefeuille.", '<a class="btn btn-primary" href="#contrats">Retour aux contrats</a>'); return; }
    var v = GSel.vehicle(c.vehicleId), st = GSel.contractState(c), pays = GDB.data.payments.filter(function (p) { return p.contractId === c.id; }), pay = pays[0] || null;
    var reprise = c.channel === "reprise", prev = c.renewedFrom ? GSel.contract(c.renewedFrom) : null, next = GSel.successor(c), last = GSel.lastContract(c.vehicleId);
    var days = CI.daysLeft(c.endDate), isLast = last && last.id === c.id, rel = GSel.relancesOf(c.id), rem = c.remittanceId ? GDB.data.remittances.filter(function (x) { return x.id === c.remittanceId; })[0] : null;
    var canDoc = !reprise && st !== "cancelled" && pay && GSel.paid(pay), wa = cl.whatsapp || cl.phone;
    var btns = "";
    if (canDoc) btns += '<button type="button" class="g-qbtn call" data-act="doc-att" data-id="' + esc(c.id) + '">' + icon("download", 18) + "Attestation (PDF)</button>";
    if (pay && GSel.paid(pay)) btns += '<button type="button" class="g-qbtn" data-act="doc-rec" data-id="' + esc(pay.id) + '">' + icon("receipt", 18) + "Reçu (PDF)</button>";
    if (canDoc) btns += '<button type="button" class="g-qbtn wa" data-act="ext" data-url="' + esc(CI.phone.wa(wa, G.thanksMessage(c))) + '" data-title="WhatsApp — ' + esc(cl.name) + '" data-display="' + esc(CI.phone.format(wa)) + '">' + icon("whatsapp", 18) + "Envoyer au client</button>";
    if (isLast && st !== "cancelled" && days <= GDB.RENEW_WINDOW && G.can("sale")) btns += '<a class="g-qbtn" href="' + G.href("vente", [], { c: cl.id, v: c.vehicleId }) + '">' + icon("refresh", 18) + "Renouveler</a>";
    if (isLast && st !== "cancelled" && days <= 30 && G.can("relance")) btns += '<button type="button" class="g-qbtn" data-act="relance" data-id="' + esc(c.id) + '">' + icon("send", 18) + "Relancer</button>";
    if (st === "active" && G.can("claims")) btns += '<a class="g-qbtn" href="' + G.href("sinistres", ["nouveau"], { ct: c.id }) + '">' + icon("warning", 18) + "Déclarer un sinistre</a>";

    var html = '<a class="g-back" href="#contrats">' + icon("chevronLeft", 16) + "Contrats</a>" +
      '<div class="g-card"><div class="g-hero">' + G.vehThumb(v, "m") + '<div class="t"><div class="g-over" style="margin-bottom:4px">Contrat ' + esc(GConf.CHANNEL_LABELS[c.channel] || "En ligne") + "</div><h2 class=\"g-num\">" + esc(c.number) + '</h2><div class="m">' + G.contractPill(c) +
        (st === "active" || st === "upcoming" ? G.duePill(days) : "") + '<a href="' + G.href("clients", [cl.id]) + '"><b>' + esc(cl.name) + "</b></a><span>" + esc(GSel.vehicleLabel(v)) + (v && v.plate ? " · " + esc(v.plate) : "") + "</span></div></div>" +
        (btns ? '<div class="g-quick">' + btns + "</div>" : "") + "</div></div>";
    if (st === "cancelled") html += '<div style="margin-top:14px">' + G.alert("bad", "<b>Contrat annulé le " + esc(CI.fdate(c.cancelledAt)) + "</b> par " + esc(GSel.staffName(c.cancelledBy)) + ". Motif : " + esc(c.cancelReason || "non précisé") + "." + (pay && !GSel.paid(pay) ? " Prime remboursée au client." : ""), "ban") + "</div>";
    if (reprise) html += '<div style="margin-top:14px">' + G.alert("", "Contrat <b>souscrit ailleurs</b> et repris pour suivre l'échéance. Amas Assurances n'a rien encaissé et n'émet pas d'attestation pour ce contrat.") + "</div>";
    if (c.lost) html += '<div style="margin-top:14px">' + G.alert("warn", "<b>Non renouvelé.</b> " + esc(c.lost.reason || "") + " (noté le " + esc(CI.fdate(c.lost.at)) + " par " + esc(GSel.staffName(c.lost.by)) + ").") + "</div>";
    if (st !== "cancelled" && !reprise && (!pay || !GSel.paid(pay))) html += '<div style="margin-top:14px">' + G.alert("warn", "Aucun encaissement confirmé pour ce contrat : l'attestation ne peut pas être émise.") + "</div>";

    var ti = c.tariff || {}, left = '<div class="g-card"><div class="g-card-h"><h3>Garantie</h3></div><div class="g-card-b">' + G.dl([
        ["Garantie", c.coverageName || "Responsabilité civile"], ["Durée", c.months + " mois"], ["Prise d'effet", CI.fdate(c.startDate)], ["Échéance", CI.fdate(c.endDate) + " inclus"],
        ["Catégorie", ti.categoryLabel], ["Tranche tarifaire", ti.bandLabel], ["Garanties incluses", (c.guarantees || []).join(", ")], ["Franchise", c.franchise ? CI.fcfa(c.franchise) : "Aucune"]
      ]) + "</div></div>" +
      '<div class="g-card"><div class="g-card-h"><h3>Références de la compagnie</h3>' + (st !== "cancelled" && G.can("sale") ? '<button type="button" class="btn btn-soft btn-sm" data-act="refs">' + icon("edit", 16) + "Modifier</button>" : "") + '</div><div class="g-card-b">' +
        G.dl([["Compagnie", (GSel.settings().company && GSel.settings().company.name) || c.insurer], ["Police n°", c.policyNumber], ["Attestation n°", c.attestationNumber]], "c3") +
        '<p class="g-tiny muted" style="margin-top:12px">Usage interne : numéros de la police et de l\'attestation de la compagnie partenaire.</p></div></div>' +
      '<div class="g-card"><div class="g-card-h"><h3>Suivi</h3></div><div class="g-card-b">' + G.dl([
        ["Émis le", CI.fstamp(c.createdAt)], [reprise ? "Saisi par" : "Vendu par", GSel.staffName(c.soldBy)],
        ["Contrat précédent", prev ? '<a href="' + G.href("contrats", [prev.id]) + '"><b>' + esc(prev.number) + "</b></a>" : "", true],
        ["Renouvelé par", next ? '<a href="' + G.href("contrats", [next.id]) + '"><b>' + esc(next.number) + "</b></a> à effet du " + esc(CI.fdate(next.startDate)) : "", true],
        ["Relances", rel.length ? G.plural(rel.length, "relance") + ", la dernière le " + CI.fdate(rel[0].createdAt) : "Aucune"],
        ["Code de vérification", reprise ? "" : c.verifyToken]
      ]) + (canDoc ? '<div style="margin-top:14px"><a class="btn btn-ghost btn-sm" href="' + esc(global.Docs.verifyUrl(c)) + '" target="_blank" rel="noopener">' + icon("qr", 16) + "Ouvrir la page de vérification</a></div>" : "") + "</div></div>";

    var right = '<div class="g-card"><div class="g-card-h"><h3>Prime</h3>' + (reprise ? '<span class="g-pill plain">Tarif de la grille</span>' : "") + '</div><div class="g-card-b g-stack">' + linesHtml(c) +
        (pays.length ? '<div class="g-list" style="border:1px solid var(--border);border-radius:14px;overflow:hidden">' + pays.map(function (p) {
          var m = CI.payMethod(p.method), ok = GSel.paid(p);
          return '<div class="g-row">' + '<span class="t"><span class="n">' + esc(m.label) + (ok ? "" : ' <span class="g-pill is-late plain">' + esc(p.status) + "</span>") + '</span><span class="d">' + esc(CI.fstamp(p.createdAt)) + (p.reference ? " · réf. " + esc(p.reference) : "") + " · " + esc(GSel.staffName(p.receivedBy)) + '</span></span><span class="e">' + G.money(p.amount) + "</span></div>";
        }).join("") + "</div>" : (reprise ? "" : '<p class="g-small g-soft">Aucun encaissement enregistré.</p>')) + "</div></div>";
    if (me.role === "admin" && !reprise && st !== "cancelled") {
      var com = GSel.commissionOf(c);
      right += '<div class="g-card"><div class="g-card-h"><h3>Commission et reversement</h3></div><div class="g-card-b">' + G.dl([
        ["Commission", CI.fcfa(com)], ["Net à reverser", CI.fcfa(c.price - com)],
        ["Reversement", rem ? '<a href="' + G.href("reversements", [rem.id]) + '"><b>' + esc(rem.reference) + "</b></a> du " + esc(CI.fdate(rem.paidAt)) : '<span class="g-pill is-week">À reverser</span>', true]
      ], "c3") + "</div></div>";
    }
    if (rel.length) right += '<div class="g-card"><div class="g-card-h"><h3>Relances</h3></div><div class="g-card-b"><div class="g-tl">' + rel.map(function (i) {
      var out = i.outcome && GConf.OUTCOMES[i.outcome];
      return '<div class="g-tl-i ' + (out && out.tone === "success" ? "ok" : out && out.tone === "danger" ? "bad" : "sky") + '"><span class="b">' + icon(i.channel === "whatsapp" ? "whatsapp" : i.channel === "appel" ? "phone" : "send", 13) + '</span><div class="h">' + esc(GConf.CHANNELS[i.channel] || "Relance") + (out ? " · " + esc(out.label) : "") +
        '</div><div class="w">' + esc(CI.fstamp(i.createdAt)) + " · " + esc(GSel.staffName(i.createdBy)) + "</div>" + (i.note ? '<div class="x">' + esc(i.note) + "</div>" : "") + "</div>";
    }).join("") + "</div></div></div>";
    if (G.can("contracts.cancel") && st !== "cancelled") right += '<div class="g-card"><div class="g-card-b"><div class="row-between" style="gap:12px;flex-wrap:wrap"><div><div class="g-strong">Annuler ce contrat</div><div class="g-small g-soft">' +
      (c.remittanceId ? "Déjà reversé à la compagnie : l'annulation se traite avec elle." : "Erreur de saisie ou résiliation : le contrat reste dans l'historique, marqué annulé.") + '</div></div><button type="button" class="btn btn-danger btn-sm" data-act="cancel"' + (c.remittanceId ? " disabled" : "") + ">" + icon("ban", 16) + "Annuler le contrat</button></div></div></div>";
    host.innerHTML = html + '<div class="g-grid c2" style="margin-top:16px;align-items:start"><div class="g-stack">' + left + '</div><div class="g-stack">' + right + "</div></div>";
  }
  var fileActions = {
    "doc-att": function (el) { G.docAttestation(el.getAttribute("data-id"), el); },
    "doc-rec": function (el) { G.docReceipt(el.getAttribute("data-id"), el); },
    refs: function () {
      var c = GSel.contract(G.route().args[0]); if (!c) return;
      G.formModal({ title: "Références de la compagnie", body: '<p class="g-small g-soft">Recopiez les numéros de l\'attestation officielle remise au client.</p>' +
          G.field({ name: "policyNumber", label: "N° de police", value: c.policyNumber, max: 60, opt: true }) + G.field({ name: "attestationNumber", label: "N° d'attestation", value: c.attestationNumber, max: 60, opt: true }),
        submit: function (d) { return GDB.setContractRefs(c.id, d.policyNumber, d.attestationNumber); },
        done: function () { UI.toast("Références enregistrées.", "success"); G.refresh(); } });
    },
    cancel: function () {
      var c = GSel.contract(G.route().args[0]); if (!c) return;
      var pay = GSel.paymentOfContract(c.id);
      G.formModal({ title: "Annuler le contrat " + c.number, ok: "Annuler le contrat", danger: true, cancel: "Fermer",
        body: G.alert("warn", "L'annulation est définitive. Le véhicule ne sera plus couvert par ce contrat et la page de vérification l'indiquera.") +
          G.field({ name: "reason", label: "Motif de l'annulation", type: "textarea", rows: 3, max: 200, ph: "Ex. : erreur de saisie, paiement non reçu, véhicule vendu…" }) +
          (pay && GSel.paid(pay) ? '<label class="row" style="gap:10px;cursor:pointer;align-items:flex-start"><input type="checkbox" name="refunded" style="width:20px;height:20px;margin-top:2px;accent-color:var(--brand)" /><span><span class="g-strong">La prime de ' + esc(CI.fcfa(pay.amount)) + ' a été remboursée au client</span><br><span class="g-small g-soft">L\'encaissement sortira alors de la caisse.</span></span></label>' : ""),
        submit: function (d) { return GDB.cancelContract(c.id, d.reason, !!d.refunded); },
        done: function () { UI.toast("Contrat annulé.", "success"); G.refresh(); } });
    }
  };
  G.views.contrats = {
    title: function (args) { var c = args[0] ? GSel.contract(args[0]) : null; return c ? "Contrat " + c.number : "Contrats"; },
    render: function (host, args) { G.views.contrats.actions = args[0] ? fileActions : listActions; if (args[0]) renderFile(host, args[0]); else renderList(host); },
    actions: listActions
  };
})(window);
