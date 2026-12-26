/* ==========================================================================
   Amas Assurances — Gestion : sinistres
   Déclaration d'un sinistre pour un client, suivi du dossier étape par étape
   et référence du dossier à la compagnie. Le client est prévenu à chaque étape.
   ========================================================================== */
(function (global) {
  "use strict";
  var G = global.G, UI = global.UI, CI = global.CI, GDB = global.GDB, GSel = global.GSel, GConf = global.GConf;
  var esc = G.esc, icon = G.icon;
  var lv = { tab: "ouverts", q: "" }, nv = { nav: -1, clientId: "", contractId: "", q: "" };
  var TONE = { "Déclaration reçue": "warning", "En cours d'expertise": "sky", "Expert mandaté": "sky", "Approuvé": "success", "Indemnisé": "success", "Rejeté": "danger", "Clôturé": "" };

  function closed(c) { return GConf.CLAIM_CLOSED.indexOf(c.status) >= 0; }
  function statusPill(c) { return G.pill(c.status, TONE[c.status] || ""); }
  function claim(id) { return GDB.data.claims.filter(function (x) { return x.id === id; })[0]; }
  function scoped(me) { return GSel.inScope(me, GDB.data.claims).slice().sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); }); }
  function vehOf(c) { return GSel.vehicle(c.vehicleId) || (c.contractId && GSel.contract(c.contractId) ? GSel.vehicle(GSel.contract(c.contractId).vehicleId) : null); }

  /* ----------------------------------------------------------------- Liste */
  function renderList(host) {
    var me = GDB.me, all = scoped(me), open = all.filter(function (c) { return !closed(c); }), done = all.filter(closed);
    var q = CI.fold(lv.q).trim(), list = (lv.tab === "clos" ? done : open).filter(function (c) {
      if (!q) return true;
      var cl = GSel.client(c.clientId), v = vehOf(c);
      return (cl && CI.fold(cl.name).indexOf(q) >= 0) || (v && CI.plateKey(v.plate).indexOf(CI.plateKey(q)) >= 0 && CI.plateKey(q).length >= 2) || CI.fold(c.type).indexOf(q) >= 0 || CI.fold(c.companyRef || "").indexOf(q) >= 0;
    });
    var rows = list.map(function (c) {
      var cl = GSel.client(c.clientId), v = vehOf(c);
      return '<tr class="is-link" data-go="' + G.href("sinistres", [c.id]) + '" tabindex="0"><td class="c-main"><div class="g-who">' + G.avatar(cl ? cl.name : "?") + '<div class="t"><span class="n">' + esc(cl ? cl.name : "Client supprimé") + '</span><span class="d">' + esc(v ? GSel.vehicleLabel(v) + (v.plate ? " · " + v.plate : "") : "") + "</span></div></div></td>" +
        '<td data-l="Nature"><span class="g-strong" style="font-weight:600">' + esc(c.type || "") + "</span></td>" +
        '<td data-l="Survenu le" class="g-small g-nowrap">' + esc(CI.fdate(c.incidentDate || c.createdAt)) + "</td>" +
        '<td data-l="Réf. compagnie" class="g-small">' + (c.companyRef ? esc(c.companyRef) : '<span class="muted">À renseigner</span>') + "</td>" +
        '<td data-l="État" class="c-end">' + statusPill(c) + "</td></tr>";
    }).join("");
    host.innerHTML = G.head({ photo: "atelier", pos: "50% 45%", title: "Sinistres", sub: "<b>" + open.length + "</b> dossier" + (open.length > 1 ? "s" : "") + " en cours. Le client est prévenu à chaque étape de son dossier.",
        actions: G.can("claims") ? '<a class="btn btn-primary" href="' + G.href("sinistres", ["nouveau"]) + '">' + icon("plus", 18) + "Déclarer un sinistre</a>" : "" }) +
      '<div class="g-tabs" role="tablist"><button type="button" class="g-tab' + (lv.tab === "clos" ? "" : " is-active") + '" role="tab" data-act="tab" data-id="ouverts">En cours<span class="n' + (open.length ? " is-late" : "") + '">' + open.length + '</span></button>' +
        '<button type="button" class="g-tab' + (lv.tab === "clos" ? " is-active" : "") + '" role="tab" data-act="tab" data-id="clos">Clôturés<span class="n">' + done.length + "</span></button></div>" +
      '<div class="g-toolbar"><div class="g-filter">' + icon("search", 18) + '<input type="search" id="sn-q" placeholder="Client, immatriculation, référence…" value="' + esc(lv.q) + '" aria-label="Filtrer les sinistres" autocomplete="off" /></div></div>' +
      '<div class="g-card"><div class="g-table-wrap"><table class="g-table is-cards"><thead><tr><th>Client</th><th>Nature</th><th>Survenu le</th><th>Réf. compagnie</th><th class="g-right">État</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="5">' + (q ? G.empty("search", "Aucun dossier ne correspond", "Modifiez la recherche.") : lv.tab === "clos" ? G.empty("history", "Aucun dossier clôturé", "") : G.empty("shieldCheck", "Aucun sinistre en cours", "Les sinistres déclarés par vos clients, en ligne ou à l'agence, apparaissent ici.")) + "</td></tr>") +
      "</tbody></table></div></div>";
    var input = host.querySelector("#sn-q");
    input.addEventListener("input", function () {
      lv.q = input.value; clearTimeout(renderList.t);
      renderList.t = setTimeout(function () { G.refresh(); var i = document.getElementById("sn-q"); if (i) { i.focus(); try { i.setSelectionRange(i.value.length, i.value.length); } catch (x) { /* rien */ } } }, 240);
    });
  }

  /* ---------------------------------------------------------------- Dossier */
  function steps(c) {
    var S = GConf.CLAIM_STEPS, idx = S.indexOf(c.status);
    if (idx < 0) return G.alert(c.status === "Rejeté" ? "bad" : "", "Dossier <b>" + esc(c.status.toLowerCase()) + "</b>" + (c.updates && c.updates.length ? " le " + esc(CI.fdate(c.updates[c.updates.length - 1].date)) : "") + ".", c.status === "Rejeté" ? "ban" : "check");
    return '<div class="g-steps" role="list">' + S.map(function (l, i) {
      return '<div class="g-step' + (i === idx ? " is-on" : i < idx ? " is-done" : "") + '" role="listitem"' + (i === idx ? ' aria-current="step"' : "") + '><span class="i">' + (i < idx ? icon("check", 13) : i + 1) + "</span><span>" + esc(l) + "</span></div>";
    }).join("") + "</div>";
  }
  function renderFile(host, id) {
    var c = claim(id), me = GDB.me, cl = c && GSel.client(c.clientId);
    if (!c || !cl || !GSel.canSeeClient(me, cl)) { host.innerHTML = G.empty("search", "Dossier introuvable", "Ce sinistre n'existe pas ou n'est pas dans votre portefeuille.", '<a class="btn btn-primary" href="#sinistres">Retour aux sinistres</a>'); return; }
    var v = vehOf(c), ct = c.contractId ? GSel.contract(c.contractId) : null, S = GConf.CLAIM_STEPS, idx = S.indexOf(c.status), next = idx >= 0 && idx < S.length - 1 ? S[idx + 1] : null, can = G.can("claims") && !closed(c);
    var wa = cl.whatsapp || cl.phone;
    var quick = '<div class="g-quick">' + '<button type="button" class="g-qbtn call" data-act="ext" data-url="' + esc(CI.phone.tel(cl.phone)) + '" data-title="Appeler ' + esc(cl.name) + '" data-display="' + esc(CI.phone.format(cl.phone)) + '"' + (CI.phone.tel(cl.phone) ? "" : " disabled") + ">" + icon("phone", 18) + "Appeler</button>" +
      '<button type="button" class="g-qbtn wa" data-act="ext" data-url="' + esc(CI.phone.wa(wa, "Bonjour " + CI.greetName(cl) + ", c'est " + (GSel.settings().agency.name || "Amas Assurances") + ". Nous revenons vers vous au sujet de votre sinistre.")) + '" data-title="WhatsApp — ' + esc(cl.name) + '" data-display="' + esc(CI.phone.format(wa)) + '"' + (CI.phone.wa(wa) ? "" : " disabled") + ">" + icon("whatsapp", 18) + "WhatsApp</button>" +
      (G.can("emails") && global.GMsg && global.GMsg.emailOf(cl) ? '<button type="button" class="g-qbtn" data-act="email" data-id="' + esc(cl.id) + '">' + icon("mail", 18) + "E-mail</button>" : "") +
      '<a class="g-qbtn" href="' + G.href("clients", [cl.id]) + '">' + icon("user", 18) + "Fiche client</a></div>";
    var ups = (c.updates || []).slice().reverse();
    host.innerHTML = G.head({ title: c.type || "Sinistre", back: ["#sinistres", "Sinistres"], sub: esc(cl.name) + (v ? " · " + esc(GSel.vehicleLabel(v)) + (v.plate ? " · " + esc(v.plate) : "") : ""),
        actions: statusPill(c) }) + steps(c) +
      '<div class="g-grid c2" style="align-items:start"><div class="g-stack">' +
        '<div class="g-card"><div class="g-card-h"><h3>Le sinistre</h3></div><div class="g-card-b">' + G.dl([["Survenu le", CI.fdate(c.incidentDate || c.createdAt)], ["Lieu", c.location || "Non précisé"],
          ["Contrat", ct ? '<a href="' + G.href("contrats", [ct.id]) + '">' + esc(ct.number) + "</a>" : "", true], ["Déclaré le", CI.fdate(c.createdAt) + " · " + (c.declaredBy ? GSel.staffName(c.declaredBy) : "espace client")]]) +
          '<div class="g-label" style="margin:16px 0 6px">Circonstances</div><div class="g-quote">' + esc(c.description || "Aucune description.") + "</div>" +
          (c.thirdParty ? '<div class="g-label" style="margin:16px 0 6px">Tiers impliqué</div><div class="g-quote">' + esc(c.thirdParty) + "</div>" : "") +
          (c.photos ? '<p class="g-tiny muted" style="margin-top:10px">' + G.plural(c.photos, "photo") + " jointe" + (c.photos > 1 ? "s" : "") + " par le client depuis son espace.</p>" : "") + "</div></div>" +
        '<div class="g-card"><div class="g-card-h"><h3>Dossier à la compagnie</h3>' + (G.can("claims") ? '<button type="button" class="g-link-btn g-small" data-act="ref" data-id="' + esc(c.id) + '">' + (c.companyRef ? "Modifier" : "Renseigner") + "</button>" : "") + '</div><div class="g-card-b">' +
          (c.companyRef ? '<div class="g-strong g-num" style="font-size:1.1rem">' + esc(c.companyRef) + '</div><p class="g-tiny muted" style="margin-top:4px">Référence du dossier ouvert auprès de la compagnie partenaire. Usage interne.</p>'
            : '<p class="g-small g-soft">Notez ici la référence que la compagnie vous donne à l\'ouverture du dossier : vous la retrouverez d\'un coup d\'œil.</p>') + "</div></div>" +
        '<div class="g-card"><div class="g-card-h"><h3>Contacter le client</h3></div><div class="g-card-b">' + quick + "</div></div>" +
      '</div><div class="g-stack">' +
        (can ? '<div class="g-card"><div class="g-card-h"><h3>Faire avancer le dossier</h3></div><div class="g-card-b"><p class="g-small g-soft" style="margin-bottom:12px">À chaque étape, le client reçoit une notification dans son espace' + (global.GMsg && !global.GMsg.block(cl, "sinistre") ? " et un e-mail" : "") + ".</p>" +
          '<div class="row" style="gap:8px;flex-wrap:wrap">' + (next ? '<button type="button" class="btn btn-primary" data-act="step" data-id="' + esc(c.id) + '" data-to="' + esc(next) + '">' + icon("arrowRight", 17) + esc(next) + "</button>" : "") +
          '<button type="button" class="btn btn-ghost" data-act="step" data-id="' + esc(c.id) + '" data-to="Clôturé">Clôturer</button>' +
          '<button type="button" class="btn btn-ghost" data-act="step" data-id="' + esc(c.id) + '" data-to="Rejeté" style="color:var(--g-late)">Rejeter</button></div></div></div>' : "") +
        '<div class="g-card"><div class="g-card-h"><h3>Suivi du dossier</h3></div><div class="g-card-b"><div class="g-tl">' + ups.map(function (u, i) {
          var tone = TONE[u.label], cls = tone === "success" ? "ok" : tone === "danger" ? "bad" : tone === "sky" ? "sky" : "warn";
          return '<div class="g-tl-i ' + cls + '"><span class="b">' + icon(i === 0 && closed(c) ? "check" : "clock", 13) + '</span><div class="h">' + esc(u.label) + '</div><div class="w">' + esc(CI.fstamp(u.date)) + "</div>" + (u.note ? '<div class="x">' + esc(u.note) + "</div>" : "") + "</div>";
        }).join("") + "</div></div></div>" +
      "</div></div>";
  }
  function stepSheet(id, to) {
    var c = claim(id); if (!c) return;
    var reject = to === "Rejeté";
    G.formModal({
      title: reject ? "Rejeter le dossier" : to === "Clôturé" ? "Clôturer le dossier" : "Passer à : " + to, ok: reject ? "Rejeter le dossier" : "Confirmer", danger: reject, icon: reject ? "ban" : "check",
      body: G.field({ name: "note", label: "Message pour le client", type: "textarea", rows: 4, max: 500, value: GConf.CLAIM_NOTES[to] || "", hint: "Ce message s'affiche dans son espace" + (global.GMsg && !global.GMsg.block(GSel.client(c.clientId) || {}, "sinistre") ? " et lui est envoyé par e-mail." : ".") }) +
        (GConf.CLAIM_CLOSED.indexOf(to) >= 0 ? G.alert("warn", "Un dossier clôturé ne peut plus être modifié.", "info") : ""),
      submit: function (d) {
        if (reject && String(d.note || "").trim().length < 10) throw GDB.fail("Expliquez au client pourquoi le dossier est rejeté.", "note");
        return GDB.setClaimStatus(c.id, to, d.note);
      },
      done: function () { UI.toast("Dossier mis à jour : le client est prévenu.", "success"); G.refresh(); }
    });
  }

  /* ------------------------------------------------------------ Déclaration */
  function renderNew(host, query) {
    var me = GDB.me;
    if (nv.nav !== G.navId) {
      nv = { nav: G.navId, clientId: "", contractId: "", q: "" };
      var pre = query && query.ct ? GSel.contract(query.ct) : null, pc = pre && GSel.client(pre.clientId);
      if (pre && pc && GSel.canSeeClient(me, pc)) { nv.clientId = pc.id; nv.contractId = pre.id; }
    }
    var cl = nv.clientId ? GSel.client(nv.clientId) : null, today = CI.dayKey(new Date());
    var cts = cl ? GSel.contractsOf(cl.id).filter(function (c) { return c.status !== "cancelled"; }) : [];
    if (cl && !cts.some(function (c) { return c.id === nv.contractId; })) nv.contractId = cts.length ? cts[0].id : "";
    var ct = nv.contractId ? GSel.contract(nv.contractId) : null;
    var html = G.head({ title: "Déclarer un sinistre", back: ["#sinistres", "Sinistres"], sub: "Enregistrez la déclaration du client : il pourra suivre son dossier depuis son espace." });
    if (!cl) {
      var res = GSel.search(me, nv.q, 8);
      html += '<div class="g-card"><div class="g-card-h"><h3>1. Quel client&nbsp;?</h3></div><div class="g-card-b"><div class="g-toolbar" style="margin-bottom:8px"><div class="g-filter" style="max-width:none">' + icon("search", 18) + '<input type="search" id="sn-find" placeholder="Nom, téléphone, immatriculation ou n° de contrat" value="' + esc(nv.q) + '" autocomplete="off" aria-label="Chercher le client" /></div></div>' +
        (res.length ? '<div class="g-list">' + res.map(function (r) { return '<button type="button" class="g-row is-btn" data-act="pick" data-id="' + esc(r.client.id) + '">' + G.avatar(r.client.name) + '<span class="t"><span class="n">' + esc(r.client.name) + '</span><span class="d">' + esc(r.hint || "") + "</span></span>" + icon("chevron", 16) + "</button>"; }).join("") + "</div>"
          : '<p class="g-small g-soft" style="padding:6px 2px">' + (CI.fold(nv.q).trim().length >= 2 ? "Aucun client trouvé." : "Saisissez au moins deux caractères.") + "</p>") + "</div></div>";
      host.innerHTML = html;
      var f = host.querySelector("#sn-find");
      f.addEventListener("input", function () {
        nv.q = f.value; clearTimeout(renderNew.t);
        renderNew.t = setTimeout(function () { G.refresh(); var i = document.getElementById("sn-find"); if (i) { i.focus(); try { i.setSelectionRange(i.value.length, i.value.length); } catch (x) { /* rien */ } } }, 220);
      });
      if (!nv.q) f.focus();
      return;
    }
    html += '<div class="g-card"><div class="g-card-b"><div class="g-sheet-h">' + G.avatar(cl.name) + '<div style="flex:1;min-width:0"><div class="g-strong">' + esc(cl.name) + '</div><div class="g-small g-soft">' + esc(CI.phone.format(cl.phone)) + '</div></div><button type="button" class="g-link-btn g-small" data-act="unpick">Changer de client</button></div>';
    if (!cts.length) { host.innerHTML = html + '<div style="margin-top:14px">' + G.alert("warn", "Ce client n'a aucun contrat : un sinistre se déclare toujours sur un contrat.", "info") + "</div></div></div>"; return; }
    html += '<form class="g-stack" id="sn-form" novalidate style="margin-top:16px"><div class="g-form">' +
      G.field({ name: "contractId", label: "Contrat concerné", type: "select", full: true, value: nv.contractId, options: cts.map(function (c) { var cv = GSel.vehicle(c.vehicleId); return [c.id, c.number + " — " + GSel.vehicleLabel(cv) + (cv && cv.plate ? " (" + cv.plate + ")" : "") + " — du " + CI.fdateShort(c.startDate) + " au " + CI.fdateShort(c.endDate)]; }) }) +
      G.field({ name: "type", label: "Nature du sinistre", type: "select", options: [["", "Choisir…"]].concat(GConf.CLAIM_TYPES.map(function (t) { return [t, t]; })) }) +
      G.field({ name: "incidentDate", label: "Date du sinistre", type: "date", value: ct && CI.startOfDay(ct.endDate) < CI.startOfDay() ? CI.dayKey(ct.endDate) : today, attrs: ' max="' + today + '"', hint: ct ? "Garantie du " + CI.fdate(ct.startDate) + " au " + CI.fdate(ct.endDate) + "." : "" }) +
      G.field({ name: "location", label: "Lieu", opt: true, max: 160, full: true, ph: "Ex. : boulevard Latrille, Cocody" }) +
      G.field({ name: "description", label: "Circonstances", type: "textarea", rows: 4, max: 2000, full: true, ph: "Que s'est-il passé ? Dégâts constatés, personnes blessées, constat établi…" }) +
      G.field({ name: "thirdParty", label: "Tiers impliqué", type: "textarea", rows: 2, opt: true, max: 500, full: true, ph: "Nom, téléphone, immatriculation et assureur de l'autre véhicule" }) +
      G.field({ name: "companyRef", label: "Référence du dossier à la compagnie", opt: true, max: 60, full: true, hint: "Si vous l'avez déjà. Vous pourrez la renseigner plus tard." }) + "</div>" +
      G.formError() + '<div class="row" style="gap:10px;flex-wrap:wrap"><button type="submit" class="btn btn-primary btn-lg">' + icon("check", 18) + 'Enregistrer la déclaration</button><a class="btn btn-ghost btn-lg" href="#sinistres">Annuler</a></div></form></div></div>';
    host.innerHTML = html;
    var form = host.querySelector("#sn-form");
    form.elements.contractId.addEventListener("change", function () { nv.contractId = form.elements.contractId.value; G.refresh(); });
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var d = G.readForm(form); d.clientId = cl.id;
      G.busy(form.querySelector("button[type=submit]"), form, function () {
        return GDB.saveClaim(d).then(function (row) { UI.toast("Sinistre enregistré : le client est prévenu.", "success"); G.go("sinistres", [row.id]); });
      });
    });
  }

  function render(host, args, query) {
    if (args && args[0] === "nouveau") { if (!G.can("claims")) { host.innerHTML = G.empty("lock", "Accès réservé", GConf.denied("claims")); return; } return renderNew(host, query); }
    if (args && args[0]) return renderFile(host, args[0]);
    renderList(host);
  }
  var actions = {
    tab: function (el) { lv.tab = el.getAttribute("data-id"); G.refresh(); },
    pick: function (el) { nv.clientId = el.getAttribute("data-id"); nv.contractId = ""; G.refresh(); },
    unpick: function () { nv.clientId = ""; nv.contractId = ""; G.refresh(); },
    step: function (el) { stepSheet(el.getAttribute("data-id"), el.getAttribute("data-to")); },
    ref: function (el) {
      var c = claim(el.getAttribute("data-id")); if (!c) return;
      G.formModal({ title: "Référence du dossier à la compagnie", ok: "Enregistrer",
        body: G.field({ name: "ref", label: "Référence", value: c.companyRef || "", max: 60, opt: true, ph: "Ex. : SIN-2026-004512" }),
        submit: function (d) { return GDB.setClaimRef(c.id, d.ref); },
        done: function () { UI.toast("Référence enregistrée.", "success"); G.refresh(); } });
    }
  };
  G.views.sinistres = { title: function (args) { return args && args[0] === "nouveau" ? "Déclarer un sinistre" : args && args[0] ? "Sinistre" : "Sinistres"; }, render: render, actions: actions };
})(window);
