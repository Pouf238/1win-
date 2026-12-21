/* ==========================================================================
   Amas Assurances — Documents PDF : attestation d'assurance et reçu de paiement
   Générés dans le navigateur (js/pdf.js + js/qr.js), sans service externe.
   ========================================================================== */
(function (global) {
  "use strict";
  var PDF = global.PDF;

  var C = { royal: "#1B42A1", sky: "#0081D4", ink: "#0B1A3D", muted: "#5A6B8C", line: "#D5DDEE", soft: "#F2F5FC", ok: "#12805C", bad: "#C0392B" };
  var METHODS = { orange: "Orange Money", mtn: "MTN MoMo", moov: "Moov Money", wave: "Wave", visa: "Carte Visa", mastercard: "Carte Mastercard", cinetpay: "CinetPay" };

  function money(n) { return new Intl.NumberFormat("fr-FR").format(Math.round(n || 0)) + " FCFA"; }
  function day(d) { return d ? new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" }) : "-"; }
  function stamp(d) { return new Date(d || Date.now()).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }); }
  function val(v) { return v == null || v === "" ? "-" : String(v); }
  function base() { return global.location.href.split("#")[0].replace(/[^/]*$/, ""); }
  function verifyUrl(c) { return base() + "verify.html?n=" + encodeURIComponent(c.number) + "&t=" + encodeURIComponent(c.verifyToken); }
  function methodLabel(m) { return METHODS[m] || val(m); }
  function nfmt(n) { return new Intl.NumberFormat("fr-FR").format(Math.round(n || 0)); }

  // Catégorie tarifaire et critère de la fiche Amas (puissance, charge utile ou cylindrée)
  function tariffInfo(c, v) {
    var P = global.PRICING, t = c.tariff || {};
    var cat = P ? (P.category(t.category || v.category || "vp") || P.categoryOf(v)) : null;
    var basis = cat ? cat.basis : "fiscalPower", crit;
    if (basis === "payloadKg") {
      var kg = P ? P.payloadOf(v) : v.payloadKg;
      crit = ["Charge utile", kg ? nfmt(kg) + " kg" : ""];
    } else if (basis === "engineCc") {
      crit = ["Cylindrée", v.engineCc ? nfmt(v.engineCc) + " cm³" : ""];
    } else {
      crit = ["Puissance fiscale", [v.power ? v.power + " CV" : "", v.fuel].filter(Boolean).join(" · ")];
    }
    return { label: t.categoryLabel || (cat ? cat.label : ""), band: t.bandLabel || "", crit: crit };
  }
  function guaranteesOf(c) {
    if (c.guarantees && c.guarantees.length) return c.guarantees;
    var P = global.PRICING;
    return P && P.guarantees ? P.guarantees(c.tariff && c.tariff.rows) : [];
  }

  // Logo blanc sur fond bleu (mis en cache) ; sans logo, le nom est écrit en texte
  var logoPromise = null;
  function logo() {
    if (!logoPromise) {
      logoPromise = PDF.jpegFromUrl("assets/logo-white.png", { width: 520, background: C.royal })
        .catch(function () { logoPromise = null; return null; });
    }
    return logoPromise;
  }

  function header(doc, img, kicker, title, pill) {
    doc.rect(0, 0, doc.w, 118, { fill: C.royal });
    doc.rect(0, 118, doc.w, 5, { fill: C.sky });
    if (img) doc.image(img, 40, 30, 150, Math.round(150 * img.h / img.w));
    else doc.text("Amas Assurances", 40, 66, { size: 20, bold: true, color: "#FFFFFF" });
    doc.text(kicker, doc.w - 40, 52, { size: 9, color: "#CFE0FF", align: "right" });
    doc.text(title, doc.w - 40, 74, { size: 16, bold: true, color: "#FFFFFF", align: "right" });
    if (pill) {
      var w = doc.textWidth(pill.text, 9, true) + 22;
      doc.rect(doc.w - 40 - w, 84, w, 20, { fill: pill.color, radius: 10 });
      doc.text(pill.text, doc.w - 40 - w / 2, 97.5, { size: 9, bold: true, color: "#FFFFFF", align: "center" });
    }
  }
  function section(doc, title, y) {
    doc.text(title.toUpperCase(), 40, y, { size: 8.5, bold: true, color: C.sky });
    doc.line(40, y + 6, doc.w - 40, y + 6, { color: C.line });
    return y + 22;
  }
  // Grille de couples libellé / valeur sur 2 colonnes
  function pairs(doc, list, y) {
    var colW = (doc.w - 80) / 2;
    for (var i = 0; i < list.length; i += 2) {
      [list[i], list[i + 1]].forEach(function (p, j) {
        if (!p) return;
        var x = 40 + j * colW;
        doc.text(p[0], x, y, { size: 8, color: C.muted });
        doc.text(val(p[1]), x, y + 14, { size: 11, bold: true, color: C.ink, maxWidth: colW - 14 });
      });
      y += 32;
    }
    return y;
  }
  function footer(doc, note) {
    doc.line(40, doc.h - 64, doc.w - 40, doc.h - 64, { color: C.line });
    doc.text("Amas Assurances · Assurance automobile 100 % digitale · support@amas-assurances.com", 40, doc.h - 46, { size: 8, color: C.muted });
    doc.text(note, 40, doc.h - 33, { size: 8, color: C.muted, maxWidth: doc.w - 80 });
  }

  /* ---------------------------------------------------- Attestation */
  function attestation(c, v, u) {
    v = v || {}; u = u || {};
    return logo().then(function (img) {
      var active = c.status === "active" && new Date(c.endDate) >= new Date();
      var doc = PDF.create({ title: "Attestation d'assurance " + c.number, author: "Amas Assurances" });
      header(doc, img, "ATTESTATION D'ASSURANCE AUTOMOBILE", c.coverageName || "Assurance auto",
        { text: active ? "VALIDE" : "EXPIRÉE", color: active ? C.ok : C.bad });

      var y = 150;
      doc.text("Contrat n°", 40, y, { size: 9, color: C.muted });
      doc.text(c.number, 40, y + 20, { size: 18, bold: true, color: C.royal });
      doc.text("Assureur", doc.w - 40, y, { size: 9, color: C.muted, align: "right" });
      doc.text(c.insurer || "Amas Assurances", doc.w - 40, y + 20, { size: 14, bold: true, color: C.ink, align: "right" });

      y = section(doc, "Assuré", 206);
      y = pairs(doc, [["Nom et prénom", u.name], ["Téléphone", u.phone], ["E-mail", u.email], ["Client depuis", day(u.createdAt)]], y);

      var ti = tariffInfo(c, v);
      y = section(doc, "Véhicule assuré", y + 6);
      y = pairs(doc, [["Marque et modèle", (val(v.brand) + " " + (v.model || "")).trim()], ["Immatriculation", v.plate],
        ["Année", v.year], ["Numéro de châssis (VIN)", v.vin], ["Catégorie", ti.label], ti.crit], y);

      y = section(doc, "Couverture", y + 6);
      y = pairs(doc, [["Garantie", c.coverageName || "Responsabilité civile"], ["Tranche tarifaire", ti.band],
        ["Durée", c.months + " mois"], ["Prise d'effet", day(c.startDate)],
        ["Échéance", day(c.endDate)], ["Prime payée (TTC)", money(c.price)]], y);

      var gl = guaranteesOf(c);
      if (gl.length) {
        doc.text("Garanties incluses", 40, y + 2, { size: 8, color: C.muted });
        var gy = y + 18, colW = (doc.w - 80) / 2;
        gl.forEach(function (g, i) {
          var x = 40 + (i % 2) * colW, yy = gy + Math.floor(i / 2) * 16;
          doc.rect(x, yy - 7, 7, 7, { fill: C.sky, radius: 1.5 });
          doc.text(g, x + 13, yy, { size: 9.5, color: C.ink, maxWidth: colW - 20 });
        });
        y = gy + Math.ceil(gl.length / 2) * 16 + 6;
      }

      // Bloc de vérification : QR code + code
      var boxY = Math.max(y + 6, 600), boxH = 120;
      doc.rect(40, boxY, doc.w - 80, boxH, { fill: C.soft, stroke: C.line, radius: 10 });
      doc.rect(52, boxY + 12, 96, 96, { fill: "#FFFFFF", radius: 6 });
      doc.qr(verifyUrl(c), 56, boxY + 16, 88, { color: C.ink });
      var tx = 166;
      doc.text("Vérifier l'authenticité de ce contrat", tx, boxY + 28, { size: 12, bold: true, color: C.ink });
      doc.paragraph("Scannez le QR code avec un téléphone, ou saisissez le numéro de contrat et le code ci-dessous sur la page de vérification Amas Assurances. Les forces de l'ordre peuvent contrôler ce document en quelques secondes.", tx, boxY + 45, doc.w - 40 - tx - 16, { size: 8.5, color: C.muted, lineHeight: 12 });
      doc.text("Code de vérification", tx, boxY + 92, { size: 8, color: C.muted });
      doc.text(c.verifyToken, tx, boxY + 108, { size: 14, bold: true, color: C.royal });

      footer(doc, "Émis le " + stamp() + " · Signé électroniquement · Document de démonstration (application prototype).");
      return doc.blob();
    });
  }

  /* ---------------------------------------------------- Reçu de paiement */
  function receipt(p, c, v, u) {
    c = c || {}; v = v || {}; u = u || {};
    return logo().then(function (img) {
      var doc = PDF.create({ title: "Reçu de paiement " + (c.number || ""), author: "Amas Assurances" });
      var ok = /réussi|success|paid|completed/i.test(p.status || "");
      header(doc, img, "REÇU DE PAIEMENT", "Reçu n° " + String(p.id || "").replace(/^pay_/, "").toUpperCase().slice(0, 12),
        { text: ok ? "PAYÉ" : String(p.status || "EN ATTENTE").toUpperCase(), color: ok ? C.ok : C.muted });

      var y = 150;
      doc.text("Montant payé", 40, y, { size: 9, color: C.muted });
      doc.text(money(p.amount), 40, y + 24, { size: 24, bold: true, color: C.royal });
      doc.text("Date", doc.w - 40, y, { size: 9, color: C.muted, align: "right" });
      doc.text(stamp(p.createdAt), doc.w - 40, y + 20, { size: 12, bold: true, color: C.ink, align: "right" });

      y = section(doc, "Paiement", 214);
      y = pairs(doc, [["Moyen de paiement", methodLabel(p.method)], ["Statut", ok ? "Paiement confirmé" : p.status],
        ["Référence", p.id], ["Payé par", u.name]], y);

      y = section(doc, "Objet du paiement", y + 6);
      y = pairs(doc, [["Contrat", c.number], ["Assureur", c.insurer || "Amas Assurances"], ["Garantie", c.coverageName || "Responsabilité civile"], ["Durée", c.months ? c.months + " mois" : ""],
        ["Véhicule", (val(v.brand) + " " + (v.model || "")).trim()], ["Immatriculation", v.plate]], y);

      doc.rect(40, y + 10, doc.w - 80, 46, { fill: C.soft, radius: 8 });
      doc.text("Total TTC", 56, y + 38, { size: 11, bold: true, color: C.ink });
      doc.text(money(p.amount), doc.w - 56, y + 38, { size: 14, bold: true, color: C.royal, align: "right" });

      footer(doc, "Reçu émis le " + stamp() + " · Conservez ce reçu · Document de démonstration (application prototype).");
      return doc.blob();
    });
  }

  function fileName(prefix, id) { return prefix + "-" + String(id || "").replace(/[^A-Za-z0-9-]+/g, "") + ".pdf"; }

  global.Docs = { attestation: attestation, receipt: receipt, verifyUrl: verifyUrl, methodLabel: methodLabel, fileName: fileName };
})(window);
