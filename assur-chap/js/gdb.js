/* ==========================================================================
   Amas Assurances — Gestion : couche de données (window.GDB)

   Les écrans lisent GDB.data (cache synchrone) à travers GSel et appellent des
   actions qui renvoient toutes une Promise. Deux moteurs derrière la même API :
     · « demo » (ce fichier)  : données fictives gardées dans le navigateur ;
     · « sb »   (gdb-sb.js)   : base Supabase de production (droits par rôle
                                 appliqués par la base, prix relu par le serveur).
   Les contrôles faits ici (rôle, portée, saisie) servent au confort de
   l'utilisateur ; en production c'est la base qui fait autorité.
   ========================================================================== */
(function (global) {
  "use strict";
  var CI = global.CI, GConf = global.GConf, GSel = global.GSel;

  var SESSION_KEY = "amas_g_session", GUARD_KEY = "amas_g_guard";
  var SESSION_HOURS = 12, MAX_FAILS = 5, LOCK_STEPS = [1, 5, 15, 60];
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var LINK_BAD = "Ce lien n'est plus valable : il a déjà servi ou il a expiré. Demandez-en un nouveau avec « Mot de passe oublié ? ».";
  var resetAsked = {};   // dernière demande de lien par adresse (une par minute)
  var FUELS = ["Essence", "Diesel", "Hybride", "Électrique"];

  function fail(message, field) { var e = new Error(message); e.user = true; e.field = field || null; return e; }
  function line(s, max) { return String(s == null ? "" : s).replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim().slice(0, max || 200); }
  function text(s, max) { return String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max || 2000); }
  function iso(d) { return new Date(d).toISOString(); }
  function lsGet(k) { try { return JSON.parse(global.localStorage.getItem(k) || "null"); } catch (e) { return null; } }
  function lsSet(k, v) { try { global.localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* stockage bloqué */ } }
  function lsDel(k) { try { global.localStorage.removeItem(k); } catch (e) { /* stockage bloqué */ } }
  function wrap(fn) { return function () { var a = arguments, self = this; return new Promise(function (res) { res(fn.apply(self, a)); }); }; }

  /* ------------------------------------------------------ Contrôle des saisies */
  function normClient(input) {
    input = input || {};
    var type = input.type === "entreprise" ? "entreprise" : "particulier";
    var c = {
      type: type, civility: ["M.", "Mme", "Mlle"].indexOf(input.civility) >= 0 ? input.civility : "",
      lastName: line(input.lastName, 60), firstName: line(input.firstName, 80), company: type === "entreprise" ? line(input.company, 120) : "",
      phone: CI.phone.normalize(input.phone), phone2: CI.phone.normalize(input.phone2), whatsapp: CI.phone.normalize(input.whatsapp),
      email: line(input.email, 120).toLowerCase(), commune: line(input.commune, 60), address: line(input.address, 160),
      idType: CI.ID_TYPES.some(function (t) { return t.id === input.idType; }) ? input.idType : "",
      idNumber: line(input.idNumber, 40).toUpperCase(), profession: line(input.profession, 80),
      rccm: line(input.rccm, 40).toUpperCase(), ncc: line(input.ncc, 40).toUpperCase(), source: line(input.source, 60),
      notes: text(input.notes, 2000), noReminder: !!input.noReminder, noEmail: !!input.noEmail, agentId: input.agentId || null
    };
    if (type === "entreprise") { if (!c.company) throw fail("Indiquez la raison sociale de l'entreprise.", "company"); }
    else if (!c.lastName) throw fail("Indiquez le nom du client.", "lastName");
    var pb = CI.phone.problem(c.phone);
    if (pb) throw fail(pb, "phone");
    if (c.phone2 && !CI.phone.valid(c.phone2)) throw fail("Second numéro : " + CI.phone.problem(c.phone2), "phone2");
    if (c.whatsapp && !CI.phone.valid(c.whatsapp)) throw fail("Numéro WhatsApp : " + CI.phone.problem(c.whatsapp), "whatsapp");
    if (c.email && !EMAIL_RE.test(c.email)) throw fail("Adresse e-mail invalide.", "email");
    if (!c.idNumber) c.idType = c.idType || "";
    c.name = CI.clientName(c);
    return c;
  }
  function normVehicle(input) {
    input = input || {};
    var P = global.PRICING, cat = P.category(input.category);
    if (!cat) throw fail("Choisissez la catégorie du véhicule.", "category");
    var year = parseInt(input.year, 10), max = new Date().getFullYear() + 1;
    var v = {
      category: cat.id, brand: line(input.brand, 40), model: line(input.model, 40),
      year: isFinite(year) ? year : null, plate: line(input.plate, 20).toUpperCase(), vin: line(input.vin, 30).toUpperCase().replace(/\s/g, ""),
      fuel: FUELS.indexOf(input.fuel) >= 0 ? input.fuel : (P.fuelKey(input.fuel) === "diesel" ? "Diesel" : "Essence"),
      power: null, payloadKg: null, engineCc: null
    };
    if (cat.basis === "fiscalPower") v.power = P.toInt(input.power);
    else if (cat.basis === "payloadKg") v.payloadKg = P.payloadOf(input);
    else v.engineCc = P.toInt(input.engineCc);
    if (!v.brand) throw fail("Indiquez la marque du véhicule.", "brand");
    if (!v.plate && !v.vin) throw fail("Indiquez l'immatriculation (ou le numéro de châssis pour un véhicule neuf).", "plate");
    if (v.year != null && (v.year < 1950 || v.year > max)) throw fail("Année de mise en circulation incorrecte.", "year");
    if (v.power != null && v.power > 60) throw fail("Puissance fiscale incorrecte : indiquez le nombre de CV de la carte grise.", "power");
    var b = P.band(v);
    if (!b.ok) throw fail(b.message, b.missing && b.missing[0]);
    return v;
  }
  function normInteraction(input) {
    input = input || {};
    var kind = GConf.KINDS[input.kind] ? input.kind : "note";
    var it = {
      clientId: input.clientId, contractId: input.contractId || null, kind: kind,
      channel: GConf.CHANNELS[input.channel] ? input.channel : null, outcome: GConf.OUTCOMES[input.outcome] ? input.outcome : null,
      note: text(input.note, 2000), followUpAt: null
    };
    if (kind === "relance" && !it.channel) throw fail("Choisissez le moyen de contact.", "channel");
    if (kind === "note" && !it.note) throw fail("Écrivez la note à enregistrer.", "note");
    if (input.followUpAt) {
      var d = input.followUpAt instanceof Date ? input.followUpAt : (CI.fromDayKey(input.followUpAt) || new Date(input.followUpAt));
      if (isNaN(d)) throw fail("Date de rappel incorrecte.", "followUpAt");
      if (CI.startOfDay(d) < CI.startOfDay()) throw fail("La date de rappel ne peut pas être passée.", "followUpAt");
      if (CI.startOfDay(d) > CI.addDays(CI.startOfDay(), 400)) throw fail("Date de rappel trop lointaine.", "followUpAt");
      d = CI.startOfDay(d); d.setHours(9);
      it.followUpAt = iso(d);
    }
    return it;
  }
  function normSettings(patch, current) {
    var s = GConf.mergeSettings(Object.assign({}, current, patch || {}));
    if (patch && patch.agency) s.agency = Object.assign({}, current.agency, patch.agency);
    if (patch && patch.company) s.company = Object.assign({}, current.company, patch.company);
    if (patch && patch.templates) s.templates = Object.assign({}, current.templates, patch.templates);
    Object.keys(s.agency).forEach(function (k) { s.agency[k] = line(s.agency[k], k === "address" ? 200 : 120); });
    ["phone", "whatsapp"].forEach(function (k) {
      s.agency[k] = CI.phone.normalize(s.agency[k]);
      if (s.agency[k] && !CI.phone.valid(s.agency[k])) throw fail((k === "phone" ? "Téléphone" : "WhatsApp") + " de l'agence : " + CI.phone.problem(s.agency[k]), "agency." + k);
    });
    if (!s.agency.name) throw fail("Indiquez le nom de l'agence.", "agency.name");
    if (s.agency.email && !EMAIL_RE.test(s.agency.email)) throw fail("E-mail de l'agence invalide.", "agency.email");
    s.company.name = line(s.company.name, 120);
    s.company.showOnDocs = !!s.company.showOnDocs && !!s.company.name;
    if (patch && patch.email) { s.email = Object.assign({}, current.email, patch.email); s.email.events = Object.assign({}, current.email && current.email.events, patch.email.events || {}); }
    if (patch && patch.emailTemplates) s.emailTemplates = Object.assign({}, current.emailTemplates, patch.emailTemplates);
    s.email.auto = s.email.auto !== false;
    s.email.senderName = line(s.email.senderName, 60) || s.agency.name;
    s.email.replyTo = line(s.email.replyTo, 120).toLowerCase();
    if (s.email.replyTo && !EMAIL_RE.test(s.email.replyTo)) throw fail("Adresse de réponse des e-mails invalide.", "email.replyTo");
    s.email.signature = line(s.email.signature, 120);
    ["beforeDays", "afterDays"].forEach(function (k) {
      var seen = {};
      (s.email[k] || []).forEach(function (d) { d = Math.round(+d); if (d >= 1 && d <= 60) seen[d] = 1; });
      s.email[k] = Object.keys(seen).map(Number).sort(function (a, b) { return k === "beforeDays" ? b - a : a - b; }).slice(0, 6);
    });
    if (!s.email.beforeDays.length) throw fail("Gardez au moins un rappel par e-mail avant l'échéance.", "email.beforeDays");
    Object.keys(s.email.events).forEach(function (k) { s.email.events[k] = s.email.events[k] !== false; });
    Object.keys(s.emailTemplates).forEach(function (k) {
      var d = GConf.EMAIL_TEMPLATES && GConf.EMAIL_TEMPLATES[k], t = s.emailTemplates[k] || {};
      if (!d) { delete s.emailTemplates[k]; return; }
      var subject = line(t.subject, 150), body = text(t.body, 4000);
      if (!subject || !body || (subject === d.subject && body === d.body)) delete s.emailTemplates[k];
      else s.emailTemplates[k] = { subject: subject, body: body };
    });
    if (!(s.commissionRate >= 0 && s.commissionRate <= 0.5)) throw fail("Le taux de commission doit être compris entre 0 et 50 %.", "commissionRate");
    s.commissionRate = Math.round(s.commissionRate * 10000) / 10000;
    s.remitDays = Math.round(s.remitDays);
    if (!(s.remitDays >= 1 && s.remitDays <= 120)) throw fail("Le délai de reversement doit être compris entre 1 et 120 jours.", "remitDays");
    s.lockMinutes = Math.round(s.lockMinutes);
    if (!(s.lockMinutes >= 1 && s.lockMinutes <= 60)) throw fail("Le verrouillage automatique doit être réglé entre 1 et 60 minutes.", "lockMinutes");
    var days = {};
    (s.reminderDays || []).forEach(function (d) { d = Math.round(+d); if (d >= 0 && d <= 90) days[d] = 1; });
    s.reminderDays = Object.keys(days).map(Number).sort(function (a, b) { return b - a; });
    if (!s.reminderDays.length) throw fail("Gardez au moins un rappel avant l'échéance.", "reminderDays");
    Object.keys(s.templates).forEach(function (k) {
      if (!GConf.TEMPLATES[k]) { delete s.templates[k]; return; }
      s.templates[k] = text(s.templates[k], 1000);
      if (!s.templates[k]) s.templates[k] = GConf.TEMPLATES[k];
    });
    return s;
  }
  function checkPassword(pw, email) {
    pw = String(pw || "");
    if (pw.length < 10) return "Le mot de passe doit contenir au moins 10 caractères.";
    if (!/[A-Za-zÀ-ÿ]/.test(pw) || !/\d/.test(pw)) return "Le mot de passe doit contenir des lettres et des chiffres.";
    if (email && pw.toLowerCase().indexOf(String(email).split("@")[0].toLowerCase()) >= 0 && String(email).split("@")[0].length >= 4) return "Le mot de passe ne doit pas contenir votre adresse e-mail.";
    if (/^(.)\1+$/.test(pw) || /^(0123456789|1234567890|azertyuiop|qwertyuiop)/i.test(pw)) return "Ce mot de passe est trop facile à deviner.";
    return "";
  }

  /* -------------------------------------------- Règles de vente (identiques au serveur)
     Date d'effet : aujourd'hui, ou le lendemain de l'échéance si le véhicule est encore
     couvert. Renouvellement possible à partir de 60 jours avant l'échéance. */
  var RENEW_WINDOW = 60;
  function saleTerms(vehicle, months, startInput, now) {
    now = now || new Date();
    var P = global.PRICING, q = P.quote(vehicle, months);
    if (!q.ok) throw fail(q.message || "Tarif indisponible pour ce véhicule.", "months");
    var today = CI.startOfDay(now), last = GSel.lastContract(vehicle.id);
    var running = last && CI.daysLeft(last.endDate, now) >= 0 ? last : null;
    var min = running ? CI.addDays(CI.startOfDay(running.endDate), 1) : today;
    if (running && CI.daysLeft(running.endDate, now) > RENEW_WINDOW)
      throw fail("Ce véhicule est déjà assuré jusqu'au " + CI.fdate(running.endDate) + ". Le renouvellement s'ouvre " + RENEW_WINDOW + " jours avant l'échéance.", "vehicle");
    var start = min;
    if (startInput) {
      var s = CI.startOfDay(startInput instanceof Date ? startInput : (CI.fromDayKey(startInput) || new Date(startInput)));
      if (isNaN(s)) throw fail("Date d'effet incorrecte.", "startDate");
      if (s < min) throw fail(running ? "Le véhicule est couvert jusqu'au " + CI.fdate(running.endDate) + " : la date d'effet ne peut pas être antérieure au " + CI.fdate(min) + "."
        : "La date d'effet ne peut pas être dans le passé.", "startDate");
      if (s > CI.addDays(today, RENEW_WINDOW + 1)) throw fail("La date d'effet ne peut pas dépasser " + RENEW_WINDOW + " jours.", "startDate");
      start = s;
    }
    return { quote: q, start: start, end: CI.coverEnd(start, q.months), running: running,
      renewedFrom: running ? running.id : (last && CI.daysLeft(last.endDate, now) >= -365 ? last.id : null) };
  }
  // Même immatriculation déjà assurée sur une autre fiche : jamais deux contrats sur les mêmes jours
  function plateTaken(plate, hit) {
    var seen = hit.client && GSel.canSeeClient(GDB.me, hit.client);
    return "L'immatriculation " + plate + " est déjà assurée jusqu'au " + CI.fdate(hit.contract.endDate) +
      (seen ? " au nom de " + hit.client.name : " sur une autre fiche") + ". Si le véhicule a été vendu, le gérant annule d'abord ce contrat.";
  }
  // Contrat souscrit ailleurs et repris pour le suivi de l'échéance : pas d'encaissement
  function repriseTerms(vehicle, months, startInput, premium, now) {
    now = now || new Date();
    var P = global.PRICING, q = P.quote(vehicle, months);
    if (!q.ok) throw fail(q.message || "Tarif indisponible pour ce véhicule.", "months");
    var s = startInput instanceof Date ? startInput : (CI.fromDayKey(startInput) || new Date(startInput));
    if (!startInput || isNaN(s)) throw fail("Indiquez la date d'effet du contrat en cours.", "startDate");
    s = CI.startOfDay(s);
    if (s > CI.startOfDay(now)) throw fail("Un contrat repris a déjà commencé : la date d'effet ne peut pas être future.", "startDate");
    if (s < CI.addMonths(CI.startOfDay(now), -13)) throw fail("Date d'effet trop ancienne (plus de 13 mois).", "startDate");
    var p = premium == null || premium === "" ? q.price : P.toInt(premium);
    if (!p || p > 5000000) throw fail("Prime incorrecte.", "premium");
    return { quote: q, start: s, end: CI.coverEnd(s, q.months), price: p };
  }

  /* ----------------------------------------------------------- Mots de passe (démo) */
  function hex(buf) { return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ("0" + b.toString(16)).slice(-2); }).join(""); }
  function unhex(h) { var a = new Uint8Array(h.length / 2); for (var i = 0; i < a.length; i++) a[i] = parseInt(h.substr(i * 2, 2), 16); return a; }
  function subtle() { return global.crypto && global.crypto.subtle ? global.crypto.subtle : null; }
  function derive(password, saltHex) {
    var s = subtle();
    if (!s) return Promise.reject(fail("Ouvrez l'application en HTTPS pour gérer les mots de passe."));
    return s.importKey("raw", new TextEncoder().encode(String(password)), "PBKDF2", false, ["deriveBits"])
      .then(function (k) { return s.deriveBits({ name: "PBKDF2", salt: unhex(saltHex), iterations: 150000, hash: "SHA-256" }, k, 256); })
      .then(hex);
  }
  function newSalt() { var a = new Uint8Array(16); global.crypto.getRandomValues(a); return hex(a); }
  function sameText(a, b) { a = String(a); b = String(b); var d = a.length ^ b.length; for (var i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ (b.charCodeAt(i % (b.length || 1)) || 0); return d === 0; }
  function passwordOk(u, password) {
    if (!u) return Promise.resolve(false);
    if (u.pwHash) return derive(password, u.pwSalt).then(function (h) { return sameText(h, u.pwHash); }, function () { return false; });
    return Promise.resolve(u.password != null && sameText(String(password), String(u.password)));
  }

  /* --------------------------------------------------------- Garde anti-essais */
  function guardState(key) {
    var g = lsGet(GUARD_KEY) || {}, e = g[key] || { n: 0, level: 0, until: 0 };
    return { all: g, e: e };
  }
  function guardCheck(key) {
    var e = guardState(key).e, left = e.until - Date.now();
    if (left > 0) throw fail("Trop de tentatives. Réessayez dans " + Math.max(1, Math.ceil(left / 60000)) + " min.", "locked");
  }
  function guardFail(key) {
    var st = guardState(key), e = st.e;
    e.n++;
    if (e.n >= MAX_FAILS) { e.until = Date.now() + LOCK_STEPS[Math.min(e.level, LOCK_STEPS.length - 1)] * 60000; e.level++; e.n = 0; }
    st.all[key] = e; lsSet(GUARD_KEY, st.all);
    return MAX_FAILS - e.n;
  }
  function guardClear(key) { var st = guardState(key); delete st.all[key]; lsSet(GUARD_KEY, st.all); }

  /* ================================================================== Moteur démo */
  var Demo = {
    name: "demo",
    load: function () {
      var S = global.Store;
      S.init();
      GDB.data = S.db;
      if (ensure(S.db)) S._save();
      S.onExternalChange = function () { GDB.data = S.db; ensure(S.db); GDB._refreshMe(); GDB.emit(); };
      return Promise.resolve();
    },
    save: function () { global.Store._save(); },
    findStaff: function (id) { return (GDB.data.users || []).filter(function (u) { return u.id === id; })[0] || null; },

    signIn: function (email, password) {
      var id = String(email || "").trim().toLowerCase();
      var u = GDB.data.users.filter(function (x) { return String(x.email).toLowerCase() === id; })[0] || null;
      return passwordOk(u, password).then(function (ok) {
        if (!ok) return { ok: false };
        if (!GSel.isStaff(u)) return { ok: false, reason: "client" };
        if (u.active === false) return { ok: false, reason: "disabled" };
        return { ok: true, user: u, twoFactor: !!(u.twoFactor && u.twoFactor.enabled) };
      });
    },
    verifyTotp: function (user, code) { return global.TOTP.verify(user.twoFactor.secret, code); },
    verifyPassword: function (user, password) { return passwordOk(user, password); },
    signOut: function () { return Promise.resolve(); },

    audit: function (action, entity, entityId, detail, actor) {
      var d = GDB.data, me = actor || GDB.me;
      d.audit.push({ id: U().uid("au"), at: iso(new Date()), actor: me ? me.id : null, actorName: me ? me.name : "Inconnu",
        action: action, entity: entity || "", entityId: entityId || "", detail: detail || null });
      if (d.audit.length > 4000) d.audit.splice(0, d.audit.length - 4000);
    },

    saveClient: function (c, id, origin) {
      var d = GDB.data, me = GDB.me, now = iso(new Date());
      if (id) {
        var cur = GSel.client(id), changed = [];
        Object.keys(c).forEach(function (k) { if (k !== "name" && String(cur[k] == null ? "" : cur[k]) !== String(c[k] == null ? "" : c[k])) changed.push(k); });
        Object.assign(cur, c, { updatedAt: now });
        this.audit("client.update", "client", id, { nom: cur.name, champs: changed });
        this.save();
        return cur;
      }
      var row = Object.assign({ id: U().uid("c"), origin: origin || "agence", userId: null, createdBy: me.id, createdAt: now, updatedAt: now }, c);
      d.clients.push(row);
      this.audit("client.create", "client", row.id, { nom: row.name });
      this.save();
      return row;
    },
    deleteClient: function (id) {
      var d = GDB.data, c = GSel.client(id);
      d.clients = d.clients.filter(function (x) { return x.id !== id; });
      d.vehicles = d.vehicles.filter(function (x) { return x.clientId !== id; });
      d.interactions = d.interactions.filter(function (x) { return x.clientId !== id; });
      this.audit("client.delete", "client", id, { nom: c.name });
      this.save();
    },
    saveVehicle: function (clientId, v, id) {
      var d = GDB.data, now = iso(new Date());
      if (id) {
        var cur = GSel.vehicle(id);
        Object.assign(cur, v);
        this.audit("vehicle.update", "vehicle", id, { immat: cur.plate });
        this.save();
        return cur;
      }
      var cl = GSel.client(clientId);
      var row = Object.assign({ id: U().uid("v"), clientId: clientId, createdAt: now }, v);
      if (cl.userId) row.userId = cl.userId;
      d.vehicles.push(row);
      this.audit("vehicle.create", "vehicle", row.id, { immat: row.plate || row.vin, client: cl.name });
      this.save();
      return row;
    },
    deleteVehicle: function (id) {
      var d = GDB.data, v = GSel.vehicle(id);
      d.vehicles = d.vehicles.filter(function (x) { return x.id !== id; });
      this.audit("vehicle.delete", "vehicle", id, { immat: v.plate });
      this.save();
    },
    sell: function (o) {
      var d = GDB.data, me = GDB.me, now = new Date(), cl = o.client, v = o.vehicle, t = o.terms, q = t.quote;
      var ct = Object.assign({
        id: U().uid("ct"), number: uniqueNumber(), clientId: cl.id, vehicleId: v.id,
        startDate: iso(t.start), endDate: iso(t.end), status: "active", verifyToken: token(), createdAt: iso(now),
        channel: "guichet", soldBy: me.id, renewedFrom: t.renewedFrom, lost: null, remittanceId: null,
        policyNumber: o.policyNumber || "", attestationNumber: o.attestationNumber || ""
      }, U().contractTerms(q, q.months));
      var pay = { id: U().uid("pay"), clientId: cl.id, contractId: ct.id, method: o.method, amount: ct.price, status: "réussi",
        createdAt: iso(now), receivedBy: me.id, reference: o.reference || "", channel: "guichet" };
      if (cl.userId) { ct.userId = cl.userId; pay.userId = cl.userId; }
      d.contracts.push(ct); d.payments.push(pay);
      d.counters.contracts = (d.counters.contracts || 0) + 1;
      // La relance a abouti : les rappels en attente pour ce client sont soldés
      d.interactions.forEach(function (i) { if (i.clientId === cl.id && i.followUpAt && !i.doneAt) i.doneAt = iso(now); });
      this.audit("vente", "contract", ct.id, { contrat: ct.number, client: cl.name, immat: v.plate, mois: ct.months, montant: ct.price, paiement: o.method, renouvellement: !!t.renewedFrom });
      this.save();
      if (cl.userId) global.Store.notify(cl.userId, "Contrat enregistré", "Votre contrat " + ct.number + " est disponible dans votre espace.", "file", "#contract/" + ct.id);
      return { contract: ct, payment: pay };
    },
    reprise: function (o) {
      var d = GDB.data, me = GDB.me, cl = o.client, v = o.vehicle, t = o.terms, q = t.quote;
      var ct = Object.assign({
        id: U().uid("ct"), number: uniqueNumber(), clientId: cl.id, vehicleId: v.id,
        startDate: iso(t.start), endDate: iso(t.end), status: CI.daysLeft(t.end) < 0 ? "expired" : "active", verifyToken: token(),
        createdAt: iso(new Date()), channel: "reprise", soldBy: me.id, renewedFrom: null, lost: null, remittanceId: null,
        policyNumber: o.policyNumber || "", attestationNumber: o.attestationNumber || ""
      }, U().contractTerms(q, q.months));
      ct.price = t.price;
      d.contracts.push(ct);
      this.audit("reprise", "contract", ct.id, { contrat: ct.number, client: cl.name, immat: v.plate, echeance: CI.fdate(ct.endDate) });
      this.save();
      return { contract: ct, payment: null };
    },
    setContractRefs: function (c, policy, attestation) {
      c.policyNumber = policy; c.attestationNumber = attestation;
      this.audit("contract.refs", "contract", c.id, { contrat: c.number });
      this.save();
      return c;
    },
    cancelContract: function (c, reason, refunded) {
      var now = iso(new Date());
      c.status = "cancelled"; c.cancelledAt = now; c.cancelReason = reason; c.cancelledBy = GDB.me.id;
      if (refunded) GDB.data.payments.forEach(function (p) { if (p.contractId === c.id) { p.status = "remboursé"; p.refundedAt = now; } });
      this.audit("contract.cancel", "contract", c.id, { contrat: c.number, motif: reason, rembourse: !!refunded });
      this.save();
      return c;
    },
    markLost: function (c, reason) {
      c.lost = reason ? { at: iso(new Date()), reason: reason, by: GDB.me.id } : null;
      if (reason) GDB.data.interactions.forEach(function (i) { if (i.contractId === c.id && i.followUpAt && !i.doneAt) i.doneAt = iso(new Date()); });
      this.audit(reason ? "contract.lost" : "contract.unlost", "contract", c.id, { contrat: c.number, motif: reason || "" });
      this.save();
      return c;
    },
    addInteraction: function (it) {
      var d = GDB.data, now = iso(new Date());
      // Un nouveau contact remplace les rappels en attente du même client
      d.interactions.forEach(function (i) { if (i.clientId === it.clientId && i.followUpAt && !i.doneAt) i.doneAt = now; });
      var row = Object.assign({ id: U().uid("it"), doneAt: null, createdBy: GDB.me.id, createdAt: now }, it);
      d.interactions.push(row);
      var cl = GSel.client(it.clientId);
      this.audit(it.kind === "relance" ? "relance" : "note", "client", it.clientId,
        { client: cl ? cl.name : "", canal: it.channel || "", resultat: it.outcome || "" });
      this.save();
      return row;
    },
    doneFollowUp: function (i) { i.doneAt = iso(new Date()); this.save(); return i; },
    saveClaim: function (o) {
      var d = GDB.data, now = iso(new Date()), cl = o.client;
      var row = { id: U().uid("cl"), clientId: cl.id, contractId: o.contractId, vehicleId: o.vehicleId, type: o.type, description: o.description,
        location: o.location, status: GConf.CLAIM_STEPS[0], incidentDate: o.incidentDate, createdAt: now, declaredBy: GDB.me.id,
        companyRef: o.companyRef || "", thirdParty: o.thirdParty || "", photos: 0, media: [], updates: [{ date: now, label: GConf.CLAIM_STEPS[0] }] };
      if (cl.userId) row.userId = cl.userId;
      d.claims.push(row);
      this.audit("claim.create", "claim", row.id, { client: cl.name, type: o.type });
      this.save();
      if (cl.userId) global.Store.notify(cl.userId, "Sinistre enregistré", "Votre dossier « " + o.type + " » a été ouvert par votre agence.", "warning", "#claims");
      return row;
    },
    setClaimStatus: function (c, status, note) {
      c.status = status;
      c.updates = (c.updates || []).concat([{ date: iso(new Date()), label: status, note: note || "" }]);
      this.audit("claim.status", "claim", c.id, { statut: status });
      this.save();
      if (c.userId) global.Store.notify(c.userId, "Sinistre : " + status, GConf.CLAIM_NOTES[status] || "Votre dossier a été mis à jour.", "warning", "#claims");
      return c;
    },
    setClaimRef: function (c, ref) { c.companyRef = ref; this.audit("claim.ref", "claim", c.id, { reference: ref }); this.save(); return c; },
    createRemittance: function (o) {
      var d = GDB.data, prod = GSel.production({ from: o.from, to: o.to }, { unremitted: true });
      if (!prod.list.length) throw fail("Aucun contrat à reverser sur cette période.");
      var r = { id: U().uid("rm"), reference: o.reference, from: iso(CI.startOfDay(o.from)), to: iso(CI.endOfDay(o.to)), count: prod.totals.count,
        premiums: prod.totals.ttc, commission: prod.totals.commission, amount: prod.totals.due, rate: +GSel.settings().commissionRate,
        method: o.method, paidAt: iso(o.paidAt), note: o.note || "", createdBy: o.by || GDB.me.id, createdAt: iso(o.createdAt || new Date()) };
      prod.list.forEach(function (c) { c.remittanceId = r.id; });
      d.remittances.push(r);
      if (!o.silent) { this.audit("remittance.create", "remittance", r.id, { reference: r.reference, contrats: r.count, montant: r.amount }); this.save(); }
      return r;
    },
    saveSettings: function (s, keys) {
      GDB.data.settings = s;
      this.audit("settings.update", "settings", "", { champs: keys });
      this.save();
      return s;
    },
    saveStaff: function (o) {
      var d = GDB.data, self = this;
      if (o.id) {
        var u = this.findStaff(o.id);
        var before = { role: u.role, active: u.active !== false };
        Object.assign(u, { name: o.name, phone: o.phone, role: o.role, active: o.active });
        this.audit("staff.update", "user", u.id, { nom: u.name, role: GConf.ROLES[u.role], actif: u.active, avant: before });
        this.save();
        return Promise.resolve(u);
      }
      var salt = newSalt();
      return derive(o.password, salt).then(function (h) {
        var row = { id: U().uid("u"), name: o.name, email: o.email, phone: o.phone, role: o.role, active: true, pwHash: h, pwSalt: salt,
          mustChange: true, referralCode: U().refCode(o.name), prefs: U().defaultPrefs(), twoFactor: { enabled: false }, createdAt: iso(new Date()) };
        d.users.push(row);
        self.audit("staff.create", "user", row.id, { nom: row.name, role: GConf.ROLES[row.role] });
        self.save();
        return row;
      });
    },
    setPassword: function (u, password, byAdmin) {
      var self = this, salt = newSalt();
      return derive(password, salt).then(function (h) {
        u.pwHash = h; u.pwSalt = salt; delete u.password; u.mustChange = !!byAdmin; u.passwordAt = iso(new Date());
        self.audit("staff.password", "user", u.id, { nom: u.name, par: byAdmin ? "gérant" : "titulaire" });
        self.save();
        return u;
      });
    },
    setTotp: function (u, secret) {
      u.twoFactor = secret ? { enabled: true, secret: secret, enabledAt: iso(new Date()) } : { enabled: false };
      this.audit(secret ? "staff.2fa.on" : "staff.2fa.off", "user", u.id, { nom: u.name });
      this.save();
      return u;
    },
    log: function (action, detail) { this.audit(action, "", "", detail); this.save(); },
    reset: function () { global.Store.reset(); GDB.data = global.Store.db; ensure(global.Store.db); global.Store._save(); }
  };

  function U() { return global.Store.util; }
  function token() { var s = "", a = new Uint8Array(8); global.crypto.getRandomValues(a); for (var i = 0; i < 8; i++) s += "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[a[i] % 32]; return s; }
  function uniqueNumber() {
    var n, d = GDB.data;
    do { n = U().contractNumber(); } while (d.contracts.some(function (c) { return c.number === n; }));
    return n;
  }
  function splitName(name) {
    var p = line(name, 120).split(" ");
    return p.length < 2 ? { last: p[0] || "", first: "" } : { last: p[p.length - 1], first: p.slice(0, -1).join(" ") };
  }

  // Met la base de démonstration au niveau de l'application de gestion (sans rien effacer)
  function ensure(db) {
    var changed = false;
    ["clients", "interactions", "remittances", "audit", "emails", "requests", "outbox"].forEach(function (k) { if (!Array.isArray(db[k])) { db[k] = []; changed = true; } });
    if (!db.settings) changed = true;
    db.settings = GConf.mergeSettings(db.settings);
    db.counters = db.counters || { contracts: 0 };
    db.users.forEach(function (u) { if (u.active == null) { u.active = true; changed = true; } });
    if (!db.gestion) {
      global.GSeed.build(db, U());
      link(db);
      seedHistory(db);
      db.gestion = { v: 1, seededAt: iso(new Date()) };
      changed = true;
    }
    return link(db) || changed;
  }
  // Rattache au fichier clients ce qui vient de l'espace client en ligne
  function link(db) {
    var changed = false, byUser = {};
    db.clients.forEach(function (c) { if (c.userId) byUser[c.userId] = c; });
    db.users.forEach(function (u) {
      if (u.role !== "client" || byUser[u.id]) return;
      var n = splitName(u.name), ph = CI.phone.normalize(u.phone);
      var c = { id: "c_" + u.id, type: "particulier", civility: "", lastName: n.last, firstName: n.first, company: "", phone: ph, phone2: "", whatsapp: "",
        email: u.email || "", commune: "", address: "", idType: "", idNumber: "", profession: "", rccm: "", ncc: "", source: "Site internet", notes: "",
        noReminder: false, agentId: null, origin: "en_ligne", userId: u.id, createdBy: null, createdAt: u.createdAt, updatedAt: u.createdAt };
      c.name = CI.clientName(c);
      db.clients.push(c); byUser[u.id] = c; changed = true;
    });
    ["vehicles", "contracts", "payments", "claims"].forEach(function (k) {
      db[k].forEach(function (x) { if (!x.clientId && x.userId && byUser[x.userId]) { x.clientId = byUser[x.userId].id; changed = true; } });
    });
    db.contracts.forEach(function (c) { if (!c.channel) { c.channel = "en_ligne"; changed = true; } });
    db.payments.forEach(function (p) { if (!p.channel) { p.channel = p.receivedBy ? "guichet" : "en_ligne"; changed = true; } });
    return changed;
  }
  // Reversements mensuels passés et premières lignes du journal d'activité
  function seedHistory(db) {
    var now = new Date(), first = null;
    db.contracts.forEach(function (c) { if (c.channel !== "reprise" && (!first || new Date(c.createdAt) < first)) first = new Date(c.createdAt); });
    if (first) {
      var m = new Date(first.getFullYear(), first.getMonth(), 1), stop = new Date(now.getFullYear(), now.getMonth(), 1);
      while (m < stop) {
        var end = new Date(m.getFullYear(), m.getMonth() + 1, 0), paid = CI.addDays(end, 5);
        if (paid > now) paid = now;
        try {
          Demo.createRemittance({ from: m, to: end, method: "virement", paidAt: paid, createdAt: paid, by: "u_admin", silent: true,
            reference: "VIR-AMAS-" + m.getFullYear() + ("0" + (m.getMonth() + 1)).slice(-2), note: "" });
        } catch (e) { /* mois sans production */ }
        m = new Date(m.getFullYear(), m.getMonth() + 1, 1);
      }
    }
    var names = {}; db.users.forEach(function (u) { names[u.id] = u.name; });
    var since = CI.addDays(now, -30), ev = [];
    db.contracts.forEach(function (c) {
      if (new Date(c.createdAt) < since || !c.soldBy) return;
      var cl = db.clients.filter(function (x) { return x.id === c.clientId; })[0], v = db.vehicles.filter(function (x) { return x.id === c.vehicleId; })[0];
      ev.push({ at: c.createdAt, actor: c.soldBy, action: c.channel === "reprise" ? "reprise" : "vente", entity: "contract", entityId: c.id,
        detail: { contrat: c.number, client: cl ? cl.name : "", immat: v ? v.plate : "", mois: c.months, montant: c.price, renouvellement: !!c.renewedFrom } });
    });
    db.interactions.forEach(function (i) {
      if (new Date(i.createdAt) < since) return;
      var cl = db.clients.filter(function (x) { return x.id === i.clientId; })[0];
      ev.push({ at: i.createdAt, actor: i.createdBy, action: i.kind === "relance" ? "relance" : "note", entity: "client", entityId: i.clientId,
        detail: { client: cl ? cl.name : "", canal: i.channel || "", resultat: i.outcome || "" } });
    });
    db.remittances.slice(-1).forEach(function (r) {
      ev.push({ at: r.createdAt, actor: r.createdBy, action: "remittance.create", entity: "remittance", entityId: r.id, detail: { reference: r.reference, contrats: r.count, montant: r.amount } });
    });
    for (var d = 1; d <= 4; d++) ["u_admin", "u_agent", "u_agent2"].forEach(function (id, k) {
      var t = CI.addDays(CI.startOfDay(now), -d); t.setHours(8, 5 + k * 9 + d * 3);
      ev.push({ at: iso(t), actor: id, action: "connexion", entity: "", entityId: "", detail: null });
    });
    ev.sort(function (a, b) { return new Date(a.at) - new Date(b.at); }).forEach(function (e, i) {
      db.audit.push({ id: "au_s" + i, at: e.at, actor: e.actor, actorName: names[e.actor] || "", action: e.action, entity: e.entity, entityId: e.entityId, detail: e.detail });
    });
  }

  /* ====================================================================== API */
  var listeners = [], pending2fa = null, session = null, lastPersist = 0;
  function need(perm) {
    if (!GDB.me) throw fail("Session expirée : reconnectez-vous.", "session");
    if (GDB.locked) throw fail("Application verrouillée.", "locked");
    if (perm && !GConf.can(GDB.me, perm)) throw fail(GConf.denied(perm), "forbidden");
  }
  function clientInScope(id) {
    var c = GSel.client(id);
    if (!c || !GSel.canSeeClient(GDB.me, c)) throw fail("Client introuvable.", "client");
    return c;
  }
  function persistSession() { if (session) lsSet(SESSION_KEY, session); else lsDel(SESSION_KEY); }
  function open(user) {
    GDB.me = user; GDB.locked = false;
    session = { userId: user.id, startedAt: Date.now(), lastSeen: Date.now(), locked: false, mode: GDB.mode };
    persistSession();
    return GDB.engine.audit ? (GDB.engine.audit("connexion", "", "", null), GDB.engine.save && GDB.engine.save(), user) : user;
  }

  var GDB = {
    mode: "demo", engine: Demo, engines: { demo: Demo }, data: null, me: null, locked: false, ready: false,
    notice: "", // message à montrer une fois sur l'écran de connexion (session fermée par le serveur)
    noticeKind: "", // "ok" : bonne nouvelle (mot de passe modifié) ; sinon avertissement
    recovery: null, // lien « Mot de passe oublié ? » ouvert : { email, needsCode } tant que le nouveau mot de passe n'est pas choisi
    FUELS: FUELS, RENEW_WINDOW: RENEW_WINDOW,
    fail: fail, normClient: normClient, normVehicle: normVehicle, saleTerms: saleTerms, repriseTerms: repriseTerms, checkPassword: checkPassword,

    on: function (fn) { listeners.push(fn); },
    // why : "sync" (données relues en arrière-plan), "expire" (session fermée) ou rien (changement direct)
    emit: function (why) { listeners.forEach(function (fn) { try { fn(why); } catch (e) { /* un écran en erreur ne bloque pas les autres */ } }); },
    caps: function () { return { demo: GDB.mode === "demo", createStaff: GDB.mode === "demo", reset: GDB.mode === "demo" }; },

    /* -------------------------------------------------------------- Démarrage */
    // En production (clés renseignées), l'application ne bascule JAMAIS sur les données de
    // démonstration : si le serveur ne répond pas, elle l'indique et s'arrête là.
    init: function () {
      var SB = global.SB, configured = !!(SB && (SB.configured || SB.enabled));
      return Promise.resolve(configured && SB.ready ? SB.ready : false).then(function (ok) {
        if (configured) {
          if (!ok) throw fail("Connexion au serveur impossible. Vérifiez votre accès à Internet, puis réessayez.");
          if (!GDB.engines.sb) throw fail("L'espace de gestion n'est pas encore relié à la base de production. Contactez l'administrateur du site.");
          GDB.mode = "sb"; GDB.engine = GDB.engines.sb;
        } else { GDB.mode = "demo"; GDB.engine = Demo; }
        return GDB.engine.load();
      }).then(function () {
        GDB.ready = true;
        return GDB.engine.recoveryState ? GDB.engine.recoveryState() : null;
      }).then(function (rec) {
        var R = global.SB && global.SB.recovery;
        GDB.recovery = rec && !rec.expired ? rec : null;
        if (rec && rec.expired) GDB.notice = LINK_BAD;
        // Lien de récupération ouvert : le nouveau mot de passe d'abord, rien d'autre ne s'ouvre
        if (GDB.recovery) return null;
        return Promise.resolve(GDB.engine.restore ? GDB.engine.restore() : GDB._restore()).then(function (u) {
          if (!u && !GDB.notice && GDB.mode === "sb" && R && R.badLink) GDB.notice = LINK_BAD;
          return u;
        });
      });
    },
    _restore: function () {
      var s = lsGet(SESSION_KEY);
      if (!s || s.mode !== GDB.mode || Date.now() - s.startedAt > SESSION_HOURS * 3600000) { lsDel(SESSION_KEY); return null; }
      var u = GDB.engine.findStaff(s.userId);
      if (!u || !GSel.isStaff(u) || u.active === false) { lsDel(SESSION_KEY); return null; }
      session = s; GDB.me = u;
      GDB.locked = !!s.locked || Date.now() - s.lastSeen > GDB.lockMs();
      return u;
    },
    _refreshMe: function () {
      if (!GDB.me) return;
      var u = GDB.engine.findStaff(GDB.me.id);
      if (!u || !GSel.isStaff(u) || u.active === false) { GDB.me = null; session = null; persistSession(); } else GDB.me = u;
    },
    lockMs: function () { return Math.max(1, +GSel.settings().lockMinutes || 10) * 60000; },
    // Session fermée par le serveur (expirée, révoquée, accès retiré) : retour à la connexion
    _expire: function (message) {
      var had = !!GDB.me;
      GDB.me = null; GDB.locked = false; session = null; pending2fa = null; persistSession();
      if (message) GDB.notice = message;
      if (had) GDB.emit("expire");
    },
    // Production : relire en arrière-plan ce que les collègues et les clients ont changé
    syncDue: function (maxAge) {
      var e = GDB.engine, now = Date.now();
      return !!(GDB.me && !GDB.locked && e.sync && e.syncDue && (now >= e.syncDue || (maxAge > 0 && now - (e.syncedAt || 0) > maxAge)));
    },
    sync: function () { return GDB.me && !GDB.locked && GDB.engine.sync ? GDB.engine.sync() : Promise.resolve(false); },

    /* ------------------------------------------------------------- Connexion */
    login: function (email, password) {
      var key = String(email || "").trim().toLowerCase();
      return new Promise(function (res) {
        if (!EMAIL_RE.test(key)) throw fail("Saisissez votre adresse e-mail.", "email");
        if (!password) throw fail("Saisissez votre mot de passe.", "password");
        guardCheck(key);
        res(GDB.engine.signIn(key, password).then(function (r) {
          if (!r.ok) {
            if (r.reason === "client") throw fail("Ce compte est un compte client : utilisez l'espace client.", "role");
            if (r.reason === "disabled") throw fail("Ce compte a été désactivé. Contactez votre gérant.", "disabled");
            if (r.reason === "network") throw fail("Connexion au serveur impossible. Vérifiez votre accès à Internet.", "network");
            var left = guardFail(key);
            throw fail(left >= MAX_FAILS ? "Trop de tentatives. Réessayez dans quelques minutes." : "E-mail ou mot de passe incorrect.", "credentials");
          }
          if (r.twoFactor) { pending2fa = { user: r.user, key: key, ctx: r.ctx || null }; return { pending2fa: true }; }
          guardClear(key);
          return { user: open(r.user) };
        }));
      });
    },
    verify2fa: function (code) {
      return new Promise(function (res) {
        if (!pending2fa) throw fail("Reprenez la connexion depuis le début.", "session");
        code = String(code || "").replace(/\D/g, "");
        if (code.length !== 6) throw fail("Saisissez le code à 6 chiffres de votre application.", "code");
        guardCheck(pending2fa.key);
        var p = pending2fa;
        res(GDB.engine.verifyTotp(p.user, code, p.ctx).then(function (ok) {
          if (!ok) { guardFail(p.key); throw fail("Code incorrect ou expiré.", "code"); }
          pending2fa = null; guardClear(p.key);
          return { user: open(p.user) };
        }, function (e) {
          // Session refermée par le moteur (compte client, compte désactivé…) : retour à l'étape du mot de passe
          if (e && e.field === "session") pending2fa = null;
          throw e;
        }));
      });
    },
    /* ---------------------------------------------------- Mot de passe oublié */
    // Envoie par e-mail un lien pour choisir un nouveau mot de passe. La réponse est la même
    // que l'adresse corresponde ou non à un compte : on ne révèle pas qui en possède un.
    requestPasswordReset: function (email) {
      var key = String(email || "").trim().toLowerCase();
      return new Promise(function (res) {
        if (!EMAIL_RE.test(key)) throw fail("Saisissez votre adresse e-mail.", "email");
        var left = Math.ceil(((resetAsked[key] || 0) + 60000 - Date.now()) / 1000);
        if (left > 0) throw fail("Un e-mail vient d'être demandé pour cette adresse. Patientez " + left + " s avant de recommencer.", "email");
        if (!GDB.engine.requestReset) return res({ demo: true });
        res(GDB.engine.requestReset(key).then(function () { resetAsked[key] = Date.now(); return { sent: true }; }));
      });
    },
    // Compte protégé par un code de sécurité : il est demandé avant le nouveau mot de passe
    recoveryVerify: function (code) {
      return new Promise(function (res) {
        var rec = GDB.recovery;
        if (!rec) throw fail(LINK_BAD, "session");
        code = String(code || "").replace(/\D/g, "");
        if (code.length !== 6) throw fail("Saisissez le code à 6 chiffres de votre application.", "code");
        var key = "recover:" + String(rec.email || "").toLowerCase();
        guardCheck(key);
        res(GDB.engine.recoveryVerify(code).then(function (ok) {
          if (!ok) { guardFail(key); throw fail("Code incorrect ou expiré.", "code"); }
          guardClear(key); rec.needsCode = false;
          return true;
        }, function (e) { if (e && e.field === "session") GDB.recovery = null; throw e; }));
      });
    },
    recoveryFinish: function (password, again) {
      return new Promise(function (res) {
        var rec = GDB.recovery;
        if (!rec) throw fail(LINK_BAD, "session");
        var pb = checkPassword(password, rec.email);
        if (pb) throw fail(pb, "password");
        if (String(password) !== String(again == null ? "" : again)) throw fail("Les deux saisies ne sont pas identiques.", "again");
        res(GDB.engine.recoveryFinish(password).then(function () {
          GDB.recovery = null;
          GDB.notice = "Mot de passe modifié. Connectez-vous avec votre nouveau mot de passe."; GDB.noticeKind = "ok";
          return true;
        }, function (e) {
          if (e && e.field === "code") rec.needsCode = true;
          if (e && e.field === "session") GDB.recovery = null;
          throw e;
        }));
      });
    },
    recoveryCancel: function () {
      GDB.recovery = null;
      return GDB.engine.recoveryCancel ? GDB.engine.recoveryCancel() : Promise.resolve();
    },
    logout: function () {
      var eng = GDB.engine;
      if (GDB.me && eng.audit) { eng.audit("deconnexion", "", "", null); if (eng.save) eng.save(); }
      GDB.me = null; GDB.locked = false; session = null; pending2fa = null; persistSession();
      return eng.signOut();
    },
    // Activité de l'utilisateur : repousse le verrouillage automatique
    touch: function () {
      if (!session || GDB.locked) return;
      session.lastSeen = Date.now();
      if (session.lastSeen - lastPersist > 20000) { lastPersist = session.lastSeen; persistSession(); }
    },
    idleMs: function () { return session ? Date.now() - session.lastSeen : 0; },
    sessionLeftMs: function () { return session ? SESSION_HOURS * 3600000 - (Date.now() - session.startedAt) : 0; },
    lock: function (auto) {
      if (!GDB.me || GDB.locked) return;
      GDB.locked = true; session.locked = true; persistSession();
      if (GDB.engine.audit) { GDB.engine.audit("verrouillage", "", "", { automatique: !!auto }); if (GDB.engine.save) GDB.engine.save(); }
    },
    unlock: function (password) {
      return new Promise(function (res) {
        if (!GDB.me) throw fail("Session expirée : reconnectez-vous.", "session");
        if (!password) throw fail("Saisissez votre mot de passe.", "password");
        var key = "unlock:" + GDB.me.id;
        guardCheck(key);
        res(GDB.engine.verifyPassword(GDB.me, password).then(function (ok) {
          if (!ok) { guardFail(key); throw fail("Mot de passe incorrect.", "password"); }
          guardClear(key);
          GDB.locked = false; session.locked = false; session.lastSeen = Date.now(); persistSession();
          return true;
        }));
      });
    },

    /* ---------------------------------------------------------------- Clients */
    saveClient: wrap(function (input, opts) {
      need("clients.edit");
      var c = normClient(input), cur = input.id ? clientInScope(input.id) : null, me = GDB.me;
      if (cur) {
        if (me.role !== "admin") c.agentId = cur.agentId;
        else if (c.agentId && !GSel.isStaff(GSel.staff(c.agentId))) throw fail("Gestionnaire inconnu.", "agentId");
      } else c.agentId = me.role === "admin" ? (c.agentId && GSel.isStaff(GSel.staff(c.agentId)) ? c.agentId : me.id) : me.id;
      return GDB.engine.saveClient(c, cur ? cur.id : null, opts && opts.origin === "import" && GConf.can(me, "import") ? "import" : "agence");
    }),
    deleteClient: wrap(function (id) {
      need("clients.delete");
      clientInScope(id);
      if (GSel.contractsOf(id).length) throw fail("Ce client a des contrats : son dossier doit être conservé.", "client");
      return GDB.engine.deleteClient(id);
    }),
    saveVehicle: wrap(function (clientId, input) {
      need("vehicles.edit");
      clientInScope(clientId);
      var v = normVehicle(input), cur = input.id ? GSel.vehicle(input.id) : null;
      if (input.id && (!cur || cur.clientId !== clientId)) throw fail("Véhicule introuvable.", "vehicle");
      // Une immatriculation ne figure qu'une fois sur une fiche. Sur une autre fiche, elle n'est acceptée
      // que si elle n'y est plus assurée (véhicule vendu d'un client à un autre).
      var twins = v.plate ? GSel.plateTwins(v.plate, cur ? cur.id : null) : [];
      if (twins.some(function (t) { return t.vehicle.clientId === clientId; })) throw fail("L'immatriculation " + v.plate + " est déjà enregistrée sur cette fiche.", "plate");
      var covered = twins.length ? GSel.plateCover(v.plate, cur ? cur.id : null) : null;
      if (covered) throw fail(plateTaken(v.plate, covered), "plate");
      if (cur && GSel.contractsOfVehicle(cur.id).some(function (c) { return c.status !== "cancelled"; })) {
        var tariff = ["category", "power", "payloadKg", "engineCc"].some(function (k) { return (cur[k] || null) !== (v[k] || null); }) ||
          global.PRICING.fuelKey(cur.fuel) !== global.PRICING.fuelKey(v.fuel);
        if (tariff && !GConf.can(GDB.me, "vehicles.unlock")) throw fail("Ce véhicule a déjà été assuré : seul le gérant peut modifier les données qui fixent le tarif.", "forbidden");
      }
      return GDB.engine.saveVehicle(clientId, v, cur ? cur.id : null);
    }),
    deleteVehicle: wrap(function (id) {
      need("vehicles.edit");
      var v = GSel.vehicle(id);
      if (!v) throw fail("Véhicule introuvable.", "vehicle");
      clientInScope(v.clientId);
      if (GSel.contractsOfVehicle(id).length) throw fail("Ce véhicule a un historique de contrats : il doit être conservé.", "vehicle");
      return GDB.engine.deleteVehicle(id);
    }),

    /* ------------------------------------------------------------------ Ventes */
    sell: wrap(function (o) {
      need("sale");
      var cl = clientInScope(o.clientId), v = GSel.vehicle(o.vehicleId);
      if (!v || v.clientId !== cl.id) throw fail("Véhicule introuvable.", "vehicle");
      var m = CI.PAY_METHODS.filter(function (x) { return x.id === o.method; })[0];
      if (!m) throw fail("Choisissez le moyen de paiement.", "method");
      var ref = line(o.reference, 80);
      if (m.ref && !ref) throw fail("Indiquez la référence du paiement (" + m.label + ").", "reference");
      var terms = saleTerms(v, o.months, o.startDate);
      var twin = GSel.plateCover(v.plate, v.id, terms.start, terms.end);
      if (twin) throw fail(plateTaken(v.plate, twin), "vehicle");
      return GDB.engine.sell({ client: cl, vehicle: v, terms: terms, method: m.id, reference: ref,
        policyNumber: line(o.policyNumber, 60), attestationNumber: line(o.attestationNumber, 60) });
    }),
    reprise: wrap(function (o) {
      need("contracts.reprise");
      var cl = clientInScope(o.clientId), v = GSel.vehicle(o.vehicleId);
      if (!v || v.clientId !== cl.id) throw fail("Véhicule introuvable.", "vehicle");
      if (GSel.inForce(v.id)) throw fail("Ce véhicule a déjà un contrat en cours dans l'application.", "vehicle");
      var terms = repriseTerms(v, o.months, o.startDate, o.premium);
      var twin = GSel.plateCover(v.plate, v.id, terms.start, terms.end);
      if (twin) throw fail(plateTaken(v.plate, twin), "vehicle");
      return GDB.engine.reprise({ client: cl, vehicle: v, terms: terms, policyNumber: line(o.policyNumber, 60), attestationNumber: line(o.attestationNumber, 60) });
    }),
    setContractRefs: wrap(function (id, policy, attestation) {
      need("sale");
      var c = GSel.contract(id);
      if (!c) throw fail("Contrat introuvable.", "contract");
      clientInScope(c.clientId);
      return GDB.engine.setContractRefs(c, line(policy, 60), line(attestation, 60));
    }),
    cancelContract: wrap(function (id, reason, refunded) {
      need("contracts.cancel");
      var c = GSel.contract(id);
      if (!c) throw fail("Contrat introuvable.", "contract");
      if (c.status === "cancelled") throw fail("Ce contrat est déjà annulé.", "contract");
      reason = line(reason, 200);
      if (reason.length < 4) throw fail("Indiquez le motif de l'annulation.", "reason");
      if (c.remittanceId) throw fail("Ce contrat figure dans un reversement déjà enregistré : il ne peut plus être annulé ici.", "contract");
      return GDB.engine.cancelContract(c, reason, !!refunded);
    }),
    markLost: wrap(function (id, reason) {
      need("relance");
      var c = GSel.contract(id);
      if (!c) throw fail("Contrat introuvable.", "contract");
      clientInScope(c.clientId);
      return GDB.engine.markLost(c, reason ? line(reason, 120) : null);
    }),

    /* ---------------------------------------------------------------- Relances */
    addInteraction: wrap(function (input) {
      need("relance");
      clientInScope(input.clientId);
      var it = normInteraction(input);
      if (it.contractId) { var c = GSel.contract(it.contractId); if (!c || c.clientId !== it.clientId) it.contractId = null; }
      return GDB.engine.addInteraction(it);
    }),
    doneFollowUp: wrap(function (id) {
      need("relance");
      var i = GDB.data.interactions.filter(function (x) { return x.id === id; })[0];
      if (!i) throw fail("Rappel introuvable.");
      clientInScope(i.clientId);
      return GDB.engine.doneFollowUp(i);
    }),

    /* --------------------------------------------------------------- Sinistres */
    saveClaim: wrap(function (o) {
      need("claims");
      var cl = clientInScope(o.clientId), ct = GSel.contract(o.contractId);
      if (!ct || ct.clientId !== cl.id) throw fail("Choisissez le contrat concerné par le sinistre.", "contractId");
      var type = line(o.type, 60), desc = text(o.description, 2000);
      if (!type) throw fail("Choisissez la nature du sinistre.", "type");
      if (desc.length < 10) throw fail("Décrivez les circonstances du sinistre (au moins une phrase).", "description");
      var d = o.incidentDate instanceof Date ? o.incidentDate : (CI.fromDayKey(o.incidentDate) || new Date(o.incidentDate));
      if (!o.incidentDate || isNaN(d)) throw fail("Indiquez la date du sinistre.", "incidentDate");
      if (CI.startOfDay(d) > CI.startOfDay()) throw fail("La date du sinistre ne peut pas être future.", "incidentDate");
      if (CI.startOfDay(d) < CI.startOfDay(ct.startDate) || CI.startOfDay(d) > CI.startOfDay(ct.endDate))
        throw fail("À cette date, ce contrat ne couvrait pas le véhicule (garantie du " + CI.fdate(ct.startDate) + " au " + CI.fdate(ct.endDate) + ").", "incidentDate");
      return GDB.engine.saveClaim({ client: cl, contractId: ct.id, vehicleId: ct.vehicleId, type: type, description: desc, incidentDate: iso(d),
        location: line(o.location, 160), thirdParty: text(o.thirdParty, 500), companyRef: line(o.companyRef, 60) });
    }),
    setClaimStatus: wrap(function (id, status, note) {
      need("claims");
      var c = GDB.data.claims.filter(function (x) { return x.id === id; })[0];
      if (!c) throw fail("Dossier introuvable.");
      clientInScope(c.clientId);
      if (!GConf.CLAIM_CODES[status]) throw fail("Statut inconnu.");
      if (GConf.CLAIM_CLOSED.indexOf(c.status) >= 0) throw fail("Ce dossier est clôturé.");
      return GDB.engine.setClaimStatus(c, status, text(note, 500));
    }),
    setClaimRef: wrap(function (id, ref) {
      need("claims");
      var c = GDB.data.claims.filter(function (x) { return x.id === id; })[0];
      if (!c) throw fail("Dossier introuvable.");
      clientInScope(c.clientId);
      return GDB.engine.setClaimRef(c, line(ref, 60));
    }),

    /* ------------------------------------------------------------- Reversements */
    createRemittance: wrap(function (o) {
      need("remit");
      var from = o.from instanceof Date ? o.from : CI.fromDayKey(o.from), to = o.to instanceof Date ? o.to : CI.fromDayKey(o.to);
      var paid = o.paidAt instanceof Date ? o.paidAt : CI.fromDayKey(o.paidAt);
      if (!from || !to || isNaN(from) || isNaN(to) || from > to) throw fail("Période incorrecte.", "from");
      if (CI.startOfDay(to) > CI.startOfDay()) throw fail("La période ne peut pas dépasser aujourd'hui.", "to");
      if (!paid || isNaN(paid) || CI.startOfDay(paid) > CI.startOfDay()) throw fail("Indiquez la date du reversement (aujourd'hui au plus tard).", "paidAt");
      if (["virement", "cheque", "especes", "mobile"].indexOf(o.method) < 0) throw fail("Choisissez le mode de reversement.", "method");
      var ref = line(o.reference, 80);
      if (!ref) throw fail("Indiquez la référence du reversement (numéro de virement, de chèque ou de bordereau).", "reference");
      return GDB.engine.createRemittance({ from: from, to: to, method: o.method, paidAt: paid, reference: ref, note: text(o.note, 500) });
    }),

    /* ---------------------------------------------------------------- Réglages */
    saveSettings: wrap(function (patch) {
      need("settings");
      var cur = GSel.settings(), s = normSettings(patch, cur);
      return GDB.engine.saveSettings(s, Object.keys(patch || {}));
    }),
    saveStaff: function (o) {
      return new Promise(function (res) {
        need("team");
        o = o || {};
        var me = GDB.me, cur = o.id ? GDB.engine.findStaff(o.id) : null;
        var row = { id: cur ? cur.id : null, name: line(o.name, 80), phone: CI.phone.normalize(o.phone), email: line(o.email, 120).toLowerCase(),
          role: o.role === "admin" ? "admin" : "agent", active: o.active !== false, password: o.password };
        if (o.id && (!cur || !GSel.isStaff(cur))) throw fail("Compte introuvable.");
        if (!row.name) throw fail("Indiquez le nom du collaborateur.", "name");
        if (row.phone && !CI.phone.valid(row.phone)) throw fail(CI.phone.problem(row.phone), "phone");
        if (cur) {
          if (cur.id === me.id && (row.role !== "admin" || !row.active)) throw fail("Vous ne pouvez pas retirer vos propres droits de gérant.", "role");
          var admins = GSel.team().filter(function (u) { return u.role === "admin" && u.active !== false && u.id !== cur.id; }).length;
          if (cur.role === "admin" && (row.role !== "admin" || !row.active) && !admins) throw fail("L'agence doit garder au moins un gérant actif.", "role");
        } else {
          if (!GDB.caps().createStaff) throw fail("En production, le collaborateur crée d'abord son compte, puis vous lui donnez l'accès avec son adresse e-mail.");
          if (!EMAIL_RE.test(row.email)) throw fail("Adresse e-mail invalide.", "email");
          if (GDB.data.users.some(function (u) { return String(u.email).toLowerCase() === row.email; })) throw fail("Un compte existe déjà avec cette adresse e-mail.", "email");
          var pb = checkPassword(row.password, row.email);
          if (pb) throw fail(pb, "password");
        }
        res(GDB.engine.saveStaff(row));
      });
    },
    // Production : donner (ou retirer) l'accès à un compte déjà créé, par son e-mail
    grantStaff: function (email, role, active) {
      return new Promise(function (res) {
        need("team");
        email = line(email, 120).toLowerCase();
        if (!EMAIL_RE.test(email)) throw fail("Adresse e-mail invalide.", "email");
        if (!GDB.engine.grantStaff) throw fail("Disponible uniquement avec la base de production.");
        res(GDB.engine.grantStaff(email, role === "admin" ? "admin" : role === "client" ? "client" : "agent", active !== false));
      });
    },
    resetStaffPassword: function (id, password) {
      return new Promise(function (res) {
        need("team");
        var u = GDB.engine.findStaff(id);
        if (!u || !GSel.isStaff(u)) throw fail("Compte introuvable.");
        if (!GDB.engine.setPassword || GDB.mode !== "demo") throw fail("En production, chacun gère son mot de passe : le collaborateur clique sur « Mot de passe oublié ? » à l'écran de connexion et reçoit un lien par e-mail.");
        var pb = checkPassword(password, u.email);
        if (pb) throw fail(pb, "password");
        res(GDB.engine.setPassword(u, password, true));
      });
    },
    changePassword: function (current, next) {
      return new Promise(function (res) {
        need();
        var me = GDB.me, pb = checkPassword(next, me.email);
        if (pb) throw fail(pb, "next");
        if (String(next) === String(current)) throw fail("Le nouveau mot de passe doit être différent de l'ancien.", "next");
        res(GDB.engine.verifyPassword(me, current).then(function (ok) {
          if (!ok) throw fail("Mot de passe actuel incorrect.", "current");
          return GDB.engine.setPassword(me, next, false);
        }));
      });
    },
    // Double authentification : { secret, uri } à afficher, puis enableTotp(secret, code)
    totpAvailable: function () { return !!(global.TOTP && global.TOTP.available()); },
    newTotp: function () {
      need();
      if (GDB.engine.newTotp) return GDB.engine.newTotp();
      var secret = global.TOTP.randomSecret();
      return Promise.resolve({ secret: secret, uri: global.TOTP.uri(secret, GDB.me.email, "Amas Assurances") });
    },
    enableTotp: function (setup, code) {
      return new Promise(function (res) {
        need();
        code = String(code || "").replace(/\D/g, "");
        if (code.length !== 6) throw fail("Saisissez le code à 6 chiffres affiché par votre application.", "code");
        if (GDB.engine.enableTotp) return res(GDB.engine.enableTotp(setup, code));
        res(global.TOTP.verify(setup.secret, code).then(function (ok) {
          if (!ok) throw fail("Code incorrect : vérifiez l'heure de votre téléphone et réessayez.", "code");
          return GDB.engine.setTotp(GDB.me, setup.secret);
        }));
      });
    },
    disableTotp: function (password) {
      return new Promise(function (res) {
        need();
        res(GDB.engine.verifyPassword(GDB.me, password).then(function (ok) {
          if (!ok) throw fail("Mot de passe incorrect.", "password");
          return GDB.engine.disableTotp ? GDB.engine.disableTotp() : GDB.engine.setTotp(GDB.me, null);
        }));
      });
    },
    hasTotp: function () { var m = GDB.me; return !!(m && m.twoFactor && m.twoFactor.enabled); },

    /* ------------------------------------------------------- Journal / exports */
    log: function (action, detail) {
      if (!GDB.me) return;
      try { GDB.engine.log(action, detail || null); } catch (e) { /* le journal ne bloque jamais l'action */ }
    },
    // Import d'un portefeuille : lignes { line, client, vehicle, contract: { endDate, months, premium } }
    importRows: function (rows) {
      return new Promise(function (res) {
        need("import");
        var out = { clients: 0, vehicles: 0, contracts: 0, skipped: [], warnings: [] }, chain = Promise.resolve();
        (rows || []).forEach(function (r, idx) {
          var ln = r.line || idx + 2;
          chain = chain.then(function () {
            var wanted = CI.fold(CI.clientName(normClient(r.client)));
            var dup = GSel.duplicates(r.client.phone).filter(function (c) { return CI.fold(c.name) === wanted; })[0];
            return dup || GDB.saveClient(r.client, { origin: "import" }).then(function (c) { out.clients++; return c; });
          }).then(function (c) {
            if (!r.vehicle) return null;
            var owner = r.vehicle.plate ? GSel.plateOwner(r.vehicle.plate) : null;
            if (owner && owner.vehicle.clientId !== c.id) { out.warnings.push({ line: ln, reason: "véhicule non importé : immatriculation déjà enregistrée pour un autre client" }); return null; }
            var pv = owner ? Promise.resolve(owner.vehicle) : GDB.saveVehicle(c.id, r.vehicle).then(function (v) { out.vehicles++; return v; });
            return pv.then(function (v) {
              if (!r.contract || !r.contract.endDate || GSel.lastContract(v.id)) return null;
              var start = CI.addMonths(CI.addDays(CI.startOfDay(r.contract.endDate), 1), -r.contract.months);
              return GDB.reprise({ clientId: c.id, vehicleId: v.id, months: r.contract.months, startDate: start, premium: r.contract.premium })
                .then(function () { out.contracts++; }, function (e) { out.warnings.push({ line: ln, reason: "échéance non reprise : " + (e && e.message ? e.message : "données incorrectes") }); });
            }, function (e) { out.warnings.push({ line: ln, reason: "véhicule non importé : " + (e && e.message ? e.message : "données incorrectes") }); });
          }).catch(function (e) { out.skipped.push({ line: ln, reason: e && e.message ? e.message : "ligne illisible" }); });
        });
        res(chain.then(function () {
          GDB.log("import", { clients: out.clients, vehicules: out.vehicles, contrats: out.contracts, ignorees: out.skipped.length });
          return out;
        }));
      });
    },
    resetDemo: function () {
      if (GDB.mode !== "demo") return Promise.reject(fail("Indisponible en production."));
      Demo.reset();
      GDB._refreshMe();
      return Promise.resolve();
    }
  };

  global.GDB = GDB;
})(typeof window !== "undefined" ? window : globalThis);
