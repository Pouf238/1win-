/* ==========================================================================
   Amas Assurances — Store : backend simulé (localStorage)
   Remplaçable par Supabase / PostgreSQL en production.
   ========================================================================== */
(function (global) {
  "use strict";

  var KEY = "amas_db_v1";
  var VERSION = 2;
  var uid = function (p) { return (p || "id") + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); };

  function addMonths(date, m) { var d = new Date(date); d.setMonth(d.getMonth() + m); return d; }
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
  function defaultPrefs() { return { whatsapp: true, email: true, autoRenew: true }; }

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
        { id: v1, userId: demoId, brand: "Toyota", model: "Corolla", year: 2019, plate: "AB-4521-CI", vin: "JTDBR32E720123456", power: 8, fuel: "Essence", value: 7500000, usage: "personnel", createdAt: iso(addMonths(now, -8)) },
        { id: v2, userId: demoId, brand: "Hyundai", model: "Tucson", year: 2021, plate: "CD-7788-CI", vin: "KMHJ381ABMU998877", power: 11, fuel: "Diesel", value: 14500000, usage: "professionnel", createdAt: iso(addMonths(now, -3)) }
      ],
      contracts: [
        mkContract({ userId: demoId, vehicleId: v1, insurerId: "nsia", insurer: "NSIA Assurances", coverageId: "tous_risques", coverageName: "Tous Risques", price: 412000, months: 12, start: addMonths(now, -2), status: "active" }),
        mkContract({ userId: demoId, vehicleId: v2, insurerId: "axa", insurer: "AXA Afrique", coverageId: "tiers_plus", coverageName: "Tiers Étendu", price: 168000, months: 3, start: addMonths(now, -3 + (3 - 0.4)), status: "active" })
      ],
      payments: [],
      claims: [],
      notifications: [],
      insurers: [],
      counters: { contracts: 12480, revenueYear: 0 }
    };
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
      { id: uid("n"), userId: demoId, title: "Paiement réussi", body: "Paiement de votre contrat tous risques confirmé.", icon: "checkCircle", link: "#payments", read: true, createdAt: iso(addMonths(now, -2)) }
    ];
    return migrate(db);

    function mkContract(o) {
      var start = o.start instanceof Date ? o.start : new Date(o.start);
      return {
        id: uid("ct"), number: contractNumber(), userId: o.userId, vehicleId: o.vehicleId,
        insurerId: o.insurerId, insurer: o.insurer, coverageId: o.coverageId, coverageName: o.coverageName,
        price: o.price, months: o.months, startDate: iso(start), endDate: iso(addMonths(start, o.months)),
        status: o.status || "active", verifyToken: Math.random().toString(36).slice(2, 10).toUpperCase(),
        createdAt: iso(start)
      };
    }
    function mkPayment(userId, contractId, method, amount, date) {
      return { id: uid("pay"), userId: userId, contractId: contractId, method: method, amount: amount, status: "réussi", createdAt: iso(date) };
    }
  }

  // Met à niveau une base existante sans perdre les données de l'utilisateur
  function migrate(db) {
    db.insurers = db.insurers || [];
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
      if (String(data.password || "").length < 6) return { error: "Le mot de passe doit contenir au moins 6 caractères." };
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
      if (sponsor) this.notify(sponsor.id, "Nouveau filleul 🎁", u.name + " s'est inscrit avec votre code " + sponsor.referralCode + ".", "gift", "#referral");
      return { user: u };
    },
    logout: function () { this.db.session = null; this._save(); },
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
      var start = new Date();
      var c = {
        id: uid("ct"), number: contractNumber(), userId: this.db.session, vehicleId: vehicleId,
        insurerId: offer.insurerId, insurer: offer.insurer, coverageId: offer.coverageId,
        coverageName: offer.coverageName, price: offer.price, months: offer.months,
        franchise: offer.franchise, startDate: iso(start), endDate: iso(addMonths(start, offer.months)),
        status: "active", verifyToken: Math.random().toString(36).slice(2, 10).toUpperCase(), createdAt: iso(start)
      };
      this.db.contracts.push(c);
      var pay = { id: uid("pay"), userId: this.db.session, contractId: c.id, method: paymentMethod, amount: offer.price, status: "réussi", createdAt: iso(start) };
      this.db.payments.push(pay);
      this.db.counters.contracts += 1;
      this._save();
      this.notify(this.db.session, "Paiement réussi ✅", "Paiement de " + Math.round(offer.price).toLocaleString("fr-FR") + " FCFA confirmé.", "wallet", "#payments");
      this.notify(this.db.session, "Contrat généré 📄", "Votre contrat " + c.number + " est disponible.", "file", "#contract/" + c.id);
      return c;
    },
    renewContract: function (contractId, paymentMethod) {
      var c = byId(this.db.contracts, contractId);
      if (!c) return null;
      var start = new Date(Math.max(Date.now(), new Date(c.endDate).getTime()));
      if (c.status !== "active") start = new Date();
      c.startDate = iso(start); c.endDate = iso(addMonths(start, c.months)); c.status = "active";
      c.number = contractNumber(); c.verifyToken = Math.random().toString(36).slice(2, 10).toUpperCase();
      this.db.payments.push({ id: uid("pay"), userId: this.db.session, contractId: c.id, method: paymentMethod || "orange", amount: c.price, status: "réussi", createdAt: iso(new Date()) });
      this._save();
      this.notify(this.db.session, "Contrat renouvelé 🔁", "Votre contrat est renouvelé jusqu'au " + new Date(c.endDate).toLocaleDateString("fr-FR") + ".", "refresh", "#contract/" + c.id);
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
      return c;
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

    /* ---- Assureurs ajoutés par l'administrateur ---- */
    insurers: function () { return this.db.insurers || []; },
    addInsurer: function (d) {
      var name = String(d.name || "").trim();
      if (!name) return { error: "Le nom de l'assureur est obligatoire." };
      var id = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || uid("ins");
      var known = (global.PRICING ? global.PRICING.allInsurers() : []).some(function (i) { return i.id === id; });
      if (known) return { error: "Un assureur porte déjà ce nom." };
      var ins = { id: id, name: name, rating: Math.min(5, Math.max(1, +d.rating || 4.2)), mult: Math.min(1.5, Math.max(0.7, +d.mult || 1)),
        accent: d.accent || "#1B42A1", claimDays: Math.max(1, Math.round(+d.claimDays || 8)), desc: String(d.desc || "").trim() || "Nouveau partenaire Amas Assurances.",
        custom: true, createdAt: iso(new Date()) };
      this.db.insurers.push(ins); this._save();
      return { insurer: ins };
    },
    removeInsurer: function (id) {
      this.db.insurers = (this.db.insurers || []).filter(function (i) { return i.id !== id; }); this._save();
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
      return {
        clients: this.db.users.filter(function (u) { return u.role === "client"; }).length,
        contracts: c.length,
        active: c.filter(function (x) { return x.status === "active"; }).length,
        expiring: expiring,
        revenueAll: revenueAll + 286400000,        // + base historique simulée
        revenueMonth: monthRevenue + 24800000,
        revenueDay: Math.round(monthRevenue / 30) + 820000,
        conversion: 38,
        claims: this.db.claims.length
      };
    }
  };

  global.Store = Store;
})(window);
