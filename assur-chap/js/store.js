/* ==========================================================================
   Amas Assurances — Store : backend simulé (localStorage)
   Remplaçable par Supabase / PostgreSQL en production.
   ========================================================================== */
(function (global) {
  "use strict";

  var KEY = "amas_db_v1";
  var VERSION = 3;
  var uid = function (p) { return (p || "id") + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };

  // Mois bornés au dernier jour du mois visé (31 janvier + 1 mois = 28 ou 29 février)
  function addMonths(date, m) {
    var d = new Date(date), day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + m);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    return d;
  }
  // Dernier jour de garantie, inclus : un contrat d'un mois pris le 05/01 court jusqu'au 04/02 à minuit
  function coverEnd(start, months) {
    var d = addMonths(start, months);
    d.setDate(d.getDate() - 1); d.setHours(23, 59, 59, 999);
    return d;
  }
  function iso(d) { return new Date(d).toISOString(); }
  function contractNumber() {
    var y = new Date().getFullYear();
    return "AMAS-" + y + "-" + Math.floor(100000 + Math.random() * 899999);
  }
  function refCode(name) {
    return (name || "AC").replace(/[^A-Za-z]/g, "").slice(0, 4).toUpperCase().padEnd(2, "X") +
      Math.floor(1000 + Math.random() * 8999);
  }
  var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  var EASY_PASSWORDS = ["12345678", "123456789", "1234567890", "87654321", "password", "password1", "motdepasse", "azertyui", "azertyuiop",
    "qwertyui", "qwertyuiop", "abcdefgh", "iloveyou", "jetaime1", "assurance", "amasassurances", "abidjan225"];
  function defaultPrefs() { return { whatsapp: true, email: true, news: true, autoRenew: true }; }
  // Le renouvellement s'ouvre 60 jours avant l'échéance (même règle en ligne et à l'agence)
  var RENEW_WINDOW = 60;
  // Date d'effet d'un nouveau contrat sur un véhicule : à la suite du contrat en cours, jamais deux
  // contrats sur la même période. Renvoie { start, continues, until, last } ou { error, last }.
  function nextStart(contracts, vehicleId, now) {
    now = now || new Date();
    var last = (contracts || []).filter(function (c) { return c.vehicleId === vehicleId && c.status !== "cancelled"; })
      .sort(function (a, b) { return new Date(b.endDate) - new Date(a.endDate); })[0] || null;
    if (!last || new Date(last.endDate) < now) return { start: now, continues: false, until: null, last: last };
    var left = Math.ceil((new Date(last.endDate) - now) / 86400000);
    if (left > RENEW_WINDOW) return { last: last, until: new Date(last.endDate),
      error: "Ce véhicule est déjà assuré jusqu'au " + new Date(last.endDate).toLocaleDateString("fr-FR") + ". Le renouvellement s'ouvre " + RENEW_WINDOW + " jours avant l'échéance." };
    return { start: new Date(new Date(last.endDate).getTime() + 1), continues: true, until: new Date(last.endDate), last: last };
  }
  // Coordonnées d'exemple de la démonstration (numéros fictifs), reprises par le portefeuille d'exemple
  var DEMO_AGENCY = { name: "Amas Assurances", phone: "2722000010", whatsapp: "0700000010", email: "contact@amas-assurances.com", address: "Cocody, Riviera 2 — Abidjan" };
  // Objets proposés au client pour écrire à l'équipe (même liste côté gestion)
  var REQUEST_TYPES = ["Être rappelé", "Question sur mon contrat", "Modifier mes informations", "Problème de paiement",
    "Attestation perdue ou erronée", "Réclamation", "Autre demande"];

  // Filleuls de démonstration du compte démo (code AWA2048)
  function demoReferrals(now) {
    return [["Moussa Diallo", 120], ["Fatou Koné", 96], ["Yao Kouassi", 61], ["Aïcha Bamba", 33], ["Ibrahim Touré", 12]].map(function (r, i) {
      return { id: "u_ref" + (i + 1), name: r[0], email: "filleul" + (i + 1) + "@exemple.ci", phone: "", password: Math.random().toString(36).slice(2),
        role: "client", referralCode: refCode(r[0]), referredBy: "AWA2048", prefs: defaultPrefs(), twoFactor: { enabled: false },
        createdAt: iso(new Date(now.getTime() - r[1] * 86400000)) };
    });
  }

  function seed() {
    var now = new Date();
    var demoId = "u_demo";
    var v1 = "v_demo1", v2 = "v_demo2";
    var db = {
      version: VERSION,
      users: [
        { id: demoId, name: "Awa Traoré", email: "demo@amas-assurances.com", phone: "+225 07 00 00 00", password: "demo", role: "client", referralCode: "AWA2048", createdAt: iso(addMonths(now, -8)) },
        { id: "u_admin", name: "Admin Amas", email: "admin@amas-assurances.com", phone: "+225 05 11 22 33", password: "admin", role: "admin", referralCode: "ADMIN", createdAt: iso(addMonths(now, -14)) },
        { id: "u_agent", name: "Koffi Mensah", email: "agent@amas-assurances.com", phone: "+225 01 44 55 66", password: "agent", role: "agent", referralCode: "KOFFI777", createdAt: iso(addMonths(now, -6)) }
      ].concat(demoReferrals(now)),
      session: null,
      vehicles: [
        { id: v1, userId: demoId, category: "vp", brand: "Toyota", model: "Corolla", year: 2019, plate: "AB-4521-CI", vin: "JTDBR32E720123456", power: 8, fuel: "Essence", createdAt: iso(addMonths(now, -8)) },
        { id: v2, userId: demoId, category: "vp", brand: "Hyundai", model: "Tucson", year: 2021, plate: "CD-7788-CI", vin: "KMHJ381ABMU998877", power: 11, fuel: "Diesel", createdAt: iso(addMonths(now, -3)) }
      ],
      contracts: [],
      payments: [],
      claims: [],
      notifications: [],
      counters: { contracts: 0 }
    };
    // Contrats de démonstration au tarif officiel Amas (fiche VP)
    db.contracts.push(mkContract({ userId: demoId, vehicleId: v1, months: 12, start: addMonths(now, -2), vehicle: db.vehicles[0] }));
    db.contracts.push(mkContract({ userId: demoId, vehicleId: v2, months: 3, start: addMonths(now, -3), vehicle: db.vehicles[1] }));
    db.counters.contracts = db.contracts.length;
    // contrat 2 expire bientôt -> recalc end to be ~20 days from now
    db.contracts[1].endDate = iso(new Date(now.getTime() + 20 * 86400000));
    db.contracts[1].startDate = iso(new Date(now.getTime() + 20 * 86400000 - 3 * 30 * 86400000));
    db.payments.push(mkPayment(demoId, db.contracts[0].id, "orange", db.contracts[0].price, addMonths(now, -2)));
    db.payments.push(mkPayment(demoId, db.contracts[1].id, "wave", db.contracts[1].price, addMonths(now, -3)));
    db.claims.push({
      id: uid("cl"), userId: demoId, contractId: db.contracts[0].id, vehicleId: v1,
      type: "Collision", description: "Léger accrochage à l'arrière au feu rouge, pare-chocs endommagé.",
      location: "Boulevard VGE, Abidjan", status: "En cours d'expertise",
      createdAt: iso(new Date(now.getTime() - 9 * 86400000)), photos: 0, media: [],
      updates: [
        { date: iso(new Date(now.getTime() - 9 * 86400000)), label: "Déclaration reçue" },
        { date: iso(new Date(now.getTime() - 7 * 86400000)), label: "Dossier vérifié" },
        { date: iso(new Date(now.getTime() - 4 * 86400000)), label: "Expert mandaté" }
      ]
    });
    db.notifications = [
      { id: uid("n"), userId: demoId, title: "Contrat bientôt expiré", body: "Votre contrat " + db.contracts[1].number + " expire dans 20 jours.", icon: "clock", link: "#contract/" + db.contracts[1].id, read: false, createdAt: iso(new Date(now.getTime() - 1 * 86400000)) },
      { id: uid("n"), userId: demoId, title: "Sinistre mis à jour", body: "Un expert a été mandaté pour votre sinistre.", icon: "warning", link: "#claims", read: false, createdAt: iso(new Date(now.getTime() - 4 * 86400000)) },
      { id: uid("n"), userId: demoId, title: "Paiement réussi", body: "Paiement de votre contrat " + db.contracts[0].number + " confirmé.", icon: "checkCircle", link: "#payments", read: true, createdAt: iso(addMonths(now, -2)) }
    ];
    return migrate(db);

    function mkContract(o) {
      var start = o.start instanceof Date ? o.start : new Date(o.start);
      var q = tariffQuote(o.vehicle, o.months);
      return Object.assign({
        id: uid("ct"), number: contractNumber(), userId: o.userId, vehicleId: o.vehicleId,
        startDate: iso(start), endDate: iso(coverEnd(start, o.months)),
        status: "active", verifyToken: Math.random().toString(36).slice(2, 10).toUpperCase(),
        createdAt: iso(start)
      }, contractTerms(q, o.months));
    }
    function mkPayment(userId, contractId, method, amount, date) {
      return { id: uid("pay"), userId: userId, contractId: contractId, method: method, amount: amount, status: "réussi", createdAt: iso(date) };
    }
  }

  /* ---- Tarif officiel Amas (js/pricing.js) ---- */
  function tariffQuote(vehicle, months) {
    return global.PRICING && vehicle ? global.PRICING.quote(vehicle, months) : { ok: false, message: "Tarif indisponible." };
  }
  // Champs d'un contrat Amas : assureur, garantie RC, prime TTC de la fiche
  function contractTerms(q, months) {
    var P = global.PRICING;
    return {
      insurerId: "amas", insurer: "Amas Assurances",
      coverageId: "tiers", coverageName: "Responsabilité civile",
      price: q && q.ok ? q.price : 0, months: q && q.ok ? q.months : months, franchise: 0,
      guarantees: q && q.ok ? q.guarantees : ["Responsabilité civile", "Défense et recours"],
      tariff: P && q && q.ok ? P.snapshot(q) : null
    };
  }

  // Met à niveau une base existante sans perdre les données de l'utilisateur
  function migrate(db) {
    db.claims = db.claims || [];
    db.users.forEach(function (u) {
      u.prefs = Object.assign(defaultPrefs(), u.prefs || {});
      u.twoFactor = u.twoFactor || { enabled: false };
    });
    if ((db.version || 1) < 2) {
      var demo = db.users.filter(function (u) { return u.id === "u_demo"; })[0];
      if (demo && !db.users.some(function (u) { return u.referredBy === demo.referralCode; })) {
        db.users = db.users.concat(demoReferrals(new Date()).map(function (r) { r.referredBy = demo.referralCode; return r; }));
      }
      db.notifications.forEach(function (n) {
        if (n.link) return;
        n.link = n.icon === "warning" ? "#claims" : n.icon === "clock" ? "#contracts" : (n.icon === "wallet" || n.icon === "checkCircle") ? "#payments" : "";
      });
      db.claims.forEach(function (c) { if (!c.media) { c.media = []; c.photos = c.photos || 0; } });
      db.version = 2;
    }
    if (db.version < 3) {
      // Amas Assurances devient le seul assureur : les contrats passent à la
      // garantie responsabilité civile, au prix de la fiche officielle.
      db.vehicles.forEach(function (v) { if (!v.category) v.category = "vp"; });
      db.contracts.forEach(function (c) {
        var v = byId(db.vehicles, c.vehicleId);
        var q = tariffQuote(v, c.months);
        if (!q.ok && v) q = tariffQuote(v, global.PRICING ? global.PRICING.defaultMonths(v) : 12);
        var t = contractTerms(q, c.months);
        if (!q.ok) t.price = c.price;
        if (t.months !== c.months) c.endDate = iso(coverEnd(new Date(c.startDate), t.months));
        Object.assign(c, t);
        db.payments.forEach(function (p) { if (p.contractId === c.id) p.amount = c.price; });
      });
      db.notifications.forEach(function (n) { n.body = String(n.body || "").replace("contrat tous risques", "contrat"); });
      delete db.insurers;
      db.counters = { contracts: db.contracts.length };
      db.version = 3;
    }
    return db;
  }

  /* ---- Persistance sûre : en cas de stockage bloqué/plein, les données restent en mémoire ---- */
  var warned = false;
  function readRaw() { try { return global.localStorage.getItem(KEY); } catch (e) { return null; } }
  function load() {
    var raw = readRaw();
    if (!raw) { var db = seed(); save(db); return db; }
    try { return migrate(JSON.parse(raw)); } catch (e) { var d = seed(); save(d); return d; }
  }
  function save(db) {
    try { global.localStorage.setItem(KEY, JSON.stringify(db)); }
    catch (e) {
      if (!warned && global.UI) {
        warned = true;
        var full = e && (e.name === "QuotaExceededError" || e.code === 22);
        global.UI.toast(full ? "Stockage du navigateur plein : supprimez des photos ou réinitialisez la démo." : "Stockage du navigateur indisponible : vos données seront perdues à la fermeture de la page.", "info");
      }
    }
  }
  function byId(list, id) { return list.filter(function (x) { return x.id === id; })[0]; }

  var Store = {
    REQUEST_TYPES: REQUEST_TYPES, DEMO_AGENCY: DEMO_AGENCY, RENEW_WINDOW: RENEW_WINDOW, nextStart: nextStart,
    db: null,
    init: function () { if (!this.db) this.db = load(); return this; },
    reset: function () { var d = seed(); save(d); this.db = d; return d; },
    _save: function () { save(this.db); },

    /* ---- Auth ---- */
    currentUser: function () {
      if (!this.db.session) return null;
      return byId(this.db.users, this.db.session) || null;
    },
    // Si la double authentification est active, la session n'est ouverte qu'après le code
    login: function (identifier, password) {
      var id = String(identifier || "").trim().toLowerCase();
      var u = this.db.users.filter(function (x) {
        return (String(x.email).toLowerCase() === id || (x.phone && x.phone.replace(/\s/g, "") === id.replace(/\s/g, ""))) && x.password === password;
      })[0];
      if (!u) return { error: "Identifiants incorrects." };
      if (u.twoFactor && u.twoFactor.enabled) return { pending2fa: true, userId: u.id, user: u };
      this.db.session = u.id; this._save(); return { user: u };
    },
    loginDemo: function () {
      var u = byId(this.db.users, "u_demo");
      if (u && u.twoFactor && u.twoFactor.enabled) return { pending2fa: true, userId: u.id, user: u };
      this.db.session = "u_demo"; this._save(); return { user: this.currentUser() };
    },
    completeLogin: function (userId) { this.db.session = userId; this._save(); return this.currentUser(); },
    userById: function (id) { return byId(this.db.users, id); },
    register: function (data) {
      var email = String(data.email || "").trim().toLowerCase();
      if (!String(data.name || "").trim()) return { error: "Indiquez votre nom complet." };
      if (!EMAIL_RE.test(email)) return { error: "Adresse e-mail invalide." };
      var pb = this.passwordProblem(data.password, email);
      if (pb) return { error: pb };
      if (this.db.users.some(function (u) { return String(u.email).toLowerCase() === email; }))
        return { error: "Un compte existe déjà avec cet e-mail. Connectez-vous." };
      var code = String(data.referredBy || "").trim().toUpperCase();
      var sponsor = code ? this.db.users.filter(function (u) { return u.referralCode === code; })[0] : null;
      if (code && !sponsor) return { error: "Code de parrainage inconnu : " + code };
      var u = {
        id: uid("u"), name: String(data.name).trim(), email: email, phone: String(data.phone || "").trim(),
        password: data.password || "", role: "client", referralCode: refCode(data.name),
        referredBy: sponsor ? sponsor.referralCode : null, prefs: defaultPrefs(), twoFactor: { enabled: false },
        createdAt: iso(new Date())
      };
      this.db.users.push(u); this.db.session = u.id; this._save();
      this.notify(u.id, "Bienvenue sur Amas Assurances 👋", "Votre compte est prêt. Ajoutez un véhicule pour commencer.", "shield", "#vehicle-add");
      this.mail("bienvenue", u.id);
      if (sponsor) this.notify(sponsor.id, "Nouveau filleul 🎁", u.name + " s'est inscrit avec votre code " + sponsor.referralCode + ".", "gift", "#referral");
      return { user: u };
    },
    logout: function () { this.db.session = null; this._save(); },
    // Règles d'un nouveau mot de passe côté client (le serveur garde le dernier mot)
    passwordProblem: function (pw, email) {
      pw = String(pw == null ? "" : pw);
      if (pw.length < 8) return "Le mot de passe doit contenir au moins 8 caractères.";
      if (pw.length > 72) return "Le mot de passe est trop long (72 caractères au plus).";
      if (/^(.)\1+$/.test(pw) || EASY_PASSWORDS.indexOf(pw.toLowerCase()) > -1) return "Ce mot de passe est trop facile à deviner : choisissez-en un autre.";
      var local = String(email || "").split("@")[0].toLowerCase();
      if (local.length >= 4 && pw.toLowerCase().indexOf(local) > -1) return "Le mot de passe ne doit pas contenir votre adresse e-mail.";
      return "";
    },
    changePassword: function (current, next) {
      var u = this.currentUser(); if (!u) return { error: "Session expirée : reconnectez-vous." };
      if (String(current == null ? "" : current) !== String(u.password || "")) return { error: "Mot de passe actuel incorrect.", field: "current" };
      var pb = this.passwordProblem(next, u.email);
      if (pb) return { error: pb, field: "next" };
      if (String(next) === String(u.password)) return { error: "Choisissez un mot de passe différent de l'ancien.", field: "next" };
      u.password = String(next); this._save();
      return { ok: true };
    },
    // Le compte d'essai n'est pré-rempli à la connexion que tant que son mot de passe n'a pas été changé
    demoPasswordUntouched: function () { var u = byId(this.db.users, "u_demo"); return !!u && u.password === "demo"; },
    updateProfile: function (d) {
      var u = this.currentUser(); if (!u) return { error: "Session expirée : reconnectez-vous." };
      var name = String(d.name || "").trim(), email = String(d.email || "").trim().toLowerCase();
      if (!name) return { error: "Le nom ne peut pas être vide." };
      if (!EMAIL_RE.test(email)) return { error: "Adresse e-mail invalide." };
      if (this.db.users.some(function (x) { return x.id !== u.id && String(x.email).toLowerCase() === email; }))
        return { error: "Cette adresse e-mail est déjà utilisée par un autre compte." };
      u.name = name; u.email = email; u.phone = String(d.phone || "").trim(); this._save();
      return { user: u };
    },
    updatePrefs: function (p) {
      var u = this.currentUser(); if (!u) return null;
      u.prefs = Object.assign(defaultPrefs(), u.prefs || {}, p || {}); this._save(); return u.prefs;
    },
    setTwoFactor: function (tf) {
      var u = this.currentUser(); if (!u) return null;
      u.twoFactor = tf && tf.enabled ? { enabled: true, secret: tf.secret, enabledAt: iso(new Date()) } : { enabled: false };
      this._save(); return u.twoFactor;
    },

    /* ---- Parrainage ---- */
    referredUsers: function (code) {
      return this.db.users.filter(function (u) { return code && u.referredBy === code; });
    },

    /* ---- Véhicules ---- */
    vehicles: function (userId) {
      userId = userId || this.db.session;
      return this.db.vehicles.filter(function (v) { return v.userId === userId; });
    },
    vehicle: function (id) { return byId(this.db.vehicles, id); },
    addVehicle: function (data) {
      var v = Object.assign({ id: uid("v"), userId: this.db.session, createdAt: iso(new Date()) }, data);
      this.db.vehicles.push(v); this._save(); return v;
    },
    removeVehicle: function (id) {
      this._refreshStatuses();
      if (this.db.contracts.some(function (c) { return c.vehicleId === id && c.status === "active"; }))
        return { error: "Ce véhicule a un contrat actif : il ne peut pas être supprimé." };
      this.db.vehicles = this.db.vehicles.filter(function (v) { return v.id !== id; }); this._save();
      return { ok: true };
    },

    /* ---- Contrats ---- */
    contracts: function (userId) {
      userId = userId || this.db.session;
      this._refreshStatuses();
      return this.db.contracts.filter(function (c) { return c.userId === userId; })
        .sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    },
    contractByNumber: function (num) {
      num = String(num || "").trim().toUpperCase();
      return this.db.contracts.filter(function (c) { return c.number === num; })[0];
    },
    _refreshStatuses: function () {
      var now = new Date(); var changed = false;
      this.db.contracts.forEach(function (c) {
        var ns = new Date(c.endDate) < now ? "expired" : "active";
        if (c.status !== "cancelled" && c.status !== ns) { c.status = ns; changed = true; }
      });
      if (changed) this._save();
    },
    createContract: function (offer, vehicleId, paymentMethod) {
      var now = new Date(), me = this.db.session;
      var v = byId(this.db.vehicles, vehicleId);
      if (!v || v.userId !== me) return { error: "Véhicule introuvable." };
      var q = tariffQuote(v, offer && offer.months);
      if (!q.ok) return { error: q.message || "Tarif indisponible pour ce véhicule." };
      this._refreshStatuses();
      var ns = nextStart(this.db.contracts, vehicleId, now);
      if (ns.error) return { error: ns.error };
      var start = ns.start;
      var c = Object.assign({
        id: uid("ct"), number: contractNumber(), userId: me, vehicleId: vehicleId,
        startDate: iso(start), endDate: iso(coverEnd(start, q.months)),
        status: "active", verifyToken: Math.random().toString(36).slice(2, 10).toUpperCase(), createdAt: iso(now),
        channel: "en_ligne"
      }, contractTerms(q, q.months));
      if (ns.continues) c.renewedFrom = ns.last.id;
      var client = (this.db.clients || []).filter(function (x) { return x.userId === me; })[0];
      if (client) c.clientId = client.id;
      this.db.contracts.push(c);
      var pay = { id: uid("pay"), userId: me, contractId: c.id, method: paymentMethod, amount: c.price, status: "réussi", createdAt: iso(now) };
      if (c.clientId) pay.clientId = c.clientId;
      this.db.payments.push(pay);
      this.db.counters.contracts += 1;
      this._save();
      this.notify(this.db.session, "Paiement réussi", "Paiement de " + Math.round(c.price).toLocaleString("fr-FR") + " FCFA confirmé.", "wallet", "#payments");
      this.notify(this.db.session, "Contrat généré 📄", "Votre contrat " + c.number + " est disponible.", "file", "#contract/" + c.id);
      this.mail("contrat", this.db.session, { contractId: c.id });
      return c;
    },
    // Renouvellement : un NOUVEAU contrat prend la suite (l'ancien reste dans l'historique).
    // S'il est encore en cours, le nouveau démarre le lendemain de son échéance.
    renewContract: function (contractId, paymentMethod) {
      var old = byId(this.db.contracts, contractId);
      if (!old || old.userId !== this.db.session) return { error: "Contrat introuvable." };
      if (old.status === "cancelled") return { error: "Ce contrat a été annulé : demandez un nouveau devis pour assurer ce véhicule." };
      this._refreshStatuses();
      var now = new Date();
      // Le nouveau contrat prend la suite du DERNIER contrat du véhicule : jamais deux contrats sur la même période
      var ns = nextStart(this.db.contracts, old.vehicleId, now);
      if (ns.error) return { error: ns.error };
      var start = ns.start;
      var v = byId(this.db.vehicles, old.vehicleId);
      var q = tariffQuote(v, old.months);
      var terms = q.ok ? contractTerms(q, old.months) : { insurerId: old.insurerId, insurer: old.insurer, coverageId: old.coverageId,
        coverageName: old.coverageName, price: old.price, months: old.months, franchise: old.franchise || 0, guarantees: old.guarantees, tariff: old.tariff };
      var c = Object.assign({
        id: uid("ct"), number: contractNumber(), userId: old.userId, vehicleId: old.vehicleId,
        startDate: iso(start), endDate: iso(coverEnd(start, terms.months)),
        status: "active", verifyToken: Math.random().toString(36).slice(2, 10).toUpperCase(), createdAt: iso(now),
        channel: "en_ligne", renewedFrom: ns.last ? ns.last.id : old.id
      }, terms);
      if (old.clientId) c.clientId = old.clientId;
      this.db.contracts.push(c);
      var rp = { id: uid("pay"), userId: old.userId, contractId: c.id, method: paymentMethod || "orange", amount: c.price, status: "réussi", createdAt: iso(now) };
      if (c.clientId) rp.clientId = c.clientId;
      this.db.payments.push(rp);
      this.db.counters.contracts += 1;
      this._save();
      this.notify(old.userId, "Contrat renouvelé", "Votre véhicule est assuré jusqu'au " + new Date(c.endDate).toLocaleDateString("fr-FR") + " inclus.", "refresh", "#contract/" + c.id);
      this.mail("contrat", old.userId, { contractId: c.id });
      return c;
    },

    /* ---- Paiements ---- */
    payments: function (userId) {
      userId = userId || this.db.session;
      return this.db.payments.filter(function (p) { return p.userId === userId; })
        .sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    },

    /* ---- Sinistres ---- */
    claims: function (userId) {
      userId = userId || this.db.session;
      return this.db.claims.filter(function (c) { return c.userId === userId; })
        .sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    },
    addClaim: function (data) {
      var c = Object.assign({
        id: uid("cl"), userId: this.db.session, status: "Déclaration reçue",
        createdAt: iso(new Date()), media: [],
        updates: [{ date: iso(new Date()), label: "Déclaration reçue" }]
      }, data);
      this.db.claims.push(c); this._save();
      this.notify(this.db.session, "Sinistre déclaré", "Votre dossier de sinistre a bien été enregistré.", "warning", "#claims");
      this.mail("sinistre", this.db.session, { claimId: c.id, status: c.status });
      return c;
    },

    /* ---- Demandes à l'équipe (être rappelé, question, réclamation) ---- */
    requests: function (userId) {
      userId = userId || this.db.session;
      return (this.db.requests || []).filter(function (r) { return r.userId === userId; })
        .sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    },
    addRequest: function (data) {
      var me = this.currentUser();
      if (!me) return { error: "Connectez-vous pour envoyer une demande." };
      var type = String((data && data.type) || "").trim().slice(0, 60);
      var message = String((data && data.message) || "").replace(/\r\n?/g, "\n").trim().slice(0, 1500);
      if (REQUEST_TYPES.indexOf(type) < 0) return { error: "Choisissez l'objet de votre demande." };
      if (message.length < 10) return { error: "Décrivez votre demande en une phrase au moins." };
      var open = this.requests(me.id).filter(function (r) { return r.status !== "traitee"; });
      if (open.length >= 5) return { error: "Vous avez déjà 5 demandes en cours : notre équipe vous répond au plus vite." };
      if (!Array.isArray(this.db.requests)) this.db.requests = [];
      var client = (this.db.clients || []).filter(function (c) { return c.userId === me.id; })[0];
      var ct = data.contractId ? byId(this.db.contracts, data.contractId) : null;
      var r = { id: uid("rq"), userId: me.id, clientId: client ? client.id : "c_" + me.id, type: type, message: message,
        contractId: ct && ct.userId === me.id ? ct.id : null, phone: String(data.phone || me.phone || "").trim().slice(0, 30),
        status: "nouvelle", reply: "", createdAt: iso(new Date()), updates: [] };
      this.db.requests.push(r); this._save();
      this.notify(me.id, "Demande envoyée", "Nous avons bien reçu votre demande « " + type + " ». Notre équipe vous répond rapidement.", "headset", "#help");
      return r;
    },
    // Coordonnées de l'agence affichées au client (réglées dans l'application de gestion)
    agency: function () {
      // Tant que l'application de gestion n'a pas été ouverte, la démonstration montre des coordonnées d'exemple
      var a = (this.db.settings && this.db.settings.agency) || DEMO_AGENCY;
      return { name: a.name || "Amas Assurances", phone: a.phone || "", whatsapp: a.whatsapp || "", email: a.email || "", address: a.address || "" };
    },
    // E-mail à envoyer à la suite d'un événement de l'espace client (traité par le serveur ;
    // en démonstration, tracé dans le journal des e-mails de l'application de gestion)
    mail: function (kind, userId, data) {
      if (!Array.isArray(this.db.outbox)) this.db.outbox = [];
      this.db.outbox.push(Object.assign({ id: uid("ob"), kind: kind, userId: userId, at: iso(new Date()) }, data || {}));
      if (this.db.outbox.length > 200) this.db.outbox.splice(0, this.db.outbox.length - 200);
      this._save();
    },

    /* ---- Notifications ---- */
    notifications: function (userId) {
      userId = userId || this.db.session;
      return this.db.notifications.filter(function (n) { return n.userId === userId; })
        .sort(function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); });
    },
    notify: function (userId, title, body, icon, link) {
      this.db.notifications.push({ id: uid("n"), userId: userId, title: title, body: body, icon: icon || "bell", link: link || "", read: false, createdAt: iso(new Date()) });
      this._save();
    },
    markAllRead: function () {
      var s = this.db.session;
      this.db.notifications.forEach(function (n) { if (n.userId === s) n.read = true; });
      this._save();
    },

    /* ---- Stats admin ---- */
    adminStats: function () {
      this._refreshStatuses();
      var c = this.db.contracts;
      var now = new Date();
      var revenueAll = this.db.payments.reduce(function (s, p) { return s + p.amount; }, 0);
      var monthRevenue = this.db.payments.filter(function (p) {
        var d = new Date(p.createdAt); return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      }).reduce(function (s, p) { return s + p.amount; }, 0);
      var expiring = c.filter(function (x) {
        var dd = (new Date(x.endDate) - now) / 86400000; return x.status === "active" && dd <= 30 && dd > 0;
      }).length;
      var today = now.toDateString();
      var revenueDay = this.db.payments.filter(function (p) { return new Date(p.createdAt).toDateString() === today; })
        .reduce(function (s, p) { return s + p.amount; }, 0);
      var clients = this.db.users.filter(function (u) { return u.role === "client"; });
      var insured = clients.filter(function (u) { return c.some(function (x) { return x.userId === u.id; }); }).length;
      return {
        clients: clients.length,
        contracts: c.length,
        active: c.filter(function (x) { return x.status === "active"; }).length,
        expiring: expiring,
        revenueAll: revenueAll,
        revenueMonth: monthRevenue,
        revenueDay: revenueDay,
        // part des clients inscrits qui ont souscrit au moins un contrat
        conversion: clients.length ? Math.round(insured / clients.length * 100) : 0,
        claims: this.db.claims.length
      };
    }
  };

  // Outils partagés avec l'application de gestion (js/gstore.js)
  Store.util = { uid: uid, iso: iso, addMonths: addMonths, coverEnd: coverEnd, contractNumber: contractNumber,
    tariffQuote: tariffQuote, contractTerms: contractTerms, byId: byId, refCode: refCode, defaultPrefs: defaultPrefs, key: KEY,
    reload: function () { Store.db = load(); return Store.db; } };

  // Un autre onglet (espace client / gestion) a écrit : on recharge pour ne pas écraser ses données
  try {
    global.addEventListener("storage", function (e) {
      if (e.key !== KEY || !Store.db) return;
      Store.db = load();
      if (typeof Store.onExternalChange === "function") Store.onExternalChange();
    });
  } catch (e) { /* environnement sans événements de stockage */ }

  global.Store = Store;
})(window);
