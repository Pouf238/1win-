/* ==========================================================================
   Amas Assurances — Gestion : e-mails aux clients et demandes des clients
   - e-mails automatiques : rappels d'échéance, contrat émis, suivi de sinistre,
     bienvenue ;
   - e-mails envoyés par l'équipe : relance, réponse, message d'information ;
   - demandes déposées par les clients depuis leur espace (être rappelé,
     question, réclamation…).
   En démonstration rien n'est réellement envoyé : chaque e-mail est tracé avec
   l'état « simulé ». En production, l'envoi et le journal sont tenus par le
   serveur (fonctions send-email et expiry-reminders).
   ========================================================================== */
(function (global) {
  "use strict";
  var CI = global.CI, GConf = global.GConf, GSel = global.GSel, GDB = global.GDB;
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  function fail(m, f) { return GDB.fail(m, f); }
  function iso(d) { return new Date(d).toISOString(); }
  function line(s, max) { return String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim().slice(0, max || 200); }
  function text(s, max) { return String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max || 2000); }
  function wrap(fn) { return function () { var a = arguments, self = this; return new Promise(function (res) { res(fn.apply(self, a)); }); }; }
  function need(perm) {
    if (!GDB.me) throw fail("Session expirée : reconnectez-vous.", "session");
    if (GDB.locked) throw fail("Application verrouillée.", "locked");
    if (perm && !GConf.can(GDB.me, perm)) throw fail(GConf.denied(perm), "forbidden");
  }
  function scoped(id) {
    var c = GSel.client(id);
    if (!c || !GSel.canSeeClient(GDB.me, c)) throw fail("Client introuvable.", "client");
    return c;
  }
  function uid(p) { return global.Store.util.uid(p); }
  var ALL = { id: null, role: "admin", active: true }; // portée complète pour les traitements automatiques

  /* ----------------------------------------------------------------- Modèles */
  var KINDS = {
    rappel_avant: { label: "Rappel avant l'échéance", group: "echeance", tone: "brand" },
    rappel_jour: { label: "Rappel le jour de l'échéance", group: "echeance", tone: "warning" },
    rappel_apres: { label: "Relance après expiration", group: "echeance", tone: "danger" },
    contrat: { label: "Contrat émis", group: "contrat", tone: "success" },
    sinistre: { label: "Suivi de sinistre", group: "sinistre", tone: "warning" },
    bienvenue: { label: "Bienvenue", group: "bienvenue", tone: "brand" },
    demande: { label: "Réponse à une demande", group: "demande", tone: "brand" },
    information: { label: "Information", group: "information", tone: "" },
    libre: { label: "Message", group: "libre", tone: "" }
  };
  var GROUPS = { echeance: "Rappels d'échéance", contrat: "Contrat émis ou renouvelé", sinistre: "Suivi des sinistres", bienvenue: "Bienvenue à l'ouverture d'un compte" };
  var TEMPLATES = {
    rappel_avant: { subject: "Votre assurance {vehicule} arrive à échéance le {date}",
      body: "Bonjour {nom},\n\nL'assurance de votre {vehicule} ({immat}) arrive à échéance le {date} ({delai}).\n\nPour rester couvert sans interruption, renouvelez-la dès maintenant :\n- Renouvellement {duree} : {prime} TTC\n- En ligne, depuis votre espace client : {espace}\n- Ou auprès de nous, par Wave, Orange Money, MTN MoMo, Moov Money ou en espèces\n\nUne question ? Répondez simplement à cet e-mail." },
    rappel_jour: { subject: "Votre assurance {vehicule} expire aujourd'hui",
      body: "Bonjour {nom},\n\nL'assurance de votre {vehicule} ({immat}) expire aujourd'hui. À partir de demain, votre véhicule ne sera plus couvert.\n\nRenouvelez-la dès maintenant : {duree} = {prime} TTC.\n{espace}\n\nNous restons à votre disposition : répondez simplement à cet e-mail." },
    rappel_apres: { subject: "Votre assurance {vehicule} a expiré le {date}",
      body: "Bonjour {nom},\n\nL'assurance de votre {vehicule} ({immat}) a expiré le {date}. Votre véhicule n'est plus couvert : circuler sans assurance vous expose à des sanctions et, en cas d'accident, à devoir indemniser vous-même les victimes.\n\nVous pouvez reprendre votre couverture en quelques minutes : {duree} = {prime} TTC.\n{espace}\n\nBesoin d'aide ? Répondez simplement à cet e-mail." },
    contrat: { subject: "Votre contrat {contrat} est actif",
      body: "Bonjour {nom},\n\nMerci de votre confiance. Votre {vehicule} ({immat}) est assuré jusqu'au {date} inclus.\n\n- Contrat n° {contrat}\n- Durée : {duree}\n- Prime réglée : {prime} TTC\n\nVotre attestation et votre reçu sont disponibles dans votre espace client : {espace}\nVérifier l'attestation : {lien}\n\nBonne route." },
    sinistre: { subject: "Votre dossier de sinistre : {statut}",
      body: "Bonjour {nom},\n\nVotre dossier de sinistre « {dossier} » concernant votre {vehicule} ({immat}) est à l'étape : {statut}.\n\n{detail}\n\nVous pouvez suivre votre dossier dans votre espace client : {espace}\nPour toute précision, répondez simplement à cet e-mail." },
    bienvenue: { subject: "Bienvenue chez {agence}",
      body: "Bonjour {nom},\n\nVotre espace client est prêt. Vous pouvez y assurer votre véhicule en quelques minutes, retrouver vos attestations, renouveler votre contrat et déclarer un sinistre.\n\nAccéder à mon espace : {espace}\n\nNotre équipe se tient à votre disposition." },
    demande: { subject: "Votre demande : {objet}",
      body: "Bonjour {nom},\n\nNous avons traité votre demande « {objet} ».\n\n{detail}\n\nNous restons à votre disposition : répondez simplement à cet e-mail." }
  };
  var VARIABLES = ["{nom}", "{vehicule}", "{immat}", "{date}", "{delai}", "{duree}", "{prime}", "{contrat}", "{espace}", "{lien}", "{agence}", "{statut}", "{dossier}", "{detail}", "{objet}"];
  var REQUEST_TYPES = (global.Store && global.Store.REQUEST_TYPES) || ["Être rappelé", "Question sur mon contrat", "Modifier mes informations", "Problème de paiement", "Attestation perdue ou erronée", "Réclamation", "Autre demande"];
  var REQUEST_STATUS = { nouvelle: { label: "Nouvelle", tone: "warning" }, encours: { label: "En cours", tone: "brand" }, traitee: { label: "Traitée", tone: "success" } };
  var SEGMENTS = { tous: "Tous les clients", assures: "Clients assurés", bientot: "Échéance dans les 30 jours", expires: "Contrat expiré", prospects: "Prospects (jamais assurés)" };

  function base() { try { return global.location.href.split("#")[0].split("?")[0].replace(/[^/]*$/, ""); } catch (e) { return ""; } }
  function spaceUrl() { return base() + "app.html"; }
  function settings() { return GSel.settings(); }
  function template(kind, s) {
    var t = ((s || settings()).emailTemplates || {})[kind];
    return t && t.subject && t.body ? t : TEMPLATES[kind] || null;
  }
  // Pied de message : signature, coordonnées, puis la mention de désinscription
  function footer(s, kind) {
    var a = s.agency || {}, e = s.email || {}, out = ["", "--"];
    if (e.signature) out.push(e.signature);
    out.push([a.name, a.address].filter(Boolean).join(" · "));
    var contact = [a.phone ? "Tél. " + CI.phone.format(a.phone) : "", a.whatsapp && a.whatsapp !== a.phone ? "WhatsApp " + CI.phone.format(a.whatsapp) : "", e.replyTo || a.email || ""].filter(Boolean).join(" · ");
    if (contact) out.push(contact);
    var g = (KINDS[kind] || {}).group;
    if (g === "echeance") out.push("", "Vous recevez ce rappel parce que vous avez un contrat chez " + (a.name || "Amas Assurances") + ". Pour ne plus recevoir nos rappels par e-mail, répondez « STOP » ou modifiez vos préférences dans votre espace client.");
    if (g === "information") out.push("", "Pour ne plus recevoir nos informations par e-mail, répondez « STOP » ou modifiez vos préférences dans votre espace client.");
    return out.join("\n");
  }
  // Contexte de remplissage pour un client (et, s'il y a lieu, un contrat)
  function ctxFor(client, contract, extra) {
    var v = contract ? GSel.vehicle(contract.vehicleId) : null, s = settings(), price = contract ? contract.price : null;
    if (contract && v && global.PRICING) { var q = global.PRICING.quote(v, contract.months); if (q && q.ok) price = q.price; }
    var link = "";
    try { if (contract && contract.verifyToken && global.Docs) link = global.Docs.verifyUrl(contract); } catch (e) { link = ""; }
    return { client: client, vehicle: v, contract: contract, days: contract ? CI.daysLeft(contract.endDate) : null, price: price, months: contract ? contract.months : null,
      settings: s, agent: GDB.me, link: link, extra: Object.assign({ espace: spaceUrl(), statut: "", dossier: "", detail: "", objet: "" }, extra || {}) };
  }
  function tidy(body) { return String(body).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim(); }
  // Objet et corps d'un e-mail, prêts à être envoyés (texte brut)
  function fill(kind, ctx, custom) {
    var s = ctx.settings || settings(), t = custom || template(kind, s) || { subject: "", body: "" };
    return { subject: line(GConf.fill(t.subject, ctx), 150), body: tidy(GConf.fill(t.body, ctx)) + "\n" + footer(s, kind) };
  }

  /* ------------------------------------------------------------- Sélecteurs */
  function data() { return GDB.data || {}; }
  function userOf(client) { return client && client.userId ? (data().users || []).filter(function (u) { return u.id === client.userId; })[0] || null : null; }
  function emailOf(client) { var e = String((client && client.email) || "").trim().toLowerCase(); return EMAIL_RE.test(e) ? e : ""; }
  // Pourquoi ce client ne peut pas recevoir ce type d'e-mail ("" s'il le peut)
  function block(client, kind) {
    var g = (KINDS[kind] || {}).group, u = userOf(client), prefs = (u && u.prefs) || {};
    if (!emailOf(client)) return "Aucune adresse e-mail valide sur la fiche.";
    if (client.noEmail) return "Ce client ne souhaite pas recevoir d'e-mails.";
    if (prefs.email === false && g !== "demande" && g !== "contrat" && g !== "sinistre") return "Ce client a désactivé les e-mails dans son espace.";
    if (g === "echeance" && client.noReminder) return "Ce client a demandé à ne plus être relancé.";
    if (g === "echeance" && prefs.autoRenew === false) return "Ce client a désactivé les rappels d'échéance dans son espace.";
    if (g === "information" && prefs.news === false) return "Ce client a refusé les messages d'information.";
    // Adresse recopiée d'un compte en ligne : on n'y écrit qu'une fois confirmée par son titulaire
    if (((data().gestion || {}).mailPending || {})[client.id]) return "L'adresse e-mail de ce compte n'est pas encore confirmée.";
    return "";
  }
  function emails(me) {
    var ids = null;
    if (me && GSel.scopeOwn(me)) { ids = {}; GSel.clients(me).forEach(function (c) { ids[c.id] = 1; }); }
    return (data().emails || []).filter(function (e) { return !ids || ids[e.clientId]; }).sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
  }
  function emailsOf(clientId) { return (data().emails || []).filter(function (e) { return e.clientId === clientId; }).sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); }); }
  function lastReminder(contractId) {
    var best = null;
    (data().emails || []).forEach(function (e) { if (e.contractId === contractId && /^rappel_/.test(e.kind) && e.status !== "échec" && (!best || new Date(e.createdAt) > new Date(best.createdAt))) best = e; });
    return best;
  }
  // Seuil de rappel franchi le plus récemment pour ce contrat (ou null hors période)
  function step(contract, now) {
    var s = settings().email || {}, end = CI.startOfDay(contract.endDate), today = CI.startOfDay(now || new Date());
    var marks = [{ t: 0, at: end }];
    GSel.stepsFor(contract, s.beforeDays || []).forEach(function (t) { marks.push({ t: t, at: CI.addDays(end, -t) }); });
    (s.afterDays || []).forEach(function (t) { marks.push({ t: -t, at: CI.addDays(end, t) }); });
    var last = marks.reduce(function (m, x) { return x.at > m ? x.at : m; }, end);
    if (today - last > 3 * CI.DAY) return null; // au-delà du dernier seuil, on n'écrit plus
    var passed = marks.filter(function (m) { return m.at <= today; }).sort(function (a, b) { return b.at - a.at; })[0];
    if (!passed) return null;
    var days = CI.daysLeft(contract.endDate, now);
    return { t: passed.t, crossed: passed.at, kind: days < 0 ? "rappel_apres" : days === 0 ? "rappel_jour" : "rappel_avant" };
  }
  function span() { var s = settings().email || {}; return { from: -(Math.max.apply(null, (s.afterDays || []).concat([0])) + 3), to: Math.max.apply(null, (s.beforeDays || []).concat([1])) }; }
  // Rappels d'échéance à envoyer maintenant
  function due(now) {
    var s = settings().email || {};
    if (!s.auto || !s.events || s.events.echeance === false) return [];
    return GSel.renewals(ALL, span(), now).map(function (r) {
      if (r.contract.lost) return null;
      var st = step(r.contract, now);
      if (!st || block(r.client, st.kind)) return null;
      var last = lastReminder(r.contract.id);
      if (last && new Date(last.createdAt) >= st.crossed) return null;
      return Object.assign({ kind: st.kind, step: st.t }, r);
    }).filter(Boolean);
  }
  // Prochains rappels prévus (aperçu) : date, contrat et type de message
  function upcoming(now, horizon) {
    var s = settings().email || {}, today = CI.startOfDay(now || new Date()), out = [];
    if (!s.auto || !s.events || s.events.echeance === false) return out;
    GSel.renewals(ALL, { from: span().from, to: span().to + (horizon || 14) }, now).forEach(function (r) {
      if (r.contract.lost || block(r.client, "rappel_avant")) return;
      var end = CI.startOfDay(r.contract.endDate), marks = [{ t: 0, at: end }];
      GSel.stepsFor(r.contract, s.beforeDays || []).forEach(function (t) { marks.push({ t: t, at: CI.addDays(end, -t) }); });
      (s.afterDays || []).forEach(function (t) { marks.push({ t: -t, at: CI.addDays(end, t) }); });
      marks.forEach(function (m) {
        var d = Math.round((m.at - today) / CI.DAY);
        if (d >= 1 && d <= (horizon || 14)) out.push({ at: m.at, inDays: d, step: m.t, kind: m.t > 0 ? "rappel_avant" : m.t === 0 ? "rappel_jour" : "rappel_apres", client: r.client, vehicle: r.vehicle, contract: r.contract });
      });
    });
    return out.sort(function (a, b) { return a.at - b.at; });
  }
  // Destinataires d'un message d'information
  function segment(me, key) {
    return GSel.clients(me).filter(function (c) {
      if (block(c, "information")) return false;
      if (key === "tous" || !key) return true;
      var st = GSel.clientState(c.id).state;
      if (key === "assures") return st === "ok" || st === "soon" || st === "upcoming";
      if (key === "bientot") return st === "soon";
      if (key === "expires") return st === "expired" || st === "lost";
      if (key === "prospects") return st === "none";
      return false;
    });
  }
  function coverage(me) {
    var list = GSel.clients(me), withMail = 0, blocked = 0;
    list.forEach(function (c) { if (emailOf(c)) { withMail++; if (block(c, "rappel_avant")) blocked++; } });
    return { clients: list.length, withEmail: withMail, without: list.length - withMail, blocked: blocked };
  }
  function requests(me) {
    return (data().requests || []).filter(function (r) { var c = GSel.client(r.clientId); return c && (!me || GSel.canSeeClient(me, c)); })
      .sort(function (a, b) { return (a.status === "traitee") - (b.status === "traitee") || new Date(b.createdAt) - new Date(a.createdAt); });
  }
  function requestsOf(clientId) { return (data().requests || []).filter(function (r) { return r.clientId === clientId; }).sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); }); }
  function requestCounts(me) {
    var n = { nouvelle: 0, encours: 0, traitee: 0 };
    requests(me).forEach(function (r) { n[r.status] = (n[r.status] || 0) + 1; });
    n.open = n.nouvelle + n.encours;
    return n;
  }

  /* -------------------------------------------------- Moteur de démonstration */
  var Demo = GDB.engines.demo;
  function push(row) {
    var d = data();
    if (!Array.isArray(d.emails)) d.emails = [];
    d.emails.push(row);
    if (d.emails.length > 5000) d.emails.splice(0, d.emails.length - 5000);
    return row;
  }
  function make(client, kind, mail, o) {
    o = o || {};
    return { id: uid("em"), clientId: client.id, to: emailOf(client), kind: kind, subject: mail.subject, body: mail.body, status: "simulé",
      auto: !!o.auto, sentBy: o.auto ? null : (GDB.me ? GDB.me.id : null), contractId: o.contractId || null, claimId: o.claimId || null,
      requestId: o.requestId || null, batch: o.batch || null, step: o.step == null ? null : o.step, createdAt: iso(o.at || new Date()) };
  }
  function eventOn(group) { var s = settings().email || {}; return s.auto !== false && (!s.events || s.events[group] !== false); }
  // E-mail automatique déclenché par un événement (vente, sinistre, inscription)
  function autoEvent(kind, client, contract, extra, o) {
    if (!client || !eventOn(KINDS[kind].group) || block(client, kind)) return null;
    return push(make(client, kind, fill(kind, ctxFor(client, contract, extra)), Object.assign({ auto: true, contractId: contract ? contract.id : null }, o || {})));
  }
  function claimExtra(claim, status) {
    return { statut: status || claim.status, dossier: claim.type || "Sinistre", detail: GConf.CLAIM_NOTES[status || claim.status] || "" };
  }
  Demo.sendEmail = function (o) {
    var row = push(make(o.client, o.kind, { subject: o.subject, body: o.body }, { contractId: o.contractId, claimId: o.claimId, requestId: o.requestId }));
    this.audit("email", "client", o.client.id, { client: o.client.name, type: KINDS[o.kind].label, objet: o.subject });
    if (o.client.userId && /^(information|libre|demande)$/.test(o.kind)) global.Store.notify(o.client.userId, o.subject, o.body.split("\n--")[0].replace(/\s+/g, " ").slice(0, 160), "mail", "#notifications");
    this.save();
    return row;
  };
  Demo.sendInfo = function (o) {
    var batch = uid("lot"), n = 0;
    o.clients.forEach(function (c) {
      var mail = fill("information", ctxFor(c, null), { subject: o.subject, body: o.body });
      push(make(c, "information", mail, { batch: batch }));
      if (c.userId) global.Store.notify(c.userId, mail.subject, mail.body.split("\n--")[0].replace(/\s+/g, " ").slice(0, 160), "mail", "#notifications");
      n++;
    });
    this.audit("email.info", "", "", { destinataires: n, cible: SEGMENTS[o.segment] || "", objet: o.subject });
    this.save();
    return { sent: n, batch: batch };
  };
  Demo.runEmailJob = function (now, manual) {
    var d = data(), list = due(now), self = this;
    list.forEach(function (r) { push(make(r.client, r.kind, fill(r.kind, ctxFor(r.client, r.contract)), { auto: true, contractId: r.contract.id, step: r.step, at: now })); });
    d.gestion = d.gestion || {};
    d.gestion.emailJobDay = CI.dayKey(now || new Date());
    if (list.length || manual) self.audit("email.auto", "", "", { envoyes: list.length, mode: manual ? "lancement manuel" : "automatique" }, manual ? null : { id: null, name: "Automatique" });
    this.save();
    return { sent: list.length };
  };
  Demo.updateRequest = function (r, patch) {
    var cl = GSel.client(r.clientId), now = iso(new Date());
    r.status = patch.status;
    if (patch.reply) r.reply = patch.reply;
    r.handledBy = GDB.me.id; r.handledAt = now;
    r.updates = (r.updates || []).concat([{ at: now, status: patch.status, by: GDB.me.id, note: patch.reply || "" }]);
    this.audit("request.update", "client", r.clientId, { client: cl ? cl.name : "", demande: r.type, etat: REQUEST_STATUS[patch.status].label });
    if (r.userId) global.Store.notify(r.userId, "Votre demande : " + REQUEST_STATUS[patch.status].label.toLowerCase(), patch.reply || (patch.status === "encours" ? "Notre équipe s'occupe de votre demande « " + r.type + " »." : "Votre demande « " + r.type + " » a été traitée."), "headset", "#help");
    if (patch.email && cl && !block(cl, "demande")) push(make(cl, "demande", fill("demande", ctxFor(cl, null, { objet: r.type, detail: patch.reply || "" })), { requestId: r.id }));
    this.save();
    return r;
  };
  // Les événements de l'espace client (inscription, souscription, sinistre) attendent ici
  function flushOutbox() {
    var d = data(), n = 0;
    if (!Array.isArray(d.outbox) || !d.outbox.length) return 0;
    d.outbox.splice(0).forEach(function (it) {
      var cl = (d.clients || []).filter(function (c) { return c.userId === it.userId; })[0];
      if (!cl || !KINDS[it.kind]) return;
      var ct = it.contractId ? GSel.contract(it.contractId) : null, extra = null;
      if (it.kind === "sinistre") { var claim = (d.claims || []).filter(function (x) { return x.id === it.claimId; })[0]; if (!claim) return; extra = claimExtra(claim, it.status); ct = GSel.contract(claim.contractId); }
      if (autoEvent(it.kind, cl, ct, extra, { at: it.at, claimId: it.claimId || null })) n++;
    });
    return n;
  }
  // Historique de démonstration : les rappels et confirmations des dernières semaines
  function seedEmails(d) {
    var today = CI.startOfDay(), s = settings().email, rows = [];
    (d.contracts || []).forEach(function (c) {
      if (c.status === "cancelled") return;
      var cl = GSel.client(c.clientId);
      if (!cl || block(cl, "rappel_avant")) return;
      var made = CI.startOfDay(c.createdAt), age = Math.round((today - made) / CI.DAY);
      if (c.channel !== "reprise" && age >= 1 && age <= 45) rows.push({ at: new Date(made.getTime() + 10 * 3600000), kind: "contrat", client: cl, contract: c });
      if (GSel.successor(c) || c.lost) return;
      var end = CI.startOfDay(c.endDate), marks = [{ t: 0, at: end }];
      GSel.stepsFor(c, s.beforeDays).forEach(function (t) { marks.push({ t: t, at: CI.addDays(end, -t) }); });
      s.afterDays.forEach(function (t) { marks.push({ t: -t, at: CI.addDays(end, t) }); });
      marks.forEach(function (m) {
        var back = Math.round((today - m.at) / CI.DAY);
        if (back >= 1 && back <= 40 && m.at > made) rows.push({ at: new Date(m.at.getTime() + 8 * 3600000), kind: m.t > 0 ? "rappel_avant" : m.t === 0 ? "rappel_jour" : "rappel_apres", client: cl, contract: c, step: m.t });
      });
    });
    rows.sort(function (a, b) { return a.at - b.at; }).slice(-90).forEach(function (r) {
      var ctx = ctxFor(r.client, r.contract);
      ctx.days = Math.round((CI.startOfDay(r.contract.endDate) - CI.startOfDay(r.at)) / CI.DAY);
      ctx.agent = null;
      var row = make(r.client, r.kind, fill(r.kind, ctx), { auto: true, contractId: r.contract.id, step: r.step, at: r.at });
      row.id = "em_s" + d.emails.length;
      d.emails.push(row);
    });
  }
  var load = Demo.load;
  Demo.load = function () {
    return load.call(Demo).then(function () {
      var d = data(), S = global.Store, changed = false;
      ["emails", "requests", "outbox"].forEach(function (k) { if (!Array.isArray(d[k])) { d[k] = []; changed = true; } });
      d.gestion = d.gestion || {};
      if (!d.gestion.mail) { seedEmails(d); d.gestion.mail = 1; changed = true; }
      if (flushOutbox()) changed = true;
      if (changed) S._save();
      var ext = S.onExternalChange;
      S.onExternalChange = function () { if (ext) ext(); if (flushOutbox()) S._save(); };
    });
  };
  // E-mails qui accompagnent les actions de l'équipe
  var sell = Demo.sell, saveClaim = Demo.saveClaim, setClaimStatus = Demo.setClaimStatus;
  Demo.sell = function (o) {
    var r = sell.call(this, o);
    if (r && r.contract && autoEvent("contrat", o.client, r.contract)) this.save();
    return r;
  };
  Demo.saveClaim = function (o) {
    var row = saveClaim.call(this, o);
    if (row && autoEvent("sinistre", o.client, GSel.contract(row.contractId), claimExtra(row), { claimId: row.id })) this.save();
    return row;
  };
  Demo.setClaimStatus = function (c, status, note) {
    var row = setClaimStatus.call(this, c, status, note), cl = GSel.client(c.clientId), extra = claimExtra(c, status);
    if (note) extra.detail = note;
    if (autoEvent("sinistre", cl, GSel.contract(c.contractId), extra, { claimId: c.id })) this.save();
    return row;
  };

  /* --------------------------------------------------------- Actions publiques */
  // Un e-mail à un client (relance, réponse, message libre)
  GDB.sendEmail = wrap(function (o) {
    need("emails");
    o = o || {};
    var cl = scoped(o.clientId), kind = KINDS[o.kind] ? o.kind : "libre";
    if (kind === "information") kind = "libre";
    var why = block(cl, kind);
    if (why) throw fail(why, "email");
    var subject = line(o.subject, 150), body = text(o.body, 5000);
    if (subject.length < 3) throw fail("Indiquez l'objet de l'e-mail.", "subject");
    if (body.length < 10) throw fail("Écrivez le message.", "body");
    var ct = o.contractId ? GSel.contract(o.contractId) : null;
    if (ct && ct.clientId !== cl.id) ct = null;
    return GDB.engine.sendEmail({ client: cl, kind: kind, subject: subject, body: body, contractId: ct ? ct.id : null, claimId: o.claimId || null, requestId: o.requestId || null });
  });
  // Un message d'information à un groupe de clients (gérant)
  GDB.sendInfo = wrap(function (o) {
    need("emails.admin");
    o = o || {};
    if (!SEGMENTS[o.segment]) throw fail("Choisissez les destinataires.", "segment");
    var subject = line(o.subject, 150), body = text(o.body, 4000);
    if (subject.length < 3) throw fail("Indiquez l'objet du message.", "subject");
    if (body.length < 20) throw fail("Écrivez le message (au moins une phrase).", "body");
    var list = segment(GDB.me, o.segment);
    if (!list.length) throw fail("Aucun destinataire : aucun client de ce groupe ne peut recevoir d'e-mail.", "segment");
    if (list.length > 2000) throw fail("Trop de destinataires pour un seul envoi (2 000 au plus).", "segment");
    return GDB.engine.sendInfo({ clients: list, segment: o.segment, subject: subject, body: body });
  });
  // Rappels d'échéance du jour. Sans « manual », ne s'exécute qu'une fois par jour.
  GDB.runEmailJob = wrap(function (manual) {
    need(manual ? "emails.admin" : null);
    if (!manual && !GDB.emailJobNeeded()) return { sent: 0, skipped: true };
    return GDB.engine.runEmailJob(new Date(), !!manual);
  });
  GDB.emailJobNeeded = function () {
    if (GDB.mode !== "demo") return false; // en production, la tâche planifiée du serveur s'en charge
    var d = data(), s = settings().email || {};
    return !!s.auto && !!d.gestion && d.gestion.emailJobDay !== CI.dayKey(new Date());
  };
  GDB.updateRequest = wrap(function (id, patch) {
    need("requests");
    var r = (data().requests || []).filter(function (x) { return x.id === id; })[0];
    if (!r) throw fail("Demande introuvable.", "request");
    scoped(r.clientId);
    patch = patch || {};
    if (!REQUEST_STATUS[patch.status]) throw fail("État de la demande inconnu.", "status");
    var reply = text(patch.reply, 1500);
    if (patch.status === "traitee" && reply.length < 5) throw fail("Indiquez la réponse apportée au client.", "reply");
    return GDB.engine.updateRequest(r, { status: patch.status, reply: reply, email: !!patch.email });
  });

  /* -------------------------------------------------------- Fil du client */
  var timeline = GSel.timeline;
  GSel.timeline = function (clientId) {
    var ev = timeline(clientId);
    emailsOf(clientId).forEach(function (e) { ev.push({ at: e.createdAt, type: "email", email: e }); });
    requestsOf(clientId).forEach(function (r) { ev.push({ at: r.createdAt, type: "request", request: r }); });
    return ev.sort(function (a, b) { return new Date(b.at) - new Date(a.at); });
  };

  global.GMsg = {
    KINDS: KINDS, GROUPS: GROUPS, TEMPLATES: TEMPLATES, VARIABLES: VARIABLES, SEGMENTS: SEGMENTS,
    REQUEST_TYPES: REQUEST_TYPES, REQUEST_STATUS: REQUEST_STATUS,
    template: template, fill: fill, ctxFor: ctxFor, footer: footer, spaceUrl: spaceUrl, emailOf: emailOf, block: block,
    emails: emails, emailsOf: emailsOf, lastReminder: lastReminder, step: step, due: due, upcoming: upcoming, segment: segment, coverage: coverage,
    requests: requests, requestsOf: requestsOf, requestCounts: requestCounts, flushOutbox: flushOutbox
  };
  GConf.EMAIL_TEMPLATES = TEMPLATES;
})(typeof window !== "undefined" ? window : globalThis);
