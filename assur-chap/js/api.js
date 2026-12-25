/* ==========================================================================
   Amas Assurances — Couche d'accès aux données (window.DB)
   - MODE PRODUCTION : Supabase (Auth + PostgreSQL + Storage + Edge Functions)
   - MODE DÉMO       : repli local (js/store.js) si Supabase n'est pas configuré
   Les vues lisent un cache synchrone ; toutes les actions renvoient une Promise.
   ========================================================================== */
(function (global) {
  "use strict";

  var demo = global.Store;            // store local (repli)
  var SBX = global.SB || { enabled: false, ready: Promise.resolve(false) };
  var BAD_CODE = "Code incorrect. Vérifiez que l'heure de votre téléphone est à jour, puis réessayez.";
  function R(v) { return Promise.resolve(v); }
  function toB64(blob) {
    return new Promise(function (resolve, reject) {
      var fr = new FileReader();
      fr.onload = function () { resolve(String(fr.result).split(",")[1] || ""); };
      fr.onerror = function () { reject(new Error("Lecture de l'image impossible.")); };
      fr.readAsDataURL(blob);
    });
  }

  // ----------------------------------------------------------- normaliseurs
  // Préférences d'envoi : les colonnes users.notify_* font foi (le serveur les
  // relit avant chaque WhatsApp ou e-mail). Les préférences rangées autrefois
  // dans le compte ne servent que si la colonne n'existe pas encore.
  function nPrefs(r, meta) {
    var old = (meta && meta.prefs) || {};
    function pick(col, key) { return typeof r[col] === "boolean" ? r[col] : old[key] !== false; }
    return { whatsapp: pick("notify_whatsapp", "whatsapp"), email: pick("notify_email", "email"),
      news: pick("notify_news", "news"), autoRenew: pick("notify_renewal", "autoRenew") };
  }
  function nUser(r, meta) {
    if (!r) return null;
    return { id: r.id, name: r.full_name, email: r.email, phone: r.phone, role: r.role,
      referralCode: r.referral_code, createdAt: r.created_at, prefs: nPrefs(r, meta) };
  }
  function nVehicle(r) {
    var fuel = String(r.fuel || "").toLowerCase();
    return { id: r.id, userId: r.user_id, category: r.tariff_category || "vp", brand: r.brand, model: r.model, year: r.year,
      plate: r.plate, vin: r.vin, power: r.fiscal_power, payloadKg: r.payload_kg, engineCc: r.engine_cc, createdAt: r.created_at,
      fuel: fuel === "diesel" ? "Diesel" : fuel === "hybride" ? "Hybride" : fuel.indexOf("lectri") > -1 ? "Électrique" : "Essence" };
  }
  function nContract(r, companies) {
    var comp = (companies || []).filter(function (c) { return c.id === r.company_id; })[0];
    return { id: r.id, number: r.contract_number, userId: r.user_id, vehicleId: r.vehicle_id,
      insurerId: comp ? comp.slug : r.company_id, insurer: comp ? comp.name : (r.insurer || ""),
      coverageId: r.coverage, coverageName: r.coverage_name, price: Number(r.premium),
      franchise: Number(r.franchise || 0), months: r.duration_months, startDate: r.start_date,
      endDate: r.end_date, status: r.status, verifyToken: r.verify_token, pdfUrl: r.pdf_url,
      tariff: r.tariff_detail || null,
      guarantees: global.PRICING ? global.PRICING.guarantees(r.tariff_detail && r.tariff_detail.rows) : null,
      createdAt: r.created_at };
  }
  function nClaim(r) {
    var media = (r.media_urls || []).map(function (m) { return typeof m === "string" ? { path: m, kind: "image" } : m; });
    return { id: r.id, userId: r.user_id, contractId: r.contract_id, vehicleId: r.vehicle_id,
      type: r.type, description: r.description, location: r.location, status: claimStatusLabel(r.status),
      lat: r.latitude, lng: r.longitude, media: media, photos: media.length,
      updates: r.updates || [], createdAt: r.created_at };
  }
  function nPayment(r) { return { id: r.id, contractId: r.contract_id, method: r.method || r.provider, amount: Number(r.amount), status: r.status === "success" || r.status === "paid" ? "réussi" : r.status, createdAt: r.paid_at || r.created_at }; }
  function nRequest(r) {
    return { id: r.id, userId: r.user_id, clientId: r.client_id || null, type: r.type, message: r.message, contractId: r.contract_id || null,
      phone: r.phone || "", status: r.status || "nouvelle", reply: r.reply || "", handledAt: r.handled_at || null, createdAt: r.created_at };
  }
  function nAgency(a) {
    a = a && typeof a === "object" && !Array.isArray(a) ? a : {};
    return { name: a.name || "Amas Assurances", phone: a.phone || "", whatsapp: a.whatsapp || "", email: a.email || "", address: a.address || "" };
  }
  function nNotif(r) { return { id: r.id, userId: r.user_id, title: r.title, body: r.body, icon: r.icon, link: (r.data && r.data.link) || "", read: r.read, createdAt: r.created_at }; }
  function claimStatusLabel(s) {
    return ({ received: "Déclaration reçue", reviewing: "En cours d'expertise", expert_assigned: "Expert mandaté",
      approved: "Approuvé", rejected: "Rejeté", paid: "Indemnisé", closed: "Clôturé" })[s] || s;
  }

  // Vérification publique d'un contrat (mode démo)
  function demoVerify(num, token) {
    var c = demo.contractByNumber(num);
    if (!c || !c.verifyToken || c.verifyToken !== String(token || "").trim().toUpperCase()) return null;
    // Contrat souscrit ailleurs et seulement suivi par l'agence : aucune attestation n'est émise ici
    if (c.channel === "reprise") return null;
    var v = demo.vehicle(c.vehicleId) || {};
    var u = demo.userById(c.userId) || {};
    var cl = (demo.db.clients || []).filter(function (x) { return x.id === c.clientId; })[0] || {};
    var now = new Date();
    var state = c.status === "cancelled" ? "cancelled" : new Date(c.startDate) > now ? "upcoming" : new Date(c.endDate) < now ? "expired" : "valid";
    return { valid: state === "valid", state: state,
      contract_number: c.number, insurer: c.insurer, coverage_name: c.coverageName,
      insured_name: cl.name || u.name, vehicle: ((v.brand || "") + " " + (v.model || "")).trim(), plate: v.plate,
      start_date: c.startDate, end_date: c.endDate, status: c.status };
  }

  // =========================================================== DÉMO (repli)
  function demoLayer() {
    demo.init();
    function me() { return demo.currentUser(); }
    return {
      mode: "demo",
      db: demo.db,
      bootstrap: function () { demo.init(); this.db = demo.db; return R(); },
      bootstrapAdmin: function () { demo.init(); this.db = demo.db; return R(); },
      currentUser: function () { return me(); },
      vehicles: function () { return demo.vehicles(); },
      vehicle: function (id) { return demo.vehicle(id); },
      contracts: function () { return demo.contracts(); },
      contract: function (id) { return demo.contracts().filter(function (c) { return c.id === id; })[0] || null; },
      payments: function () { return demo.payments(); },
      claims: function () { return demo.claims(); },
      requests: function () { return demo.requests(); },
      requestTypes: function () { return demo.REQUEST_TYPES.slice(); },
      agency: function () { return demo.agency(); },
      notifications: function () { return demo.notifications(); },
      referredUsers: function () { var u = me(); return u ? demo.referredUsers(u.referralCode) : []; },
      markAllRead: function () { demo.markAllRead(); return R(); },

      /* ---- Connexion ---- */
      oauthAvailable: false,
      login: function (id, pw) { return R(demo.login(id, pw)); },
      register: function (d) { return R(demo.register(d)); },
      loginDemo: function () { return R(demo.loginDemo()); },
      signInWithProvider: function () { return R({ error: "La connexion Google / Apple est disponible sur le site en production." }); },
      verifySecondFactor: function (pending, code) {
        var u = demo.userById(pending && pending.userId);
        if (!u || !u.twoFactor || !u.twoFactor.enabled) return R({ error: "Session expirée : reconnectez-vous." });
        return global.TOTP.verify(u.twoFactor.secret, code).then(function (ok) {
          return ok ? { user: demo.completeLogin(u.id) } : { error: BAD_CODE };
        });
      },
      logout: function () { demo.logout(); return R(); },

      /* ---- Double authentification (TOTP) ---- */
      twoFactorEnabled: function () { var u = me(); return !!(u && u.twoFactor && u.twoFactor.enabled); },
      twoFactorStart: function () {
        var secret = global.TOTP.randomSecret();
        return R({ secret: secret, uri: global.TOTP.uri(secret, me().email) });
      },
      twoFactorConfirm: function (state, code) {
        return global.TOTP.verify(state.secret, code).then(function (ok) {
          if (!ok) return { error: BAD_CODE };
          demo.setTwoFactor({ enabled: true, secret: state.secret });
          return { ok: true };
        });
      },
      twoFactorDisable: function (code) {
        var u = me();
        if (!u || !u.twoFactor || !u.twoFactor.enabled) return R({ ok: true });
        return global.TOTP.verify(u.twoFactor.secret, code).then(function (ok) {
          if (!ok) return { error: BAD_CODE };
          demo.setTwoFactor({ enabled: false });
          return { ok: true };
        });
      },

      /* ---- Profil ---- */
      updateProfile: function (d) { return R(demo.updateProfile(d)); },
      updatePrefs: function (p) { return R(demo.updatePrefs(p)); },

      /* ---- Véhicules, contrats, sinistres ---- */
      ocrVehicleCard: function () { return R(null); },
      // En démo, seules les miniatures (d.docPhoto / d.docPhotoBack) sont gardées dans le navigateur
      addVehicle: function (d) { return R(demo.addVehicle(d)); },
      removeVehicle: function (id) {
        var r = demo.removeVehicle(id);
        return r && r.error ? Promise.reject(new Error(r.error)) : R();
      },
      createContract: function (offer, vId, method) {
        var c = demo.createContract(offer, vId, method);
        return c && c.error ? Promise.reject(new Error(c.error)) : R(c);
      },
      renewContract: function (id, method) {
        var c = demo.renewContract(id, method);
        return c && c.error ? Promise.reject(new Error(c.error)) : R(c);
      },
      // Un nouveau contrat peut-il être pris sur ce véhicule, et à partir de quand ?
      coverInfo: function (vId) { return demo.nextStart(demo.db.contracts, vId); },
      addClaim: function (d) { return R(demo.addClaim(d)); },
      addRequest: function (d) { var r = demo.addRequest(d); return r && r.error ? Promise.reject(new Error(r.error)) : R(r); },

      reset: function () { demo.reset(); this.db = demo.db; return R(); },
      adminStats: function () { return R(demo.adminStats()); },
      contractByNumber: function (n) { return demo.contractByNumber(n); },
      verifyContract: function (num, token) { return R(demoVerify(num, token)); }
    };
  }

  // ====================================================== SUPABASE (production)
  function supaLayer() {
    var sb = function () { return SBX.client; };
    var cache = { user: null, users: [], vehicles: [], contracts: [], payments: [], claims: [], notifications: [],
      referrals: [], companies: [], requests: [], agency: null, mfa: false };

    async function token() { var s = await sb().auth.getSession(); return s.data.session ? s.data.session.access_token : null; }
    async function callFn(name, body, useAuth) {
      var headers = { "Content-Type": "application/json", apikey: global.AC_CONFIG.SUPABASE_ANON_KEY };
      if (useAuth !== false) { var t = await token(); if (t) headers.Authorization = "Bearer " + t; }
      var res = await fetch(SBX.fnUrl + "/" + name, { method: "POST", headers: headers, body: JSON.stringify(body || {}) });
      var data = await res.json().catch(function () { return {}; });
      if (!res.ok && !data.error) data.error = "Erreur serveur (" + res.status + ")";
      return data;
    }

    async function loadCompanies() {
      if (cache.companies.length) return cache.companies;
      var r = await sb().from("insurance_companies")
        .select("id, name, slug, logo_url, brand_color, rating, claim_days, description, is_active")
        .eq("is_active", true);
      cache.companies = r.data || [];
      return cache.companies;
    }
    async function reload(what) {
      var uid = cache.user ? cache.user.id : null;
      if (!uid) return;
      await loadCompanies();
      var tasks = {
        vehicles: function () { return sb().from("vehicles").select("*").order("created_at", { ascending: false }); },
        contracts: function () { return sb().from("contracts").select("*").order("created_at", { ascending: false }); },
        payments: function () { return sb().from("payments").select("*").order("created_at", { ascending: false }); },
        claims: function () { return sb().from("claims").select("*").order("created_at", { ascending: false }); },
        notifications: function () { return sb().from("notifications").select("*").order("created_at", { ascending: false }); },
        referrals: function () { return sb().from("referrals").select("*").eq("referrer_id", uid).order("created_at", { ascending: false }); },
        requests: function () { return sb().from("client_requests").select("*").order("created_at", { ascending: false }); },
        agency: function () { return sb().rpc("agency_public"); }
      };
      var keys = what ? [what] : Object.keys(tasks);
      await Promise.all(keys.map(async function (k) {
        var r = await tasks[k]();
        if (k === "agency") { cache.agency = nAgency(r.data); return; }
        var rows = Array.isArray(r.data) ? r.data : [];
        if (k === "vehicles") cache.vehicles = rows.map(nVehicle);
        else if (k === "contracts") cache.contracts = rows.map(function (x) { return nContract(x, cache.companies); });
        else if (k === "payments") cache.payments = rows.map(nPayment);
        else if (k === "claims") cache.claims = rows.map(nClaim);
        else if (k === "notifications") cache.notifications = rows.map(nNotif);
        else if (k === "requests") cache.requests = rows.map(nRequest);
        else if (k === "referrals") cache.referrals = rows.map(function (x) { return { id: x.id, name: "Filleul", status: x.status, reward: Number(x.reward_amount || 0), createdAt: x.created_at }; });
      }));
    }
    async function loadProfile() {
      var au = await sb().auth.getUser();
      if (!au.data.user) { cache.user = null; return null; }
      var r = await sb().from("users").select("*").eq("id", au.data.user.id).single();
      cache.user = nUser(r.data, au.data.user.user_metadata) || { id: au.data.user.id, name: au.data.user.email, email: au.data.user.email, prefs: {} };
      var f = await sb().auth.mfa.listFactors();
      cache.mfa = !!(f.data && f.data.totp && f.data.totp.length);
      return cache.user;
    }
    // Après le mot de passe : un 2e facteur est-il exigé ?
    async function needsSecondFactor() {
      var a = await sb().auth.mfa.getAuthenticatorAssuranceLevel();
      return !!(a.data && a.data.nextLevel === "aal2" && a.data.currentLevel !== "aal2");
    }
    async function verifiedFactor() {
      var f = await sb().auth.mfa.listFactors();
      return f.data && f.data.totp && f.data.totp[0];
    }

    // pipeline d'achat : initiation paiement -> webhook -> contrat (+PDF+notifs)
    // Le serveur relit le tarif officiel Amas : seuls le véhicule et la durée sont envoyés
    async function purchase(params) {
      var init = await callFn("cinetpay-initiate", {
        vehicleId: params.vehicleId, months: params.months,
        provider: params.payMethod || "cinetpay", phone: cache.user && cache.user.phone
      });
      if (init.error) throw new Error(init.error);
      if (!init.simulated) {
        if (!/^https:\/\//i.test(String(init.payment_url || ""))) throw new Error("Lien de paiement invalide. Réessayez.");
        global.location.href = init.payment_url;
        return null;
      }
      var hook = await callFn("cinetpay-webhook", { transaction_id: init.transaction_id, simulated: true });
      if (hook.error) throw new Error(hook.error);
      await reload();
      return cache.contracts.filter(function (c) { return c.number === hook.contract_number; })[0] || cache.contracts[0];
    }

    var layer = {
      mode: "supabase",
      db: cache,
      oauthAvailable: true,
      async bootstrap() {
        var ok = await SBX.ready;
        if (!ok || !SBX.client) return offline();
        await loadProfile();
        if (cache.user && await needsSecondFactor()) cache.user = null;
        if (cache.user) await reload();
      },
      async bootstrapAdmin() {
        var ok = await SBX.ready;
        if (!ok || !SBX.client) return offline();
        await loadProfile();
        await loadCompanies();
        var res = await Promise.all([
          sb().from("contracts").select("*").order("created_at", { ascending: false }),
          sb().from("users").select("*"),
          sb().from("claims").select("*").order("created_at", { ascending: false }),
          sb().from("vehicles").select("*")
        ]);
        cache.contracts = (res[0].data || []).map(function (x) { return nContract(x, cache.companies); });
        cache.users = (res[1].data || []).map(function (u) { return nUser(u); });
        cache.claims = (res[2].data || []).map(nClaim);
        cache.vehicles = (res[3].data || []).map(nVehicle);
      },
      currentUser() { return cache.user; },
      vehicles() { return cache.vehicles; },
      vehicle(id) { return cache.vehicles.filter(function (v) { return v.id === id; })[0]; },
      contracts() { return cache.contracts; },
      contract(id) { return cache.contracts.filter(function (c) { return c.id === id; })[0] || null; },
      payments() { return cache.payments; },
      claims() { return cache.claims; },
      requests() { return cache.requests; },
      // Estimation côté écran : le serveur refait le contrôle au moment du paiement
      coverInfo(vId) { return global.Store.nextStart(cache.contracts, vId); },
      requestTypes() { return (global.Store && global.Store.REQUEST_TYPES ? global.Store.REQUEST_TYPES : []).slice(); },
      agency() { return cache.agency || nAgency(null); },
      notifications() { return cache.notifications; },
      referredUsers() { return cache.referrals; },
      async markAllRead() {
        if (!cache.user) return;
        await sb().from("notifications").update({ read: true }).eq("user_id", cache.user.id).eq("read", false);
        cache.notifications.forEach(function (n) { n.read = true; });
      },

      /* ---- Connexion ---- */
      async login(id, pw) {
        var isEmail = id.indexOf("@") > -1;
        var r = await sb().auth.signInWithPassword(isEmail ? { email: id, password: pw } : { phone: id.replace(/\s/g, ""), password: pw });
        if (r.error) return { error: r.error.message };
        if (await needsSecondFactor()) return { pending2fa: true };
        await this.bootstrap();
        return { user: cache.user };
      },
      async register(d) {
        var r = await sb().auth.signUp({ email: d.email, password: d.password,
          options: { data: { full_name: d.name, phone: d.phone, referral_code: d.referredBy || null } } });
        if (r.error) return { error: r.error.message };
        if (!r.data.session) return { error: "Vérifiez votre e-mail pour confirmer votre compte." };
        await this.bootstrap();
        return { user: cache.user };
      },
      async loginDemo() { return this.login("demo@amas-assurances.com", "demo"); },
      async signInWithProvider(provider) {
        var r = await sb().auth.signInWithOAuth({ provider: provider, options: { redirectTo: SBX.appUrl + "/app.html#dashboard" } });
        return r.error ? { error: r.error.message } : { redirecting: true };
      },
      async verifySecondFactor(pending, code) {
        var f = await verifiedFactor();
        if (!f) return { error: "Aucune application d'authentification n'est liée à ce compte." };
        var v = await sb().auth.mfa.challengeAndVerify({ factorId: f.id, code: String(code || "").replace(/\D/g, "") });
        if (v.error) return { error: BAD_CODE };
        await this.bootstrap();
        return { user: cache.user };
      },
      async logout() { await sb().auth.signOut(); cache.user = null; },

      /* ---- Double authentification (Supabase MFA) ---- */
      twoFactorEnabled() { return cache.mfa; },
      async twoFactorStart() {
        var r = await sb().auth.mfa.enroll({ factorType: "totp", friendlyName: "Amas Assurances " + Date.now() });
        if (r.error) throw new Error(r.error.message);
        return { factorId: r.data.id, secret: r.data.totp.secret, uri: r.data.totp.uri };
      },
      async twoFactorConfirm(state, code) {
        var v = await sb().auth.mfa.challengeAndVerify({ factorId: state.factorId, code: String(code || "").replace(/\D/g, "") });
        if (v.error) return { error: BAD_CODE };
        cache.mfa = true;
        return { ok: true };
      },
      async twoFactorDisable(code) {
        var f = await verifiedFactor();
        if (!f) { cache.mfa = false; return { ok: true }; }
        var v = await sb().auth.mfa.challengeAndVerify({ factorId: f.id, code: String(code || "").replace(/\D/g, "") });
        if (v.error) return { error: BAD_CODE };
        var u = await sb().auth.mfa.unenroll({ factorId: f.id });
        if (u.error) return { error: u.error.message };
        cache.mfa = false;
        return { ok: true };
      },

      /* ---- Profil ---- */
      async updateProfile(d) {
        var r = await sb().from("users").update({ full_name: d.name, phone: d.phone }).eq("id", cache.user.id).select().single();
        if (r.error) return { error: r.error.message };
        cache.user = Object.assign(nUser(r.data), { prefs: cache.user.prefs });
        var email = String(d.email || "").trim().toLowerCase();
        if (email && email !== String(cache.user.email || "").toLowerCase()) {
          var a = await sb().auth.updateUser({ email: email });
          if (a.error) return { error: a.error.message, user: cache.user };
          return { user: cache.user, emailPending: email };
        }
        return { user: cache.user };
      },
      async updatePrefs(p) {
        var prefs = Object.assign({}, cache.user.prefs || {}, p || {});
        // Enregistrées là où le serveur les lit : un refus est respecté dès l'envoi suivant
        var r = await sb().from("users").update({
          notify_whatsapp: prefs.whatsapp !== false, notify_email: prefs.email !== false,
          notify_news: prefs.news !== false, notify_renewal: prefs.autoRenew !== false
        }).eq("id", cache.user.id).select("id").single();
        if (r.error) throw new Error("Vos préférences n'ont pas pu être enregistrées. Réessayez.");
        cache.user.prefs = prefs;
        return prefs;
      },

      /* ---- Véhicules, contrats, sinistres ---- */
      // faces : [{ side: "recto"|"verso", blob }] — les deux faces sont lues ensemble par le serveur
      async ocrVehicleCard(faces) {
        if (!Array.isArray(faces)) faces = [{ side: "recto", blob: faces }];
        var images = [];
        for (var i = 0; i < faces.length && i < 2; i++) {
          images.push({ side: faces[i].side, imageBase64: await toB64(faces[i].blob), mimeType: faces[i].blob.type || "image/jpeg" });
        }
        var r = await callFn("ocr-document", { images: images, docType: "carte_grise" });
        if (r.error) throw new Error(r.error);
        return Object.assign({ simulated: !!r.simulated }, r.fields || {});
      },
      // files : { recto: Blob, verso: Blob } — photos de la carte grise, rangées dans le stockage privé « documents/<id utilisateur>/… »
      async addVehicle(d, files) {
        var uid = cache.user.id, stamp = Date.now();
        var row = { user_id: uid, tariff_category: d.category || "vp", brand: d.brand, model: d.model, year: d.year, plate: d.plate,
          vin: d.vin, fiscal_power: d.power || null, payload_kg: d.payloadKg || null, engine_cc: d.engineCc || null,
          fuel: String(d.fuel || "essence").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "") };
        var sides = ["recto", "verso"];
        for (var i = 0; i < sides.length; i++) {
          var blob = files && files[sides[i]];
          if (!blob) continue;
          var path = uid + "/carte-grise-" + stamp + "-" + sides[i] + ".jpg";
          var up = await sb().storage.from("documents").upload(path, blob, { contentType: blob.type || "image/jpeg", upsert: false });
          if (up.error) throw new Error("Envoi de la photo du " + sides[i] + " impossible : " + up.error.message);
          row[sides[i] === "recto" ? "registration_doc_url" : "registration_doc_back_url"] = path;
        }
        var r = await sb().from("vehicles").insert(row).select().single();
        if (r.error) throw new Error(r.error.message);
        var v = nVehicle(r.data); cache.vehicles.unshift(v); return v;
      },
      async removeVehicle(id) {
        var r = await sb().from("vehicles").delete().eq("id", id);
        if (r.error) throw new Error(r.error.message);
        cache.vehicles = cache.vehicles.filter(function (v) { return v.id !== id; });
      },
      async createContract(offer, vehicleId, method) {
        return purchase({ vehicleId: vehicleId, months: offer.months, payMethod: method });
      },
      async renewContract(id, method) {
        var c = cache.contracts.filter(function (x) { return x.id === id; })[0];
        if (!c) return null;
        return purchase({ vehicleId: c.vehicleId, months: c.months, payMethod: method || "cinetpay" });
      },
      // Les photos sont envoyées dans le stockage privé « claims/<id utilisateur>/… »
      async addClaim(d) {
        var uid = cache.user.id, stamp = Date.now(), media = [];
        for (var i = 0; i < (d.uploads || []).length; i++) {
          var f = d.uploads[i];
          var path = uid + "/" + stamp + "-" + i + "." + (f.ext || "jpg");
          var up = await sb().storage.from("claims").upload(path, f.blob, { contentType: f.blob.type || "image/jpeg", upsert: false });
          if (up.error) throw new Error("Envoi de la photo " + (i + 1) + " impossible : " + up.error.message);
          media.push({ path: path, kind: f.kind || "image", name: f.name || "" });
        }
        var row = { user_id: uid, contract_id: d.contractId, vehicle_id: d.vehicleId || null,
          type: d.type, description: d.description, location: d.location,
          latitude: d.lat || null, longitude: d.lng || null, media_urls: media };
        var r = await sb().from("claims").insert(row).select().single();
        if (r.error) throw new Error(r.error.message);
        var cl = nClaim(r.data); cache.claims.unshift(cl); return cl;
      },

      // Demande à l'équipe : le serveur fixe l'auteur, l'état et rattache la fiche client
      async addRequest(d) {
        var row = { user_id: cache.user.id, type: String(d.type || ""), message: String(d.message || "").trim(),
          contract_id: d.contractId || null, phone: String(d.phone || cache.user.phone || "").trim() || null };
        var r = await sb().from("client_requests").insert(row).select().single();
        if (r.error) throw new Error(/row-level|violates|check constraint/i.test(r.error.message) ? "Demande refusée : vérifiez l'objet et le message, puis réessayez." : r.error.message);
        var rq = nRequest(r.data); cache.requests.unshift(rq); return rq;
      },

      reset() { return R(); },
      contractByNumber(n) { return cache.contracts.filter(function (c) { return c.number === n; })[0]; },
      async adminStats() {
        var r = await sb().rpc("admin_dashboard_stats");
        var s = r.data || {};
        return { clients: s.clients || 0, contracts: s.contracts || 0, active: s.active || 0,
          expiring: s.expiring || 0, claims: s.claims || 0, revenueAll: Number(s.revenue_all || 0),
          revenueMonth: Number(s.revenue_month || 0), revenueDay: Number(s.revenue_day || 0), conversion: Number(s.conversion || 0) };
      },
      async verifyContract(num, tok) {
        var r = await sb().rpc("verify_contract", { p_number: num, p_token: tok });
        if (r.error && /tentatives/i.test(r.error.message || "")) {
          var e = new Error(r.error.message); e.throttled = true; throw e;
        }
        if (r.error || !r.data || !r.data.length) return null;
        return r.data[0];
      }
    };

    // Serveur injoignable : on l'annonce. Le site en production ne bascule JAMAIS sur des données de
    // démonstration (un visiteur pourrait y « payer » et obtenir une attestation sans valeur).
    function offline() {
      var e = new Error("Service momentanément indisponible. Vérifiez votre connexion à Internet, puis réessayez.");
      e.offline = true; layer.offline = true;
      return Promise.reject(e);
    }
    return layer;
  }

  global.DB = SBX.enabled ? supaLayer() : demoLayer();
})(window);
