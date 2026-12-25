/* ==========================================================================
   Amas Assurances — Gestion : portefeuille de démonstration (window.GSeed)
   Clients, véhicules, contrats, encaissements et relances fictifs, datés par
   rapport à aujourd'hui pour que chaque écran ait de quoi montrer.
   Les numéros de téléphone (07 00…, 05 00…, 01 00…) ne sont pas attribués.
   ========================================================================== */
(function (global) {
  "use strict";
  var CI = global.CI;

  function lcg(seed) { var s = seed >>> 0; return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
  var A = "u_agent", M = "u_agent2", G = "u_admin";

  /* Clients : [civilité, nom, prénoms, opérateur, commune, profession, source, gestionnaire, véhicules, options]
     Véhicule : [catégorie, marque, modèle, année, immatriculation, valeur (CV | kg | cm³), énergie, contrat]
     Contrat  : e = jours avant l'échéance (négatif = expiré), s = jours avant la prise d'effet (0 = vendu aujourd'hui),
                (s négatif = vendu il y a |s| jours), m = durée en mois, h = contrats précédents, p = paiement,
                lost = motif de perte, reprise = contrat suivi sans encaissement */
  var PEOPLE = [
    ["M.", "Kouassi", "Yao Serge", "07", "Yopougon", "Commerçant", "Recommandation", A,
      [["vp", "Toyota", "Corolla", 2015, "5412 HT 01", 8, "Essence", { e: -12, m: 3, h: 3, p: "wave" }]],
      { rel: [[-15, "whatsapp", "envoye", "Rappel d'échéance envoyé."], [-9, "appel", "injoignable", "Ne décroche pas, deux tentatives."], [-2, "appel", "promesse", "Passe payer à l'agence en fin de semaine.", 0]] }],
    ["Mme", "Koné", "Mariam", "05", "Abobo", "Couturière", "Passage à l'agence", A,
      [["vp", "Suzuki", "Alto", 2018, "8834 JK 01", 4, "Essence", { e: -6, m: 1, h: 5, p: "orange" }]],
      { rel: [[-8, "whatsapp", "envoye", "Message de rappel envoyé."]], note: "Paie chaque mois par Orange Money, en début de mois." }],
    ["M.", "Bamba", "Souleymane", "01", "Adjamé", "Commerçant", "Démarchage", M,
      [["cyclo", "Apsonic", "AP125", 2022, "2207 MT 01", 125, "Essence", { e: -3, m: 6, h: 1, p: "especes" }]],
      { rel: [[-1, "appel", "rappeler", "En déplacement à Bouaké, demande à être rappelé.", 1]] }],
    ["M.", "N'Guessan", "Kouakou Hervé", "07", "Cocody", "Informaticien", "Site internet", M,
      [["vp", "Hyundai", "Tucson", 2020, "1190 LB 01", 8, "Diesel", { e: -1, m: 12, h: 1, p: "wave" }]], { email: true }],
    ["Mme", "Diabaté", "Fanta", "05", "Treichville", "Restauratrice", "Recommandation", A,
      [["vp", "Kia", "Picanto", 2017, "6621 HN 01", 5, "Essence", { e: -21, m: 3, h: 2, p: "mtn" }]],
      { rel: [[-25, "whatsapp", "envoye", "Rappel envoyé avant l'échéance."], [-18, "appel", "injoignable", "Messagerie."], [-10, "sms", "envoye", "SMS de relance."]] }],
    ["M.", "Touré", "Lassina", "07", "Koumassi", "Mécanicien", "Passage à l'agence", A,
      [["tpc", "Toyota", "Hilux", 2012, "3098 FR 01", 1000, "Diesel", { e: -45, m: 6, h: 1, p: "especes" }]],
      { rel: [[-40, "appel", "injoignable", "Numéro éteint."], [-28, "appel", "injoignable", "Toujours injoignable."]] }],
    ["M.", "Sanogo", "Bakary", "01", "Port-Bouët", "Chauffeur", "Ancien client", A,
      [["vp", "Renault", "Logan", 2014, "7745 GS 01", 6, "Essence", { e: -30, m: 3, h: 1, p: "especes", lost: "Véhicule vendu" }]],
      { rel: [[-26, "appel", "refus", "A vendu le véhicule, rachètera en début d'année."]] }],
    ["Mme", "Ehui", "Ama Sandrine", "07", "Bingerville", "Secrétaire", "Facebook", M,
      [["vp", "Peugeot", "208", 2016, "4410 HP 01", 6, "Essence", { e: -58, m: 6, h: 0, p: "wave", lost: "Parti chez un autre assureur" }]], {}],
    ["M.", "Ouattara", "Drissa", "07", "Marcory", "Transitaire", "Recommandation", M,
      [["vp", "Toyota", "RAV4", 2019, "9056 KZ 01", 10, "Essence", { e: 0, m: 12, h: 2, p: "wave" }]],
      { rel: [[-7, "whatsapp", "envoye", "Rappel envoyé."], [-2, "appel", "promesse", "Renouvelle pour 12 mois, paiement par Wave.", 0]], email: true }],
    ["Mme", "Yao", "Adjoua Clarisse", "05", "Yopougon", "Institutrice", "Passage à l'agence", A,
      [["vp", "Hyundai", "i10", 2019, "2873 KM 01", 5, "Essence", { e: 0, m: 1, h: 4, p: "orange" }]], {}],
    ["M.", "Coulibaly", "Seydou", "01", "Abobo", "Livreur", "Démarchage", M,
      [["cyclo", "Haojue", "HJ110", 2021, "5530 MS 01", 110, "Essence", { e: 1, m: 6, h: 2, p: "especes" }]], {}],
    ["M.", "Gnagne", "Marius", "07", "Songon", "Planteur", "Recommandation", A,
      [["tpc", "Mitsubishi", "L200", 2016, "1267 HV 01", 1000, "Diesel", { e: 2, m: 3, h: 2, p: "especes" }]],
      { rel: [[-1, "appel", "promesse", "Envoie son neveu payer demain matin.", 1]] }],
    ["Mme", "Kouamé", "Affoué Béatrice", "07", "Cocody", "Pharmacienne", "Recommandation", M,
      [["vp", "Mercedes-Benz", "C200", 2018, "3345 KT 01", 11, "Essence", { e: 3, m: 12, h: 1, p: "virement" }]],
      { rel: [[-4, "whatsapp", "envoye", "Rappel envoyé, message lu."]], email: true }],
    ["M.", "Konan", "Kouadio Hervé", "05", "Plateau", "Comptable", "Site internet", A,
      [["vp", "Peugeot", "301", 2020, "6602 LC 01", 7, "Essence", { e: 5, m: 6, h: 1, p: "wave" }]],
      { rel: [[-2, "whatsapp", "envoye", "Rappel envoyé."]] }],
    ["M.", "Soro", "Nagnin", "01", "Anyama", "Enseignant", "Passage à l'agence", M,
      [["vp", "Renault", "Duster", 2018, "8120 JV 01", 6, "Diesel", { e: 6, m: 3, h: 3, p: "moov" }]], {}],
    ["Mlle", "Aka", "Brou Christelle", "07", "Marcory", "Commerciale", "WhatsApp", A,
      [["vp", "Kia", "Rio", 2021, "4478 LH 01", 6, "Essence", { e: 7, m: 12, h: 0, p: "wave" }]], { email: true }],
    ["M.", "Dosso", "Mamadou", "05", "Adjamé", "Grossiste", "Démarchage", A,
      [["tpc", "Isuzu", "NQR", 2014, "2291 GT 01", 3500, "Diesel", { e: 9, m: 6, h: 1, p: "especes" }]], {}],
    ["M.", "Zadi", "Gbaka Lucien", "07", "Yopougon", "Retraité", "Ancien client", M,
      [["vp", "Toyota", "Yaris", 2012, "7003 FK 01", 6, "Essence", { e: 11, m: 3, h: 4, p: "especes" }]], { note: "Préfère être appelé le matin." }],
    ["M.", "Tra Bi", "Zah Emmanuel", "05", "Koumassi", "Électricien", "Passage à l'agence", A,
      [["vp", "Nissan", "Almera", 2015, "5589 HB 01", 7, "Essence", { e: 14, m: 1, h: 6, p: "orange" }]], {}],
    ["Mme", "Assi", "Chiadon Edwige", "07", "Cocody", "Avocate", "Recommandation", M,
      [["vp", "Honda", "CR-V", 2020, "1834 LD 01", 10, "Essence", { e: 16, m: 12, h: 2, p: "cheque" }]], { email: true }],
    ["M.", "Fofana", "Abou", "01", "Attécoubé", "Commerçant", "Démarchage", A,
      [["vp", "Suzuki", "Dzire", 2019, "9917 KP 01", 5, "Essence", { e: 19, m: 6, h: 1, p: "mtn" }]], {}],
    ["M.", "Kacou", "Ange Désiré", "07", "Port-Bouët", "Agent de transit", "Recommandation", M,
      [["vp", "Mazda", "3", 2014, "3320 GZ 01", 8, "Essence", { e: 22, m: 3, h: 2, p: "wave" }]], {}],
    ["M.", "Diomandé", "Vassiriki", "05", "Abobo", "Chauffeur", "Passage à l'agence", A,
      [["cyclo", "TVS", "HLX 125", 2023, "6408 MV 01", 125, "Essence", { e: 25, m: 12, h: 0, p: "especes" }]], {}],
    ["Mme", "Brou", "Amenan Nadège", "07", "Bingerville", "Infirmière", "Facebook", M,
      [["vp", "Hyundai", "Accent", 2017, "2756 JD 01", 7, "Essence", { e: 28, m: 6, h: 1, p: "orange" }]], {}],
    ["M.", "Koffi", "N'Dri Pascal", "07", "Grand-Bassam", "Hôtelier", "Recommandation", G,
      [["vp", "Ford", "Ranger", 2019, "8841 KX 01", 9, "Diesel", { e: 30, m: 12, h: 1, p: "virement" }]], { email: true }],
    ["M.", "Yéo", "Tiémoko", "01", "Yopougon", "Fonctionnaire", "Passage à l'agence", A,
      [["vp", "Toyota", "Corolla", 2010, "4127 ES 01", 7, "Essence", { s: -2, m: 3, h: 2, p: "especes" }]], {}],
    ["Mme", "Goli", "Lou Tina", "07", "Cocody", "Cadre de banque", "Site internet", M,
      [["vp", "Kia", "Sportage", 2022, "5063 LM 01", 9, "Essence", { s: -4, m: 12, h: 0, p: "wave" }]], { email: true }],
    ["M.", "Adou", "Kouamé Roland", "05", "Marcory", "Architecte", "Recommandation", M,
      [["vp", "Peugeot", "3008", 2019, "7290 KR 01", 8, "Diesel", { s: -6, m: 12, h: 1, p: "virement" }]], { email: true }],
    ["M.", "Bakayoko", "Issouf", "01", "Adjamé", "Livreur", "Démarchage", A,
      [["cyclo", "Bajaj", "Boxer 150", 2022, "1975 MT 01", 150, "Essence", { s: -8, m: 6, h: 1, p: "especes" }]], {}],
    ["Mme", "N'Da", "Akissi Rosine", "05", "Treichville", "Commerçante", "Passage à l'agence", A,
      [["vp", "Suzuki", "Swift", 2020, "3681 LA 01", 5, "Essence", { s: -9, m: 12, h: 1, p: "orange" }]], {}],
    ["M.", "Essis", "Yapo Fabrice", "07", "Anyama", "Entrepreneur", "Recommandation", G,
      [["vp", "Renault", "Duster", 2021, "6234 LF 01", 7, "Essence", { e: 260, m: 12, h: 0, reprise: true }]],
      { note: "Contrat en cours souscrit ailleurs : à récupérer à l'échéance." }],
    ["M.", "Camara", "Sékou", "05", "Koumassi", "Tailleur", "Passage à l'agence", A,
      [["vp", "Toyota", "Yaris", 2016, "9402 HD 01", 6, "Essence", { s: -11, m: 6, h: 2, p: "mtn" }]], {}],
    ["Mme", "Tanoh", "Ahou Laure", "07", "Cocody", "Médecin", "Recommandation", M,
      [["vp", "Nissan", "Qashqai", 2018, "2518 KC 01", 8, "Essence", { s: -13, m: 12, h: 1, p: "cheque" }]], { email: true }],
    ["M.", "Loukou", "Kouassi Bertin", "07", "Yopougon", "Agent commercial", "Recommandation", A,
      [["vp", "Hyundai", "Elantra", 2018, "7716 JR 01", 8, "Essence", { s: 0, m: 12, h: 0, p: "especes" }]], {}],
    ["M.", "Sylla", "Moussa", "01", "Abobo", "Boutiquier", "Ancien client", M,
      [["vp", "Toyota", "Avensis", 2011, "3854 FB 01", 8, "Essence", { s: 0, m: 3, h: 2, p: "wave" }]], {}],
    ["Mme", "Kouadio", "Aya Prisca", "05", "Marcory", "Coiffeuse", "WhatsApp", A,
      [["vp", "Kia", "Picanto", 2020, "1049 LE 01", 5, "Essence", { s: 5, m: 6, h: 2, p: "orange" }]], {}],
    ["M.", "Gbané", "Ladji", "05", "Yopougon", "Chauffeur", "Passage à l'agence", A,
      [["vp", "Toyota", "Corolla", 2008, "8273 DK 01", 7, "Essence", null]],
      { devis: [-1, "Devis 12 mois remis au guichet.", 2] }],
    ["Mme", "Kassi", "Adjo Reine", "07", "Cocody", "Assistante de direction", "Facebook", M, [],
      { note: "Souhaite assurer une Kia Sportage en cours d'achat. À rappeler à la livraison du véhicule." }],
    ["M.", "Ouédraogo", "Salif", "01", "Koumassi", "Maçon", "Démarchage", A,
      [["cyclo", "Yamaha", "Crypton 110", 2019, "4692 MR 01", 110, "Essence", null]], { idType: "consulaire" }]
  ];
  /* Entreprises : [raison sociale, civilité, nom, prénoms du contact, opérateur, commune, activité, gestionnaire, véhicules, options] */
  var FIRMS = [
    ["Ivoire Négoce SARL", "M.", "Kouakou", "Jean-Marc", "07", "Treichville", "Import-export", G, [
      ["tpc", "Kia", "K2700", 2019, "5521 KL 01", 1300, "Diesel", { e: 18, m: 12, h: 1, p: "virement" }],
      ["tpc", "Hyundai", "HD72", 2017, "5522 KL 01", 3500, "Diesel", { e: 18, m: 12, h: 1, p: "virement" }],
      ["tpc", "Toyota", "Hilux", 2020, "7730 LG 01", 1000, "Diesel", { e: -4, m: 6, h: 1, p: "virement" }]],
      { rccm: "CI-ABJ-2015-B-10482", ncc: "1504821 K", rel: [[-6, "email", "envoye", "Avis d'échéance envoyé à la comptabilité."]], email: true }],
    ["Transit Lagune SA", "Mme", "Traoré", "Salimata", "05", "Port-Bouët", "Transport de marchandises", G, [
      ["tpm", "Mercedes-Benz", "Actros", 2016, "2044 HX 01", 16000, "Diesel", { e: 63, m: 12, h: 1, p: "cheque" }],
      ["tpm", "Sinotruk", "Howo", 2018, "2045 HX 01", 14000, "Diesel", { e: 63, m: 12, h: 1, p: "cheque" }]],
      { rccm: "CI-ABJ-2011-B-07716", ncc: "1107716 P", email: true }],
    ["Pharmacie Sainte Rita", "Mme", "Achi", "Marie-Laure", "07", "Cocody", "Pharmacie", M, [
      ["tpc", "Renault", "Kangoo", 2019, "9360 KS 01", 650, "Diesel", { s: -15, m: 12, h: 1, p: "virement" }]],
      { rccm: "CI-ABJ-2018-A-33190", ncc: "1833190 D" }],
    ["Akwaba Livraison Express", "M.", "Diallo", "Amadou", "01", "Marcory", "Livraison à moto", A, [
      ["cyclo", "Haojue", "HJ125", 2023, "3301 MW 01", 125, "Essence", { e: 8, m: 6, h: 1, p: "wave" }],
      ["cyclo", "Haojue", "HJ125", 2023, "3302 MW 01", 125, "Essence", { e: 8, m: 6, h: 1, p: "wave" }],
      ["cyclo", "TVS", "HLX 125", 2022, "8815 MU 01", 125, "Essence", { e: 33, m: 6, h: 2, p: "wave" }],
      ["cyclo", "Apsonic", "AP110", 2021, "6120 MS 01", 110, "Essence", { e: -9, m: 6, h: 2, p: "especes" }]],
      { rccm: "CI-ABJ-2021-B-41207", ncc: "2141207 R", rel: [[-11, "whatsapp", "envoye", "Rappel envoyé pour la moto 6120 MS 01."], [-5, "appel", "rappeler", "Le gérant rappelle après son inventaire.", 0]] }]
  ];

  function build(db, util) {
    var P = global.PRICING, now = new Date(), today = CI.startOfDay(now), rnd = lcg(20261225);
    var iso = util.iso, seq = { c: 0, v: 0, ct: 0, pay: 0, it: 0, num: 100217, ph: 100 };
    function pad(n, l) { return ("00000" + n).slice(-l); }
    function at(day, h) { var d = CI.addDays(today, day); d.setHours(0, 0, 0, 0); return new Date(d.getTime() + Math.round((h == null ? 8.5 + rnd() * 9 : h) * 3600000)); }
    function past(d) { return d > now ? new Date(Math.max(today.getTime(), now.getTime() - (3 + Math.floor(rnd() * 5)) * 2400000)) : d; }
    function phone(op) { seq.ph += 7 + Math.floor(rnd() * 23); return op + "00" + pad(seq.ph * 97 % 1000000, 6); }
    function token() { var s = ""; while (s.length < 8) s += "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[Math.floor(rnd() * 32)]; return s; }

    // Équipe : un deuxième agent pour illustrer le suivi par gestionnaire
    if (!db.users.some(function (u) { return u.id === M; })) {
      db.users.push({ id: M, name: "Mariam Coulibaly", email: "mariam@amas-assurances.com", phone: "0500000042", password: "agent",
        role: "agent", referralCode: "MARIAM", prefs: util.defaultPrefs(), twoFactor: { enabled: false }, active: true,
        createdAt: iso(CI.addMonths(now, -5)) });
    }
    db.users.forEach(function (u) {
      if (u.id === G) { u.name = u.name === "Admin Amas" ? "Direction Amas" : u.name; u.phone = "0700000010"; }
      if (u.id === A) u.phone = "0100000021";
      if (u.id === "u_demo") u.phone = "0700000001";
    });
    var da = (global.Store && global.Store.DEMO_AGENCY) || {};
    Object.assign(db.settings.agency, { phone: da.phone || "2722000010", whatsapp: da.whatsapp || "0700000010",
      email: da.email || "contact@amas-assurances.com", address: da.address || "Cocody, Riviera 2 — Abidjan" });

    function mkClient(base, opts, firstSale) {
      seq.c++;
      var c = Object.assign({
        id: "c_s" + pad(seq.c, 2), civility: "", lastName: "", firstName: "", company: "", phone2: "", whatsapp: "", email: "",
        address: "", idType: "", idNumber: "", profession: "", rccm: "", ncc: "", notes: "", noReminder: false,
        origin: "agence", userId: null, createdBy: base.agentId, createdAt: iso(firstSale), updatedAt: iso(firstSale)
      }, base);
      // Adresses fictives (domaine réservé example.com) : environ deux clients sur trois en ont une
      if (opts.email || c.type === "entreprise" || seq.c % 3 !== 0)
        c.email = CI.fold((c.type === "entreprise" ? "contact." + c.company.split(" ").slice(0, 2).join("") : c.firstName.split(" ")[0] + "." + c.lastName).replace(/[^A-Za-z.]/g, "")) + "@example.com";
      if (c.type === "particulier") { c.idType = opts.idType || "cni"; c.idNumber = (c.idType === "cni" ? "CI00" : "CC") + pad(Math.floor(rnd() * 9999999), 7); }
      if (opts.note) c.notes = opts.note;
      c.name = CI.clientName(c);
      db.clients.push(c);
      return c;
    }
    function mkContract(c, v, months, start, o) {
      var q = P.quote(v, months), terms = util.contractTerms(q, months);
      seq.ct++; seq.num += 13 + Math.floor(rnd() * 40);
      var sold = past(o.sold || at(Math.round((CI.startOfDay(start) - today) / CI.DAY)));
      var ct = Object.assign({
        id: "ct_s" + pad(seq.ct, 3), number: "AMAS-" + sold.getFullYear() + "-" + seq.num, clientId: c.id, vehicleId: v.id,
        startDate: iso(CI.startOfDay(start)), endDate: iso(CI.coverEnd(start, months)), status: "active", verifyToken: token(),
        createdAt: iso(sold), channel: o.reprise ? "reprise" : "guichet", soldBy: o.by, renewedFrom: o.from || null, lost: null, remittanceId: null
      }, terms);
      if (CI.daysLeft(ct.endDate, now) < 0) ct.status = "expired";
      db.contracts.push(ct);
      if (!o.reprise) {
        seq.pay++;
        var m = CI.payMethod(o.pay || "especes");
        db.payments.push({ id: "pay_s" + pad(seq.pay, 3), clientId: c.id, contractId: ct.id, method: m.id, amount: ct.price, status: "réussi",
          createdAt: ct.createdAt, receivedBy: o.by, channel: "guichet",
          reference: !m.ref ? "" : m.id === "cheque" ? "CHQ " + pad(Math.floor(rnd() * 9999999), 7) : m.id === "virement" ? "VIR-" + pad(Math.floor(rnd() * 999999), 6)
            : m.id.toUpperCase().slice(0, 2) + "-" + token().slice(0, 7) });
      }
      return ct;
    }
    function mkVehicle(c, spec, agent) {
      seq.v++;
      var v = { id: "v_s" + pad(seq.v, 2), clientId: c.id, category: spec[0], brand: spec[1], model: spec[2], year: spec[3], plate: spec[4],
        fuel: spec[6], vin: "", createdAt: c.createdAt };
      if (spec[0] === "vp") v.power = spec[5]; else if (spec[0] === "cyclo") v.engineCc = spec[5]; else v.payloadKg = spec[5];
      db.vehicles.push(v);
      var k = spec[7];
      if (!k) return v;
      // Contrat en cours, puis chaîne des contrats précédents (du plus récent au plus ancien)
      var months = k.m, start;
      if (k.s != null) start = CI.addDays(today, k.s);
      else start = CI.addMonths(CI.addDays(today, k.e + 1), -months);
      var chain = [{ start: start, months: months }];
      for (var i = 0; i < (k.h || 0); i++) {
        var prev = chain[chain.length - 1], pm = months;
        chain.push({ start: CI.addMonths(prev.start, -pm), months: pm });
      }
      var from = null, first = null;
      chain.reverse().forEach(function (step, idx) {
        var last = idx === chain.length - 1;
        // Vendu le jour de la prise d'effet ; un renouvellement anticipé (effet à venir) est vendu aujourd'hui
        var sold = at(Math.min(0, Math.round((CI.startOfDay(step.start) - today) / CI.DAY)));
        var ct = mkContract(c, v, step.months, step.start, { by: agent, pay: k.p, from: from, sold: sold, reprise: last && k.reprise });
        if (last && k.lost) ct.lost = { at: iso(at(Math.min(-1, k.e + 4))), reason: k.lost, by: agent };
        from = ct.id; first = first || ct;
      });
      if (first && new Date(first.createdAt) < new Date(c.createdAt)) { c.createdAt = first.createdAt; c.updatedAt = first.createdAt; v.createdAt = first.createdAt; }
      return v;
    }
    function mkInteractions(c, opts, agent) {
      var lastCt = null;
      db.contracts.forEach(function (x) { if (x.clientId === c.id && (!lastCt || new Date(x.endDate) > new Date(lastCt.endDate))) lastCt = x; });
      (opts.rel || []).forEach(function (r) {
        seq.it++;
        db.interactions.push({ id: "it_s" + pad(seq.it, 3), clientId: c.id, contractId: lastCt ? lastCt.id : null, kind: "relance", channel: r[1],
          outcome: r[2], note: r[3], followUpAt: r[4] == null ? null : iso(at(r[4], 9)), doneAt: null, createdBy: agent, createdAt: iso(past(at(r[0]))) });
      });
      if (opts.devis) {
        seq.it++;
        db.interactions.push({ id: "it_s" + pad(seq.it, 3), clientId: c.id, contractId: null, kind: "devis", channel: "agence", outcome: null,
          note: opts.devis[1], followUpAt: iso(at(opts.devis[2], 9)), doneAt: null, createdBy: agent, createdAt: iso(past(at(opts.devis[0]))) });
      }
    }

    PEOPLE.forEach(function (p) {
      var created = at(-20 - Math.floor(rnd() * 200));
      var c = mkClient({ type: "particulier", civility: p[0], lastName: p[1], firstName: p[2], phone: phone(p[3]), commune: p[4],
        profession: p[5], source: p[6], agentId: p[7] }, p[9] || {}, created);
      p[8].forEach(function (spec) { mkVehicle(c, spec, p[7]); });
      mkInteractions(c, p[9] || {}, p[7]);
    });
    FIRMS.forEach(function (f) {
      var c = mkClient({ type: "entreprise", company: f[0], civility: f[1], lastName: f[2], firstName: f[3], phone: phone(f[4]), commune: f[5],
        profession: f[6], source: "Recommandation", agentId: f[7], rccm: f[9].rccm || "", ncc: f[9].ncc || "" }, f[9], at(-300));
      f[8].forEach(function (spec) { mkVehicle(c, spec, f[7]); });
      mkInteractions(c, f[9], f[7]);
    });

    // Sinistres déclarés à l'agence
    function claim(plate, daysAgo, type, description, status, steps, ref) {
      var v = db.vehicles.filter(function (x) { return x.plate === plate; })[0];
      if (!v) return;
      var ct = null;
      db.contracts.forEach(function (x) { if (x.vehicleId === v.id && (!ct || new Date(x.endDate) > new Date(ct.endDate))) ct = x; });
      var cl = db.clients.filter(function (x) { return x.id === v.clientId; })[0];
      db.claims.push({ id: "cl_s" + (db.claims.length + 1), clientId: v.clientId, contractId: ct ? ct.id : null, vehicleId: v.id, type: type,
        description: description, location: cl.commune + ", Abidjan", status: status, incidentDate: iso(at(-daysAgo - 1, 12)),
        createdAt: iso(at(-daysAgo, 10)), declaredBy: cl.agentId, companyRef: ref || "", thirdParty: "", photos: 0, media: [],
        updates: steps.map(function (s) { return { date: iso(at(-s[0], 11)), label: s[1], note: s[2] || "" }; }) });
    }
    claim("1834 LD 01", 6, "Accident avec un tiers", "Accrochage au carrefour de la Riviera 2 : aile avant droite et phare endommagés. Constat amiable signé avec le tiers.",
      "En cours d'expertise", [[6, "Déclaration reçue"], [4, "En cours d'expertise", "Dossier complet : étude en cours."]], "SIN-2026-04471");
    claim("5521 KL 01", 130, "Bris de glace", "Pare-brise fissuré par un gravillon sur l'autoroute du Nord.",
      "Indemnisé", [[130, "Déclaration reçue"], [126, "En cours d'expertise"], [118, "Approuvé"], [104, "Indemnisé", "Indemnité versée au client."]], "SIN-2026-02815");

    return { clients: seq.c, vehicles: seq.v, contracts: seq.ct };
  }

  global.GSeed = { build: build };
})(typeof window !== "undefined" ? window : globalThis);
