/* ==========================================================================
   Amas Assurances — Gestion : réglages par défaut, droits par rôle, libellés
   et messages de relance (window.GConf). Indépendant du mode de stockage.
   ========================================================================== */
(function (global) {
  "use strict";
  var CI = global.CI;

  /* -------------------------------------------------------------- Rôles
     admin = Gérant (tout) ; agent = Agent (clients, ventes, relances, sinistres,
     ses propres encaissements). Tout ce qui n'est pas listé est refusé. */
  var ROLES = { admin: "Gérant", agent: "Agent" };
  var AGENT_PERMS = ["clients.view", "clients.edit", "vehicles.edit", "sale", "relance", "claims", "cash.own", "tarifs", "emails", "requests"];
  var ADMIN_ONLY = {
    "clients.delete": "supprimer un client", "clients.reassign": "changer le gestionnaire d'un client",
    "contracts.cancel": "annuler un contrat", "contracts.reprise": "enregistrer un contrat existant sans encaissement",
    "cash.all": "voir toute la caisse", "remit": "gérer les reversements", "team": "gérer l'équipe",
    "audit": "consulter le journal d'activité", "settings": "modifier les paramètres",
    "export": "exporter des données", "import": "importer un portefeuille", "vehicles.unlock": "modifier un véhicule assuré",
    "emails.admin": "régler les e-mails automatiques et envoyer un message d'information"
  };
  function can(user, perm) {
    if (!user || user.active === false) return false;
    if (user.role === "admin") return true;
    if (user.role === "agent") return AGENT_PERMS.indexOf(perm) >= 0;
    return false;
  }
  function denied(perm) { return "Action réservée au gérant : " + (ADMIN_ONLY[perm] || perm) + "."; }

  /* ----------------------------------------------------------- Libellés */
  var CHANNELS = { whatsapp: "WhatsApp", appel: "Appel", sms: "SMS", email: "E-mail", agence: "En agence" };
  var OUTCOMES = {
    envoye: { label: "Message envoyé", tone: "brand" },
    joint: { label: "Client joint", tone: "brand" },
    injoignable: { label: "Injoignable", tone: "warning" },
    promesse: { label: "Promesse de paiement", tone: "success" },
    rappeler: { label: "À rappeler", tone: "warning" },
    renouvele: { label: "Renouvelé", tone: "success" },
    refus: { label: "Ne renouvelle pas", tone: "danger" },
    autre: { label: "Autre", tone: "" }
  };
  var KINDS = { relance: "Relance", note: "Note", devis: "Devis remis", appel_entrant: "Appel reçu", visite: "Visite en agence" };
  var LOST_REASONS = ["Véhicule vendu", "Parti chez un autre assureur", "Véhicule immobilisé ou en panne", "Trop cher pour le client", "Client injoignable", "Client à l'étranger", "Autre raison"];
  var CLAIM_TYPES = ["Accident avec un tiers", "Accident sans tiers", "Dommages corporels", "Vol du véhicule", "Incendie", "Bris de glace", "Autre"];
  // Mêmes libellés que l'espace client (js/api.js) ; les codes sont ceux de la base (claim_status)
  var CLAIM_STEPS = ["Déclaration reçue", "En cours d'expertise", "Expert mandaté", "Approuvé", "Indemnisé"];
  var CLAIM_CLOSED = ["Indemnisé", "Rejeté", "Clôturé"];
  var CLAIM_CODES = { "Déclaration reçue": "received", "En cours d'expertise": "reviewing", "Expert mandaté": "expert_assigned",
    "Approuvé": "approved", "Rejeté": "rejected", "Indemnisé": "paid", "Clôturé": "closed" };
  var CLAIM_NOTES = {
    "En cours d'expertise": "Votre dossier est en cours d'étude par nos services.",
    "Expert mandaté": "Un expert a été mandaté : il vous contactera pour fixer un rendez-vous.",
    "Approuvé": "Votre dossier est accepté : la prise en charge est accordée.",
    "Indemnisé": "Votre indemnisation a été versée. Le dossier est clôturé.",
    "Rejeté": "Votre dossier n'a pas pu être pris en charge. Contactez-nous pour plus d'informations.",
    "Clôturé": "Votre dossier est clôturé."
  };
  var CHANNEL_LABELS = { guichet: "Agence", en_ligne: "En ligne", reprise: "Reprise" };

  /* ---------------------------------------------------- Réglages par défaut */
  var TEMPLATES = {
    before: "Bonjour {nom}, c'est {agence}. L'assurance de votre {vehicule} ({immat}) arrive à échéance le {date} ({delai}). Renouvellement {duree} : {prime}. Paiement par Wave, Orange Money, MTN MoMo, Moov Money ou en agence. Répondez à ce message et nous préparons votre attestation. Merci de votre confiance.",
    today: "Bonjour {nom}, c'est {agence}. L'assurance de votre {vehicule} ({immat}) expire aujourd'hui. Pour rester couvert sans interruption, renouvelez dès maintenant : {duree} = {prime}. Paiement par Wave, Orange Money, MTN MoMo, Moov Money ou en agence. Nous restons à votre disposition.",
    after: "Bonjour {nom}, c'est {agence}. L'assurance de votre {vehicule} ({immat}) est expirée depuis le {date}. Rouler sans assurance vous expose à des sanctions en cas de contrôle ou d'accident. Renouvellement {duree} : {prime}. Répondez à ce message, nous nous occupons de tout.",
    sms: "{agence} : l'assurance de votre {vehicule} {immat} {etat} le {date}. Renouvellement {duree} : {prime}. Appelez le {telephone}.",
    devis: "Bonjour {nom}, voici votre devis {agence} pour votre {vehicule} ({immat}) : {duree} = {prime} TTC, responsabilité civile. Paiement par Wave, Orange Money, MTN MoMo, Moov Money ou en agence. Dites-nous quand vous souhaitez démarrer.",
    merci: "Bonjour {nom}, merci de votre confiance. Votre {vehicule} ({immat}) est assuré jusqu'au {date} inclus. Contrat n° {contrat}. Vérifiez votre attestation ici : {lien} — {agence}"
  };
  var TEMPLATE_LABELS = {
    before: "Avant l'échéance", today: "Le jour de l'échéance", after: "Après l'échéance",
    sms: "SMS (court)", devis: "Envoi d'un devis", merci: "Après un paiement"
  };
  var VARIABLES = ["{nom}", "{vehicule}", "{immat}", "{date}", "{delai}", "{etat}", "{duree}", "{prime}", "{contrat}", "{lien}", "{agence}", "{telephone}", "{agent}"];
  function defaultSettings() {
    return {
      agency: { name: "Amas Assurances", tagline: "Assurance automobile", phone: "", whatsapp: "", email: "",
        address: "Abidjan, Côte d'Ivoire", rccm: "", ncc: "", agrement: "" },
      company: { name: "", showOnDocs: false },
      commissionRate: 0.10,
      remitDays: 30,
      reminderDays: [30, 15, 7, 3, 1],
      lockMinutes: 10,
      agentScope: "all",
      templates: JSON.parse(JSON.stringify(TEMPLATES)),
      email: { auto: true, senderName: "Amas Assurances", replyTo: "", signature: "L'équipe Amas Assurances",
        beforeDays: [30, 15, 7, 1], afterDays: [3, 15, 30], events: { echeance: true, contrat: true, sinistre: true, bienvenue: true } },
      emailTemplates: {}
    };
  }
  function mergeSettings(s) {
    var d = defaultSettings(); s = s || {};
    return {
      agency: Object.assign(d.agency, s.agency || {}),
      company: Object.assign(d.company, s.company || {}),
      commissionRate: s.commissionRate == null ? d.commissionRate : +s.commissionRate,
      remitDays: +s.remitDays || d.remitDays,
      reminderDays: Array.isArray(s.reminderDays) && s.reminderDays.length ? s.reminderDays : d.reminderDays,
      lockMinutes: s.lockMinutes == null ? d.lockMinutes : +s.lockMinutes,
      agentScope: s.agentScope === "own" ? "own" : "all",
      templates: Object.assign(d.templates, s.templates || {}),
      email: (function (e) {
        var o = Object.assign({}, d.email, e || {});
        o.events = Object.assign({}, d.email.events, (e && e.events) || {});
        o.beforeDays = Array.isArray(o.beforeDays) && o.beforeDays.length ? o.beforeDays : d.email.beforeDays;
        o.afterDays = Array.isArray(o.afterDays) ? o.afterDays : d.email.afterDays;
        o.auto = o.auto !== false;
        return o;
      })(s.email),
      emailTemplates: Object.assign({}, s.emailTemplates || {})
    };
  }

  /* ------------------------------------------------- Messages de relance
     ctx : { client, vehicle, contract, days, price, months, settings, agent, link } */
  function fill(tpl, ctx) {
    var s = ctx.settings || defaultSettings(), a = s.agency || {};
    var v = ctx.vehicle || {}, c = ctx.contract || {}, days = ctx.days;
    var map = {
      nom: CI.greetName(ctx.client) || "cher client",
      vehicule: (((v.brand || "") + " " + (v.model || "")).trim()) || "véhicule",
      immat: v.plate || "",
      date: c.endDate ? CI.fdate(c.endDate) : "",
      delai: days == null ? "" : days === 0 ? "aujourd'hui" : days === 1 ? "demain" : days > 1 ? "dans " + days + " jours" : "il y a " + (-days) + (days === -1 ? " jour" : " jours"),
      etat: days != null && days < 0 ? "a expiré" : "expire",
      duree: (ctx.months || c.months || "") + " mois",
      prime: CI.fcfa(ctx.price != null ? ctx.price : c.price),
      contrat: c.number || "",
      lien: ctx.link || "",
      agence: a.name || "Amas Assurances", cabinet: a.name || "Amas Assurances",
      telephone: CI.phone.format(a.phone || a.whatsapp || ""),
      agent: ctx.agent ? ctx.agent.name : ""
    };
    if (ctx.extra) Object.keys(ctx.extra).forEach(function (k) { map[k] = ctx.extra[k] == null ? "" : String(ctx.extra[k]); });
    return String(tpl || "").replace(/\{(\w+)\}/g, function (m, k) { return map[k] != null ? map[k] : m; })
      .replace(/\s+\(\)/g, "").replace(/ {2,}/g, " ").trim();
  }
  // Modèle adapté au nombre de jours restants et au canal
  function templateKey(days, channel) {
    if (channel === "sms") return "sms";
    return days == null ? "before" : days < 0 ? "after" : days === 0 ? "today" : "before";
  }
  function relanceMessage(ctx, channel) {
    var t = (ctx.settings || defaultSettings()).templates || TEMPLATES;
    var key = templateKey(ctx.days, channel);
    return fill(t[key] || TEMPLATES[key], ctx);
  }

  /* ------------------------------------------------------- Journal d'activité */
  var AUDIT = {
    connexion: "Connexion", deconnexion: "Déconnexion", verrouillage: "Verrouillage",
    "client.create": "Client créé", "client.update": "Client modifié", "client.delete": "Client supprimé",
    "vehicle.create": "Véhicule ajouté", "vehicle.update": "Véhicule modifié", "vehicle.delete": "Véhicule supprimé",
    vente: "Vente", reprise: "Reprise de contrat", "contract.refs": "Références du contrat", "contract.cancel": "Contrat annulé",
    "contract.lost": "Contrat marqué perdu", "contract.unlost": "Contrat remis en suivi",
    relance: "Relance", note: "Note", "claim.create": "Sinistre déclaré", "claim.status": "Sinistre mis à jour", "claim.ref": "Référence sinistre",
    "remittance.create": "Reversement enregistré", "settings.update": "Paramètres modifiés",
    "staff.create": "Compte créé", "staff.update": "Compte modifié", "staff.password": "Mot de passe changé",
    "staff.2fa.on": "Double authentification activée", "staff.2fa.off": "Double authentification désactivée",
    export: "Export de données", impression: "Impression", import: "Import de clients",
    email: "E-mail envoyé", "email.auto": "E-mails automatiques", "email.info": "Message d'information", "request.update": "Demande client traitée",
    // Écritures que seule la base de production consigne
    "connexion.refusee": "Connexion refusée", "client.merge": "Fiches client fusionnées",
    "contract.update": "Contrat corrigé", "contract.delete": "Contrat supprimé",
    "payment.create": "Paiement encaissé", "payment.update": "Paiement modifié", "payment.delete": "Paiement supprimé",
    "remittance.update": "Reversement modifié", "remittance.delete": "Reversement supprimé"
  };
  // Familles d'actions pour le filtre du journal
  var AUDIT_GROUPS = [["", "Toutes les actions"], ["acces", "Connexions et verrouillages"], ["client", "Clients et véhicules"], ["contrat", "Ventes et contrats"],
    ["relance", "Relances, e-mails et demandes"], ["sinistre", "Sinistres"], ["finance", "Paiements et reversements"], ["admin", "Équipe et paramètres"], ["donnees", "Exports, impressions, imports"]];
  function auditGroup(action) {
    if (/^(connexion|deconnexion|verrouillage|connexion\.refusee)$/.test(action)) return "acces";
    if (/^(client|vehicle)\./.test(action)) return "client";
    if (/^(vente|reprise)$|^contract\./.test(action)) return "contrat";
    if (/^(relance|note|email|email\.auto|email\.info|request\.update)$/.test(action)) return "relance";
    if (/^claim\./.test(action)) return "sinistre";
    if (/^(remittance|payment)\./.test(action)) return "finance";
    if (/^(staff|settings)\./.test(action)) return "admin";
    return "donnees";
  }
  // Détail lisible d'une ligne du journal (texte brut, à échapper à l'affichage)
  function auditText(a) {
    var d = a.detail || {}, n = function (x) { return new Intl.NumberFormat("fr-FR").format(Math.round(+x || 0)); };
    switch (a.action) {
      case "vente": return [d.client, d.immat, d.contrat, d.mois ? d.mois + " mois" : "", d.montant ? n(d.montant) + " FCFA" : "", d.renouvellement ? "renouvellement" : ""].filter(Boolean).join(" · ");
      case "reprise": return [d.client, d.immat, d.contrat, d.echeance ? "échéance " + d.echeance : ""].filter(Boolean).join(" · ");
      case "contract.cancel": return [d.contrat, d.motif, d.rembourse ? "prime remboursée" : ""].filter(Boolean).join(" · ");
      case "contract.lost": case "contract.unlost": case "contract.refs": return [d.contrat, d.motif].filter(Boolean).join(" · ");
      case "client.update": return [d.nom, d.champs && d.champs.length ? "champs : " + d.champs.join(", ") : ""].filter(Boolean).join(" · ");
      case "client.create": case "client.delete": return d.nom || "";
      case "vehicle.create": case "vehicle.update": case "vehicle.delete":
        return [d.immat, d.client, d.champs && d.champs.length ? "champs : " + d.champs.join(", ") : ""].filter(Boolean).join(" · ");
      case "client.merge": return [d.conserve, d.fusionne ? "fiche fusionnée : " + d.fusionne : "", d.contrats ? d.contrats + " contrat(s) repris" : ""].filter(Boolean).join(" · ");
      case "contract.update": return [d.contrat, d.champs && d.champs.length ? "champs : " + d.champs.join(", ") : ""].filter(Boolean).join(" · ");
      case "contract.delete": return [d.contrat, d.montant ? n(d.montant) + " FCFA" : ""].filter(Boolean).join(" · ");
      case "payment.create": case "payment.delete": return [d.client, d.montant ? n(d.montant) + " FCFA" : "", d.mode, d.reference].filter(Boolean).join(" · ");
      case "payment.update":
        return [d.montant ? n(d.montant) + " FCFA" : "", d.statut_apres ? "état : " + d.statut_apres : "",
          d.montant_apres != null ? n(d.montant_avant) + " → " + n(d.montant_apres) + " FCFA" : ""].filter(Boolean).join(" · ");
      case "remittance.update": case "remittance.delete":
        return [d.reference, d.montant ? n(d.montant) + " FCFA" : "", d.montant_apres != null ? n(d.montant_avant) + " → " + n(d.montant_apres) + " FCFA" : ""].filter(Boolean).join(" · ");
      case "connexion.refusee": return "compte désactivé";
      case "relance": case "note": return [d.client, CHANNELS[d.canal] || d.canal, (OUTCOMES[d.resultat] || {}).label || d.resultat].filter(Boolean).join(" · ");
      case "claim.create": return [d.client, d.type].filter(Boolean).join(" · ");
      case "claim.status": return d.statut || "";
      case "claim.ref": return d.reference || "";
      case "remittance.create": return [d.reference, d.contrats ? d.contrats + " contrat(s)" : "", d.montant ? n(d.montant) + " FCFA" : ""].filter(Boolean).join(" · ");
      case "settings.update": return d.champs && d.champs.length ? d.champs.join(", ") : "";
      case "staff.create": case "staff.update": return [d.nom, d.role, d.actif === false ? "compte désactivé" : ""].filter(Boolean).join(" · ");
      case "staff.password": return [d.nom, d.par ? "par le " + d.par : ""].filter(Boolean).join(" · ");
      case "staff.2fa.on": case "staff.2fa.off": return d.nom || "";
      case "verrouillage": return d.automatique ? "automatique (inactivité)" : "manuel";
      case "export": case "impression": return [d.objet, d.lignes != null ? d.lignes + " ligne(s)" : "", d.periode].filter(Boolean).join(" · ");
      case "import": return [d.clients != null ? d.clients + " client(s)" : "", d.vehicules != null ? d.vehicules + " véhicule(s)" : "", d.contrats != null ? d.contrats + " contrat(s)" : ""].filter(Boolean).join(" · ");
      case "email": return [d.client, d.type, d.objet].filter(Boolean).join(" · ");
      case "email.info": return [d.destinataires != null ? d.destinataires + " destinataire(s)" : "", d.cible, d.objet].filter(Boolean).join(" · ");
      case "email.auto": return [d.envoyes != null ? d.envoyes + " rappel(s) d'échéance" : "", d.mode].filter(Boolean).join(" · ");
      case "request.update": return [d.client, d.demande, d.etat].filter(Boolean).join(" · ");
      default: return "";
    }
  }

  global.GConf = {
    ROLES: ROLES, can: can, denied: denied, ADMIN_ONLY: ADMIN_ONLY,
    CHANNELS: CHANNELS, OUTCOMES: OUTCOMES, KINDS: KINDS, LOST_REASONS: LOST_REASONS,
    CLAIM_TYPES: CLAIM_TYPES, CLAIM_STEPS: CLAIM_STEPS, CLAIM_CLOSED: CLAIM_CLOSED, CLAIM_CODES: CLAIM_CODES, CLAIM_NOTES: CLAIM_NOTES,
    CHANNEL_LABELS: CHANNEL_LABELS,
    AUDIT: AUDIT, AUDIT_GROUPS: AUDIT_GROUPS, auditGroup: auditGroup, auditText: auditText,
    TEMPLATES: TEMPLATES, TEMPLATE_LABELS: TEMPLATE_LABELS, VARIABLES: VARIABLES,
    defaultSettings: defaultSettings, mergeSettings: mergeSettings, fill: fill, templateKey: templateKey, relanceMessage: relanceMessage
  };
})(typeof window !== "undefined" ? window : globalThis);
