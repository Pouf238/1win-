/* ==========================================================================
   Amas Assurances — Gestion : vente au guichet
   Assistant en quatre étapes : client → véhicule → formule → encaissement.
   La prime vient toujours de la grille (PRICING) ; le serveur la recalcule.
   Sert aussi à reprendre un contrat souscrit ailleurs (gérant) et à envoyer
   un devis. Fournit les documents (attestation, reçu) aux autres écrans.
   ========================================================================== */
(function (global) {
  "use strict";
  var G = global.G, UI = global.UI, CI = global.CI, GDB = global.GDB, GSel = global.GSel, GConf = global.GConf, P = global.PRICING;
  var esc = G.esc, icon = G.icon;
  var STEPS = ["Client", "Véhicule", "Formule", "Encaissement"];
  var S = null, seenNav = -1;

  function fresh() {
    return { step: 1, clientId: null, vehicleId: null, months: null, startDate: "", method: "especes", reference: "",
      policyNumber: "", attestationNumber: "", mode: "vente", premium: "", q: "" };
  }
  function client() { var c = S.clientId ? GSel.client(S.clientId) : null; return c && GSel.canSeeClient(GDB.me, c) ? c : null; }
  function vehicle() { var v = S.vehicleId ? GSel.vehicle(S.vehicleId) : null; return v && v.clientId === S.clientId ? v : null; }
  function settings() { return GSel.settings(); }

  /* ------------------------------------------------- Documents (partagés) */
  function docOpts() {
    var s = settings();
    // La compagnie partenaire n'est imprimée sur les documents remis au client que si l'agence l'a choisi
    return { agency: s.agency, company: s.company && s.company.showOnDocs ? s.company.name : "", agent: GDB.me ? GDB.me.name : "", demo: GDB.mode === "demo" };
  }
  function person(c) { return { name: c.name, phone: CI.phone.format(c.phone), email: c.email, createdAt: c.createdAt }; }
  G.docOpts = docOpts;
  G.docAttestation = function (contractId, btn) {
    var c = GSel.contract(contractId); if (!c) return Promise.resolve();
    var pay = GSel.paymentOfContract(c.id);
    if (c.channel === "reprise") { UI.toast("Contrat souscrit ailleurs : l'attestation est celle remise à la souscription.", "info"); return Promise.resolve(); }
    if (c.status === "cancelled") { UI.toast("Ce contrat est annulé : aucune attestation ne peut être émise.", "error"); return Promise.resolve(); }
    if (!pay || !GSel.paid(pay)) { UI.toast("L'attestation est délivrée après l'encaissement complet de la prime.", "error"); return Promise.resolve(); }
    return G.savePdf(btn, function () { return global.Docs.attestation(c, GSel.vehicle(c.vehicleId), person(GSel.client(c.clientId)), docOpts()); },
      global.Docs.fileName("attestation", c.number)).then(function (r) { if (r) GDB.log("impression", { objet: "Attestation " + c.number }); });
  };
  G.docReceipt = function (paymentId, btn) {
    var p = GDB.data.payments.filter(function (x) { return x.id === paymentId; })[0]; if (!p) return Promise.resolve();
    var c = GSel.contract(p.contractId) || {}, o = docOpts();
    o.agent = p.receivedBy ? GSel.staffName(p.receivedBy) : "";
    return G.savePdf(btn, function () { return global.Docs.receipt(p, c, GSel.vehicle(c.vehicleId), person(GSel.client(p.clientId)), o); },
      global.Docs.fileName("recu", c.number || p.id));
  };
  // Message de remerciement avec le lien de vérification
  G.thanksMessage = function (c) {
    var cl = GSel.client(c.clientId), v = GSel.vehicle(c.vehicleId), s = settings();
    return GConf.fill((s.templates && s.templates.merci) || GConf.TEMPLATES.merci, { client: cl, vehicle: v, contract: c, settings: s, agent: GDB.me, link: global.Docs.verifyUrl(c) });
  };

  /* ------------------------------------------------------------- Affichage */
  function stepsBar() {
    var labels = S.mode === "reprise" ? STEPS.slice(0, 3) : STEPS;
    return '<div class="g-steps" role="list">' + labels.map(function (l, i) {
      var n = i + 1, cls = n === S.step ? " is-on" : n < S.step ? " is-done" : "";
      return '<div class="g-step' + cls + '" role="listitem"' + (n === S.step ? ' aria-current="step"' : "") + '><span class="i">' + (n < S.step ? icon("check", 13) : n) + "</span><span>" + esc(l) + "</span></div>";
    }).join("") + "</div>";
  }
  function recap() {
    var c = client(), v = vehicle(), bits = [];
    if (c && S.step > 1) bits.push('<div class="g-row">' + G.avatar(c.name) + '<span class="t"><span class="n">' + esc(c.name) + '</span><span class="d">' + esc(CI.phone.format(c.phone)) + (c.commune ? " · " + esc(c.commune) : "") + '</span></span><button type="button" class="btn btn-ghost btn-sm" data-act="goto" data-step="1">Changer</button></div>');
    if (v && S.step > 2) bits.push('<div class="g-row">' + G.vehThumb(v, "s") + '<span class="t"><span class="n">' + esc(GSel.vehicleLabel(v)) + (v.plate ? " · " + esc(v.plate) : "") + '</span><span class="d">' + esc(G.vehSpec(v)) + '</span></span><button type="button" class="btn btn-ghost btn-sm" data-act="goto" data-step="2">Changer</button></div>');
    return bits.length ? '<div class="g-card" style="margin-bottom:14px"><div class="g-list">' + bits.join("") + "</div></div>" : "";
  }

  /* ---- 1. Client ---- */
  function stepClient() {
    var recent = GSel.clients(GDB.me).slice().sort(function (a, b) { return new Date(b.updatedAt || b.createdAt) - new Date(a.updatedAt || a.createdAt); }).slice(0, 6);
    return '<div class="g-card"><div class="g-card-h"><h3>Pour quel client&nbsp;?</h3><a class="btn btn-soft btn-sm" href="' + G.href("clients", ["nouveau"], { suite: "vente" }) + '">' + icon("userPlus", 16) + "Nouveau client</a></div><div class=\"g-card-b g-stack\">" +
      '<div class="g-filter" style="max-width:none">' + icon("search", 18) + '<input type="search" id="sv-q" placeholder="Nom, téléphone ou immatriculation" value="' + esc(S.q) + '" aria-label="Rechercher un client" autocomplete="off" /></div>' +
      '<div id="sv-res"></div>' +
      (recent.length ? '<div><div class="g-over" style="margin-bottom:8px">Clients récents</div><div class="g-list" style="border:1px solid var(--border);border-radius:14px;overflow:hidden">' + recent.map(clientRow).join("") + "</div></div>" : "") +
      "</div></div>";
  }
  function clientRow(c, hint) {
    var st = GSel.clientState(c.id);
    return '<button type="button" class="g-row g-row-pick" data-act="pick-client" data-id="' + esc(c.id) + '" style="width:100%;text-align:left;background:none;border:0;cursor:pointer;font:inherit;color:inherit">' + G.avatar(c.name) +
      '<span class="t"><span class="n">' + esc(c.name) + '</span><span class="d">' + esc(typeof hint === "string" ? hint : CI.phone.format(c.phone)) + "</span></span>" + G.statePill(st) + icon("chevron", 17) + "</button>";
  }
  function bindClientSearch(host) {
    var q = host.querySelector("#sv-q"), res = host.querySelector("#sv-res");
    if (!q) return;
    function draw() {
      S.q = q.value;
      var list = GSel.search(GDB.me, q.value, 8);
      res.innerHTML = q.value.trim().length < 2 ? "" : list.length
        ? '<div class="g-list" style="border:1px solid var(--border);border-radius:14px;overflow:hidden">' + list.map(function (r) { return clientRow(r.client, r.hint); }).join("") + "</div>"
        : G.alert("", "Aucun client trouvé pour « " + esc(q.value.trim()) + ' ». <a href="' + G.href("clients", ["nouveau"], /^\+?[\d\s.]{8,}$/.test(q.value.trim()) ? { suite: "vente", tel: q.value.trim() } : { suite: "vente", nom: q.value.trim() }) + '"><b>Créer ce client</b></a>');
    }
    q.addEventListener("input", draw); draw();
    if (!("ontouchstart" in global)) setTimeout(function () { q.focus(); }, 50);
  }

  /* ---- 2. Véhicule ---- */
  function vehicleChoice(v) {
    var cv = GSel.cover(v.id), blocked = cv.contract && cv.days != null && cv.days > GDB.RENEW_WINDOW && S.mode !== "reprise";
    var covered = S.mode === "reprise" && GSel.inForce(v.id);
    var note = blocked ? "Assuré jusqu'au " + CI.fdate(cv.contract.endDate) + " : renouvellement possible à partir du " + CI.fdate(CI.addDays(cv.contract.endDate, -GDB.RENEW_WINDOW)) + "."
      : covered ? "Ce véhicule a déjà un contrat en cours dans l'application."
      : cv.state === "none" ? "Aucun contrat : première souscription."
      : cv.days < 0 ? "Expiré le " + CI.fdate(cv.contract.endDate) + " : nouveau contrat à effet d'aujourd'hui."
      : "Assuré jusqu'au " + CI.fdate(cv.contract.endDate) + " : le renouvellement prendra effet le lendemain.";
    return '<div class="g-veh">' + G.vehThumb(v, "m") + '<div class="t"><div class="row" style="gap:8px 10px;flex-wrap:wrap;align-items:center"><span class="g-strong">' + esc(GSel.vehicleLabel(v)) + "</span>" + G.plate(v.plate) + G.statePill(cv) + "</div>" +
      '<div class="g-small g-soft" style="margin-top:3px">' + esc(G.vehSpec(v)) + '</div><div class="g-small" style="margin-top:6px;color:var(--text-soft)">' + esc(note) + "</div></div>" +
      '<div class="g-quick"><button type="button" class="btn btn-ghost btn-sm btn-icon" data-act="veh-edit" data-id="' + esc(v.id) + '" aria-label="Modifier le véhicule">' + icon("edit", 16) + "</button>" +
      '<button type="button" class="btn btn-primary btn-sm" data-act="pick-veh" data-id="' + esc(v.id) + '"' + (blocked || covered ? " disabled" : "") + ">Choisir" + icon("arrowRight", 16) + "</button></div></div>";
  }
  function stepVehicle() {
    var c = client(), vs = GSel.vehiclesOf(c.id);
    return '<div class="g-card"><div class="g-card-h"><h3>Quel véhicule&nbsp;?</h3><button type="button" class="btn btn-soft btn-sm" data-act="veh-add">' + icon("plus", 16) + "Ajouter un véhicule</button></div>" +
      '<div class="g-card-b flush">' + (vs.length ? '<div class="g-list">' + vs.map(vehicleChoice).join("") + '</div><p class="g-ph-note" style="padding:10px 18px 14px">Photos d\'illustration.</p>'
        : G.empty("car", "Aucun véhicule enregistré", "Ajoutez le véhicule à partir de sa carte grise : la prime se calcule toute seule.", '<button type="button" class="btn btn-primary" data-act="veh-add">' + icon("camera", 18) + "Ajouter un véhicule</button>")) + "</div></div>";
  }

  /* ---- 3. Formule ---- */
  function terms() {
    var v = vehicle(); if (!v) return { error: "Choisissez un véhicule." };
    try {
      if (S.mode === "reprise") return GDB.repriseTerms(v, S.months, S.startDate, S.premium);
      return GDB.saleTerms(v, S.months, S.startDate || null);
    } catch (e) { return { error: e.user ? e.message : "Tarif indisponible.", field: e.field }; }
  }
  function linesHtml(q, price) {
    var r = q.rows || {}, L = P.ROW_LABELS, out = "";
    [["rc", L.rc], ["dr", L.dr], ["ipt", L.ipt], ["nette", L.nette], ["acc", L.acc], ["taxe", L.taxe], ["cedeao", L.cedeao], ["fga", L.fga]].forEach(function (k) {
      if (r[k[0]]) out += "<div><span>" + esc(k[1]) + '</span><span class="g-num">' + esc(CI.num(r[k[0]])) + "</span></div>";
    });
    return '<div class="g-lines">' + out + '<div class="tot"><span>Prime TTC</span><span class="g-num">' + esc(CI.num(price)) + " FCFA</span></div></div>";
  }
  function stepFormula() {
    var v = vehicle(), quotes = P.quotes(v), reprise = S.mode === "reprise";
    if (!quotes.length) {
      var b = P.band(v);
      return '<div class="g-card"><div class="g-card-b">' + G.alert("warn", esc(b.message || "Le tarif de ce véhicule ne peut pas être calculé.") + " Complétez la fiche du véhicule.") +
        '<div style="margin-top:14px"><button type="button" class="btn btn-primary" data-act="veh-edit" data-id="' + esc(v.id) + '">' + icon("edit", 17) + "Compléter le véhicule</button></div></div></div>";
    }
    if (!S.months || !quotes.some(function (q) { return q.months === S.months; })) S.months = P.defaultMonths(v);
    var t = terms(), q = t.quote || P.quote(v, S.months), today = CI.dayKey(new Date());
    var opts = '<div class="g-opts" role="radiogroup" aria-label="Durée du contrat">' + quotes.map(function (x) {
      return '<button type="button" class="g-opt' + (x.months === S.months ? " is-active" : "") + '" role="radio" aria-checked="' + (x.months === S.months) + '" data-act="months" data-m="' + x.months + '"><span class="a">' + x.months + ' mois</span><span class="b">' + esc(CI.num(x.price)) + " FCFA</span></button>";
    }).join("") + "</div>";
    var min = t.running ? CI.dayKey(CI.addDays(CI.startOfDay(t.running.endDate), 1)) : today;
    var dates = reprise
      ? '<div class="g-form">' + G.field({ name: "startDate", label: "Date d'effet du contrat en cours", type: "date", value: S.startDate, attrs: ' max="' + today + '" data-sv="startDate"', hint: "Date inscrite sur l'attestation remise par la compagnie." }) +
          G.field({ name: "premium", label: "Prime payée (FCFA)", value: S.premium, mode: "numeric", max: 9, opt: true, ph: CI.num(q.price), attrs: ' data-sv="premium"', hint: "Laissez vide pour reprendre le tarif de la grille." }) +
          G.field({ name: "policyNumber", label: "N° de police", value: S.policyNumber, max: 60, opt: true, attrs: ' data-sv="policyNumber"' }) +
          G.field({ name: "attestationNumber", label: "N° d'attestation", value: S.attestationNumber, max: 60, opt: true, attrs: ' data-sv="attestationNumber"' }) +
          '<div class="g-field full"><label>Période de garantie</label><div class="input" id="sv-period" style="display:flex;align-items:center;background:var(--surface-2)"></div></div></div>'
      : '<div class="g-form">' + G.field({ name: "startDate", label: "Date d'effet", type: "date", value: S.startDate || (t.start ? CI.dayKey(t.start) : min), attrs: ' min="' + min + '" max="' + CI.dayKey(CI.addDays(new Date(), GDB.RENEW_WINDOW + 1)) + '" data-sv="startDate"',
          hint: t.running ? "Le contrat actuel court jusqu'au " + esc(CI.fdate(t.running.endDate)) + " : le nouveau démarre le lendemain au plus tôt." : "Aujourd'hui par défaut. Aucune date passée." }) + '<div class="g-field"><label>Période de garantie</label><div class="input" id="sv-period" style="display:flex;align-items:center;background:var(--surface-2)"></div></div></div>';
    return '<div class="g-grid c2e" style="align-items:start"><div class="g-card"><div class="g-card-h"><h3>' + (reprise ? "Contrat en cours à reprendre" : "Durée et date d'effet") + '</h3><span class="g-pill plain">' + esc(q.categoryShort || q.categoryLabel) + '</span></div><div class="g-card-b g-stack">' +
        (reprise ? G.alert("", "Reprise d'un contrat <b>souscrit ailleurs</b> : aucun encaissement, aucune attestation. Il sert uniquement à suivre l'échéance et à relancer le client.") : "") +
        opts + dates + '<div id="sv-err">' + (t.error && !(reprise && !S.startDate) ? G.alert("bad", esc(t.error)) : "") + "</div>" +
        '<div class="row" style="gap:10px;flex-wrap:wrap"><button type="button" class="btn btn-primary btn-lg" data-act="' + (reprise ? "confirm-reprise" : "to-pay") + '"' + (t.error && !reprise ? " disabled" : "") + ">" + (reprise ? icon("check", 18) + "Enregistrer le contrat repris" : "Continuer vers l'encaissement" + icon("arrowRight", 18)) + "</button>" +
        (reprise ? "" : '<button type="button" class="btn btn-ghost btn-lg" data-act="quote">' + icon("whatsapp", 18) + "Envoyer le devis</button>") + "</div>" + G.formError() +
      "</div></div>" +
      '<div class="g-card"><div class="g-card-b g-stack"><div class="g-ph l">' + G.vehIcon(v, 30) + '<img src="' + G.photo(G.vehPhoto(v)) + '" alt="" loading="lazy" width="960" height="640" /></div>' +
        '<div class="g-total"><div><div class="l">' + (reprise ? "Tarif de la grille" : "Prime à encaisser") + '</div><div class="g-small" style="color:var(--ink-soft);margin-top:4px">' + esc(q.bandLabel) + " · " + q.months + ' mois</div></div><div class="p">' + esc(CI.num(q.price)) + ' <small style="font-size:.8rem;font-weight:600">FCFA</small></div></div>' +
        linesHtml(q, q.price) + '<p class="g-tiny muted">Tarif ' + esc(P.VERSION || "en vigueur") + " · garanties : " + esc((q.guarantees || []).join(", ")) + ". Photo d'illustration.</p></div></div></div>";
  }
  function paintPeriod(host) {
    var el = host.querySelector("#sv-period"); if (!el) return;
    var t = terms();
    el.textContent = t.error ? "—" : "du " + CI.fdate(t.start) + " au " + CI.fdate(t.end) + " inclus";
  }

  /* ---- 4. Encaissement ---- */
  function stepPay() {
    var v = vehicle(), c = client(), t = terms();
    if (t.error) return '<div class="g-card"><div class="g-card-b">' + G.alert("bad", esc(t.error)) + '<div style="margin-top:14px"><button type="button" class="btn btn-ghost" data-act="goto" data-step="3">' + icon("arrowLeft", 17) + "Revenir à la formule</button></div></div></div>";
    var q = t.quote, m = CI.payMethod(S.method), op = CI.phone.operator(c.phone);
    var methods = '<div class="g-opts" role="radiogroup" aria-label="Moyen de paiement">' + CI.PAY_METHODS.map(function (x) {
      return '<button type="button" class="g-opt' + (x.id === S.method ? " is-active" : "") + '" role="radio" aria-checked="' + (x.id === S.method) + '" data-act="method" data-m="' + x.id + '" style="--sw:' + esc(x.tone) + '"><span class="sw"></span><span class="a">' + esc(x.label) + '</span><span class="b">' + (x.ref ? "Référence demandée" : "Remis au guichet") + "</span></button>";
    }).join("") + "</div>";
    return '<div class="g-grid c2e" style="align-items:start"><div class="g-card"><div class="g-card-h"><h3>Encaissement</h3></div><div class="g-card-b g-stack">' + methods +
        (op && op.money && S.method === "especes" ? '<p class="g-tiny muted">Numéro du client : ' + esc(op.name) + ". Paiement mobile possible.</p>" : "") +
        '<div class="g-form">' + (m.ref ? G.field({ name: "reference", label: "Référence du paiement", value: S.reference, max: 80, attrs: ' data-sv="reference"', ph: S.method === "cheque" ? "N° du chèque et banque" : S.method === "virement" ? "Référence du virement" : "ID de la transaction",
            hint: S.method === "cheque" || S.method === "virement" ? "Elle figurera sur le reçu." : "Identifiant reçu par SMS après le paiement : vérifiez-le avant de valider.", full: true }) : "") +
          G.field({ name: "policyNumber", label: "N° de police", value: S.policyNumber, max: 60, opt: true, attrs: ' data-sv="policyNumber"' }) +
          G.field({ name: "attestationNumber", label: "N° de l'attestation remise", value: S.attestationNumber, max: 60, opt: true, attrs: ' data-sv="attestationNumber"', hint: "Numéro de l'attestation de la compagnie, si vous la remettez maintenant." }) + "</div>" +
        G.alert("", "La garantie n'est acquise qu'après le paiement complet de la prime : validez seulement une fois l'argent reçu.") + G.formError() +
        '<div class="row" style="gap:10px;flex-wrap:wrap"><button type="button" class="btn btn-primary btn-lg" data-act="confirm-sale">' + icon("check", 18) + "Encaisser " + esc(CI.num(q.price)) + ' FCFA</button><button type="button" class="btn btn-ghost btn-lg" data-act="goto" data-step="3">Retour</button></div>' +
      "</div></div>" +
      '<div class="g-card"><div class="g-card-h"><h3>Récapitulatif</h3></div><div class="g-card-b g-stack">' + G.dl([["Assuré", c.name], ["Véhicule", GSel.vehicleLabel(v) + (v.plate ? " · " + v.plate : "")], ["Garantie", q.coverageName || "Responsabilité civile"], ["Durée", q.months + " mois"],
          ["Prise d'effet", CI.fdate(t.start)], ["Échéance", CI.fdate(t.end) + " inclus"], t.renewedFrom ? ["Nature", t.running ? "Renouvellement sans interruption" : "Reprise après expiration"] : ["Nature", "Première souscription"]]) +
        '<div class="g-total"><div class="l">Total à encaisser</div><div class="p">' + esc(CI.num(q.price)) + ' <small style="font-size:.8rem;font-weight:600">FCFA</small></div></div></div></div></div>';
  }

  /* ---- 5. Terminé ---- */
  function stepDone(contractId) {
    var c = GSel.contract(contractId), cl = c ? GSel.client(c.clientId) : null, v = c ? GSel.vehicle(c.vehicleId) : null;
    if (!c || !cl || !GSel.canSeeClient(GDB.me, cl)) return G.empty("file", "Contrat introuvable", "", '<a class="btn btn-primary" href="#vente">Nouvelle vente</a>');
    var pay = GSel.paymentOfContract(c.id), d = { paymentId: pay ? pay.id : "", method: pay ? pay.method : "", reference: pay ? pay.reference : "" };
    var reprise = c.channel === "reprise", wa = cl.whatsapp || cl.phone, msg = reprise ? "" : G.thanksMessage(c);
    return G.head({ photo: "cles", pos: "50% 45%", over: reprise ? "Contrat repris pour le suivi" : "Vente enregistrée", title: reprise ? "Échéance suivie jusqu'au " + CI.fdate(c.endDate) : CI.num(c.price) + " FCFA encaissés",
        sub: esc(cl.name) + " · " + esc(GSel.vehicleLabel(v)) + (v && v.plate ? " · " + esc(v.plate) : "") + " · contrat <b>" + esc(c.number) + "</b>",
        actions: '<a class="btn btn-primary" href="#vente">' + icon("plus", 18) + 'Nouvelle vente</a><a class="btn btn-ghost" href="' + G.href("clients", [cl.id]) + '">Fiche client</a>' }) +
      '<div class="g-grid c2" style="align-items:start"><div class="g-card"><div class="g-card-h"><h3>' + (reprise ? "Contrat" : "Documents à remettre") + '</h3>' + G.contractPill(c) + '</div><div class="g-card-b g-stack">' +
        G.dl([["Contrat", c.number], ["Période", "du " + CI.fdate(c.startDate) + " au " + CI.fdate(c.endDate) + " inclus"], ["Durée", c.months + " mois"], reprise ? null : ["Paiement", CI.payMethod(d.method).label + (d.reference ? " · réf. " + d.reference : "")],
          c.policyNumber ? ["Police n°", c.policyNumber] : null, c.attestationNumber ? ["Attestation n°", c.attestationNumber] : null]) +
        (reprise ? G.alert("", "Aucune attestation n'est émise pour un contrat repris. Le client sera relancé avant l'échéance.")
          : '<div class="g-quick"><button type="button" class="g-qbtn call" data-act="doc-att" data-id="' + esc(c.id) + '">' + icon("download", 18) + 'Attestation (PDF)</button><button type="button" class="g-qbtn" data-act="doc-rec" data-id="' + esc(d.paymentId) + '">' + icon("receipt", 18) + "Reçu (PDF)</button>" +
            '<a class="g-qbtn" href="' + G.href("contrats", [c.id]) + '">' + icon("file", 18) + "Voir le contrat</a></div>" +
            '<p class="g-tiny muted">Attestation et reçu Amas Assurances, avec QR code de vérification.</p>') + "</div></div>" +
      (reprise ? "" : '<div class="g-card"><div class="g-card-h"><h3>Prévenir le client</h3></div><div class="g-card-b g-stack"><div class="g-msg">' + esc(msg) + '</div><div class="g-quick">' +
        '<button type="button" class="g-qbtn wa" data-act="ext" data-url="' + esc(CI.phone.wa(wa, msg)) + '" data-title="WhatsApp — ' + esc(cl.name) + '" data-display="' + esc(CI.phone.format(wa)) + '">' + icon("whatsapp", 18) + "Envoyer sur WhatsApp</button>" +
        '<button type="button" class="g-qbtn" data-act="copy-msg" data-id="' + esc(c.id) + '">' + icon("copy", 18) + "Copier le message</button></div></div></div>") + "</div>";
  }

  /* ------------------------------------------------------------------ Rendu */
  function render(host, args, query) {
    query = query || {};
    if (args[0] === "termine") { host.innerHTML = stepDone(args[1]); return; }
    if (!S) S = fresh();
    // Arrivée par un lien (une seule fois par navigation) : client, véhicule ou reprise demandés
    if (seenNav !== G.navId) {
      seenNav = G.navId;
      var wantReprise = query.mode === "reprise" && G.can("contracts.reprise");
      if (query.c && query.c !== S.clientId) { S = fresh(); S.clientId = query.c; S.step = 2; }
      if (query.c || query.mode) S.mode = wantReprise ? "reprise" : "vente";
      if (query.v && S.clientId) {
        var qv = GSel.vehicle(query.v);
        if (qv && qv.clientId === S.clientId) { S.vehicleId = qv.id; S.step = 3; S.startDate = ""; S.months = null; }
      }
    }
    // Cohérence : une étape n'est jamais affichée sans ce qui la précède
    if (S.step > 1 && !client()) { S.clientId = null; S.step = 1; }
    if (S.step > 2 && !vehicle()) { S.vehicleId = null; S.step = Math.min(S.step, 2); }
    if (S.step > 3 && S.mode === "reprise") S.step = 3;
    var c = client();
    host.innerHTML = G.head({ title: S.mode === "reprise" ? "Reprendre un contrat en cours" : "Nouvelle vente",
        sub: S.mode === "reprise" ? "Pour suivre l'échéance d'un contrat souscrit ailleurs." : "Le prix vient de la grille tarifaire : il ne se saisit pas.",
        actions: (S.step > 1 ? '<button type="button" class="btn btn-ghost" data-act="restart">' + icon("refresh", 17) + "Recommencer</button>" : "") +
          (G.can("contracts.reprise") && S.step <= 2 ? (S.mode === "reprise" ? '<a class="btn btn-ghost" href="' + G.href("vente", [], c ? { c: c.id, mode: "vente" } : { mode: "vente" }) + '">Vente normale</a>'
            : '<a class="btn btn-ghost" href="' + G.href("vente", [], c ? { c: c.id, mode: "reprise" } : { mode: "reprise" }) + '">' + icon("history", 17) + "Reprendre un contrat en cours</a>") : "") }) +
      stepsBar() + recap() + (S.step === 1 ? stepClient() : S.step === 2 ? stepVehicle() : S.step === 3 ? stepFormula() : stepPay());
    if (S.step === 1) bindClientSearch(host);
    if (S.step === 3) paintPeriod(host);
    // Les champs alimentent l'état sans redessiner l'écran
    Array.prototype.forEach.call(host.querySelectorAll("[data-sv]"), function (el) {
      el.addEventListener("input", function () { S[el.getAttribute("data-sv")] = el.value; });
      el.addEventListener("change", function () {
        S[el.getAttribute("data-sv")] = el.value;
        if (el.getAttribute("data-sv") === "startDate" || el.getAttribute("data-sv") === "premium") {
          var t = terms(), err = host.querySelector("#sv-err"), go = host.querySelector('[data-act="to-pay"]');
          if (err) err.innerHTML = t.error ? G.alert("bad", esc(t.error)) : "";
          if (go) go.disabled = !!t.error;
          paintPeriod(host);
        }
      });
    });
  }
  function step(n) { S.step = n; G.render(); global.scrollTo(0, 0); }

  var actions = {
    "pick-client": function (el) { var id = el.getAttribute("data-id"), mode = S.mode; S = fresh(); S.mode = mode; S.clientId = id; step(2); },
    "pick-veh": function (el) { S.vehicleId = el.getAttribute("data-id"); S.months = null; S.startDate = ""; S.premium = ""; step(3); },
    "veh-add": function () { G.vehicleForm({ clientId: S.clientId, done: function (v) { S.vehicleId = v.id; S.months = null; S.startDate = ""; if (GSel.cover(v.id).state === "none") step(3); else G.render(); } }); },
    "veh-edit": function (el) { var v = GSel.vehicle(el.getAttribute("data-id")); if (v) G.vehicleForm({ clientId: v.clientId, vehicle: v, done: function () { G.render(); } }); },
    months: function (el) { S.months = +el.getAttribute("data-m"); G.render(true); },
    method: function (el) { S.method = el.getAttribute("data-m"); G.render(true); },
    "goto": function (el) { step(+el.getAttribute("data-step")); },
    "to-pay": function () { var t = terms(); if (t.error) return UI.toast(t.error, "error"); S.startDate = CI.dayKey(t.start); step(4); },
    restart: function () { S = fresh(); G.go("#vente"); },
    quote: function (el) {
      var c = client(), v = vehicle(), t = terms(), q = t.quote || P.quote(v, S.months), s = settings();
      if (!q || !q.ok) return UI.toast("Tarif indisponible pour ce véhicule.", "error");
      var msg = GConf.fill((s.templates && s.templates.devis) || GConf.TEMPLATES.devis, { client: c, vehicle: v, price: q.price, months: q.months, settings: s, agent: GDB.me });
      var wa = c.whatsapp || c.phone;
      G.formModal({
        title: "Envoyer le devis", ok: "Ouvrir WhatsApp", icon: "whatsapp",
        body: '<p class="g-small g-soft">Message envoyé à ' + esc(c.name) + " (" + esc(CI.phone.format(wa)) + "). Vous pouvez le modifier.</p>" +
          G.field({ name: "msg", label: "Message", type: "textarea", rows: 7, value: msg, max: 1200 }) +
          G.field({ name: "followUpAt", label: "Me rappeler de le relancer le", type: "date", opt: true, value: CI.dayKey(CI.addDays(new Date(), 3)), attrs: ' min="' + CI.dayKey(new Date()) + '"' }),
        submit: function (d) {
          var url = CI.phone.wa(wa, d.msg);
          if (!url) throw GDB.fail("Ce client n'a pas de numéro utilisable pour WhatsApp.");
          return GDB.addInteraction({ clientId: c.id, kind: "devis", channel: "whatsapp", outcome: "envoye", note: "Devis " + q.months + " mois : " + CI.fcfa(q.price) + " (" + GSel.vehicleLabel(v) + (v.plate ? " " + v.plate : "") + ")", followUpAt: d.followUpAt || null })
            .then(function () { UI.openExternal(url, { title: "WhatsApp — " + c.name, display: CI.phone.format(wa) }); return true; });
        },
        done: function () { UI.toast("Devis noté dans l'historique du client.", "success"); }
      });
    },
    "confirm-sale": function (el) {
      var c = client(), v = vehicle(), t = terms(), host = document.getElementById("g-view");
      if (t.error) return UI.toast(t.error, "error");
      var m = CI.payMethod(S.method);
      if (m.ref && !String(S.reference || "").trim()) return G.showError(host, GDB.fail("Indiquez la référence du paiement (" + m.label + ").", "reference"));
      UI.confirm({ title: "Confirmer l'encaissement", okLabel: "Oui, " + CI.num(t.quote.price) + " FCFA reçus",
        body: "<p>Vous confirmez avoir reçu <b>" + esc(CI.fcfa(t.quote.price)) + "</b> de <b>" + esc(c.name) + "</b> (" + esc(m.label) + (S.reference ? ", réf. " + esc(S.reference) : "") + ").</p><p class=\"g-small g-soft\" style=\"margin-top:8px\">Le contrat sera émis du " + esc(CI.fdate(t.start)) + " au " + esc(CI.fdate(t.end)) + " inclus. Une vente enregistrée ne se modifie plus : elle s'annule par le gérant.</p>" })
        .then(function (ok) {
          if (!ok) return;
          G.busy(el, host, function () {
            return GDB.sell({ clientId: c.id, vehicleId: v.id, months: S.months, method: S.method, reference: S.reference, startDate: S.startDate || null, policyNumber: S.policyNumber, attestationNumber: S.attestationNumber })
              .then(function (r) {
                S = null;
                UI.toast("Vente enregistrée : contrat " + r.contract.number + ".", "success");
                G.go(G.href("vente", ["termine", r.contract.id]));
              });
          });
        });
    },
    "confirm-reprise": function (el) {
      var c = client(), v = vehicle(), host = document.getElementById("g-view");
      G.busy(el, host, function () {
        return GDB.reprise({ clientId: c.id, vehicleId: v.id, months: S.months, startDate: S.startDate, premium: S.premium, policyNumber: S.policyNumber, attestationNumber: S.attestationNumber })
          .then(function (r) { S = null; UI.toast("Contrat repris pour le suivi.", "success"); G.go(G.href("vente", ["termine", r.contract.id])); });
      });
    },
    "doc-att": function (el) { G.docAttestation(el.getAttribute("data-id"), el); },
    "doc-rec": function (el) { G.docReceipt(el.getAttribute("data-id"), el); },
    "copy-msg": function (el) { var c = GSel.contract(el.getAttribute("data-id")); if (c) UI.copy(G.thanksMessage(c), el); }
  };

  G.views.vente = {
    title: function (args) { return args[0] === "termine" ? "Contrat enregistré" : S && S.mode === "reprise" ? "Reprise de contrat" : "Nouvelle vente"; },
    perm: "sale", render: render, actions: actions
  };
  G.saleReset = function () { S = null; };
})(window);
