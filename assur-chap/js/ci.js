/* ==========================================================================
   Amas Assurances — Repères Côte d'Ivoire (window.CI)
   Téléphones à 10 chiffres (plan de numérotation 2021), opérateurs, communes
   d'Abidjan, pièces d'identité, moyens de paiement, dates et échéances.
   Aucune dépendance : utilisable par l'application de gestion et les tests.
   ========================================================================== */
(function (global) {
  "use strict";

  /* ------------------------------------------------------------ Références */
  var COMMUNES = ["Abobo", "Adjamé", "Anyama", "Attécoubé", "Bingerville", "Cocody", "Koumassi", "Marcory",
    "Plateau", "Port-Bouët", "Songon", "Treichville", "Yopougon", "Grand-Bassam", "Intérieur du pays", "Hors Côte d'Ivoire"];
  var ID_TYPES = [
    { id: "cni", label: "Carte nationale d'identité (CNI)" },
    { id: "passeport", label: "Passeport" },
    { id: "permis", label: "Permis de conduire" },
    { id: "consulaire", label: "Carte consulaire" },
    { id: "sejour", label: "Carte de résident" },
    { id: "attestation", label: "Attestation d'identité" },
    { id: "autre", label: "Autre pièce" }
  ];
  var SOURCES = ["Recommandation", "Passage à l'agence", "WhatsApp", "Facebook", "Site internet", "Démarchage", "Ancien client", "Autre"];
  // Moyens d'encaissement au guichet (ref = une référence de transaction est demandée)
  var PAY_METHODS = [
    { id: "especes", label: "Espèces", ref: false, tone: "#138a57" },
    { id: "wave", label: "Wave", ref: true, tone: "#1DC8F2" },
    { id: "orange", label: "Orange Money", ref: true, tone: "#FF7900" },
    { id: "mtn", label: "MTN MoMo", ref: true, tone: "#F2B600" },
    { id: "moov", label: "Moov Money", ref: true, tone: "#0066B3" },
    { id: "cheque", label: "Chèque", ref: true, tone: "#5F6D8F" },
    { id: "virement", label: "Virement", ref: true, tone: "#3A4A6E" }
  ];
  var ONLINE_METHODS = { visa: "Carte Visa", mastercard: "Carte Mastercard", cinetpay: "Paiement en ligne" };
  function payMethod(id) {
    for (var i = 0; i < PAY_METHODS.length; i++) if (PAY_METHODS[i].id === id) return PAY_METHODS[i];
    return { id: id, label: ONLINE_METHODS[id] || String(id || "Autre"), ref: true, tone: "#1B42A1" };
  }

  /* ------------------------------------------------------------ Téléphones
     Stockage : 10 chiffres nationaux (« 0707080910 ») ; numéro étranger : « +33612345678 ». */
  var MOBILE = { "07": "Orange", "05": "MTN", "01": "Moov" };
  var FIXE = { "27": "Orange", "25": "MTN", "21": "Moov" };
  function digits(s) { return String(s == null ? "" : s).replace(/\D/g, ""); }
  function normalize(raw) {
    var s = String(raw == null ? "" : raw).trim();
    if (!s) return "";
    var d = digits(s);
    var intl = /^\s*(\+|00)/.test(s);
    if (intl && d.indexOf("00") === 0 && s.trim().indexOf("+") !== 0) d = d.slice(2);
    if (d.indexOf("225") === 0 && (d.length === 13 || (intl && d.length === 11))) return d.slice(3);
    if (intl && d.indexOf("225") !== 0) return "+" + d;
    return d;
  }
  function isLocal(n) { return /^\d{10}$/.test(n) && (MOBILE[n.slice(0, 2)] || FIXE[n.slice(0, 2)]) ? true : false; }
  function isForeign(n) { return /^\+\d{8,15}$/.test(n); }
  function valid(raw) { var n = normalize(raw); return isLocal(n) || isForeign(n); }
  // Message d'erreur précis (ou "" si le numéro est correct)
  function problem(raw) {
    var n = normalize(raw);
    if (!n) return "Indiquez le numéro de téléphone.";
    if (isLocal(n) || isForeign(n)) return "";
    if (/^\d{8}$/.test(n)) return "Numéro à 8 chiffres : ajoutez le préfixe 07 (Orange), 05 (MTN) ou 01 (Moov).";
    if (/^\d{10}$/.test(n)) return "Un numéro ivoirien commence par 07, 05, 01 (mobile) ou 27, 25, 21 (fixe).";
    return "Numéro incomplet : 10 chiffres attendus (ex. 07 08 09 10 11).";
  }
  function format(raw) {
    var n = normalize(raw);
    if (isLocal(n)) return n.replace(/(\d{2})(?=\d)/g, "$1 ");
    return n || "";
  }
  function intl(raw) {
    var n = normalize(raw);
    if (isLocal(n)) return "225" + n;
    if (isForeign(n)) return n.slice(1);
    return "";
  }
  function operator(raw) {
    var n = normalize(raw), p = n.slice(0, 2);
    if (!isLocal(n)) return null;
    if (MOBILE[p]) return { name: MOBILE[p], mobile: true, money: p === "07" ? "orange" : p === "05" ? "mtn" : "moov" };
    return { name: FIXE[p], mobile: false, money: null };
  }
  // Ancien numéro à 8 chiffres (avant 2021) -> numéro à 10 chiffres, selon l'opérateur d'origine. "" si inconnu.
  var OLD = { "07": "07,08,09,47,48,49,57,58,59,67,68,69,77,78,79,87,88,89,97,98",
    "05": "04,05,06,44,45,46,54,55,56,64,65,66,74,75,76,84,85,86,94,95,96",
    "01": "01,02,03,40,41,42,43,50,51,52,53,70,71,72,73" };
  function upgrade8(raw) {
    var n = normalize(raw);
    if (!/^\d{8}$/.test(n)) return "";
    var p = n.slice(0, 2);
    for (var k in OLD) if (OLD[k].split(",").indexOf(p) >= 0) return k + n;
    return "";
  }
  function isMobile(raw) { var o = operator(raw); return !!(o && o.mobile) || isForeign(normalize(raw)); }
  function waUrl(raw, text) { var i = intl(raw); return i ? "https://wa.me/" + i + (text ? "?text=" + encodeURIComponent(text) : "") : ""; }
  function telUrl(raw) { var i = intl(raw); return i ? "tel:+" + i : ""; }
  function smsUrl(raw, text) { var i = intl(raw); return i ? "sms:+" + i + (text ? "?body=" + encodeURIComponent(text) : "") : ""; }

  /* ------------------------------------------------------------------ Dates */
  var DAY = 86400000;
  function startOfDay(d) { var x = d ? new Date(d) : new Date(); x.setHours(0, 0, 0, 0); return x; }
  function endOfDay(d) { var x = d ? new Date(d) : new Date(); x.setHours(23, 59, 59, 999); return x; }
  function addDays(d, n) { var x = new Date(d); x.setDate(x.getDate() + n); return x; }
  // Ajoute des mois en restant dans le mois visé (31 janvier + 1 mois = 28 ou 29 février)
  function addMonths(d, m) {
    var x = new Date(d), day = x.getDate();
    x.setDate(1); x.setMonth(x.getMonth() + m);
    var last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
    x.setDate(Math.min(day, last));
    return x;
  }
  // Dernier jour de garantie : « du 05/01 au 04/02 » pour un mois (échéance incluse)
  function coverEnd(start, months) { return endOfDay(addDays(addMonths(startOfDay(start), months), -1)); }
  // Jours restants avant l'échéance : 0 = dernier jour de garantie, négatif = expiré depuis N jours
  function daysLeft(end, now) { return Math.round((startOfDay(end) - startOfDay(now)) / DAY); }
  function dayKey(d) { var x = new Date(d); return x.getFullYear() + "-" + ("0" + (x.getMonth() + 1)).slice(-2) + "-" + ("0" + x.getDate()).slice(-2); }
  function fromDayKey(k) { var p = String(k || "").split("-"); return p.length === 3 ? new Date(+p[0], +p[1] - 1, +p[2]) : null; }
  function fdate(d) { return d ? new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }) : ""; }
  function fdateLong(d) { return d ? new Date(d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : ""; }
  function fdateShort(d) { return d ? new Date(d).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }) : ""; }
  function ftime(d) { return d ? new Date(d).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }) : ""; }
  function fstamp(d) { return d ? fdate(d) + " à " + ftime(d) : ""; }
  // « J-5 », « J », « J+3 »
  function jLabel(days) { return days === 0 ? "J" : days > 0 ? "J-" + days : "J+" + (-days); }
  function dueText(days) {
    if (days === 0) return "expire aujourd'hui";
    if (days === 1) return "expire demain";
    if (days > 1) return "expire dans " + days + " jours";
    if (days === -1) return "expiré depuis hier";
    return "expiré depuis " + (-days) + " jours";
  }

  /* ------------------------------------------------------------------ Noms */
  function cap(s) {
    return String(s || "").trim().toLowerCase().replace(/(^|[\s'-])([a-zà-ÿ])/g, function (m, a, b) { return a + b.toUpperCase(); });
  }
  function upper(s) { return String(s || "").trim().toUpperCase(); }
  // « KOUASSI Yao Serge » pour un particulier, raison sociale pour une entreprise
  function clientName(c) {
    if (!c) return "";
    if (c.type === "entreprise") return String(c.company || c.lastName || "").trim() || "Entreprise";
    return [upper(c.lastName), cap(c.firstName)].filter(Boolean).join(" ") || String(c.name || "").trim() || "Client";
  }
  // Formule d'appel d'un message : « M. Kouassi », « Mme Koné », sinon le prénom
  function greetName(c) {
    if (!c) return "";
    var ln = cap(c.lastName), civ = c.civility === "Mlle" ? "Mme" : c.civility;
    if (civ && ln) return civ + " " + ln;
    return cap(String(c.firstName || "").split(" ")[0]) || ln || (c.type === "entreprise" ? String(c.company || "").trim() : "");
  }
  function initials(name) {
    return String(name || "?").split(/\s+/).filter(Boolean).map(function (w) { return w[0]; }).slice(0, 2).join("").toUpperCase();
  }
  // Recherche tolérante : sans accents, sans casse, sans espaces dans les numéros
  function fold(s) { return String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""); }
  function plateKey(s) { return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }

  /* ------------------------------------------------------- Montants / CSV */
  function fcfa(n) { return new Intl.NumberFormat("fr-FR").format(Math.round(+n || 0)) + " FCFA"; }
  function num(n) { return new Intl.NumberFormat("fr-FR").format(Math.round(+n || 0)); }
  // Une cellule qui commence par = + - @ est neutralisée (injection de formule dans Excel)
  function csvCell(v) {
    var s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s)) s = "'" + s;
    return /[";\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  // Séparateur « ; » et BOM UTF-8 : s'ouvre directement dans Excel en français
  function csv(headers, rows) {
    var lines = [headers.map(csvCell).join(";")].concat(rows.map(function (r) { return r.map(csvCell).join(";"); }));
    return "\ufeff" + lines.join("\r\n") + "\r\n";
  }
  // Lecture d'un CSV (séparateur ; , ou tabulation détecté sur la première ligne)
  function parseCsv(text) {
    text = String(text || "").replace(/^\ufeff/, "");
    var first = text.split(/\r?\n/)[0] || "";
    var sep = [";", "\t", ","].sort(function (a, b) { return first.split(b).length - first.split(a).length; })[0];
    var rows = [], row = [], cur = "", q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === sep) { row.push(cur); cur = ""; }
      else if (ch === "\n" || ch === "\r") {
        if (ch === "\r" && text[i + 1] === "\n") i++;
        row.push(cur); cur = "";
        if (row.some(function (c) { return String(c).trim() !== ""; })) rows.push(row);
        row = [];
      } else cur += ch;
    }
    row.push(cur);
    if (row.some(function (c) { return String(c).trim() !== ""; })) rows.push(row);
    return rows;
  }
  // « 05/01/2027 », « 5-1-27 », « 2027-01-05 » -> Date (ou null)
  function parseDate(s) {
    s = String(s == null ? "" : s).trim();
    var m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
    if (m) return mk(+m[1], +m[2], +m[3]);
    m = /^(\d{1,2})[\/.\- ](\d{1,2})[\/.\- ](\d{2}|\d{4})$/.exec(s);
    if (m) return mk(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
    return null;
    function mk(y, mo, d) {
      var x = new Date(y, mo - 1, d);
      return x.getFullYear() === y && x.getMonth() === mo - 1 && x.getDate() === d ? x : null;
    }
  }

  global.CI = {
    COMMUNES: COMMUNES, ID_TYPES: ID_TYPES, SOURCES: SOURCES, PAY_METHODS: PAY_METHODS, payMethod: payMethod,
    phone: { normalize: normalize, valid: valid, problem: problem, format: format, intl: intl, operator: operator,
      isMobile: isMobile, upgrade8: upgrade8, wa: waUrl, tel: telUrl, sms: smsUrl },
    DAY: DAY, startOfDay: startOfDay, endOfDay: endOfDay, addDays: addDays, addMonths: addMonths, coverEnd: coverEnd,
    daysLeft: daysLeft, dayKey: dayKey, fromDayKey: fromDayKey, fdate: fdate, fdateLong: fdateLong, fdateShort: fdateShort,
    ftime: ftime, fstamp: fstamp, jLabel: jLabel, dueText: dueText, parseDate: parseDate,
    cap: cap, upper: upper, clientName: clientName, greetName: greetName, initials: initials, fold: fold, plateKey: plateKey,
    fcfa: fcfa, num: num, csv: csv, csvCell: csvCell, parseCsv: parseCsv
  };
})(typeof window !== "undefined" ? window : globalThis);
