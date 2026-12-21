/* ==========================================================================
   Amas Assurances — moteur de tarification
   Les montants viennent des grilles officielles Amas (js/tarifs-data.js,
   généré depuis data/tarifs-amas.json) : la fiche imprimée fait foi, aucun
   montant n'est recalculé. Le moteur choisit seulement la bonne tranche à
   partir de la carte grise (catégorie, puissance fiscale et énergie, charge
   utile ou cylindrée) puis lit la colonne de la durée demandée.
   ========================================================================== */
(function (global) {
  "use strict";

  var T = global.AMAS_TARIFS;
  var INSURER = { id: "amas", name: "Amas Assurances", accent: "#1B42A1" };
  var COVERAGE = { id: "tiers", name: "Responsabilité civile", short: "RC" };
  var ROWS = ["rc", "dr", "ipt", "nette", "acc", "taxe", "cedeao", "fga", "ttc"];
  var ROW_LABELS = {
    rc: "Prime responsabilité civile", dr: "Défense et recours", ipt: "Individuelle personnes transportées",
    nette: "Prime nette", acc: "Accessoires", taxe: "Taxe (14,5 %)", cedeao: "CEDEAO", fga: "FGA (2 %)", ttc: "Prime TTC"
  };
  // Ce que la fiche demande pour trouver la tranche
  var BASIS_HINT = {
    fiscalPower: "Puissance fiscale (CV) et énergie",
    payloadKg: "Charge utile en kg (PTAC − poids à vide)",
    engineCc: "Cylindrée en cm³"
  };

  var CATS = {};
  var CATEGORIES = (T && T.categories ? T.categories : []).map(function (c) { CATS[c.id] = c; return c; });

  function toInt(v) {
    if (v == null || v === "") return null;
    var s = String(v).replace(/[\s\u00a0\u202f]/g, "").replace(/,\d*$/, "").replace(/\.(?=\d{3}(\D|$))/g, "");
    var n = parseInt(s, 10);
    return isFinite(n) && n > 0 ? n : null;
  }

  // Diesel (gasoil, gazole, « GO ») -> grille diesel ; essence, hybride, électrique -> grille essence
  function fuelKey(fuel) {
    var f = String(fuel || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return /diesel|gasoil|gazole|^go$|^gas?oil/.test(f.trim()) ? "diesel" : "essence";
  }

  // Charge utile : CU de la carte grise, sinon PTAC − poids à vide
  function payloadOf(v) {
    v = v || {};
    var cu = toInt(v.payloadKg);
    if (cu) return cu;
    var ptac = toInt(v.grossWeightKg), pv = toInt(v.emptyWeightKg);
    return ptac && pv && ptac > pv ? ptac - pv : null;
  }

  function categoryOf(v) { return CATS[(v && v.category) || "vp"] || null; }

  // Tranche de la fiche correspondant au véhicule
  function band(v) {
    v = v || {};
    var cat = categoryOf(v);
    if (!cat) return { ok: false, missing: ["category"], message: "Choisissez la catégorie du véhicule." };
    var b = null, value = null;
    if (cat.basis === "fiscalPower") {
      value = toInt(v.power);
      if (!value) return { ok: false, category: cat, missing: ["power"], message: "Indiquez la puissance fiscale (CV) inscrite sur la carte grise." };
      var key = fuelKey(v.fuel);
      b = cat.bands.filter(function (x) { var r = x[key]; return value >= r[0] && (r[1] == null || value <= r[1]); })[0];
    } else if (cat.basis === "payloadKg") {
      value = payloadOf(v);
      if (!value) return { ok: false, category: cat, missing: ["payloadKg"], message: "Indiquez la charge utile en kg (PTAC moins poids à vide, sur la carte grise)." };
      b = cat.bands.filter(function (x) { return x.maxKg == null || value <= x.maxKg; })[0];
    } else {
      value = toInt(v.engineCc);
      if (!value) return { ok: false, category: cat, missing: ["engineCc"], message: "Indiquez la cylindrée (cm³) inscrite sur la carte grise." };
      b = cat.bands.filter(function (x) { return x.maxCc == null || value <= x.maxCc; })[0];
    }
    if (!b) return { ok: false, category: cat, missing: [], message: "Aucune tranche de la grille ne correspond à ce véhicule." };
    return { ok: true, category: cat, band: b, value: value };
  }

  function durationLabel(m) { return m + " mois"; }
  function durations(v) {
    var cat = categoryOf(v) || CATS.vp;
    return cat.months.map(function (m) { return { months: m, label: durationLabel(m) }; });
  }
  function defaultMonths(v) {
    var cat = categoryOf(v) || CATS.vp;
    return cat.months.indexOf(12) >= 0 ? 12 : cat.months[cat.months.length - 1];
  }

  function guarantees(rows) {
    var g = ["Responsabilité civile", "Défense et recours"];
    if (rows && rows.ipt > 0) g.push("Individuelle personnes transportées");
    return g;
  }

  // Devis Amas pour un véhicule et une durée : montants lus dans la fiche
  function quote(v, months) {
    var sel = band(v);
    if (!sel.ok) return sel;
    var cat = sel.category, b = sel.band;
    months = +months || defaultMonths(v);
    var i = cat.months.indexOf(months);
    if (i < 0) return { ok: false, category: cat, band: b, missing: ["months"],
      message: "Durées proposées pour cette catégorie : " + cat.months.join(", ") + " mois." };
    var rows = {};
    ROWS.forEach(function (k) { rows[k] = b.rows[k][i]; });
    return {
      ok: true,
      insurerId: INSURER.id, insurer: INSURER.name, accent: INSURER.accent,
      category: cat.id, categoryLabel: cat.label, categoryShort: cat.short,
      bandId: b.id, bandLabel: b.label,
      months: months, durationLabel: durationLabel(months),
      rows: rows, price: rows.ttc, franchise: 0,
      coverageId: COVERAGE.id, coverageName: COVERAGE.name, coverageShort: COVERAGE.short,
      guarantees: guarantees(rows),
      tariffVersion: T.version
    };
  }

  // Toutes les durées de la tranche (pour les choix de durée)
  function quotes(v) {
    var sel = band(v);
    if (!sel.ok) return [];
    return sel.category.months.map(function (m) { return quote(v, m); });
  }

  // Résumé à conserver avec un contrat
  function snapshot(q) {
    return q && q.ok ? { category: q.category, categoryLabel: q.categoryLabel, bandId: q.bandId, bandLabel: q.bandLabel,
      months: q.months, rows: q.rows, version: q.tariffVersion } : null;
  }

  /* ---- Lecture de la carte grise -> catégorie tarifaire ----
     Genre national (VP, CTTE, CAM, TRR, MTL, MTT, CL…), type de véhicule et
     usage indiqués par l'IA. Renvoie "vp" | "tpc" | "tpm" | "cyclo",
     "tpv" (taxi / transport de personnes, pas encore tarifé en ligne) ou null. */
  function categoryFromCard(c) {
    c = c || {};
    var g = String(c.genre || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    var kind = String(c.vehicleKind || "").toLowerCase();
    var usage = String(c.usage || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (/taxi|voyageur|transport de personnes|transport en commun|\btpv\b/.test(usage) || /^(TCP|TCM|BUS|CAR)$/.test(g)) return "tpv";
    if (/^(MTL|MTT|MTT1|MTT2|MOTO|CL|CYCL|CYCLO|CYCLOMOTEUR|SCOOT|TRI|QM)/.test(g) || /deux|moto|cyclo|scooter/.test(kind)) return "cyclo";
    if (/^(CTTE|CAM|CAMION|TRR|TRACT|VASP|VTSU|PLATEAU|BENNE|FOURGON)/.test(g) || /utilitaire|camion|camionnette|pick|fourgon|tracteur/.test(kind))
      return /public|marchandises? (pour|de) (tiers|autrui)|location|fret|tpm/.test(usage) ? "tpm" : "tpc";
    if (g === "VP" || /voiture|tourisme|particulier|berline|4x4|suv/.test(kind)) return "vp";
    return null;
  }

  function category(id) { return CATS[id] || null; }

  global.PRICING = {
    INSURER: INSURER, COVERAGE: COVERAGE, COVERAGES: { tiers: COVERAGE },
    CATEGORIES: CATEGORIES, ROWS: ROWS, ROW_LABELS: ROW_LABELS, BASIS_HINT: BASIS_HINT,
    VERSION: T ? T.version : "",
    category: category, categoryOf: categoryOf, band: band, quote: quote, quotes: quotes,
    durations: durations, durationLabel: durationLabel, defaultMonths: defaultMonths,
    guarantees: guarantees, snapshot: snapshot, categoryFromCard: categoryFromCard,
    fuelKey: fuelKey, payloadOf: payloadOf, toInt: toInt
  };
})(window);
