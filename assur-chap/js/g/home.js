/* ==========================================================================
   Amas Assurances — Gestion : tableau de bord
   Ce qu'il faut traiter aujourd'hui (échéances, rappels), la caisse et
   l'état du portefeuille en un coup d'œil.
   ========================================================================== */
(function (global) {
  "use strict";
  var G = global.G, CI = global.CI, GDB = global.GDB, GSel = global.GSel, GConf = global.GConf;
  var esc = G.esc, icon = G.icon;

  function kpi(o) {
    var tag = o.href ? "a" : "div";
    return "<" + tag + ' class="g-kpi ' + (o.cls || "") + '"' + (o.href ? ' href="' + o.href + '"' : "") + ">" +
      '<div class="k">' + icon(o.icon, 16) + "<span>" + esc(o.label) + "</span></div>" +
      '<div class="v">' + o.value + "</div>" + (o.sub ? '<div class="s">' + o.sub + "</div>" : "") + "</" + tag + ">";
  }
  // Histogramme simple : items [{ label, value, title }]
  function bars(items, toneVar, fmt) {
    var max = Math.max.apply(null, items.map(function (i) { return i.value; }).concat([1]));
    return '<div class="g-bars" role="img" aria-label="' + esc(items.map(function (i) { return i.label + " : " + fmt(i.value); }).join(", ")) + '">' +
      items.map(function (i) {
        var h = i.value ? Math.max(4, Math.round(i.value / max * 100)) : 0;
        return '<div class="g-bar' + (i.value ? "" : " is-zero") + '" title="' + esc(i.title || (i.label + " : " + fmt(i.value))) + '">' +
          (i.value ? "<b>" + esc(i.short != null ? i.short : fmt(i.value)) + "</b>" : "") +
          '<i style="height:' + h + "%;" + (toneVar ? "--tone:var(" + toneVar + ")" : "") + '"></i><span>' + esc(i.label) + "</span></div>";
      }).join("") + "</div>";
  }
  function kfmt(n) { return n >= 1000000 ? (Math.round(n / 100000) / 10 + " M").replace(".", ",") : n >= 1000 ? Math.round(n / 1000) + " k" : String(n); }

  function priorities(me) {
    var todo = GSel.todo(me), rows = [];
    todo.slice(0, 4).forEach(function (i) {
      var c = GSel.client(i.clientId);
      rows.push('<div class="g-row"><a class="g-who" style="flex:1" href="' + G.href("clients", [c.id]) + '">' + G.avatar(c.name) +
        '<span class="t"><span class="n">' + esc(c.name) + '</span><span class="d">Rappel prévu le ' + esc(CI.fdateShort(i.followUpAt)) + (i.note ? " · " + esc(i.note) : "") + "</span></span></a>" +
        '<span class="g-pill is-today plain">' + icon("clock", 13) + 'Rappel</span><button type="button" class="btn btn-soft btn-sm" data-act="followup-done" data-id="' + esc(i.id) + '">Fait</button></div>');
    });
    GSel.renewals(me, { from: -90, to: 7 }).filter(function (r) { return !r.client.noReminder; }).sort(function (a, b) {
      // d'abord aujourd'hui, puis les retards les plus récents, puis la semaine
      var ka = a.days === 0 ? 0 : a.days < 0 ? 1 - a.days / 1000 : 2 + a.days / 1000, kb = b.days === 0 ? 0 : b.days < 0 ? 1 - b.days / 1000 : 2 + b.days / 1000;
      return ka - kb;
    }).slice(0, Math.max(3, 8 - rows.length)).forEach(function (r) {
      rows.push('<div class="g-row"><a class="g-who" style="flex:1" href="' + G.href("clients", [r.client.id]) + '">' + G.avatar(r.client.name) +
        '<span class="t"><span class="n">' + esc(r.client.name) + '</span><span class="d">' + esc(GSel.vehicleLabel(r.vehicle)) + (r.vehicle.plate ? " · " + esc(r.vehicle.plate) : "") +
        " · " + esc(CI.num(r.price)) + " FCFA" + (r.count ? " · " + r.count + " relance" + (r.count > 1 ? "s" : "") : "") + "</span></span></a>" +
        G.duePill(r.days) + '<button type="button" class="btn btn-soft btn-sm" data-act="relance" data-id="' + esc(r.contract.id) + '">' + icon("send", 15) + '<span class="hide-xs">Relancer</span></button></div>');
    });
    if (!rows.length) return G.empty("checkCircle", "Rien d'urgent", "Aucune échéance dans les 7 jours et aucun rappel en attente.");
    return '<div class="g-list">' + rows.join("") + "</div>";
  }

  function render(host) {
    var me = GDB.me, admin = me.role === "admin", s = GSel.stats(me), now = new Date();
    var set = GSel.settings(), hour = now.getHours(), first = String(me.name || "").split(" ")[0];
    var mine = admin ? null : GSel.production(GSel.monthRange(now), { by: me.id }).totals;
    var bits = [];
    if (s.today) bits.push("<b>" + s.today + "</b> contrat" + (s.today > 1 ? "s expirent" : " expire") + " aujourd'hui");
    if (s.week) bits.push("<b>" + s.week + "</b> dans les 7 jours");
    if (s.late) bits.push("<b>" + s.late + "</b> expiré" + (s.late > 1 ? "s" : "") + " à relancer");
    if (s.todo) bits.push("<b>" + s.todo + "</b> rappel" + (s.todo > 1 ? "s" : "") + " à faire");
    var html = G.head({
      photo: "hero-conduite", hero: true, pos: "50% 38%",
      over: esc(CI.cap(CI.fdateLong(now))) + " · " + esc((set.agency && set.agency.name) || "Amas Assurances"),
      title: (hour < 12 ? "Bonjour" : hour < 18 ? "Bon après-midi" : "Bonsoir") + " " + first,
      sub: bits.length ? bits.join(" · ") + "." : "Aucune échéance urgente : le portefeuille est à jour.",
      actions: (G.can("sale") ? '<a class="btn btn-primary" href="#vente">' + icon("plus", 18) + "Nouvelle vente</a>" : "") +
        '<a class="btn btn-ghost" href="#clients/nouveau">' + icon("userPlus", 18) + "Nouveau client</a>"
    });

    html += '<div class="g-over" style="margin-bottom:8px">Échéances à traiter</div><div class="g-kpis">' +
      kpi({ cls: "is-late", icon: "warning", label: "Expirés à relancer", value: s.late, sub: "depuis moins de 90 jours", href: G.href("echeances", [], { t: "retard" }) }) +
      kpi({ cls: "is-today", icon: "alarm", label: "Expirent aujourd'hui", value: s.today, sub: s.todo ? s.todo + " rappel" + (s.todo > 1 ? "s" : "") + " à faire" : "aucun rappel en attente", href: G.href("echeances", [], { t: "jour" }) }) +
      kpi({ cls: "is-week", icon: "calendar", label: "Dans les 7 jours", value: s.week, sub: "à prévenir cette semaine", href: G.href("echeances", [], { t: "semaine" }) }) +
      kpi({ cls: "is-month", icon: "clock", label: "Dans les 30 jours", value: s.month, sub: "de 8 à 30 jours", href: G.href("echeances", [], { t: "mois" }) }) +
      "</div>";

    html += '<div class="g-over" style="margin:22px 0 8px">' + (admin ? "Activité de l'agence" : "Mon activité") + '</div><div class="g-kpis">' +
      kpi({ cls: "is-sky", icon: "cash", label: admin ? "Encaissé aujourd'hui" : "Ma caisse du jour", value: esc(CI.num(s.cashDay)) + "<small>FCFA</small>", sub: s.cashDayCount + " encaissement" + (s.cashDayCount > 1 ? "s" : ""), href: "#caisse" }) +
      kpi({ cls: "is-sky", icon: "wallet", label: admin ? "Encaissé ce mois" : "Mes encaissements du mois", value: esc(CI.num(s.cashMonth)) + "<small>FCFA</small>", sub: s.cashMonthCount + " encaissement" + (s.cashMonthCount > 1 ? "s" : ""), href: G.href("caisse", [], { p: "mois" }) }) +
      (admin
        ? kpi({ cls: "is-ok", icon: "percent", label: "Commission du mois", value: esc(CI.num(s.commissionMonth)) + "<small>FCFA</small>", sub: s.contractsMonth + " contrat" + (s.contractsMonth > 1 ? "s" : "") + " · " + Math.round((+set.commissionRate || 0) * 1000) / 10 + " % de la prime nette", href: "#reversements" }) +
          kpi({ cls: "is-month", icon: "bank", label: "À reverser à la compagnie", value: esc(CI.num(s.toRemit)) + "<small>FCFA</small>", sub: s.toRemitCount + " contrat" + (s.toRemitCount > 1 ? "s" : "") + " non reversé" + (s.toRemitCount > 1 ? "s" : ""), href: "#reversements" })
        : kpi({ cls: "is-ok", icon: "trending", label: "Mes ventes du mois", value: mine.count, sub: esc(CI.num(mine.ttc)) + " FCFA de primes" }) +
          kpi({ cls: "is-month", icon: "users", label: "Clients suivis", value: s.clients, sub: s.insured + " assuré" + (s.insured > 1 ? "s" : ""), href: "#clients" })) +
      "</div>";

    // Portefeuille
    var total = Math.max(1, s.clients), seg = [["Assurés", s.insured, "--g-ok"], ["Expirés", s.expiredClients, "--g-late"], ["Perdus", s.lost, "--g-none"], ["Prospects", s.prospects, "--g-month"]];
    var folio = '<div class="g-card"><div class="g-card-h"><h3>Portefeuille</h3><a class="g-link-btn g-small" href="#clients">Voir les clients</a></div><div class="g-card-b">' +
      '<div class="row-between" style="align-items:baseline"><div><span style="font:700 2rem/1 var(--font-display);letter-spacing:-.03em" class="g-num">' + s.clients + '</span> <span class="muted">clients</span></div><div class="g-small g-soft">' + s.covered + " véhicule" + (s.covered > 1 ? "s" : "") + " couvert" + (s.covered > 1 ? "s" : "") + "</div></div>" +
      '<div class="g-split-bar" style="margin-top:14px">' + seg.map(function (x) { return x[1] ? '<i style="width:' + (x[1] / total * 100) + "%;background:var(" + x[2] + ')"></i>' : ""; }).join("") + "</div>" +
      '<div class="g-legend">' + seg.map(function (x) { return '<span><i style="background:var(' + x[2] + ')"></i>' + x[0] + " <b class=\"g-num\">" + x[1] + "</b></span>"; }).join("") + "</div>" +
      '<div style="margin-top:18px"><div class="row-between g-small"><span class="g-soft">Taux de renouvellement (90 jours)</span><b class="g-num">' + (s.renewalRate == null ? "—" : s.renewalRate + " %") + "</b></div>" +
      '<div class="g-meter" style="margin-top:7px;--tone:var(--g-ok)"><i style="width:' + (s.renewalRate || 0) + '%"></i></div>' +
      '<div class="g-tiny muted" style="margin-top:6px">' + (s.ended ? s.renewed + " contrat" + (s.renewed > 1 ? "s" : "") + " renouvelé" + (s.renewed > 1 ? "s" : "") + " sur " + s.ended + " arrivé" + (s.ended > 1 ? "s" : "") + " à échéance" : "Aucun contrat arrivé à échéance sur la période") + "</div></div>" +
      (s.claimsOpen ? '<a class="g-row" href="#sinistres" style="margin:14px -18px -18px;padding:12px 18px;border-top:1px solid var(--border);border-radius:0 0 var(--r-lg) var(--r-lg)">' + icon("warning", 19) + '<span class="t"><span class="n">' + s.claimsOpen + " sinistre" + (s.claimsOpen > 1 ? "s" : "") + " en cours</span></span>" + icon("chevron", 17) + "</a>" : "") +
      "</div></div>";

    html += '<div class="g-grid c2" style="margin-top:22px"><div class="g-card"><div class="g-card-h"><h3>À traiter en priorité</h3><a class="g-link-btn g-small" href="#echeances">Toutes les échéances</a></div>' +
      '<div class="g-card-b flush">' + priorities(me) + "</div></div>" + folio + "</div>";

    // Graphiques
    var weeks = GSel.expiryWeeks(me, now, 8), days = GSel.cashDays(me, now, 14);
    html += '<div class="g-grid c2e" style="margin-top:16px">' +
      '<div class="g-card"><div class="g-card-h"><h3>Échéances des 8 prochaines semaines</h3></div><div class="g-card-b">' +
        bars(weeks.map(function (w, i) { return { label: i === 0 ? "Cette sem." : CI.fdateShort(w.from), value: w.count, title: "Semaine du " + CI.fdate(w.from) + " : " + w.count + " contrat(s), " + CI.num(w.amount) + " FCFA à renouveler" }; }), "--g-week", function (v) { return String(v); }) +
        '<div class="g-tiny muted" style="margin-top:10px">' + esc(CI.num(weeks.reduce(function (a, w) { return a + w.amount; }, 0))) + " FCFA de primes à renouveler sur la période.</div></div></div>" +
      '<div class="g-card"><div class="g-card-h"><h3>' + (admin ? "Encaissements des 14 derniers jours" : "Mes encaissements des 14 derniers jours") + '</h3></div><div class="g-card-b">' +
        bars(days.map(function (d) { return { label: String(d.day.getDate()), value: d.amount, short: kfmt(d.amount), title: CI.fdate(d.day) + " : " + CI.num(d.amount) + " FCFA (" + d.count + " encaissement(s))" }; }), "--accent", function (v) { return CI.num(v) + " FCFA"; }) +
        '<div class="g-tiny muted" style="margin-top:10px">' + esc(CI.num(days.reduce(function (a, d) { return a + d.amount; }, 0))) + " FCFA encaissés sur la période.</div></div></div></div>";

    if (admin) {
      var by = GSel.productionByAgent(GSel.monthRange(now)), top = Math.max.apply(null, by.map(function (a) { return a.ttc; }).concat([1]));
      var audit = (GDB.data.audit || []).slice().sort(function (a, b) { return new Date(b.at) - new Date(a.at); }).filter(function (a) { return !/^(connexion|deconnexion|verrouillage)$/.test(a.action); }).slice(0, 6);
      html += '<div class="g-grid c2e" style="margin-top:16px">' +
        '<div class="g-card"><div class="g-card-h"><h3>Production du mois par vendeur</h3></div><div class="g-card-b">' +
          (by.length ? by.map(function (a) {
            return '<div style="margin-bottom:14px"><div class="row-between g-small"><span class="g-strong">' + esc(a.name) + '</span><span class="g-num g-soft">' + a.count + " contrat" + (a.count > 1 ? "s" : "") + " · <b>" + esc(CI.num(a.ttc)) + "</b> FCFA</span></div>" +
              '<div class="g-meter" style="margin-top:6px"><i style="width:' + Math.round(a.ttc / top * 100) + '%"></i></div></div>';
          }).join("") : '<p class="muted g-small">Aucune vente ce mois-ci.</p>') + "</div></div>" +
        '<div class="g-card"><div class="g-card-h"><h3>Dernières actions</h3><a class="g-link-btn g-small" href="#journal">Journal complet</a></div><div class="g-card-b flush"><div class="g-list">' +
          (audit.length ? audit.map(function (a) {
            return '<div class="g-row" style="min-height:52px">' + G.avatar(a.actorName || "?", "sm round") + '<span class="t"><span class="n" style="font-size:.9rem">' + esc(GConf.AUDIT[a.action] || a.action) +
              ' <span class="muted" style="font-weight:400">· ' + esc(a.actorName || "") + '</span></span><span class="d">' + esc(GConf.auditText(a)) + '</span></span><span class="e g-tiny muted">' + esc(CI.fdateShort(a.at)) + "<br>" + esc(CI.ftime(a.at)) + "</span></div>";
          }).join("") : G.empty("history", "Aucune action enregistrée", "")) + "</div></div></div></div>";
    }
    host.innerHTML = html;
  }

  G.views.accueil = {
    title: "Tableau de bord", render: render,
    actions: {
      "followup-done": function (el) {
        G.busy(el, null, function () { return GDB.doneFollowUp(el.getAttribute("data-id")).then(function () { global.UI.toast("Rappel classé.", "success"); }); });
      }
    }
  };
})(window);
