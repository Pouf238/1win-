/* ==========================================================================
   Amas Assurances — Gestion : moteur de production (GDB.engines.sb)

   Relie l'application de gestion à la base Supabase. Même contrat que le
   moteur de démonstration (js/gdb.js) : les écrans lisent GDB.data, les
   actions renvoient une Promise. Ici :
     · la connexion est celle de Supabase Auth : mot de passe, puis code de
       l'application d'authentification si le compte en a une ;
     · les données sont lues dans la portée que la base accorde au compte
       (un agent limité à ses clients ne reçoit que ceux-là) ;
     · chaque action est une écriture contrôlée par la base : table protégée
       par ses règles, opération dédiée, ou fonction serveur (guichet-vente :
       le prix est relu dans la grille officielle, jamais repris du navigateur) ;
     · le journal d'activité est tenu par la base, pas par le navigateur ;
     · aucun e-mail ne part du navigateur : il est mis en file et la fonction
       send-email l'envoie.
   Rien n'est gardé dans le navigateur, hormis la session de connexion.
   ========================================================================== */
(function (global) {
  "use strict";
  var CI = global.CI, GConf = global.GConf, GSel = global.GSel, GDB = global.GDB;
  if (!GDB || !GDB.engines) return;

  var PAGE = 1000, HARD_MAX = 200000, AUDIT_MAX = 3000, MAIL_MAX = 4000;
  var SYNC_EVERY = 180000, SYNC_AFTER_WRITE = 8000;
  var NET = "Connexion au serveur impossible. Vérifiez votre accès à Internet, puis réessayez.";
  var LOAD = "Chargement des données impossible pour le moment. Réessayez.";
  var SAVE = "Enregistrement impossible pour le moment. Réessayez.";
  var GONE = "Session expirée : reconnectez-vous.";
  var BUSY = "Trop de tentatives. Réessayez dans quelques minutes.";
  var STEP = "Par sécurité, reconnectez-vous avec votre code de sécurité.";
  var REMOVED = "Votre accès à l'espace de gestion a été retiré. Contactez votre gérant.";
  var LINK_GONE = "Ce lien n'est plus valable. Demandez-en un nouveau avec « Mot de passe oublié ? ».";
  // Messages bruts de la base ou du serveur : jamais montrés tels quels
  var RAW = /^(duplicate key|new row|insert or update|update or delete|permission denied|null value|value too long|invalid input|relation |function |column |canceling|could not|more than one|no rows|jwt|jws|schema cache|operator |syntax error|record |cannot |unrecognized|there is no|missing |failed to|unexpected)/i;

  var VEHICLE_COLS = "id, user_id, client_id, tariff_category, brand, model, year, plate, vin, fuel, fiscal_power, payload_kg, engine_cc, created_at";
  var PAYMENT_COLS = "id, user_id, client_id, contract_id, provider, method, amount, status, paid_at, created_at, received_by, reference, channel";
  var OUTBOX_COLS = "id, client_id, kind, contract_id, claim_id, request_id, step, subject, body, auto, batch, queued_by, to_email, attempts, last_error, created_at";
  var PROFILE_COLS = "id, full_name, email, phone, role, is_active";

  // gen : avance à chaque fin de session ; une réponse arrivée après est ignorée (rien d'une
  //       session ne peut atterrir dans la suivante).
  // epoch / writing : un rechargement qui croise une écriture est écarté, jamais appliqué.
  var gen = 0, epoch = 0, writing = 0, loading = null, lastLog = Promise.resolve(), watching = false, localSeq = 0, rawAudit = [];

  function sb() { return global.SB.client; }
  function fail(m, f) { return GDB.fail(m, f); }
  function nowIso() { return new Date().toISOString(); }
  function obj(x) { return x && typeof x === "object" && !Array.isArray(x) ? x : {}; }
  function arr(x) { return Array.isArray(x) ? x : []; }
  function dayIso(key) { var d = CI.fromDayKey(String(key || "").slice(0, 10)); return d && !isNaN(d) ? d.toISOString() : null; }
  function dayEndIso(key) { var d = CI.fromDayKey(String(key || "").slice(0, 10)); return d && !isNaN(d) ? CI.endOfDay(d).toISOString() : null; }
  function dayKey(d) { return CI.dayKey(d instanceof Date ? d : new Date(d)); }

  /* ----------------------------------------------------------------- Erreurs */
  function isNet(e) {
    var m = String((e && e.message) || e || "");
    return (e && (e.name === "AuthRetryableFetchError" || e.status === 0)) || /failed to fetch|networkerror|load failed|fetch failed|network request failed|err_network|timed? ?out|econn|enotfound/i.test(m);
  }
  function isGone(e) {
    var m = String((e && e.message) || ""), c = String((e && e.code) || "");
    return c === "PGRST301" || c === "PGRST302" || c === "session_not_found" || c === "refresh_token_not_found" || c === "bad_jwt"
      || /jwt expired|invalid jwt|session missing|session_not_found|invalid refresh token|refresh token not found/i.test(m);
  }
  function isBusy(e) { return !!e && (e.status === 429 || /rate limit|too many requests|over_.*rate_limit/i.test(String(e.message || "") + " " + String(e.code || ""))); }
  // Erreur de la base ou du serveur -> message à afficher (les nôtres sont en français)
  function oops(e, fallback) {
    if (e && e.user) return e;
    if (isNet(e)) return fail(NET, "network");
    if (isGone(e)) { expire("Votre session a expiré : reconnectez-vous."); return fail(GONE, "session"); }
    if (isBusy(e)) return fail(BUSY, "locked");
    var code = String((e && e.code) || ""), msg = String((e && e.message) || "").trim();
    if (msg && !RAW.test(msg) && /^(P0001|42501|23503|23505|23514|22023)$/.test(code)) {
      if (code === "42501") checkAccess();
      return fail(/[.!?…]$/.test(msg) ? msg : msg + ".", code === "42501" ? "forbidden" : null);
    }
    if (code === "42501") { checkAccess(); return fail("Action non autorisée pour votre compte.", "forbidden"); }
    if (code === "23505") return fail("Cet enregistrement existe déjà.");
    if (code === "23503") return fail(/^insert or update/i.test(msg) ? "Un élément lié n'existe plus. Actualisez la page, puis recommencez."
      : "Cet élément est lié à d'autres données : il doit être conservé.");
    if (/^(23502|23514|22001|22003|22007|22008|22P02)$/.test(code)) return fail("Certaines informations sont incorrectes. Vérifiez la saisie.");
    if (global.console) global.console.error("[gestion]", e);
    return fail(fallback || SAVE);
  }
  // Requête à la base : renvoie les données, ou lève une erreur lisible
  function run(q, fallback) {
    var g = gen;
    return Promise.resolve(q).then(function (r) {
      if (g !== gen) throw fail(GONE, "session");
      if (r && r.error) throw oops(r.error, fallback);
      return r ? r.data : null;
    }, function (e) { if (g !== gen) throw fail(GONE, "session"); throw oops(e, fallback); });
  }
  function rpc(name, args, fallback) { return run(sb().rpc(name, args || {}), fallback); }
  function fetchAll(table, cols, order, narrow) {
    var out = [];
    function page(from) {
      var q = sb().from(table).select(cols);
      if (narrow) q = narrow(q);
      return run(q.order(order || "created_at", { ascending: true }).order("id", { ascending: true }).range(from, from + PAGE - 1), LOAD)
        .then(function (rows) {
          rows = arr(rows); out = out.concat(rows);
          return rows.length === PAGE && out.length < HARD_MAX ? page(from + PAGE) : out;
        });
    }
    return page(0);
  }
  // Les « max » lignes les plus récentes (journal, e-mails), rendues dans l'ordre du temps
  function recent(table, cols, order, max) {
    var out = [];
    function page(from) {
      return run(sb().from(table).select(cols).order(order, { ascending: false }).order("id", { ascending: false }).range(from, Math.min(from + PAGE, max) - 1), LOAD)
        .then(function (rows) {
          rows = arr(rows); out = out.concat(rows);
          return rows.length === PAGE && out.length < max ? page(from + PAGE) : out.reverse();
        });
    }
    return page(0);
  }
  function accessToken() {
    return sb().auth.getSession().then(function (s) { return s && s.data && s.data.session ? s.data.session.access_token : null; }, function () { return null; });
  }
  // Fonction serveur, appelée au nom du compte connecté
  function callFn(name, body) {
    var g = gen;
    return accessToken().then(function (t) {
      if (g !== gen) throw fail(GONE, "session");
      if (!t) { expire("Votre session a expiré : reconnectez-vous."); throw fail(GONE, "session"); }
      return global.fetch(global.SB.fnUrl + "/" + name, { method: "POST",
        headers: { "Content-Type": "application/json", apikey: (global.AC_CONFIG || {}).SUPABASE_ANON_KEY || "", Authorization: "Bearer " + t },
        body: JSON.stringify(body || {}) })
        .then(function (res) {
          return res.json().then(function (d) { return d; }, function () { return {}; }).then(function (d) {
            if (g !== gen) throw fail(GONE, "session");
            return { status: res.status, ok: res.ok, data: obj(d) };
          });
        }, function () { throw fail(g !== gen ? GONE : NET, g !== gen ? "session" : "network"); });
    });
  }

  /* ------------------------------------------------- Base -> application */
  var CLAIM_LABELS = { received: "Déclaration reçue", reviewing: "En cours d'expertise", expert_assigned: "Expert mandaté", approved: "Approuvé", rejected: "Rejeté", paid: "Indemnisé", closed: "Clôturé" };
  var PAY_STATUS = { success: "réussi", paid: "réussi", refunded: "remboursé", pending: "en attente", failed: "échoué" };
  var MAIL_STATUS = { envoye: "envoyé", echec: "échec", simule: "simulé" };

  function mStaff(r) {
    return { id: r.id, name: r.full_name || r.email || "", email: r.email || "", phone: r.phone || "", role: r.role, active: r.is_active !== false,
      twoFactor: { enabled: !!r.two_factor }, lastSignInAt: r.last_sign_in_at || null, prefs: {} };
  }
  function mClient(r) {
    var c = { id: r.id, type: r.kind === "entreprise" ? "entreprise" : "particulier", civility: r.civility || "", lastName: r.last_name || "", firstName: r.first_name || "",
      company: r.company_name || "", name: r.full_name || "", phone: r.phone || "", phone2: r.phone2 || "", whatsapp: r.whatsapp || "", email: r.email || "",
      commune: r.commune || "", address: r.address || "", idType: r.id_type || "", idNumber: r.id_number || "", profession: r.profession || "", rccm: r.rccm || "",
      ncc: r.ncc || "", source: r.source || "", notes: r.notes || "", noReminder: !!r.no_reminder, noEmail: !!r.no_email, agentId: r.agent_id || null,
      origin: r.origin || "agence", userId: r.user_id || null, createdBy: r.created_by || null, createdAt: r.created_at, updatedAt: r.updated_at || r.created_at };
    c.name = CI.clientName(c);
    return c;
  }
  function fuelLabel(f) {
    f = String(f || "").toLowerCase();
    return f === "diesel" ? "Diesel" : f === "hybride" ? "Hybride" : f.indexOf("lectri") > -1 ? "Électrique" : "Essence";
  }
  function fuelCode(f) {
    f = String(f || "").toLowerCase();
    return f === "diesel" ? "diesel" : f === "hybride" ? "hybride" : f.indexOf("lectri") > -1 ? "electrique" : "essence";
  }
  function mVehicle(r) {
    return { id: r.id, clientId: r.client_id || null, userId: r.user_id || null, category: r.tariff_category || "vp", brand: r.brand || "", model: r.model || "",
      year: r.year == null ? null : +r.year, plate: r.plate || "", vin: r.vin || "", fuel: fuelLabel(r.fuel), power: r.fiscal_power == null ? null : +r.fiscal_power,
      payloadKg: r.payload_kg == null ? null : +r.payload_kg, engineCc: r.engine_cc == null ? null : +r.engine_cc, createdAt: r.created_at };
  }
  function mContract(r) {
    var rows = r.tariff_detail && r.tariff_detail.rows, P = global.PRICING;
    return { id: r.id, number: r.contract_number, clientId: r.client_id || null, userId: r.user_id || null, vehicleId: r.vehicle_id,
      startDate: dayIso(r.start_date) || r.start_date, endDate: dayEndIso(r.end_date) || r.end_date, status: r.status, verifyToken: r.verify_token || "",
      pdfUrl: r.pdf_url || "", createdAt: r.created_at, channel: r.channel || "en_ligne", soldBy: r.sold_by || null, renewedFrom: r.renewed_from || null,
      lost: r.lost_at ? { at: r.lost_at, reason: r.lost_reason || "", by: r.lost_by || null } : null, remittanceId: r.remittance_id || null,
      policyNumber: r.policy_number || "", attestationNumber: r.attestation_number || "",
      cancelledAt: r.cancelled_at || null, cancelReason: r.cancel_reason || "", cancelledBy: r.cancelled_by || null,
      insurerId: "amas", insurer: "Amas Assurances", coverageId: r.coverage || "tiers", coverageName: r.coverage_name || "Responsabilité civile",
      price: Math.round(+r.premium || 0), months: +r.duration_months || 0, franchise: Math.round(+r.franchise || 0),
      guarantees: P && P.guarantees ? P.guarantees(rows) : ["Responsabilité civile", "Défense et recours"], tariff: r.tariff_detail || null };
  }
  function mPayment(r) {
    return { id: r.id, clientId: r.client_id || null, userId: r.user_id || null, contractId: r.contract_id || null, method: r.provider || r.method || "autre",
      amount: Math.round(+r.amount || 0), status: PAY_STATUS[r.status] || String(r.status || ""), createdAt: r.paid_at || r.created_at,
      receivedBy: r.received_by || null, reference: r.reference || "", channel: r.channel || (r.received_by ? "guichet" : "en_ligne"), refundedAt: null };
  }
  function thirdText(t) {
    if (t == null) return "";
    if (typeof t === "string") return t;
    if (typeof t !== "object") return String(t);
    if (typeof t.description === "string") return t.description;
    return Object.keys(t).map(function (k) { return t[k] == null || typeof t[k] === "object" ? "" : String(t[k]); }).filter(Boolean).join(" · ");
  }
  function mClaim(r) {
    var media = arr(r.media_urls).map(function (m) { return typeof m === "string" ? { path: m, kind: "image" } : m; });
    var ups = arr(r.updates).filter(function (u) { return u && typeof u === "object"; });
    return { id: r.id, clientId: r.client_id || null, userId: r.user_id || null, contractId: r.contract_id, vehicleId: r.vehicle_id || null,
      type: r.type || "Sinistre", description: r.description || "", location: r.location || "", status: CLAIM_LABELS[r.status] || String(r.status || ""),
      incidentDate: dayIso(r.incident_date) || r.created_at, createdAt: r.created_at, declaredBy: r.declared_by || null, companyRef: r.company_ref || "",
      thirdParty: thirdText(r.third_party), photos: media.length, media: media,
      updates: ups.length ? ups : [{ date: r.created_at, label: CLAIM_LABELS.received }] };
  }
  function mInteraction(r) {
    var f = null;
    if (r.follow_up_at) { var d = CI.fromDayKey(String(r.follow_up_at).slice(0, 10)); if (d && !isNaN(d)) { d.setHours(9); f = d.toISOString(); } }
    return { id: r.id, clientId: r.client_id, contractId: r.contract_id || null, kind: r.kind, channel: r.channel || null, outcome: r.outcome || null,
      note: r.note || "", followUpAt: f, doneAt: r.done_at || null, createdBy: r.created_by || null, createdAt: r.created_at };
  }
  function mRemittance(r) {
    return { id: r.id, reference: r.reference || "", from: dayIso(r.period_start), to: dayEndIso(r.period_end), count: +r.contracts_count || 0,
      premiums: Math.round(+r.premiums || 0), commission: Math.round(+r.commission || 0), amount: Math.round(+r.amount || 0), rate: +r.commission_rate || 0,
      method: r.method, paidAt: dayIso(r.paid_at) || r.created_at, note: r.note || "", createdBy: r.created_by || null, createdAt: r.created_at };
  }
  function mRequest(r) {
    return { id: r.id, userId: r.user_id || null, clientId: r.client_id || null, type: r.type, message: r.message || "", contractId: r.contract_id || null,
      phone: r.phone || "", status: r.status || "nouvelle", reply: r.reply || "", handledBy: r.handled_by || null, handledAt: r.handled_at || null,
      updates: arr(r.updates), createdAt: r.created_at };
  }
  function mEmail(r) {
    return { id: r.id, clientId: r.client_id || null, to: r.to_email || "", kind: r.kind, subject: r.subject || "", body: r.body || "",
      status: MAIL_STATUS[r.status] || String(r.status || ""), error: r.error || "", auto: !!r.auto, sentBy: r.sent_by || null,
      contractId: r.contract_id || null, claimId: r.claim_id || null, requestId: r.request_id || null, batch: r.batch || null,
      step: r.step == null ? null : +r.step, createdAt: r.created_at };
  }
  // Message encore dans la file d'envoi : visible dans le journal, « en attente »
  function mQueued(r, clients) {
    var cl = clients[r.client_id], kinds = (global.GMsg && global.GMsg.KINDS) || {};
    return { id: r.id, clientId: r.client_id || null, to: r.to_email || (cl ? cl.email : ""), kind: r.kind,
      subject: r.subject || ((kinds[r.kind] || {}).label || "E-mail") + " (en préparation)",
      body: r.body || "Ce message automatique sera rédigé au moment de l'envoi.", status: "en attente", error: r.last_error || "", auto: !!r.auto,
      sentBy: r.queued_by || null, contractId: r.contract_id || null, claimId: r.claim_id || null, requestId: r.request_id || null,
      batch: r.batch || null, step: r.step == null ? null : +r.step, createdAt: r.created_at, queued: true };
  }
  function mSettings(r) {
    r = r || {};
    return GConf.mergeSettings({ agency: obj(r.agency), company: { name: r.company_name || "", showOnDocs: !!r.company_on_docs && !!r.company_name },
      commissionRate: r.commission_rate == null ? null : +r.commission_rate, remitDays: r.remit_days, reminderDays: r.reminder_days, lockMinutes: r.lock_minutes,
      agentScope: r.agent_scope, templates: obj(r.templates), email: obj(r.email), emailTemplates: obj(r.email_templates) });
  }

  /* ------------------------------------------------- Application -> base */
  function clientRow(c) {
    return { kind: c.type === "entreprise" ? "entreprise" : "particulier", civility: c.civility || null, last_name: c.lastName || null, first_name: c.firstName || null,
      company_name: c.company || null, phone: c.phone || null, phone2: c.phone2 || null, whatsapp: c.whatsapp || null, email: c.email || null,
      commune: c.commune || null, address: c.address || null, id_type: c.idType || null, id_number: c.idNumber || null, profession: c.profession || null,
      rccm: c.rccm || null, ncc: c.ncc || null, source: c.source || null, notes: c.notes || null, no_reminder: !!c.noReminder, no_email: !!c.noEmail,
      agent_id: c.agentId || null };
  }
  function vehicleRow(v) {
    return { tariff_category: v.category, brand: v.brand, model: v.model || "", year: v.year == null ? null : v.year, plate: v.plate || "", vin: v.vin || null,
      fuel: fuelCode(v.fuel), fiscal_power: v.power == null ? null : v.power, payload_kg: v.payloadKg == null ? null : v.payloadKg,
      engine_cc: v.engineCc == null ? null : v.engineCc };
  }
  function settingsRow(s) {
    var tpl = {};
    Object.keys(s.templates || {}).forEach(function (k) { if (GConf.TEMPLATES[k] && s.templates[k] && s.templates[k] !== GConf.TEMPLATES[k]) tpl[k] = s.templates[k]; });
    return { agency: s.agency, company_name: (s.company && s.company.name) || "", company_on_docs: !!(s.company && s.company.showOnDocs),
      commission_rate: s.commissionRate, remit_days: s.remitDays, reminder_days: s.reminderDays, lock_minutes: s.lockMinutes,
      agent_scope: s.agentScope === "own" ? "own" : "all", templates: tpl, email: s.email || {}, email_templates: s.emailTemplates || {} };
  }

  /* ----------------------------------------------------- Journal d'activité
     La base écrit le journal (déclencheurs). Ses codes et ses noms de colonnes
     sont traduits ici dans le vocabulaire des écrans. */
  var CLIENT_FIELDS = { kind: "type de client", civility: "civilité", last_name: "nom", first_name: "prénoms", company_name: "raison sociale", full_name: "nom affiché",
    phone: "téléphone", phone2: "second téléphone", whatsapp: "WhatsApp", email: "e-mail", commune: "commune", address: "adresse", id_type: "pièce d'identité",
    id_number: "numéro de pièce", profession: "profession", rccm: "RCCM", ncc: "NCC", agent_id: "gestionnaire", source: "origine du contact", notes: "notes",
    no_reminder: "relances", no_email: "e-mails", user_id: "compte en ligne", origin: "origine", created_by: "auteur" };
  var VEHICLE_FIELDS = { plate: "immatriculation", vin: "châssis", brand: "marque", model: "modèle", year: "année", fuel: "énergie", fiscal_power: "puissance fiscale",
    payload_kg: "charge utile", engine_cc: "cylindrée", tariff_category: "catégorie", client_id: "client", user_id: "compte en ligne", value: "valeur", usage: "usage" };
  var CONTRACT_FIELDS = { status: "état", premium: "prime", start_date: "date d'effet", end_date: "échéance", client_id: "client", vehicle_id: "véhicule",
    remittance_id: "reversement", duration_months: "durée", sold_by: "vendeur", channel: "canal", tariff_detail: "tarif" };
  var SETTINGS_FIELDS = { agency: "agence", company_name: "compagnie partenaire", company_on_docs: "affichage de la compagnie", commission_rate: "commission",
    remit_days: "délai de reversement", reminder_days: "relances", templates: "modèles de messages", agent_scope: "portée des agents", lock_minutes: "verrouillage",
    email: "e-mails", email_templates: "modèles d'e-mail" };
  function labels(fields, map) {
    var seen = {}, out = [];
    arr(fields).forEach(function (f) { var l = map[f] || String(f).replace(/_/g, " "); if (!seen[l]) { seen[l] = 1; out.push(l); } });
    return out;
  }
  var AUDIT_MAP = {
    client_cree: function (d) { return ["client.create", { nom: d.nom }]; },
    client_modifie: function (d) { return ["client.update", { nom: d.nom, champs: labels(d.champs, CLIENT_FIELDS) }]; },
    client_supprime: function (d) { return ["client.delete", { nom: d.nom }]; },
    clients_fusionnes: function (d) { return ["client.merge", d]; },
    vehicule_cree: function (d) { return ["vehicle.create", { immat: d.immat || d.vehicule, client: d.client }]; },
    vehicule_modifie: function (d) { return ["vehicle.update", { immat: d.immat, champs: labels(d.champs, VEHICLE_FIELDS) }]; },
    vehicule_supprime: function (d) { return ["vehicle.delete", { immat: d.immat || d.vehicule }]; },
    contrat_emis: function (d) { return ["vente", d]; },
    contrat_repris: function (d) { return ["reprise", Object.assign({}, d, { echeance: d.echeance ? CI.fdate(dayIso(d.echeance) || d.echeance) : "" })]; },
    contrat_annule: function (d) { return ["contract.cancel", d]; },
    contrat_perdu: function (d) { return ["contract.lost", d]; },
    contrat_perte_annulee: function (d) { return ["contract.unlost", d]; },
    contrat_references: function (d) {
      return ["contract.refs", { contrat: d.contrat, motif: [d.police ? "police " + d.police : "", d.attestation ? "attestation " + d.attestation : ""].filter(Boolean).join(", ") }];
    },
    contrat_modifie: function (d) { return ["contract.update", { contrat: d.contrat, champs: labels(d.champs, CONTRACT_FIELDS) }]; },
    contrat_supprime: function (d) { return ["contract.delete", d]; },
    paiement_encaisse: function (d) { return ["payment.create", d]; },
    paiement_modifie: function (d) { return ["payment.update", Object.assign({}, d, { statut_apres: PAY_STATUS[d.statut_apres] || d.statut_apres })]; },
    paiement_supprime: function (d) { return ["payment.delete", d]; },
    reversement_cree: function (d) { return ["remittance.create", d]; },
    reversement_modifie: function (d) { return ["remittance.update", d]; },
    reversement_supprime: function (d) { return ["remittance.delete", d]; },
    parametres_modifies: function (d) { return ["settings.update", { champs: labels(d.champs, SETTINGS_FIELDS) }]; },
    sinistre_declare: function (d) { return ["claim.create", d]; },
    sinistre_statut: function (d) { return ["claim.status", { statut: (d.type ? d.type + " : " : "") + (CLAIM_LABELS[d.apres] || d.apres || ""), type: d.type }]; },
    role_modifie: function (d) { return ["staff.update", { nom: d.compte, role: GConf.ROLES[d.apres] || (d.apres === "client" ? "accès retiré" : d.apres) }]; },
    compte_desactive: function (d) { return ["staff.update", { nom: d.compte, actif: false }]; },
    compte_reactive: function (d) { return ["staff.update", { nom: d.compte, role: "compte réactivé" }]; },
    connexion_refusee: function (d) { return ["connexion.refusee", d]; },
    mot_de_passe_modifie: function (d) { return ["staff.password", { nom: d.compte }]; },
    code_active: function (d) { return ["staff.2fa.on", { nom: d.compte }]; },
    code_desactive: function (d) { return ["staff.2fa.off", { nom: d.compte }]; }
  };
  function mAudit(r) {
    var d = obj(r.detail), f = AUDIT_MAP[r.action], m = f ? f(d) : [r.action, d];
    // Sans auteur : paiement en ligne ou tâche planifiée
    return { id: "j" + r.id, at: r.at, actor: r.actor || null, actorName: r.actor_name || (r.actor ? "" : d.canal === "en_ligne" ? "Espace client" : "Automatique"), action: m[0],
      entity: r.entity || "", entityId: r.entity_id || "", detail: m[1] };
  }
  // Relances et notes : la base ne les journalise pas, la liste des contacts en tient lieu
  function rebuildAudit() {
    var d = GDB.data;
    if (!GDB.me || GDB.me.role !== "admin") { d.audit = []; return; }
    var names = {}, clients = {}, since = rawAudit.length >= AUDIT_MAX ? new Date(rawAudit[0].at).getTime() : 0;
    d.users.forEach(function (u) { names[u.id] = u.name; });
    d.clients.forEach(function (c) { clients[c.id] = c.name; });
    var list = rawAudit.slice();
    d.interactions.forEach(function (i) {
      if (new Date(i.createdAt).getTime() < since) return;
      list.push({ id: "i" + i.id, at: i.createdAt, actor: i.createdBy, actorName: names[i.createdBy] || "", action: i.kind === "relance" ? "relance" : "note",
        entity: "client", entityId: i.clientId, detail: { client: clients[i.clientId] || "", canal: i.channel || "", resultat: i.outcome || "" } });
    });
    list.sort(function (a, b) { return new Date(a.at) - new Date(b.at); });
    d.audit = list;
  }
  function localAudit(action, detail) {
    var me = GDB.me;
    if (!me || me.role !== "admin") return;
    rawAudit.push({ id: "l" + (++localSeq), at: nowIso(), actor: me.id, actorName: me.name, action: action, entity: "", entityId: "", detail: detail || null });
    rebuildAudit();
  }

  /* ------------------------------------------------------------- Chargement */
  function emptyData() {
    return { users: [], clients: [], vehicles: [], contracts: [], payments: [], claims: [], interactions: [], remittances: [], audit: [], emails: [],
      requests: [], outbox: [], notifications: [], settings: GConf.mergeSettings(null), counters: {}, gestion: { mailPending: {} } };
  }
  // Empreinte des données affichées : un relevé identique au précédent ne réaffiche rien
  function hash(str) { var h = 2166136261; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h; }
  function signature(d) {
    if (!d) return "";
    return ["users", "clients", "vehicles", "contracts", "payments", "claims", "interactions", "requests", "emails", "remittances", "settings"]
      .map(function (k) { return hash(JSON.stringify(d[k] || null)); }).join(".") + "." + rawAudit.length + "." + Object.keys((d.gestion || {}).mailPending || {}).length;
  }
  function mailRows(log, queue, clients) {
    var byId = {};
    clients.forEach(function (c) { byId[c.id] = c; });
    return arr(log).map(mEmail).concat(arr(queue).map(function (r) { return mQueued(r, byId); }))
      .sort(function (a, b) { return new Date(a.createdAt) - new Date(b.createdAt); });
  }
  // Tout ce que le compte a le droit de voir, en une passe. « me » reste le même objet.
  function loadAll(me) {
    var admin = me.role === "admin", at = epoch, g = gen;
    var jobs = [
      run(sb().from("app_settings").select("*").limit(1).maybeSingle(), LOAD),
      rpc("staff_directory", {}, LOAD),
      fetchAll("clients", "*"),
      fetchAll("vehicles", VEHICLE_COLS),
      // Une souscription en ligne non payée n'est pas un contrat : elle n'entre dans le portefeuille qu'une fois réglée
      fetchAll("contracts", "*", null, function (q) { return q.neq("status", "pending"); }),
      fetchAll("payments", PAYMENT_COLS),
      fetchAll("claims", "*"),
      fetchAll("client_interactions", "*"),
      fetchAll("client_requests", "*"),
      recent("email_log", "*", "created_at", MAIL_MAX),
      fetchAll("email_outbox", OUTBOX_COLS),
      rpc("client_prefs", {}, LOAD),
      rpc("clients_mail_pending", {}, LOAD),
      admin ? fetchAll("remittances", "*") : Promise.resolve([]),
      admin ? recent("audit_log", "*", "at", AUDIT_MAX) : Promise.resolve([])
    ];
    return Promise.all(jobs).then(function (r) {
      if (at !== epoch || writing || g !== gen) return false; // croisé par une écriture : ce relevé est périmé
      var d = emptyData(), prefs = {}, before = signature(GDB.data);
      d.settings = mSettings(r[0]);
      d.clients = arr(r[2]).map(mClient);
      d.vehicles = arr(r[3]).map(mVehicle);
      d.contracts = arr(r[4]).map(mContract);
      d.payments = arr(r[5]).map(mPayment);
      d.claims = arr(r[6]).map(mClaim);
      d.interactions = arr(r[7]).map(mInteraction);
      d.requests = arr(r[8]).map(mRequest);
      d.emails = mailRows(r[9], r[10], d.clients);
      d.remittances = arr(r[13]).map(mRemittance);
      // Équipe, puis les préférences d'envoi des clients qui ont un compte en ligne
      var seen = false;
      arr(r[1]).forEach(function (row) {
        var u = mStaff(row);
        if (u.id === me.id) {
          seen = true;
          var tf = me.twoFactor;
          Object.assign(me, u, { twoFactor: row.two_factor == null ? (tf || u.twoFactor) : Object.assign({}, tf, u.twoFactor) });
          d.users.push(me);
        } else d.users.push(u);
      });
      // La base ne nous compte plus dans l'équipe : accès retiré, ou code de sécurité exigé
      if (!seen) return refusal(me).then(function (msg) {
        msg = msg || "Votre session doit être renouvelée : reconnectez-vous.";
        expire(msg);
        throw fail(msg, "session");
      });
      arr(r[11]).forEach(function (p) { prefs[p.client_id] = { email: p.email !== false, news: p.news !== false, autoRenew: p.renewal !== false, whatsapp: p.whatsapp !== false }; });
      d.clients.forEach(function (c) {
        if (c.userId && prefs[c.id]) d.users.push({ id: c.userId, role: "client", name: c.name, email: c.email, phone: c.phone, active: true, twoFactor: { enabled: false }, prefs: prefs[c.id] });
      });
      arr(r[12]).forEach(function (id) { d.gestion.mailPending[typeof id === "string" ? id : (id && (id.clients_mail_pending || id.id))] = 1; });
      rawAudit = arr(r[14]).map(mAudit);
      GDB.data = d;
      rebuildAudit();
      engine.syncedAt = Date.now(); engine.syncDue = engine.syncedAt + SYNC_EVERY;
      return signature(d) === before ? "same" : true;
    });
  }
  function reloadMail() {
    return Promise.all([recent("email_log", "*", "created_at", MAIL_MAX), fetchAll("email_outbox", OUTBOX_COLS)]).then(function (r) {
      GDB.data.emails = mailRows(r[0], r[1], GDB.data.clients);
    });
  }
  function put(key, row) {
    var list = GDB.data[key], cur = null;
    for (var i = 0; i < list.length; i++) if (list[i].id === row.id) { cur = list[i]; break; }
    if (cur) Object.assign(cur, row); else { list.push(row); cur = row; }
    return cur;
  }
  function drop(key, test) { GDB.data[key] = GDB.data[key].filter(function (x) { return !test(x); }); }

  /* ----------------------------------------------------------------- Session */
  function readProfile(id) { return run(sb().from("users").select(PROFILE_COLS).eq("id", id).maybeSingle(), LOAD); }
  function verifiedFactors() {
    return sb().auth.mfa.listFactors().then(function (f) {
      if (f.error) throw oops(f.error, LOAD);
      var all = f.data && Array.isArray(f.data.all) ? f.data.all : null;
      return all ? all.filter(function (x) { return x.factor_type === "totp" && x.status === "verified"; }) : arr(f.data && f.data.totp);
    }, function (e) { throw oops(e, LOAD); });
  }
  // Le compte a-t-il un code de sécurité que cette session n'a pas encore confirmé ?
  // (cas d'un code activé depuis un autre appareil : la liste à jour des facteurs fait foi)
  function stepUpNeeded() {
    return sb().auth.mfa.getAuthenticatorAssuranceLevel().then(function (a) {
      if (a.error || !a.data || a.data.currentLevel === "aal2") return false;
      if (a.data.nextLevel === "aal2") return true;
      return verifiedFactors().then(function (f) { return f.length > 0; }, function () { return false; });
    }, function () { return false; });
  }
  // La base ne reconnaît plus ce compte comme membre de l'équipe : message à afficher, ou null s'il l'est toujours
  function refusal(me) {
    return stepUpNeeded().then(function (step) {
      if (step) return STEP;
      return readProfile(me.id).then(function (p) { return p && (p.role === "admin" || p.role === "agent") && p.is_active !== false ? null : REMOVED; });
    });
  }
  // Le compte est-il un membre actif de l'équipe ? Si oui, ses données sont chargées.
  function admit(id, twoFactor, into) {
    return readProfile(id).then(function (p) {
      if (!p) return quietSignOut().then(function () { throw fail("Ce compte n'est pas encore prêt. Réessayez dans un instant.", "session"); });
      if (p.role !== "admin" && p.role !== "agent") return quietSignOut().then(function () { return { ok: false, reason: "client" }; });
      if (p.is_active === false) {
        // La tentative laisse une trace au journal (« connexion refusée »)
        return wait(rpc("log_event", { p_action: "connexion", p_detail: null }).then(function () {}, function () {}), 3000)
          .then(quietSignOut).then(function () { return { ok: false, reason: "disabled" }; });
      }
      var me = Object.assign(into || {}, mStaff(p));
      me.twoFactor = { enabled: !!twoFactor };
      return loadAll(me).then(function () { return { ok: true, user: me, twoFactor: false }; });
    });
  }
  // Ferme la session de ce poste. Si le serveur ne répond pas, la session enregistrée ici est
  // effacée quand même : après une déconnexion, personne ne doit pouvoir la reprendre sur ce poste.
  function quietSignOut() {
    var drop = function () { try { if (global.SB && global.SB.dropSession) global.SB.dropSession(); } catch (e) { /* stockage indisponible */ } };
    try { return sb().auth.signOut({ scope: "local" }).then(function (r) { if (r && r.error) drop(); }, drop); } catch (e) { drop(); return Promise.resolve(); }
  }
  // La session n'est plus valable (expirée, révoquée, compte retiré) : retour à l'écran de connexion
  function expire(message) {
    var had = !!GDB.me;
    gen++;
    GDB.data = emptyData(); rawAudit = [];
    if (GDB._expire) GDB._expire(had ? message : "");
    quietSignOut();
  }
  // Après un refus de la base : le compte a-t-il encore accès à l'espace de gestion ?
  function checkAccess() {
    var me = GDB.me;
    if (!me || checkAccess.busy) return;
    checkAccess.busy = true;
    refusal(me).then(function (msg) {
      checkAccess.busy = false;
      if (msg && GDB.me && GDB.me.id === me.id) expire(msg);
    }, function () { checkAccess.busy = false; });
  }
  function logEvent(action, detail) {
    var p = rpc("log_event", { p_action: action, p_detail: detail || null }).then(function () {}, function () { /* le journal ne bloque jamais l'action */ });
    lastLog = Promise.all([lastLog, p]).then(function () {}, function () {});
    localAudit(action, detail);
    return p;
  }
  // Code de sécurité activé ou retiré : la base vérifie puis consigne ; le gérant voit la ligne tout de suite
  function logSecurity(on) {
    var p = rpc("log_event", { p_action: on ? "code_active" : "code_desactive", p_detail: null }).then(function () {}, function () { /* le journal ne bloque jamais l'action */ });
    lastLog = Promise.all([lastLog, p]).then(function () {}, function () {});
    localAudit(on ? "staff.2fa.on" : "staff.2fa.off", { nom: GDB.me ? GDB.me.name : "" });
    return p;
  }
  function wait(p, ms) { return Promise.race([p, new Promise(function (res) { setTimeout(res, ms); })]); }

  /* ------------------------------------------------------------------ E-mails */
  // Fait partir tout de suite ce qui attend dans la file. Sans réponse du service,
  // les messages restent en file : la tâche planifiée les enverra.
  function drain() {
    return callFn("send-email", {}).then(function (r) {
      if (!r.ok && global.console) global.console.warn("[gestion] envoi différé", r.status, r.data && r.data.error);
      return r.ok ? r.data : null;
    }, function () { return null; });
  }
  // Envoi groupé : l'écran rend la main tout de suite, le journal se met à jour à la fin du passage
  function drainLater() {
    drain().then(reloadMail).then(function () { if (GDB.me) GDB.emit("sync"); }, function () {});
  }
  function sentRow(since, test) {
    var best = null;
    GDB.data.emails.forEach(function (e) { if (new Date(e.createdAt).getTime() >= since && test(e) && (!best || new Date(e.createdAt) >= new Date(best.createdAt))) best = e; });
    return best;
  }

  /* ================================================================== Moteur */
  var engine = {
    name: "sb", syncedAt: 0, syncDue: 0,

    load: function () {
      GDB.data = emptyData(); rawAudit = [];
      if (!watching && sb().auth.onAuthStateChange) {
        watching = true;
        // Session fermée ailleurs (autre onglet, révocation, jeton refusé)
        sb().auth.onAuthStateChange(function (event) {
          if (event === "SIGNED_OUT" && GDB.me) setTimeout(function () { if (GDB.me) expire("Votre session a été fermée. Reconnectez-vous."); }, 0);
        });
      }
      return Promise.resolve();
    },
    save: function () {},
    findStaff: function (id) { return (GDB.data.users || []).filter(function (u) { return u.id === id; })[0] || null; },

    // Reprise d'une session au rechargement de la page
    restore: function () {
      return sb().auth.getSession().then(function (s) {
        var sess = s && s.data ? s.data.session : null;
        // Jeton à renouveler mais serveur injoignable : on le dit, sans fermer la session
        if (!sess && s && s.error && isNet(s.error)) throw fail(NET, "network");
        if (!sess || !sess.user) return GDB._restore();
        return sb().auth.mfa.getAuthenticatorAssuranceLevel().then(function (lvl) {
          if (lvl.error && isNet(lvl.error)) throw fail(NET, "network");
          // Mot de passe saisi mais second facteur jamais validé : on repart de zéro
          if (lvl.error || !lvl.data || (lvl.data.nextLevel === "aal2" && lvl.data.currentLevel !== "aal2")) return quietSignOut().then(function () { return GDB._restore(); });
          return readProfile(sess.user.id).then(function (p) {
            // Profil illisible : la base attend peut-être le code de sécurité (activé depuis un autre appareil)
            if (!p) return stepUpNeeded().then(function (step) {
              if (step) GDB.notice = STEP;
              return quietSignOut().then(function () { return GDB._restore(); });
            });
            if ((p.role !== "admin" && p.role !== "agent") || p.is_active === false) return quietSignOut().then(function () { return GDB._restore(); });
            var me = mStaff(p);
            me.twoFactor = { enabled: lvl.data.currentLevel === "aal2" };
            return loadAll(me).then(function () {
              var u = GDB._restore();
              if (u) return u;
              GDB.data = emptyData(); rawAudit = [];
              return quietSignOut().then(function () { return null; });
            });
          });
        });
      }, function (e) { throw e && e.user ? e : oops(e, LOAD); }).then(null, function (e) {
        // Session refusée par la base pendant la reprise : écran de connexion, avec l'explication
        if (e && e.user && e.field === "session") { if (e.message !== GONE) GDB.notice = e.message; return null; }
        throw e;
      });
    },

    signIn: function (email, password) {
      return sb().auth.signInWithPassword({ email: email, password: password }).then(function (r) {
        if (r.error) {
          if (isNet(r.error)) return { ok: false, reason: "network" };
          if (isBusy(r.error)) throw fail(BUSY, "locked");
          if (/not confirmed/i.test(String(r.error.message || "")) || r.error.code === "email_not_confirmed")
            throw fail("Confirmez d'abord votre adresse e-mail : ouvrez le lien reçu à la création du compte.", "email");
          return { ok: false };
        }
        var au = r.data && r.data.user ? r.data.user : null;
        if (!au || !au.id) return { ok: false };
        // Le code de sécurité d'abord : tant qu'il n'est pas saisi, la base ne répond rien à ce compte
        return verifiedFactors().then(function (factors) {
          if (!factors.length) return admit(au.id, false);
          var me = { id: au.id, name: au.email || email, email: au.email || email, phone: "", role: "", active: true, twoFactor: { enabled: true }, prefs: {} };
          return { ok: true, user: me, twoFactor: true, ctx: { factorId: factors[0].id } };
        }).then(null, function (e) { return quietSignOut().then(function () { if (e && e.field === "network") return { ok: false, reason: "network" }; throw e; }); });
      }, function () { return { ok: false, reason: "network" }; });
    },
    verifyTotp: function (user, code, ctx) {
      if (!ctx || !ctx.factorId) return Promise.resolve(false);
      return sb().auth.mfa.challengeAndVerify({ factorId: ctx.factorId, code: String(code || "").replace(/\D/g, "") }).then(function (v) {
        if (v.error) {
          if (isNet(v.error)) throw fail(NET, "network");
          if (isBusy(v.error)) throw fail(BUSY, "locked");
          if (isGone(v.error)) throw fail("Reprenez la connexion depuis le début.", "session");
          return false;
        }
        // Session confirmée : la base accepte maintenant de dire qui est ce compte
        return admit(user.id, true, user).then(function (res) {
          if (res.ok) return true;
          throw fail(res.reason === "disabled" ? "Ce compte a été désactivé. Contactez votre gérant." : "Ce compte est un compte client : utilisez l'espace client.", "session");
        });
      }, function (e) { if (e && e.user) throw e; throw fail(NET, "network"); });
    },
    /* ---------------------------------------------------- Mot de passe oublié */
    // Demande le lien par e-mail. Le serveur répond de la même façon que l'adresse existe ou non.
    requestReset: function (email) {
      var back = String((global.SB && global.SB.appUrl) || "").replace(/\/$/, "") + "/gestion.html";
      return sb().auth.resetPasswordForEmail(email, { redirectTo: back }).then(function (r) {
        if (!r.error) return true;
        if (isNet(r.error)) throw fail(NET, "network");
        if (isBusy(r.error)) throw fail("Un e-mail vient d'être demandé. Patientez une minute avant de recommencer.", "email");
        if (+r.error.status >= 500) throw fail("L'e-mail n'a pas pu être envoyé pour le moment. Réessayez dans quelques minutes.", "email");
        return true;
      }, function () { throw fail(NET, "network"); });
    },
    // Un lien de récupération a-t-il été ouvert sur ce poste ? { email, needsCode }, { expired: true } ou null
    recoveryState: function () {
      var R = global.SB && global.SB.recovery;
      if (!R || !R.pending()) return Promise.resolve(null);
      return sb().auth.getSession().then(function (s) {
        var sess = s && s.data ? s.data.session : null;
        // Lien ouvert à l'instant mais sans session : il avait déjà servi ou il a expiré
        if (!sess || !sess.user) { R.clear(); return R.fromLink ? { expired: true } : null; }
        if (Date.now() - R.startedAt() > R.MAX_MS) { R.clear(); return quietSignOut().then(function () { return { expired: true }; }); }
        return stepUpNeeded().then(function (step) { return { email: sess.user.email || "", needsCode: !!step }; });
      }, function () { return null; });
    },
    // Compte protégé par un code de sécurité : le lien reçu par e-mail ne suffit pas
    recoveryVerify: function (code) {
      return verifiedFactors().then(function (f) {
        if (!f.length) return true;
        return sb().auth.mfa.challengeAndVerify({ factorId: f[0].id, code: String(code || "").replace(/\D/g, "") }).then(function (v) {
          if (!v.error) return true;
          if (isNet(v.error)) throw fail(NET, "network");
          if (isBusy(v.error)) throw fail(BUSY, "locked");
          if (isGone(v.error)) throw fail(LINK_GONE, "session");
          return false;
        }, function (e) { if (e && e.user) throw e; throw fail(NET, "network"); });
      });
    },
    // Enregistre le nouveau mot de passe puis referme la session du lien : la connexion
    // se fait ensuite par le chemin habituel (mot de passe, puis code de sécurité).
    recoveryFinish: function (password) {
      return sb().auth.updateUser({ password: String(password) }).then(function (r) {
        if (r.error) {
          var m = String(r.error.message || ""), c = String(r.error.code || "");
          if (isNet(r.error)) throw fail(NET, "network");
          if (c === "insufficient_aal" || /aal2/i.test(m)) throw fail("Saisissez d'abord votre code de sécurité.", "code");
          if (c === "same_password" || /different from the old/i.test(m)) throw fail("Choisissez un mot de passe différent de l'ancien.", "password");
          if (c === "weak_password" || /weak|pwned|should contain|at least/i.test(m)) throw fail("Ce mot de passe est trop faible ou trop répandu : choisissez-en un autre.", "password");
          if (isBusy(r.error)) throw fail(BUSY, "locked");
          if (isGone(r.error) || r.error.status === 401 || r.error.status === 403) throw fail(LINK_GONE, "session");
          throw fail("Le mot de passe n'a pas pu être enregistré. Réessayez.", "password");
        }
        if (global.SB && global.SB.recovery) global.SB.recovery.clear();
        return quietSignOut().then(function () { return true; });
      }, function (e) { if (e && e.user) throw e; throw fail(NET, "network"); });
    },
    recoveryCancel: function () {
      if (global.SB && global.SB.recovery) global.SB.recovery.clear();
      return quietSignOut();
    },

    // Vérifie le mot de passe sans toucher à la session en cours : la tentative ouvre
    // une session jetable, refermée aussitôt.
    verifyPassword: function (user, password) {
      var cfg = global.AC_CONFIG || {}, url = String(cfg.SUPABASE_URL || "").replace(/\/$/, "");
      if (!user || !user.email || !password || !url) return Promise.resolve(false);
      var headers = { "Content-Type": "application/json", apikey: cfg.SUPABASE_ANON_KEY || "" };
      return global.fetch(url + "/auth/v1/token?grant_type=password", { method: "POST", headers: Object.assign({ Authorization: "Bearer " + (cfg.SUPABASE_ANON_KEY || "") }, headers),
        body: JSON.stringify({ email: user.email, password: String(password) }) })
        .then(function (res) {
          if (res.status === 429) throw fail(BUSY, "locked");
          if (res.status >= 500) throw fail(NET, "network");
          return res.json().then(function (d) { return d; }, function () { return {}; }).then(function (d) {
            var t = res.ok && d && typeof d.access_token === "string" ? d.access_token : "";
            if (!t) return false;
            return global.fetch(url + "/auth/v1/logout?scope=local", { method: "POST", headers: Object.assign({ Authorization: "Bearer " + t }, headers) })
              .then(function () { return true; }, function () { return true; });
          });
        }, function () { throw fail(NET, "network"); });
    },
    signOut: function () {
      gen++;
      return wait(lastLog, 2500).then(quietSignOut).then(function () { GDB.data = emptyData(); rawAudit = []; });
    },

    // Rechargement en arrière-plan : ce que les collègues et les clients ont changé
    sync: function () {
      var me = GDB.me;
      if (!me) return Promise.resolve(false);
      if (loading) return loading;
      loading = loadAll(me).then(function (done) {
        loading = null;
        if (!done) { engine.syncDue = Date.now() + SYNC_AFTER_WRITE; return false; }
        if (!GDB.me) return false;
        if (GDB._refreshMe) GDB._refreshMe();
        if (done === true) GDB.emit("sync");
        return true;
      }, function (e) { loading = null; engine.syncDue = Date.now() + 60000; if (e && e.field === "session") return false; throw e; });
      return loading;
    },

    // Le journal est écrit par la base ; seuls les événements sans écriture partent d'ici
    audit: function (action, entity, entityId, detail) {
      if (action === "connexion" || action === "deconnexion" || action === "verrouillage") logEvent(action, detail);
    },
    log: function (action, detail) { logEvent(action, detail); },

    /* ---------------------------------------------------------------- Clients */
    saveClient: function (c, id, origin) {
      var row = clientRow(c);
      if (id) {
        var before = (GDB.data.clients.filter(function (x) { return x.id === id; })[0] || {}).email || "";
        return run(sb().from("clients").update(row).eq("id", id).select("*"), SAVE).then(function (rows) {
          if (!arr(rows).length) throw fail("Cette fiche n'est plus accessible avec votre compte.", "client");
          // Adresse saisie ou corrigée par l'équipe : elle fait foi, plus rien à confirmer
          if (String(rows[0].email || "").toLowerCase() !== String(before).toLowerCase()) delete GDB.data.gestion.mailPending[id];
          return put("clients", mClient(rows[0]));
        });
      }
      if (origin === "import") row.origin = "import";
      return run(sb().from("clients").insert(row).select("*").single(), SAVE).then(function (r) { return put("clients", mClient(r)); });
    },
    deleteClient: function (id) {
      return run(sb().from("clients").delete().eq("id", id).select("id"), SAVE).then(function (rows) {
        if (!arr(rows).length) throw fail("Suppression refusée : cette fiche doit être conservée.", "client");
        ["vehicles", "interactions", "requests", "emails"].forEach(function (k) { drop(k, function (x) { return x.clientId === id; }); });
        drop("clients", function (x) { return x.id === id; });
        rebuildAudit();
      });
    },
    saveVehicle: function (clientId, v, id) {
      var row = vehicleRow(v);
      if (id) {
        return run(sb().from("vehicles").update(row).eq("id", id).select(VEHICLE_COLS), SAVE).then(function (rows) {
          if (!arr(rows).length) throw fail("Ce véhicule n'est plus accessible avec votre compte.", "vehicle");
          return put("vehicles", mVehicle(rows[0]));
        });
      }
      row.client_id = clientId;
      return run(sb().from("vehicles").insert(row).select(VEHICLE_COLS).single(), SAVE).then(function (r) { return put("vehicles", mVehicle(r)); });
    },
    deleteVehicle: function (id) {
      return run(sb().from("vehicles").delete().eq("id", id).select("id"), SAVE).then(function (rows) {
        if (!arr(rows).length) throw fail(GDB.me && GDB.me.role === "admin" ? "Suppression refusée : ce véhicule doit être conservé." : "Seul le gérant peut supprimer un véhicule.", "forbidden");
        drop("vehicles", function (x) { return x.id === id; });
      });
    },

    /* ------------------------------------------------------------------ Ventes */
    _issue: function (body) {
      return callFn("guichet-vente", body).then(function (r) {
        if (!r.ok || !r.data.contract) {
          if (r.status === 401) { expire("Votre session a expiré : reconnectez-vous."); throw fail(GONE, "session"); }
          if (r.status === 403) checkAccess();
          var msg = typeof r.data.error === "string" && r.data.error && !RAW.test(r.data.error) ? r.data.error : "";
          // Le serveur a peut-être enregistré quelque chose : on relit avant de laisser recommencer
          if (r.status === 409 || r.status >= 500) engine.syncDue = Date.now();
          throw fail(msg || (r.status >= 500 ? "Enregistrement impossible pour le moment. Vérifiez les contrats du véhicule avant de recommencer." : SAVE),
            r.data.code === "chevauchement" || r.data.code === "doublon" ? "vehicle" : null);
        }
        var ct = put("contracts", mContract(r.data.contract)), pay = r.data.payment ? put("payments", mPayment(r.data.payment)) : null;
        return { contract: ct, payment: pay };
      });
    },
    sell: function (o) {
      var t = o.terms, today = !t.running && dayKey(t.start) === dayKey(new Date());
      return engine._issue({ clientId: o.client.id, vehicleId: o.vehicle.id, months: t.quote.months, mode: "vente", method: o.method,
        reference: o.reference || null, startDate: today ? null : dayKey(t.start), policyNumber: o.policyNumber || null, attestationNumber: o.attestationNumber || null })
        .then(function (r) {
          // Comme la base : la relance a abouti, les rappels en attente du client sont soldés
          var now = nowIso();
          GDB.data.interactions.forEach(function (i) { if (i.clientId === o.client.id && i.followUpAt && !i.doneAt) i.doneAt = now; });
          reloadMail().then(null, function () {});
          return r;
        });
    },
    reprise: function (o) {
      var t = o.terms;
      return engine._issue({ clientId: o.client.id, vehicleId: o.vehicle.id, months: t.quote.months, mode: "reprise", startDate: dayKey(t.start),
        premium: t.price, policyNumber: o.policyNumber || null, attestationNumber: o.attestationNumber || null });
    },
    setContractRefs: function (c, policy, attestation) {
      return rpc("set_contract_refs", { p_contract: c.id, p_policy: policy || null, p_attestation: attestation || null }, SAVE)
        .then(function (r) { return put("contracts", mContract(r)); });
    },
    cancelContract: function (c, reason, refunded) {
      return rpc("cancel_contract", { p_contract: c.id, p_reason: reason, p_refunded: !!refunded }, SAVE).then(function (r) {
        var ct = put("contracts", mContract(r)), now = nowIso();
        if (refunded) GDB.data.payments.forEach(function (p) { if (p.contractId === c.id && p.status === "réussi") p.status = "remboursé"; });
        return ct;
      });
    },
    markLost: function (c, reason) {
      return rpc("mark_contract_lost", { p_contract: c.id, p_reason: reason || null }, SAVE).then(function (r) {
        var ct = put("contracts", mContract(r)), now = nowIso();
        if (reason) GDB.data.interactions.forEach(function (i) { if (i.contractId === c.id && i.followUpAt && !i.doneAt) i.doneAt = now; });
        return ct;
      });
    },

    /* ---------------------------------------------------------------- Relances */
    addInteraction: function (it) {
      var row = { client_id: it.clientId, contract_id: it.contractId || null, kind: it.kind, channel: it.channel || null, outcome: it.outcome || null,
        note: it.note || null, follow_up_at: it.followUpAt ? dayKey(it.followUpAt) : null };
      return run(sb().from("client_interactions").insert(row).select("*").single(), SAVE).then(function (r) {
        var now = nowIso();
        // Comme la base : un nouveau contact remplace les rappels en attente du même client
        GDB.data.interactions.forEach(function (i) { if (i.clientId === it.clientId && i.followUpAt && !i.doneAt) i.doneAt = now; });
        var out = put("interactions", mInteraction(r));
        rebuildAudit();
        return out;
      });
    },
    doneFollowUp: function (i) {
      return rpc("complete_follow_up", { p_interaction: i.id, p_done: true }, SAVE).then(function (r) { return put("interactions", mInteraction(r)); });
    },

    /* --------------------------------------------------------------- Sinistres */
    saveClaim: function (o) {
      var now = nowIso();
      var row = { client_id: o.client.id, contract_id: o.contractId, vehicle_id: o.vehicleId || null, type: o.type, description: o.description,
        location: o.location || null, incident_date: dayKey(o.incidentDate), third_party: o.thirdParty ? { description: o.thirdParty } : null,
        company_ref: o.companyRef || null, updates: [{ date: now, label: CLAIM_LABELS.received }] };
      return run(sb().from("claims").insert(row).select("*").single(), SAVE).then(function (r) {
        reloadMail().then(null, function () {});
        return put("claims", mClaim(r));
      });
    },
    setClaimStatus: function (c, status, note) {
      var code = GConf.CLAIM_CODES[status];
      // Relecture d'abord : le suivi s'ajoute à ce que la base contient, pas à une copie ancienne
      return run(sb().from("claims").select("id, status, updates").eq("id", c.id).maybeSingle(), SAVE).then(function (cur) {
        if (!cur) throw fail("Dossier introuvable.");
        if (CLAIM_LABELS[cur.status] !== c.status) {
          return run(sb().from("claims").select("*").eq("id", c.id).maybeSingle(), LOAD).then(function (fresh) {
            if (fresh) put("claims", mClaim(fresh));
            throw fail("Ce dossier vient d'être mis à jour par un autre utilisateur. Vérifiez son état, puis recommencez.");
          });
        }
        var ups = arr(cur.updates).concat([{ date: nowIso(), label: status, note: note || "" }]).slice(-100);
        return run(sb().from("claims").update({ status: code, updates: ups }).eq("id", c.id).eq("status", cur.status).select("*"), SAVE).then(function (rows) {
          if (!arr(rows).length) throw fail("Ce dossier vient d'être mis à jour par un autre utilisateur. Vérifiez son état, puis recommencez.");
          reloadMail().then(null, function () {});
          return put("claims", mClaim(rows[0]));
        });
      });
    },
    setClaimRef: function (c, ref) {
      return run(sb().from("claims").update({ company_ref: ref || null }).eq("id", c.id).select("*"), SAVE).then(function (rows) {
        if (!arr(rows).length) throw fail("Ce dossier n'est plus accessible avec votre compte.");
        return put("claims", mClaim(rows[0]));
      });
    },

    /* ------------------------------------------------------------- Reversements */
    createRemittance: function (o) {
      return rpc("create_remittance", { p_start: dayKey(o.from), p_end: dayKey(o.to), p_method: o.method, p_reference: o.reference,
        p_paid_at: dayKey(o.paidAt), p_note: o.note || null }, SAVE).then(function (r) {
        var rm = put("remittances", mRemittance(r));
        // Les contrats que la base vient de rattacher à ce reversement
        return run(sb().from("contracts").select("id").eq("remittance_id", r.id).limit(5000), LOAD).then(function (rows) {
          var ids = {};
          arr(rows).forEach(function (x) { ids[x.id] = 1; });
          GDB.data.contracts.forEach(function (c) { if (ids[c.id]) c.remittanceId = r.id; });
          return rm;
        }, function () { engine.syncDue = Date.now(); return rm; });
      });
    },

    /* ---------------------------------------------------------------- Réglages */
    saveSettings: function (s) {
      return run(sb().from("app_settings").update(settingsRow(s)).eq("id", true).select("*"), SAVE).then(function (rows) {
        if (!arr(rows).length) throw fail("Seul le gérant peut modifier les paramètres.", "forbidden");
        GDB.data.settings = mSettings(rows[0]);
        return GDB.data.settings;
      });
    },

    /* ------------------------------------------------------------------ Équipe */
    saveStaff: function (o) {
      var u = engine.findStaff(o.id);
      if (!u) return Promise.reject(fail("Compte introuvable."));
      var rights = o.role !== u.role || (o.active !== false) !== (u.active !== false);
      var first = rights ? rpc("set_staff", { p_email: u.email, p_role: o.role, p_active: o.active !== false }, SAVE) : Promise.resolve(null);
      return first.then(function (r) {
        if (r) { Object.assign(u, { role: r.role, active: r.is_active !== false }); }
        var patch = {};
        if (o.name && o.name !== u.name) patch.full_name = o.name;
        if ((o.phone || "") !== (u.phone || "")) patch.phone = o.phone || null;
        if (!Object.keys(patch).length) return u;
        return run(sb().from("users").update(patch).eq("id", u.id).select(PROFILE_COLS), SAVE).then(function (rows) {
          if (!arr(rows).length) throw fail("Le nom et le téléphone de ce compte n'ont pas pu être modifiés.");
          return Object.assign(u, { name: rows[0].full_name || u.name, phone: rows[0].phone || "" });
        });
      });
    },
    // Donner (ou retirer) l'accès à un compte déjà créé, par son adresse e-mail
    grantStaff: function (email, role, active) {
      return rpc("set_staff", { p_email: email, p_role: role, p_active: active !== false }, SAVE).then(function (r) {
        r = obj(r);
        if (r.role !== "admin" && r.role !== "agent") { drop("users", function (x) { return x.id === r.id; }); return null; }
        var cur = engine.findStaff(r.id), tf = cur ? cur.twoFactor : { enabled: false };
        return put("users", Object.assign(mStaff(r), { twoFactor: tf }));
      });
    },
    setPassword: function (u, password) {
      if (!GDB.me || u.id !== GDB.me.id) return Promise.reject(fail("En production, chacun change lui-même son mot de passe."));
      return sb().auth.updateUser({ password: String(password) }).then(function (r) {
        if (r.error) {
          var m = String(r.error.message || ""), c = String(r.error.code || "");
          if (isNet(r.error)) throw fail(NET, "network");
          if (c === "same_password" || /different from the old/i.test(m)) throw fail("Le nouveau mot de passe doit être différent de l'ancien.", "next");
          if (c === "weak_password" || /weak|pwned|should contain|at least/i.test(m)) throw fail("Ce mot de passe est trop faible ou trop répandu : choisissez-en un autre.", "next");
          if (c === "insufficient_aal" || /aal2/i.test(m)) throw fail("Reconnectez-vous avec votre code de sécurité avant de changer le mot de passe.", "current");
          if (c === "reauthentication_needed" || /reauthenticat/i.test(m)) throw fail("Par sécurité, reconnectez-vous puis changez le mot de passe dans la foulée.", "current");
          throw oops(r.error, "Le mot de passe n'a pas pu être changé. Réessayez.");
        }
        u.mustChange = false; u.passwordAt = nowIso();
        localAudit("staff.password", { nom: u.name });        // la base consigne elle-même le changement
        return u;
      }, function (e) { if (e && e.user) throw e; throw fail(NET, "network"); });
    },
    // Double authentification : Supabase garde le secret, l'application ne le stocke pas
    newTotp: function () {
      var mfa = sb().auth.mfa;
      return mfa.listFactors().then(function (f) {
        if (f.error) throw oops(f.error, "Configuration impossible pour le moment.");
        // Une configuration commencée puis abandonnée ne doit pas bloquer la suivante
        var stale = arr(f.data && f.data.all).filter(function (x) { return x.status !== "verified"; });
        return Promise.all(stale.map(function (x) { return mfa.unenroll({ factorId: x.id }).then(function () {}, function () {}); }));
      }).then(function () {
        return mfa.enroll({ factorType: "totp", issuer: "Amas Assurances", friendlyName: "Amas Assurances " + Date.now() });
      }).then(function (r) {
        if (r.error || !r.data || !r.data.totp) throw oops(r.error || {}, "Configuration impossible pour le moment.");
        return { factorId: r.data.id, secret: r.data.totp.secret, uri: r.data.totp.uri };
      }, function (e) { throw oops(e, "Configuration impossible pour le moment."); });
    },
    enableTotp: function (setup, code) {
      if (!setup || !setup.factorId) return Promise.reject(fail("Reprenez la configuration depuis le début.", "code"));
      return sb().auth.mfa.challengeAndVerify({ factorId: setup.factorId, code: String(code || "").replace(/\D/g, "") }).then(function (v) {
        if (v.error) {
          if (isNet(v.error)) throw fail(NET, "network");
          if (isBusy(v.error)) throw fail(BUSY, "code");
          throw fail("Code incorrect : vérifiez l'heure de votre téléphone et réessayez.", "code");
        }
        GDB.me.twoFactor = { enabled: true, enabledAt: nowIso() };
        logSecurity(true);
        return GDB.me;
      }, function (e) { if (e && e.user) throw e; throw fail(NET, "network"); });
    },
    disableTotp: function () {
      var mfa = sb().auth.mfa;
      return verifiedFactors().then(function (factors) {
        var chain = Promise.resolve();
        factors.forEach(function (x) {
          chain = chain.then(function () { return mfa.unenroll({ factorId: x.id }); }).then(function (r) {
            if (r && r.error) {
              if (/aal2/i.test(String(r.error.message || "")) || r.error.code === "insufficient_aal") throw fail("Reconnectez-vous avec votre code de sécurité, puis désactivez la double authentification.", "password");
              throw oops(r.error, "La double authentification n'a pas pu être désactivée.");
            }
          });
        });
        return chain;
      }).then(function () {
        GDB.me.twoFactor = { enabled: false };
        logSecurity(false);
        // Le jeton en cours porte encore l'ancien niveau : on en demande un neuf
        return Promise.resolve(sb().auth.refreshSession ? sb().auth.refreshSession() : null).then(function () { return GDB.me; }, function () { return GDB.me; });
      });
    },

    /* ------------------------------------------------------------------ E-mails */
    sendEmail: function (o) {
      var t0 = Date.now() - 5000;
      return rpc("queue_email", { p_client: o.client.id, p_kind: o.kind, p_subject: o.subject, p_body: o.body, p_contract: o.contractId || null,
        p_claim: o.claimId || null, p_request: o.requestId || null }, "L'e-mail n'a pas pu être enregistré. Réessayez.").then(function (id) {
        var queued = { id: id, clientId: o.client.id, to: o.client.email || "", kind: o.kind, subject: o.subject, body: o.body, status: "en attente", createdAt: nowIso() };
        // Un seul message : on attend son départ, sans bloquer l'écran plus de quelques secondes
        return wait(drain(), 9000).then(reloadMail).then(function () {
          return sentRow(t0, function (e) { return e.id === id || (e.clientId === o.client.id && !e.auto && e.subject === o.subject); }) || queued;
        }, function () { return queued; });
      });
    },
    sendInfo: function (o) {
      return rpc("queue_info", { p_segment: o.segment, p_subject: o.subject, p_body: o.body }, "Le message n'a pas pu être enregistré. Réessayez.").then(function (r) {
        r = obj(r);
        drainLater();
        return reloadMail().then(null, function () {}).then(function () { return { sent: +r.sent || 0, batch: r.batch || null }; });
      });
    },
    runEmailJob: function () {
      return rpc("run_email_reminders", {}, "Les rappels n'ont pas pu être lancés. Réessayez.").then(function (r) {
        r = obj(r);
        drainLater();
        return reloadMail().then(null, function () {}).then(function () { return { sent: +r.sent || 0 }; });
      });
    },
    updateRequest: function (req, patch) {
      return rpc("handle_client_request", { p_request: req.id, p_status: patch.status, p_reply: patch.reply || null }, SAVE).then(function (r) {
        var out = put("requests", mRequest(r));
        if (!patch.email || patch.status !== "traitee") return out;
        return rpc("queue_request_reply", { p_request: req.id }, SAVE).then(function (id) {
          return id ? wait(drain(), 9000).then(reloadMail) : null;
        }).then(function () { return out; }, function () { return out; });
      });
    },

    reset: function () {}
  };

  // Chaque écriture : les relevés qui la croisent sont écartés, et un nouveau relevé suit
  ["saveClient", "deleteClient", "saveVehicle", "deleteVehicle", "sell", "reprise", "setContractRefs", "cancelContract", "markLost", "addInteraction",
    "doneFollowUp", "saveClaim", "setClaimStatus", "setClaimRef", "createRemittance", "saveSettings", "saveStaff", "grantStaff", "sendEmail", "sendInfo",
    "runEmailJob", "updateRequest"].forEach(function (k) {
    var fn = engine[k];
    engine[k] = function () {
      var p;
      function done() { writing--; epoch++; engine.syncDue = Math.min(engine.syncDue || Infinity, Date.now() + SYNC_AFTER_WRITE); }
      writing++; epoch++;
      try { p = Promise.resolve(fn.apply(engine, arguments)); } catch (e) { p = Promise.reject(e); }
      return p.then(function (v) { done(); return v; }, function (e) { done(); throw e; });
    };
  });

  GDB.engines.sb = engine;
})(typeof window !== "undefined" ? window : globalThis);
