/* ==========================================================================
   Amas Assurances — Documents PDF : attestation d'assurance et reçu de paiement
   Générés dans le navigateur (js/pdf.js + js/qr.js), sans service externe.
   Les fonctions acceptent des options facultatives (application de gestion) :
     { agency: { name, tagline, phone, email, address, rccm, agrement },
       company: "compagnie partenaire" (imprimée seulement si l'agence le demande),
       agent: "nom de l'émetteur", demo: bool }
   ========================================================================== */
(function (global) {
  "use strict";
  var PDF = global.PDF;

  var C = { royal: "#1B42A1", sky: "#0081D4", ink: "#0B1A3D", muted: "#5A6B8C", line: "#D5DDEE", soft: "#F2F5FC", ok: "#12805C", bad: "#C0392B" };
  var METHODS = { orange: "Orange Money", mtn: "MTN MoMo", moov: "Moov Money", wave: "Wave", visa: "Carte Visa", mastercard: "Carte Mastercard", cinetpay: "CinetPay",
    especes: "Espèces", cheque: "Chèque", virement: "Virement bancaire", mobile: "Mobile money" };

  function money(n) { return new Intl.NumberFormat("fr-FR").format(Math.round(n || 0)) + " FCFA"; }
  function day(d) { return d ? new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "long", year: "numeric" }) : "-"; }
  function stamp(d) { return new Date(d || Date.now()).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }); }
  function val(v) { return v == null || v === "" ? "-" : String(v); }
  function base() { return global.location.href.split("#")[0].replace(/[^/]*$/, ""); }
  function verifyUrl(c) { return base() + "verify.html?n=" + encodeURIComponent(c.number) + "&t=" + encodeURIComponent(c.verifyToken); }
  function methodLabel(m) { return METHODS[m] || val(m); }
  function nfmt(n) { return new Intl.NumberFormat("fr-FR").format(Math.round(n || 0)); }
  function shortDay(d) { return d ? new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "-"; }
  function sod(d) { var x = d ? new Date(d) : new Date(); x.setHours(0, 0, 0, 0); return x; }
  function userError(msg) { var e = new Error(msg); e.user = true; return e; }
  // État d'un contrat à la date du jour (le dernier jour de garantie est inclus)
  function contractState(c) {
    var today = sod();
    if (c.status === "cancelled") return { key: "cancelled", text: "ANNULÉ", color: C.bad };
    if (c.status === "active" && sod(c.startDate) > today) return { key: "upcoming", text: "À EFFET DU " + shortDay(c.startDate), color: C.sky };
    if (c.status === "active" && sod(c.endDate) >= today) return { key: "active", text: "VALIDE", color: C.ok };
    return { key: "expired", text: "EXPIRÉE", color: C.bad };
  }
  function phoneText(p) { var n = String(p || "").replace(/\D/g, ""); return /^\d{10}$/.test(n) ? n.replace(/(\d{2})(?=\d)/g, "$1 ") : String(p || ""); }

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
  // Pied de page : coordonnées de l'agence quand elles sont fournies
  function footer(doc, note, opts) {
    var a = opts && opts.agency;
    doc.line(40, doc.h - 64, doc.w - 40, doc.h - 64, { color: C.line });
    var head = a ? [a.name, a.tagline, phoneText(a.phone), a.email].filter(Boolean).join(" · ")
      : "Amas Assurances · Assurance automobile 100 % digitale · support@amas-assurances.com";
    doc.text(head, 40, doc.h - 46, { size: 8, color: C.muted, maxWidth: doc.w - 80 });
    doc.text(note, 40, doc.h - 33, { size: 8, color: C.muted, maxWidth: doc.w - 80 });
    var legal = a ? [a.address, a.rccm ? "RCCM " + a.rccm : "", a.ncc ? "CC " + a.ncc : "", a.agrement ? "Agrément " + a.agrement : ""].filter(Boolean).join(" · ") : "";
    if (legal) doc.text(legal, 40, doc.h - 20, { size: 7.5, color: C.muted, maxWidth: doc.w - 80 });
  }
  function issued(opts, label) {
    var o = opts || {};
    return label + " le " + stamp() + (o.agent ? " par " + o.agent : "") + " · " +
      (o.demo === false ? "Document émis par " + ((o.agency && o.agency.name) || "Amas Assurances") + "." : "Document de démonstration (application prototype).");
  }
  // La marque (Amas Assurances) signe les documents ; la compagnie partenaire
  // n'apparaît en mention que si l'agence l'a décidé dans ses réglages.
  function insurerOf(c, opts) { return c.insurer || (opts && opts.agency && opts.agency.name) || "Amas Assurances"; }
  function partnerOf(c, opts) { var p = opts && opts.company; return p && p !== insurerOf(c, opts) ? String(p) : ""; }

  /* ---------------------------------------------------- Attestation */
  function attestation(c, v, u, opts) {
    v = v || {}; u = u || {}; opts = opts || {};
    // Contrat souscrit ailleurs et repris pour le suivi : aucun document n'est émis ici
    if (c.channel === "reprise") return Promise.reject(userError("Ce contrat a été souscrit ailleurs : son attestation est celle remise par la compagnie."));
    return logo().then(function (img) {
      var st = contractState(c), partner = partnerOf(c, opts);
      var doc = PDF.create({ title: "Attestation d'assurance " + c.number, author: (opts.agency && opts.agency.name) || "Amas Assurances" });
      header(doc, img, "ATTESTATION D'ASSURANCE AUTOMOBILE", c.coverageName || "Assurance auto", { text: st.text, color: st.color });

      var y = 150;
      doc.text("Contrat n°", 40, y, { size: 9, color: C.muted });
      doc.text(c.number, 40, y + 20, { size: 18, bold: true, color: C.royal });
      doc.text("Assureur", doc.w - 40, y, { size: 9, color: C.muted, align: "right" });
      doc.text(insurerOf(c, opts), doc.w - 40, y + 20, { size: 14, bold: true, color: C.ink, align: "right", maxWidth: 260 });
      if (partner) doc.text("Compagnie : " + partner, doc.w - 40, y + 35, { size: 8.5, color: C.muted, align: "right", maxWidth: 260 });

      y = section(doc, "Assuré", 206);
      y = pairs(doc, [["Nom et prénom", u.name], ["Téléphone", u.phone], ["E-mail", u.email], ["Client depuis", day(u.createdAt)]], y);

      var ti = tariffInfo(c, v);
      y = section(doc, "Véhicule assuré", y + 6);
      y = pairs(doc, [["Marque et modèle", (val(v.brand) + " " + (v.model || "")).trim()], ["Immatriculation", v.plate],
        ["Année", v.year], ["Numéro de châssis (VIN)", v.vin], ["Catégorie", ti.label], ti.crit], y);

      y = section(doc, "Couverture", y + 6);
      var cover = [["Garantie", c.coverageName || "Responsabilité civile"], ["Tranche tarifaire", ti.band],
        ["Durée", c.months + " mois"], ["Prise d'effet", day(c.startDate)],
        ["Échéance (dernier jour inclus)", day(c.endDate)], ["Prime payée (TTC)", money(c.price)]];
      // Références de la compagnie, quand elles ont été saisies
      if (c.policyNumber || c.attestationNumber) cover.push(["Police n°", c.policyNumber], ["Attestation de la compagnie n°", c.attestationNumber]);
      y = pairs(doc, cover, y);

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

      footer(doc, opts.agency ? issued(opts, "Émis") : "Émis le " + stamp() + " · Signé électroniquement · Document de démonstration (application prototype).", opts);
      return doc.blob();
    });
  }

  /* ---------------------------------------------------- Reçu de paiement */
  function receipt(p, c, v, u, opts) {
    c = c || {}; v = v || {}; u = u || {}; opts = opts || {};
    return logo().then(function (img) {
      var doc = PDF.create({ title: "Reçu de paiement " + (c.number || ""), author: (opts.agency && opts.agency.name) || "Amas Assurances" });
      var ok = /réussi|success|paid|completed/i.test(p.status || "");
      header(doc, img, "REÇU DE PAIEMENT", "Reçu n° " + String(p.id || "").replace(/^pay_/, "").toUpperCase().slice(0, 12),
        { text: ok ? "PAYÉ" : String(p.status || "EN ATTENTE").toUpperCase(), color: ok ? C.ok : C.muted });

      var y = 150;
      doc.text("Montant payé", 40, y, { size: 9, color: C.muted });
      doc.text(money(p.amount), 40, y + 24, { size: 24, bold: true, color: C.royal });
      doc.text("Date", doc.w - 40, y, { size: 9, color: C.muted, align: "right" });
      doc.text(stamp(p.createdAt), doc.w - 40, y + 20, { size: 12, bold: true, color: C.ink, align: "right" });

      y = section(doc, "Paiement", 214);
      var payRows = [["Moyen de paiement", methodLabel(p.method)], ["Statut", ok ? "Paiement confirmé" : p.status],
        ["Référence", p.reference || p.id], ["Payé par", u.name]];
      if (opts.agent) payRows.push(["Encaissé par", opts.agent], ["Lieu", (opts.agency && opts.agency.name) || ""]);
      y = pairs(doc, payRows, y);

      y = section(doc, "Objet du paiement", y + 6);
      y = pairs(doc, [["Contrat", c.number], ["Assureur", insurerOf(c, opts)], ["Garantie", c.coverageName || "Responsabilité civile"], ["Durée", c.months ? c.months + " mois" : ""],
        ["Véhicule", (val(v.brand) + " " + (v.model || "")).trim()], ["Immatriculation", v.plate]], y);

      doc.rect(40, y + 10, doc.w - 80, 46, { fill: C.soft, radius: 8 });
      doc.text("Total TTC", 56, y + 38, { size: 11, bold: true, color: C.ink });
      doc.text(money(p.amount), doc.w - 56, y + 38, { size: 14, bold: true, color: C.royal, align: "right" });

      footer(doc, opts.agency ? issued(opts, "Reçu émis") : "Reçu émis le " + stamp() + " · Conservez ce reçu · Document de démonstration (application prototype).", opts);
      return doc.blob();
    });
  }

  /* ------------------------------------------- Bordereau de reversement
     r : { reference, from, to, count, premiums, commission, amount, rate, method, paidAt, note }
     lines : [{ number, client, plate, start, end, nette, ttc, commission, due }] */
  function bordereau(r, lines, opts) {
    opts = opts || {}; lines = lines || [];
    return logo().then(function (img) {
      var doc = PDF.create({ title: "Bordereau de reversement " + (r.reference || ""), author: (opts.agency && opts.agency.name) || "Amas Assurances" });
      var cols = [["N° contrat", 78, "l"], ["Assuré", 107, "l"], ["Immat.", 60, "l"], ["Période garantie", 88, "l"], ["Prime nette", 46, "r"], ["Prime TTC", 46, "r"], ["Commission", 42, "r"], ["À reverser", 48, "r"]];
      var x0 = 40, note = issued(opts, "Bordereau édité");
      function tableHead(y) {
        doc.rect(x0, y - 12, doc.w - 80, 18, { fill: C.soft, radius: 3 });
        var x = x0;
        cols.forEach(function (c) {
          doc.text(c[0], c[2] === "r" ? x + c[1] - 4 : x + 4, y, { size: 7, bold: true, color: C.muted, align: c[2] === "r" ? "right" : "left" });
          x += c[1];
        });
        return y + 18;
      }
      function row(cells, y, bold) {
        var x = x0;
        cols.forEach(function (c, i) {
          doc.text(cells[i], c[2] === "r" ? x + c[1] - 4 : x + 4, y, { size: 7.5, bold: !!bold, color: C.ink, align: c[2] === "r" ? "right" : "left", maxWidth: c[1] - 7 });
          x += c[1];
        });
      }
      header(doc, img, "BORDEREAU DE REVERSEMENT", "Réf. " + val(r.reference), { text: money(r.amount), color: C.ok });
      var y = section(doc, "Reversement", 150);
      y = pairs(doc, [["Compagnie", opts.company || "-"], ["Agence", (opts.agency && opts.agency.name) || "Amas Assurances"],
        ["Période des émissions", "du " + shortDay(r.from) + " au " + shortDay(r.to)], ["Date du reversement", day(r.paidAt)],
        ["Mode de reversement", methodLabel(r.method)], ["Taux de commission", (Math.round((+r.rate || 0) * 1000) / 10 + " %").replace(".", ",") + " de la prime nette"]], y);
      y = section(doc, "Contrats reversés (" + lines.length + ")", y + 4);
      y = tableHead(y + 4);
      var page = 1;
      lines.forEach(function (l) {
        if (y > doc.h - 96) {
          footer(doc, note + " · Page " + page, opts);
          doc.addPage(); page++;
          doc.text("Bordereau de reversement " + val(r.reference) + " (suite)", x0, 46, { size: 10, bold: true, color: C.royal });
          y = tableHead(70);
        }
        row([l.number, l.client, l.plate, shortDay(l.start) + " - " + shortDay(l.end), nfmt(l.nette), nfmt(l.ttc), nfmt(l.commission), nfmt(l.due)], y);
        doc.line(x0, y + 5, doc.w - 40, y + 5, { color: C.line });
        y += 16;
      });
      if (y > doc.h - 190) { footer(doc, note + " · Page " + page, opts); doc.addPage(); page++; y = 60; }
      var t = { nette: 0 }; lines.forEach(function (l) { t.nette += l.nette || 0; });
      doc.rect(x0, y - 8, doc.w - 80, 20, { fill: C.soft, radius: 3 });
      row(["TOTAL", lines.length + " contrat" + (lines.length > 1 ? "s" : ""), "", "", nfmt(t.nette), nfmt(r.premiums), nfmt(r.commission), nfmt(r.amount)], y + 5, true);
      y += 34;
      doc.rect(x0, y, doc.w - 80, 46, { fill: C.royal, radius: 8 });
      doc.text("Net à reverser à la compagnie", x0 + 16, y + 28, { size: 11, bold: true, color: "#FFFFFF" });
      doc.text(money(r.amount), doc.w - 56, y + 29, { size: 15, bold: true, color: "#FFFFFF", align: "right" });
      y += 62;
      if (r.note) y = doc.paragraph("Observation : " + r.note, x0, y, doc.w - 80, { size: 8.5, color: C.muted, lineHeight: 12 }) + 6;
      doc.text("Pour " + ((opts.agency && opts.agency.name) || "Amas Assurances"), x0, y + 14, { size: 9, bold: true, color: C.ink });
      doc.text("Pour la compagnie (reçu le ...... / ...... / ............)", doc.w / 2 + 10, y + 14, { size: 9, bold: true, color: C.ink });
      doc.rect(x0, y + 22, doc.w / 2 - 60, 52, { stroke: C.line, radius: 6 });
      doc.rect(doc.w / 2 + 10, y + 22, doc.w / 2 - 50, 52, { stroke: C.line, radius: 6 });
      footer(doc, note + (page > 1 ? " · Page " + page : ""), opts);
      return doc.blob();
    });
  }

  function fileName(prefix, id) { return prefix + "-" + String(id || "").replace(/[^A-Za-z0-9-]+/g, "") + ".pdf"; }

  global.Docs = { attestation: attestation, receipt: receipt, bordereau: bordereau, verifyUrl: verifyUrl, methodLabel: methodLabel,
    fileName: fileName, contractState: contractState };
})(window);
