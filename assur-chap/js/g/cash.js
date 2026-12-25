/* ==========================================================================
   Amas Assurances — Gestion : caisse et reversements
   Caisse : encaissements par période, par mode de paiement et par encaisseur.
   Reversements (gérant) : primes à reverser à la compagnie partenaire,
   commission déduite, avec bordereau.
   ========================================================================== */
(function (global) {
  "use strict";
  var G = global.G, UI = global.UI, CI = global.CI, GDB = global.GDB, GSel = global.GSel, GConf = global.GConf;
  var esc = G.esc, icon = G.icon;
  var cv = { p: "jour", from: "", to: "", method: "", by: "", limit: 60 }, hist = 12;
  var PERIODS = [["jour", "Aujourd'hui"], ["hier", "Hier"], ["semaine", "7 jours"], ["mois", "Ce mois"], ["mois_prec", "Mois dernier"], ["perso", "Période"]];
  var MOBILE = { wave: 1, orange: 1, mtn: 1, moov: 1 };
  var REMIT = [["virement", "Virement bancaire"], ["cheque", "Chèque"], ["especes", "Espèces"], ["mobile", "Mobile money"]];

  function range() {
    var now = new Date();
    if (cv.p === "hier") { var y = CI.addDays(now, -1); return { from: y, to: y }; }
    if (cv.p === "semaine") return { from: CI.addDays(now, -6), to: now };
    if (cv.p === "mois") return GSel.monthRange(now);
    if (cv.p === "mois_prec") return { from: new Date(now.getFullYear(), now.getMonth() - 1, 1), to: new Date(now.getFullYear(), now.getMonth(), 0) };
    if (cv.p === "perso") {
      var f = CI.fromDayKey(cv.from), t = CI.fromDayKey(cv.to);
      if (f && t && !isNaN(f) && !isNaN(t) && f <= t) return { from: f, to: t };
      return GSel.monthRange(now);
    }
    return { from: now, to: now };
  }
  function rangeLabel(r) { return CI.dayKey(r.from) === CI.dayKey(r.to) ? "le " + CI.fdate(r.from) : "du " + CI.fdate(r.from) + " au " + CI.fdate(r.to); }
  function cashier(p) { return p.receivedBy ? GSel.staffName(p.receivedBy) : "En ligne"; }

  /* ---------------------------------------------------------------- Caisse */
  function render(host) {
    var me = GDB.me, all = G.can("cash.all"), r = range(), data = GSel.cash(me, r, { method: cv.method, by: all ? cv.by : "" });
    var cashAmt = 0, mobile = 0;
    data.byMethod.forEach(function (m) { if (m.method === "especes") cashAmt += m.amount; if (MOBILE[m.method]) mobile += m.amount; });
    if (cv.p === "perso" && (!cv.from || !cv.to)) { cv.from = CI.dayKey(r.from); cv.to = CI.dayKey(r.to); }
    var methods = [["", "Tous les modes"]].concat(CI.PAY_METHODS.map(function (m) { return [m.id, m.label]; }));
    var staff = [["", "Toute l'équipe"]].concat(GSel.team().map(function (u) { return [u.id, u.name]; })).concat([["online", "Paiements en ligne"]]);
    var rows = data.list.slice(0, cv.limit).map(function (p) {
      var c = GSel.contract(p.contractId), cl = GSel.client(p.clientId), m = CI.payMethod(p.method);
      return "<tr><td class=\"c-main\"><div class=\"g-who\">" + G.avatar(cl ? cl.name : "?") + '<div class="t">' + (cl ? '<a class="n" href="' + G.href("clients", [cl.id]) + '">' + esc(cl.name) + "</a>" : '<span class="n">Client supprimé</span>') +
          '<span class="d">' + (c ? '<a href="' + G.href("contrats", [c.id]) + '">' + esc(c.number) + "</a>" : "") + "</span></div></div></td>" +
        '<td data-l="Date" class="g-nowrap g-small"><span class="g-num">' + esc(CI.fdateShort(p.createdAt)) + " · " + esc(CI.ftime(p.createdAt)) + "</span></td>" +
        '<td data-l="Mode"><span class="g-pay"><i style="background:' + esc(m.tone) + '"></i>' + esc(m.label) + "</span>" + (p.reference ? '<div class="g-tiny muted">réf. ' + esc(p.reference) + "</div>" : "") + "</td>" +
        '<td data-l="Encaissé par" class="g-small">' + esc(cashier(p)) + "</td>" +
        '<td data-l="Montant" class="g-right g-strong g-nowrap"><span class="g-num">' + esc(CI.num(p.amount)) + "</span> FCFA</td>" +
        '<td class="c-end"><button type="button" class="btn btn-ghost btn-sm" data-act="receipt" data-id="' + esc(p.id) + '">' + icon("download", 15) + "Reçu</button></td></tr>";
    }).join("");
    var split = data.total ? '<div class="g-split-bar" style="margin-top:4px">' + data.byMethod.map(function (m) { return '<i style="width:' + (m.amount / data.total * 100) + "%;background:" + esc(CI.payMethod(m.method).tone) + '"></i>'; }).join("") + "</div>" +
      '<div class="g-legend">' + data.byMethod.map(function (m) { var pm = CI.payMethod(m.method); return '<span><i style="background:' + esc(pm.tone) + '"></i>' + esc(pm.label) + ' <b class="g-num">' + esc(CI.num(m.amount)) + "</b> <span class=\"muted\">(" + m.count + ")</span></span>"; }).join("") + "</div>" : "";
    host.innerHTML = G.head({ title: "Caisse", sub: "Encaissements " + esc(rangeLabel(r)) + (all ? "" : " — vos encaissements"),
        actions: '<button type="button" class="btn btn-ghost" data-act="print">' + icon("printer", 18) + "Imprimer</button>" + (G.can("export") ? '<button type="button" class="btn btn-ghost" data-act="export">' + icon("download", 18) + "Exporter</button>" : "") }) +
      '<div class="g-tabs" role="tablist">' + PERIODS.map(function (p) { return '<button type="button" class="g-tab' + (p[0] === cv.p ? " is-active" : "") + '" role="tab" aria-selected="' + (p[0] === cv.p) + '" data-act="period" data-id="' + p[0] + '">' + esc(p[1]) + "</button>"; }).join("") + "</div>" +
      '<div class="g-toolbar">' + (cv.p === "perso" ? '<label class="g-daterange"><span>Du</span><input type="date" id="cs-from" value="' + esc(cv.from) + '" max="' + esc(CI.dayKey(new Date())) + '" /></label><label class="g-daterange"><span>au</span><input type="date" id="cs-to" value="' + esc(cv.to) + '" max="' + esc(CI.dayKey(new Date())) + '" /></label>' : "") +
        G.select("cs-method", methods, cv.method, "Mode de paiement") + (all ? G.select("cs-by", staff, cv.by, "Encaissé par") : "") + "</div>" +
      '<div class="g-kpis">' + G.kpi({ label: "Encaissé", value: esc(CI.num(data.total)), unit: "FCFA", icon: "cash", cls: "is-ok", sub: G.plural(data.count, "encaissement") }) +
        G.kpi({ label: "Espèces", value: esc(CI.num(cashAmt)), unit: "FCFA", icon: "wallet", cls: cashAmt ? "is-today" : "", sub: "à contrôler en caisse" }) +
        G.kpi({ label: "Mobile money", value: esc(CI.num(mobile)), unit: "FCFA", icon: "phone", cls: "is-sky", sub: "Wave, Orange, MTN, Moov" }) +
        G.kpi({ label: "Montant moyen", value: esc(CI.num(data.count ? Math.round(data.total / data.count) : 0)), unit: "FCFA", icon: "chart", sub: "par encaissement" }) + "</div>" +
      (split ? '<div class="g-card" style="margin-top:16px"><div class="g-card-h"><h3>Répartition par mode de paiement</h3></div><div class="g-card-b">' + split + "</div></div>" : "") +
      '<div class="g-card" style="margin-top:16px"><div class="g-table-wrap"><table class="g-table is-cards"><thead><tr><th>Client</th><th>Date</th><th>Mode</th><th>Encaissé par</th><th class="g-right">Montant</th><th></th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="6">' + G.empty("cash", "Aucun encaissement", "Aucun paiement enregistré " + rangeLabel(r) + (cv.method || cv.by ? " avec ces filtres." : "."), G.can("sale") ? '<a class="btn btn-primary" href="#vente">' + icon("plus", 18) + "Nouvelle vente</a>" : "") + "</td></tr>") +
      "</tbody>" + (data.count ? '<tfoot><tr><td colspan="4">Total ' + esc(rangeLabel(r)) + '</td><td class="g-right g-nowrap"><span class="g-num">' + esc(CI.num(data.total)) + "</span> FCFA</td><td></td></tr></tfoot>" : "") + "</table></div>" +
      (data.list.length > cv.limit ? '<div class="g-more"><button type="button" class="btn btn-ghost btn-sm" data-act="more">Afficher plus (' + (data.list.length - cv.limit) + " restants)</button></div>" : "") + "</div>";
    function on(id, fn) { var el = host.querySelector("#" + id); if (el) el.addEventListener("change", function () { fn(el.value); cv.limit = 60; G.refresh(); }); }
    on("cs-method", function (v) { cv.method = v; }); on("cs-by", function (v) { cv.by = v; });
    on("cs-from", function (v) { cv.from = v; }); on("cs-to", function (v) { cv.to = v; });
  }
  var actions = {
    period: function (el) { cv.p = el.getAttribute("data-id"); cv.limit = 60; G.refresh(); },
    more: function () { cv.limit += 60; G.refresh(); },
    receipt: function (el) { G.docReceipt(el.getAttribute("data-id"), el); },
    "export": function () {
      var r = range(), data = GSel.cash(GDB.me, r, { method: cv.method, by: G.can("cash.all") ? cv.by : "" });
      G.exportCsv("caisse", ["Date", "Heure", "Client", "Contrat", "Mode", "Référence", "Encaissé par", "Montant (FCFA)"], data.list.map(function (p) {
        var c = GSel.contract(p.contractId), cl = GSel.client(p.clientId);
        return [CI.fdateShort(p.createdAt), CI.ftime(p.createdAt), cl ? cl.name : "", c ? c.number : "", CI.payMethod(p.method).label, p.reference || "", cashier(p), p.amount];
      }), { periode: rangeLabel(r) });
    }
  };

  /* ---------------------------------------------------------- Reversements */
  function company() { var s = GSel.settings(); return (s.company && s.company.name) || ""; }
  function ratePct() { return (Math.round((+GSel.settings().commissionRate || 0) * 1000) / 10 + " %").replace(".", ","); }
  function contractLine(c) {
    var cl = GSel.client(c.clientId), v = GSel.vehicle(c.vehicleId), com = GSel.commissionOf(c);
    return { id: c.id, number: c.number, client: cl ? cl.name : "", plate: v ? v.plate || "" : "", start: c.startDate, end: c.endDate, soldAt: c.createdAt,
      nette: GSel.rowsOf(c).nette, ttc: c.price, commission: com, due: c.price - com };
  }
  function linesTable(list, limit) {
    var shown = limit ? list.slice(0, limit) : list;
    return '<div class="g-table-wrap"><table class="g-table is-cards"><thead><tr><th>Contrat</th><th>Émis le</th><th class="g-right">Prime nette</th><th class="g-right">Prime TTC</th><th class="g-right">Commission</th><th class="g-right">À reverser</th></tr></thead><tbody>' +
      shown.map(function (c) {
        var l = contractLine(c);
        return '<tr class="is-link" data-go="' + G.href("contrats", [c.id]) + '" tabindex="0"><td class="c-main"><div class="g-who"><div class="t"><span class="n">' + esc(l.number) + '</span><span class="d">' + esc(l.client) + (l.plate ? " · " + esc(l.plate) : "") + "</span></div></div></td>" +
          '<td data-l="Émis le" class="g-small g-nowrap"><span class="g-num">' + esc(CI.fdateShort(l.soldAt)) + "</span></td>" +
          '<td data-l="Prime nette" class="g-right g-num">' + esc(CI.num(l.nette)) + '</td><td data-l="Prime TTC" class="g-right g-num">' + esc(CI.num(l.ttc)) + "</td>" +
          '<td data-l="Commission" class="g-right g-num">' + esc(CI.num(l.commission)) + '</td><td data-l="À reverser" class="g-right g-num g-strong">' + esc(CI.num(l.due)) + "</td></tr>";
      }).join("") + "</tbody></table></div>" + (limit && list.length > limit ? '<div class="g-more g-tiny muted">et ' + (list.length - limit) + " autres contrats</div>" : "");
  }
  function remitSheet() {
    var un = GSel.production(null, { unremitted: true });
    if (!un.list.length) return UI.toast("Aucun contrat à reverser.", "info");
    var today = CI.dayKey(new Date()), first = CI.dayKey(un.list[0].createdAt);
    G.formModal({
      title: "Enregistrer un reversement", wide: true, ok: "Enregistrer le reversement", icon: "check",
      body: '<p class="g-small g-soft">Choisissez la période des contrats émis que vous reversez' + (company() ? " à " + esc(company()) : " à la compagnie") + ". Les contrats déjà reversés ne sont pas repris.</p>" +
        '<div class="g-form">' + G.field({ name: "from", label: "Contrats émis du", type: "date", value: first, attrs: ' max="' + today + '"' }) + G.field({ name: "to", label: "au", type: "date", value: today, attrs: ' max="' + today + '"' }) + "</div>" +
        '<div class="g-total" data-preview></div>' +
        '<div class="g-form">' + G.field({ name: "method", label: "Mode de reversement", type: "select", options: REMIT, value: "virement" }) + G.field({ name: "paidAt", label: "Date du reversement", type: "date", value: today, attrs: ' max="' + today + '"' }) +
          G.field({ name: "reference", label: "Référence", ph: "N° de virement, de chèque ou de bordereau", max: 80, full: true }) +
          G.field({ name: "note", label: "Note", type: "textarea", rows: 2, opt: true, max: 500, full: true }) + "</div>",
      onMount: function (form) {
        var prev = form.querySelector("[data-preview]");
        function draw() {
          var f = CI.fromDayKey(form.elements.from.value), t = CI.fromDayKey(form.elements.to.value), ok = f && t && !isNaN(f) && !isNaN(t) && f <= t;
          var p = ok ? GSel.production({ from: f, to: t }, { unremitted: true }) : null, n = p ? p.totals.count : 0;
          prev.innerHTML = '<div><div class="l">Montant à reverser</div><div class="g-small" style="color:var(--ink-soft);margin-top:4px">' + (ok ? G.plural(n, "contrat") + " · primes " + esc(CI.num(p.totals.ttc)) + " · commission " + esc(CI.num(p.totals.commission)) + " (" + ratePct() + ")" : "Période incorrecte") +
            '</div></div><div class="p">' + esc(CI.num(p ? p.totals.due : 0)) + ' <small style="font-size:.8rem;font-weight:600">FCFA</small></div>';
        }
        form.elements.from.addEventListener("change", draw); form.elements.to.addEventListener("change", draw); draw();
      },
      submit: function (d) { return GDB.createRemittance(d); },
      done: function (r) { UI.toast("Reversement enregistré.", "success"); G.go("reversements", [r.id]); }
    });
  }
  function renderRemit(host, args) {
    if (args && args[0]) return renderRemitDetail(host, args[0]);
    var un = GSel.production(null, { unremitted: true }), t = un.totals, list = GDB.data.remittances.slice().sort(function (a, b) { return new Date(b.paidAt) - new Date(a.paidAt); });
    var year = new Date().getFullYear(), paidYear = 0, comYear = 0;
    list.forEach(function (r) { if (new Date(r.paidAt).getFullYear() === year) { paidYear += r.amount; comYear += r.commission; } });
    host.innerHTML = G.head({ title: "Reversements", sub: "Primes encaissées à reverser à " + (company() ? "<b>" + esc(company()) + "</b>" : "la compagnie partenaire") + ", commission déduite. Écran réservé au gérant.",
        actions: un.list.length ? '<button type="button" class="btn btn-primary" data-act="new">' + icon("plus", 18) + "Enregistrer un reversement</button>" : "" }) +
      (company() ? "" : G.alert("warn", 'Indiquez le nom de la compagnie partenaire dans les <a href="#parametres">Paramètres</a> : il figurera sur les bordereaux de reversement.', "info")) +
      '<div class="g-kpis" style="margin-top:14px">' + G.kpi({ label: "À reverser", value: esc(CI.num(t.due)), unit: "FCFA", icon: "bank", cls: t.due ? "is-today" : "is-ok", sub: G.plural(t.count, "contrat") + " non reversé" + (t.count > 1 ? "s" : "") }) +
        G.kpi({ label: "Primes encaissées", value: esc(CI.num(t.ttc)), unit: "FCFA", icon: "cash", sub: "sur ces contrats" }) +
        G.kpi({ label: "Commission", value: esc(CI.num(t.commission)), unit: "FCFA", icon: "percent", cls: "is-ok", sub: ratePct() + " de la prime nette" }) +
        G.kpi({ label: "Reversé en " + year, value: esc(CI.num(paidYear)), unit: "FCFA", icon: "chart", cls: "is-sky", sub: "commission gardée : " + esc(CI.num(comYear)) }) + "</div>" +
      '<div class="g-card" style="margin-top:16px"><div class="g-card-h"><h3>Contrats à reverser</h3><span class="g-small g-soft">' + un.list.length + "</span></div>" +
        (un.list.length ? linesTable(un.list, 8) : '<div class="g-card-b">' + G.empty("checkCircle", "Tout est reversé", "Aucun contrat en attente de reversement.") + "</div>") + "</div>" +
      '<div class="g-card" style="margin-top:16px"><div class="g-card-h"><h3>Historique des reversements</h3><span class="g-small g-soft">' + list.length + "</span></div>" +
        (list.length ? '<div class="g-table-wrap"><table class="g-table is-cards"><thead><tr><th>Référence</th><th>Période</th><th>Reversé le</th><th class="g-right">Contrats</th><th class="g-right">Commission</th><th class="g-right">Montant reversé</th></tr></thead><tbody>' +
          list.slice(0, hist).map(function (r) {
            return '<tr class="is-link" data-go="' + G.href("reversements", [r.id]) + '" tabindex="0"><td class="c-main"><div class="g-who"><div class="t"><span class="n">' + esc(r.reference) + '</span><span class="d">' + esc((REMIT.filter(function (m) { return m[0] === r.method; })[0] || ["", r.method])[1]) + "</span></div></div></td>" +
              '<td data-l="Période" class="g-small g-nowrap">' + esc(CI.fdateShort(r.from)) + " → " + esc(CI.fdateShort(r.to)) + '</td><td data-l="Reversé le" class="g-small g-nowrap">' + esc(CI.fdate(r.paidAt)) + "</td>" +
              '<td data-l="Contrats" class="g-right g-num">' + r.count + '</td><td data-l="Commission" class="g-right g-num">' + esc(CI.num(r.commission)) + '</td><td data-l="Montant" class="g-right g-num g-strong">' + esc(CI.num(r.amount)) + "</td></tr>";
          }).join("") + "</tbody></table></div>" + (list.length > hist ? '<div class="g-more"><button type="button" class="btn btn-ghost btn-sm" data-act="hist-more">Afficher les reversements plus anciens (' + (list.length - hist) + ")</button></div>" : "") : '<div class="g-card-b">' + G.empty("history", "Aucun reversement enregistré", "Les reversements que vous enregistrez apparaîtront ici, avec leur bordereau.") + "</div>") + "</div>";
  }
  function remitOf(id) { return GDB.data.remittances.filter(function (r) { return r.id === id; })[0]; }
  function renderRemitDetail(host, id) {
    var r = remitOf(id);
    if (!r) { host.innerHTML = G.empty("search", "Reversement introuvable", "", '<a class="btn btn-primary" href="#reversements">Retour aux reversements</a>'); return; }
    var p = GSel.production(null, { remittanceId: r.id });
    host.innerHTML = G.head({ title: "Reversement " + r.reference, back: ["#reversements", "Reversements"], sub: G.plural(r.count, "contrat") + " · <b>" + esc(CI.num(r.amount)) + " FCFA</b> reversés le " + esc(CI.fdate(r.paidAt)),
        actions: '<button type="button" class="btn btn-primary" data-act="slip" data-id="' + esc(r.id) + '">' + icon("download", 18) + "Bordereau (PDF)</button>" + (G.can("export") ? '<button type="button" class="btn btn-ghost" data-act="csv" data-id="' + esc(r.id) + '">' + icon("download", 18) + "Exporter</button>" : "") }) +
      '<div class="g-card"><div class="g-card-b">' + G.dl([["Compagnie", company() || "Non renseignée"], ["Période des émissions", "du " + CI.fdate(r.from) + " au " + CI.fdate(r.to)], ["Date du reversement", CI.fdate(r.paidAt)],
        ["Mode", (REMIT.filter(function (m) { return m[0] === r.method; })[0] || ["", r.method])[1]], ["Primes TTC", CI.fcfa(r.premiums)], ["Commission (" + (Math.round((+r.rate || 0) * 1000) / 10 + " %").replace(".", ",") + ")", CI.fcfa(r.commission)],
        ["Montant reversé", CI.fcfa(r.amount)], ["Enregistré par", GSel.staffName(r.createdBy) + " le " + CI.fdate(r.createdAt)]], "c3") + (r.note ? '<p class="g-small g-soft" style="margin-top:12px">' + esc(r.note) + "</p>" : "") + "</div></div>" +
      '<div class="g-card" style="margin-top:16px"><div class="g-card-h"><h3>Contrats reversés</h3><span class="g-small g-soft">' + p.list.length + "</span></div>" + linesTable(p.list) + "</div>";
  }
  var ractions = {
    "new": function () { remitSheet(); },
    "hist-more": function () { hist += 24; G.refresh(); },
    slip: function (el) {
      var r = remitOf(el.getAttribute("data-id")); if (!r) return;
      var lines = GSel.production(null, { remittanceId: r.id }).list.map(contractLine), o = G.docOpts();
      o.company = company();   // document interne destiné à la compagnie : son nom y figure toujours
      G.savePdf(el, function () { return global.Docs.bordereau(r, lines, o); }, global.Docs.fileName("bordereau", r.reference));
    },
    csv: function (el) {
      var r = remitOf(el.getAttribute("data-id")); if (!r) return;
      G.exportCsv("reversement-" + r.reference, ["Contrat", "Assuré", "Immatriculation", "Début", "Fin", "Prime nette", "Prime TTC", "Commission", "À reverser"],
        GSel.production(null, { remittanceId: r.id }).list.map(contractLine).map(function (l) { return [l.number, l.client, l.plate, CI.fdateShort(l.start), CI.fdateShort(l.end), l.nette, l.ttc, l.commission, l.due]; }), { reversement: r.reference });
    }
  };

  G.views.caisse = { title: "Caisse", render: render, actions: actions };
  G.views.reversements = { title: "Reversements", perm: "remit", render: renderRemit, actions: ractions };
})(window);
