/* ==========================================================================
   Amas Assurances — Intelligence artificielle
   - Dans l'aperçu Claude : capacité « sample » (Claude lit les photos et répond).
   - En production (Supabase) : fonctions serveur ocr-document / ai-assistant.
   - Sinon : pas d'IA — l'interface le dit clairement, rien n'est inventé.
   ========================================================================== */
(function (global) {
  "use strict";
  var UI = global.UI;

  function sampleFn(wait) { return UI.cap("sample", wait || 8000); }

  // Claude peut-il lire des images dans cette vue ? -> { sample, limits } | null
  function imageAI() {
    return sampleFn().then(function (s) {
      if (!s) return null;
      return s.limits().then(function (l) { return l && l.images ? { sample: s, limits: l.images } : null; }, function () { return null; });
    });
  }
  function textAI() { return sampleFn(); }

  // Message clair pour chaque code d'erreur de l'IA ("" = rien à afficher)
  function errorMessage(e) {
    switch (e && e.code) {
      case "cancelled": return "";
      case "not_granted": return "Vous n'avez pas autorisé l'IA. Vous pouvez remplir les informations vous-même.";
      case "sampling_disabled": case "capability_disabled": case "not_declared": case "capability_removed": case "images_unavailable":
        return "L'IA n'est pas disponible dans cette vue.";
      case "rate_limited": return e.reason === "usage_limit"
        ? "La limite d'utilisation de votre compte Claude est atteinte : la lecture automatique reviendra quand elle sera réinitialisée."
        : "L'IA reçoit trop de demandes en ce moment.";
      case "image_rejected": return "Photo refusée (format ou taille). Reprenez la photo en JPEG ou PNG.";
      case "session_expired": return "Session Claude expirée : reconnectez-vous puis réessayez.";
      case "refused": return "L'IA n'a pas pu traiter cette demande.";
      case "invalid_json": return "Réponse de l'IA illisible. Réessayez avec une photo plus nette.";
      default: return "L'analyse a échoué (connexion). Réessayez.";
    }
  }
  // Après un refus « trop de demandes », on laisse souffler la plateforme : aucun appel
  // n'est envoyé pendant ce délai (sinon chaque nouvel essai prolonge le blocage).
  var coolUntil = 0, coolReason = null;
  function cooldown() { return Math.max(0, coolUntil - Date.now()); }
  function fail(e) {
    if (e && e.code === "rate_limited") {
      coolReason = e.reason || null;
      coolUntil = Math.max(coolUntil, Date.now() + (e.reason === "usage_limit" ? 60000 : 20000));
    }
    var err = new Error(errorMessage(e)); err.code = e && e.code; err.reason = e && e.reason; throw err;
  }
  // Refus local pendant le délai : même message, sans toucher à la plateforme
  function cooling() {
    var err = new Error(errorMessage({ code: "rate_limited", reason: coolReason }));
    err.code = "rate_limited"; err.reason = coolReason; err.local = true; err.wait = cooldown();
    return Promise.reject(err);
  }

  /* ------------------------------------------------------- Carte grise */
  function normFuel(v) {
    var s = String(v || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (/diesel|gasoil|gazole|^go$/.test(s)) return "Diesel";
    if (/hybri|^eh$|^ee$/.test(s)) return "Hybride";
    if (/electr|^el$/.test(s)) return "Électrique";
    if (/essence|petrol|super|plomb|^es$/.test(s)) return "Essence";
    return null;
  }
  // Usage indiqué sur la carte -> mots utilisés pour choisir la fiche tarifaire Amas
  function normUsage(v) {
    var s = String(v || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
    if (!s || s === "null") return null;
    if (/taxi/.test(s)) return "taxi";
    if (/personne|voyageur|commun/.test(s)) return "transport de personnes";
    if (/public|tiers|autrui/.test(s)) return "transport public de marchandises";
    if (/propre|commerc|profession|marchandise/.test(s)) return "propre compte";
    if (/priv|perso|tourisme/.test(s)) return "privé";
    return null;
  }
  var KINDS = ["voiture", "utilitaire", "deux-roues"];
  var CARD_FIELDS = ["brand", "model", "year", "plate", "vin", "power", "fuel", "genre", "vehicleKind", "usage",
    "payloadKg", "grossWeightKg", "emptyWeightKg", "engineCc", "owner"];
  var SIDE_NAME = { recto: "recto", verso: "verso" };

  // sides : faces envoyées, dans l'ordre des images (["recto"], ["verso"], ["recto", "verso"])
  function cleanCard(raw, sides) {
    raw = raw && typeof raw === "object" ? raw : {};
    sides = sides && sides.length ? sides : ["recto"];
    var str = function (v) { var s = String(v == null ? "" : v).trim(); return s && s.toLowerCase() !== "null" ? s.slice(0, 60) : null; };
    var int = function (v) { var n = parseInt(String(v == null ? "" : v).replace(/[^0-9]/g, ""), 10); return isFinite(n) && n > 0 ? n : null; };
    // premier nombre lu (« 1 500 kg » -> 1500, « 125 cm3 » -> 125)
    var num = function (v) { var n = typeof v === "number" ? Math.round(v) : parseInt(String(v == null ? "" : v).replace(/[\s\u00a0\u202f.]/g, ""), 10); return isFinite(n) && n > 0 ? n : null; };
    var kg = function (v) { var n = num(v); return n && n >= 50 && n <= 80000 ? n : null; };
    var cc = num(raw.engineCc);
    var kind = String(raw.vehicleKind || "").toLowerCase();
    var genre = str(raw.genre);
    var year = int(raw.year), maxYear = new Date().getFullYear() + 1;
    var vin = str(raw.vin); vin = vin ? vin.replace(/[\s-]/g, "").toUpperCase() : null;
    var power = int(raw.fiscalPower != null ? raw.fiscalPower : raw.power);
    var brand = str(raw.brand);
    if (brand && brand === brand.toUpperCase() && brand.length > 3) brand = brand.charAt(0) + brand.slice(1).toLowerCase();
    var isCard = raw.isRegistrationCard !== false;
    // Faces qui ne montrent pas une carte grise (numéros d'image 1, 2… -> "recto"/"verso")
    var notCard = [];
    (Array.isArray(raw.notCardImages) ? raw.notCardImages : []).forEach(function (n) {
      var side = sides[(parseInt(n, 10) || 0) - 1];
      if (side && notCard.indexOf(side) < 0) notCard.push(side);
    });
    if (!isCard) notCard = sides.slice();
    return {
      isCard: isCard && notCard.length < sides.length,
      notCard: notCard,
      brand: brand, model: str(raw.model),
      year: year && year >= 1950 && year <= maxYear ? year : null,
      plate: str(raw.plate) ? str(raw.plate).toUpperCase() : null,
      vin: vin && vin.length >= 8 && vin.length <= 20 ? vin : null,
      power: power && power <= 60 ? power : null,
      fuel: normFuel(raw.fuel),
      genre: genre ? genre.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12) || null : null,
      vehicleKind: KINDS.indexOf(kind) >= 0 ? kind : null,
      usage: normUsage(raw.usage),
      payloadKg: kg(raw.payloadKg),
      grossWeightKg: kg(raw.grossWeightKg),
      emptyWeightKg: kg(raw.emptyWeightKg),
      engineCc: cc && cc >= 20 && cc <= 3000 ? cc : null,
      owner: str(raw.ownerName),
      notes: str(raw.notes)
    };
  }
  // Réunit les lectures faites face par face (quand la vue n'accepte qu'une image par appel)
  function mergeCards(list) {
    var out = { isCard: false, notCard: [], notes: null };
    var notes = [];
    list.forEach(function (r) {
      if (r.isCard) out.isCard = true;
      r.notCard.forEach(function (s) { if (out.notCard.indexOf(s) < 0) out.notCard.push(s); });
      CARD_FIELDS.forEach(function (k) { if (out[k] == null && r[k] != null) out[k] = r[k]; });
      if (r.notes) notes.push(r.notes);
    });
    CARD_FIELDS.forEach(function (k) { if (out[k] === undefined) out[k] = null; });
    out.notes = notes.join(" · ") || null;
    return out;
  }

  function cardPrompt(sides) {
    var head = sides.length > 1 ? [
      "Tu lis les " + sides.length + " photos d'une même carte grise (certificat d'immatriculation) d'un véhicule, délivrée dans un pays d'Afrique francophone (Côte d'Ivoire, Sénégal, Cameroun, Mali, Burkina Faso, Bénin, Togo, Guinée, Niger, Gabon, Congo…) ou en France.",
      sides.map(function (s, i) { return "Image " + (i + 1) + " : le " + SIDE_NAME[s] + " de la carte grise."; }).join("\n"),
      "Les informations sont réparties sur les deux faces : combine-les pour donner un seul résultat. Les faces ont pu être inversées : prends chaque information là où elle se trouve. Si une même information diffère d'une face à l'autre, garde la plus lisible et signale-le dans notes."
    ] : [
      "Tu lis la photo d'une face (le " + SIDE_NAME[sides[0]] + ") d'une carte grise (certificat d'immatriculation) d'un véhicule, délivrée dans un pays d'Afrique francophone (Côte d'Ivoire, Sénégal, Cameroun, Mali, Burkina Faso, Bénin, Togo, Guinée, Niger, Gabon, Congo…) ou en France.",
      "L'autre face n'est pas fournie : ne remplis que ce qui est lisible sur cette photo."
    ];
    return head.concat([
      "Réponds UNIQUEMENT avec un objet JSON de cette forme (types indiqués) :",
      '{"isRegistrationCard": boolean, "notCardImages": number[], "brand": string|null, "model": string|null, "year": number|null, "plate": string|null, "vin": string|null, "fiscalPower": number|null, "fuel": "Essence"|"Diesel"|"Hybride"|"Électrique"|null, "genre": string|null, "vehicleKind": "voiture"|"utilitaire"|"deux-roues"|null, "usage": "privé"|"propre compte"|"transport public de marchandises"|"transport de personnes"|"taxi"|null, "payloadKg": number|null, "grossWeightKg": number|null, "emptyWeightKg": number|null, "engineCc": number|null, "ownerName": string|null, "notes": string}',
      "Règles :",
      "- isRegistrationCard : true si au moins une image montre une carte grise (recto ou verso).",
      "- notCardImages : les numéros des images (1, 2…) qui ne montrent PAS une carte grise ; [] si toutes en montrent une.",
      "- brand : la marque (champ D.1 ou « Marque »), écrite avec une majuscule initiale (« Toyota », pas « TOYOTA »).",
      "- model : la dénomination commerciale, le modèle ou le type (champ D.3, « Type », « Modèle »).",
      "- year : l'année de première mise en circulation (champ B ou « Date de 1re mise en circulation »).",
      "- plate : le numéro d'immatriculation (champ A) tel qu'il est écrit.",
      "- vin : le numéro d'identification, de série ou de châssis (champ E), en général 17 caractères.",
      "- fiscalPower : la puissance fiscale en CV (champ P.6 ou « Puissance fiscale »), nombre entier.",
      "- fuel : ES = Essence ; GO, GAZOLE, GASOIL = Diesel ; EH, EE = Hybride ; EL = Électrique.",
      "- genre : le genre du véhicule tel qu'il est écrit (champ J.1 ou « Genre ») : VP (voiture particulière), CTTE (camionnette), CAM (camion), TRR (tracteur routier), MTL ou MTT (motocyclette), CL (cyclomoteur), TCP (transport en commun)…",
      "- vehicleKind : « voiture » pour une voiture particulière, « utilitaire » pour une camionnette, un pick-up, un camion ou un tracteur, « deux-roues » pour une moto, un scooter ou un cyclomoteur.",
      "- usage : l'usage indiqué sur la carte : « privé », « propre compte », « transport public de marchandises », « transport de personnes » ou « taxi » ; null s'il n'est pas indiqué.",
      "- payloadKg : la charge utile en kg (« CU » ou « Charge utile »), nombre entier.",
      "- grossWeightKg : le poids total autorisé en charge en kg (champ F.2 ou « PTAC »), nombre entier.",
      "- emptyWeightKg : le poids à vide en kg (champ G.1, « PV » ou « Poids à vide »), nombre entier.",
      "- engineCc : la cylindrée en cm³ (champ P.1 ou « Cylindrée »), nombre entier.",
      "- ownerName : le nom du titulaire.",
      "- Mets null pour tout champ illisible ou absent. N'invente jamais une valeur.",
      "- Si aucune image n'est une carte grise, mets isRegistrationCard à false et décris en quelques mots ce qu'elles montrent dans notes.",
      "- notes : une courte remarque utile en français (ex. « verso flou », « reflet sur le numéro de châssis »), sinon une chaîne vide."
    ]).join("\n");
  }

  // Lit une carte grise à partir de ses faces, en UN seul appel quand c'est possible.
  // faces : [{ side: "recto"|"verso", blob }] (ou un Blob seul = recto)
  // opts.signal pour annuler ; opts.tier = "quick" pour une relecture plus légère.
  // -> { fields: {...} | null, source: "claude"|"server"|"none", sides: [...] }
  function readVehicleCard(faces, opts) {
    opts = opts || {};
    if (!Array.isArray(faces)) faces = [{ side: "recto", blob: faces }];
    faces = faces.filter(function (f) { return f && f.blob; }).slice(0, 2);
    var sides = faces.map(function (f) { return f.side === "verso" ? "verso" : "recto"; });
    if (!faces.length) return Promise.resolve({ fields: null, source: "none", sides: sides });
    return imageAI().then(function (ai) {
      if (ai) {
        if (cooldown()) return cooling();
        var ask = function (idx) {
          var s = idx.map(function (i) { return sides[i]; });
          var o = { images: idx.map(function (i) { return faces[i].blob; }), modelTier: opts.tier === "quick" ? "quick" : "default" };
          if (opts.signal) o.signal = opts.signal;
          return ai.sample.json(cardPrompt(s), o).then(function (raw) { return cleanCard(raw, s); }, fail);
        };
        var all = faces.map(function (f, i) { return i; });
        // Les deux faces dans le même appel si la vue le permet, sinon une face après l'autre
        var read = (ai.limits.maxCount || 1) >= faces.length ? ask(all) :
          all.reduce(function (p, i) {
            return p.then(function (list) { return ask([i]).then(function (r) { return list.concat([r]); }); });
          }, Promise.resolve([])).then(mergeCards);
        return read.then(function (fields) { return { fields: fields, source: "claude", sides: sides }; });
      }
      var DB = global.DB;
      if (DB && DB.mode === "supabase" && DB.ocrVehicleCard) {
        return DB.ocrVehicleCard(faces).then(function (r) {
          if (!r || r.simulated) return { fields: null, source: "none", sides: sides };
          return { fields: cleanCard(r, sides), source: "server", sides: sides };
        });
      }
      return { fields: null, source: "none", sides: sides };
    });
  }

  /* ------------------------------------------------- Photos de dégâts */
  function analyzeDamage(images, ctx) {
    return imageAI().then(function (ai) {
      if (!ai) return null;
      if (cooldown()) return cooling();
      var list = images.slice(0, Math.max(1, ai.limits.maxCount || 1));
      var prompt = [
        "Tu es expert en sinistres automobiles pour Amas Assurances.",
        "Voici " + list.length + " photo(s) envoyée(s) par un assuré pour un sinistre de type « " + (ctx.type || "non précisé") + " ».",
        "Véhicule déclaré : " + (ctx.vehicle || "non précisé") + ".",
        "Description de l'assuré : « " + (ctx.description || "(aucune)") + " ».",
        "Réponds UNIQUEMENT avec un objet JSON :",
        '{"vehicleVisible": boolean, "summary": string, "severity": "légère"|"moyenne"|"importante"|"indéterminée", "damagedParts": string[], "consistentWithDescription": boolean|null, "advice": string}',
        "- summary : une ou deux phrases en français décrivant les dégâts visibles.",
        "- damagedParts : liste courte des éléments endommagés (ex. « pare-chocs arrière »).",
        "- consistentWithDescription : les dégâts correspondent-ils à la description ? null si la description est vide.",
        "- advice : un conseil pratique court (ex. autre angle à photographier, constat amiable).",
        "- N'invente rien : si les photos ne montrent ni véhicule ni dégât, dis-le."
      ].join("\n");
      return ai.sample.json(prompt, { images: list, modelTier: "default" }).then(function (r) {
        r = r && typeof r === "object" ? r : {};
        var sev = ["légère", "moyenne", "importante", "indéterminée"].indexOf(r.severity) >= 0 ? r.severity : "indéterminée";
        return {
          vehicleVisible: r.vehicleVisible !== false,
          summary: String(r.summary || "").slice(0, 400),
          severity: sev,
          parts: Array.isArray(r.damagedParts) ? r.damagedParts.slice(0, 8).map(function (p) { return String(p).slice(0, 60); }) : [],
          consistent: typeof r.consistentWithDescription === "boolean" ? r.consistentWithDescription : null,
          advice: String(r.advice || "").slice(0, 300),
          analysedAt: new Date().toISOString(),
          photos: list.length
        };
      }, fail);
    });
  }

  /* --------------------------------------------------- Assistant (chat) */
  var ACTIONS = {
    devis: ["#quote", "Faire un devis"], sinistre: ["#claim-new", "Déclarer un sinistre"], contrats: ["#contracts", "Mes contrats"],
    vehicules: ["#vehicles", "Mes véhicules"], parrainage: ["#referral", "Parrainage"], paiements: ["#payments", "Mes paiements"],
    profil: ["#profile", "Mon profil"]
  };
  function rules(ctx) {
    return [
      "Tu es l'assistant virtuel d'Amas Assurances, plateforme d'assurance automobile 100 % en ligne en Afrique francophone.",
      "Ton : chaleureux, clair, concis. Réponds dans la langue de l'utilisateur (français par défaut). 6 phrases maximum, en texte simple, sans Markdown ni astérisques.",
      "Amas Assurances est le seul assureur de la plateforme. Garantie souscrite en ligne : responsabilité civile automobile (obligatoire), avec défense et recours, et individuelle personnes transportées pour les voitures particulières.",
      "Tarifs : fiche officielle Amas, prime TTC (taxe 14,5 %, CEDEAO et FGA compris). Voiture particulière : selon la puissance fiscale et l'énergie (essence ou diesel). Transport pour propre compte et transport public de marchandises : selon la charge utile. Deux-roues : selon la cylindrée. Durée de 1 à 12 mois (6 ou 12 mois pour les deux-roues). Les taxis et le transport de personnes ne sont pas encore tarifés en ligne : contacter Amas Assurances.",
      "Paiement Orange Money, MTN MoMo, Moov Money, Wave, Visa, Mastercard.",
      "Souscription : ajouter le véhicule (photos du recto et du verso de la carte grise, lues par l'IA) : le tarif Amas s'affiche aussitôt ; choisir la durée, payer, recevoir l'attestation PDF avec QR code de vérification.",
      "Sinistre : décrire l'accident, ajouter photos/vidéos et le lieu, envoyer ; suivi en temps réel. Renouvellement en un clic depuis le contrat ; rappels avant l'échéance.",
      "Pour un prix, cite uniquement le tarif Amas indiqué dans les données du client ; sinon invite à scanner la carte grise. N'invente jamais un montant. Ne donne jamais de conseil juridique définitif.",
      "Données du client connecté (à utiliser pour répondre à ses questions personnelles) :",
      ctx,
      "Si une action de l'application aide l'utilisateur, termine ta réponse par une dernière ligne exactement de la forme « ACTIONS: mot1, mot2 » avec au plus 2 mots parmi : devis, sinistre, contrats, vehicules, parrainage, paiements, profil. Sinon, n'ajoute pas cette ligne."
    ].join("\n");
  }
  // turns : [{role:"user"|"assistant", content}] (se termine par un tour utilisateur)
  function chat(turns, ctx, onText, signal) {
    return textAI().then(function (s) {
      if (!s) return null;
      if (cooldown()) return cooling();
      var input = [{ role: "user", content: rules(ctx) }].concat(turns.slice(-12));
      return s(input, { onText: onText, signal: signal, cache: false, modelTier: "quick" })
        .then(function (r) { return r.text; }, fail);
    });
  }
  // Sépare le texte et les actions proposées
  function splitActions(text) {
    var lines = String(text || "").split("\n"), actions = [];
    var last = lines.length ? lines[lines.length - 1].trim() : "";
    var m = /^ACTIONS?\s*:\s*(.+)$/i.exec(last);
    if (m) {
      lines.pop();
      m[1].split(/[,;]/).forEach(function (w) {
        var k = w.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
        if (ACTIONS[k] && actions.indexOf(k) < 0) actions.push(k);
      });
    }
    return { text: lines.join("\n").replace(/\*\*/g, "").trim(), actions: actions.slice(0, 2).map(function (k) { return { href: ACTIONS[k][0], label: ACTIONS[k][1] }; }) };
  }

  global.AI = { imageAI: imageAI, textAI: textAI, readVehicleCard: readVehicleCard, analyzeDamage: analyzeDamage,
    chat: chat, splitActions: splitActions, errorMessage: errorMessage, cooldown: cooldown, _cleanCard: cleanCard };
})(window);
