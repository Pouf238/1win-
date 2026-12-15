/* ==========================================================================
   Amas Assurances — Générateur PDF minimal (aucune dépendance)
   Texte Helvetica (encodage WinAnsi : accents français pris en charge),
   rectangles (arrondis), traits, images JPEG, QR codes vectoriels.
   Coordonnées en points, origine en HAUT à gauche (converties en interne).
   ========================================================================== */
(function (global) {
  "use strict";

  // Chasses Helvetica / Helvetica-Bold (1/1000 em) pour les caractères 32 à 126
  var W_REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
  var W_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];

  // Caractères Unicode hors Latin-1 présents dans WinAnsi (cp1252)
  var CP1252 = { 0x20AC: 0x80, 0x201A: 0x82, 0x0192: 0x83, 0x201E: 0x84, 0x2026: 0x85, 0x2020: 0x86, 0x2021: 0x87, 0x02C6: 0x88, 0x2030: 0x89, 0x0160: 0x8A, 0x2039: 0x8B, 0x0152: 0x8C, 0x017D: 0x8E, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x02DC: 0x98, 0x2122: 0x99, 0x0161: 0x9A, 0x203A: 0x9B, 0x0153: 0x9C, 0x017E: 0x9E, 0x0178: 0x9F };

  // Chaîne JS -> codes WinAnsi (caractères non représentables retirés)
  function toWinAnsi(str) {
    var out = [];
    String(str == null ? "" : str).split("").forEach(function (ch) {
      var c = ch.charCodeAt(0);
      if (c === 0x202F || c === 0x2009 || c === 0x2007) c = 0x20;       // espaces fines (Intl fr-FR)
      if (c >= 0xD800 && c <= 0xDFFF) return;                          // emoji & co
      if (c === 9) c = 0x20;
      if (c < 0x20) return;
      if (c <= 0x7E || (c >= 0xA0 && c <= 0xFF)) out.push(c);
      else if (CP1252[c]) out.push(CP1252[c]);
    });
    return out;
  }
  function charWidth(code, bold) {
    var table = bold ? W_BOLD : W_REG;
    if (code >= 32 && code <= 126) return table[code - 32];
    if (code === 0xA0) return 278;
    if (code >= 0xC0 && code <= 0xFF) {                                 // lettres accentuées : chasse de la lettre de base
      var base = String.fromCharCode(code).normalize("NFD").charCodeAt(0);
      if (base >= 32 && base <= 126) return table[base - 32];
    }
    if (code === 0x95) return 350;
    if (code === 0x96) return 556;
    if (code === 0x97) return 1000;
    return 556;
  }
  function pdfString(codes) {
    var s = "(";
    codes.forEach(function (c) {
      if (c === 0x28 || c === 0x29 || c === 0x5C) s += "\\" + String.fromCharCode(c);
      else if (c < 0x20 || c > 0x7E) s += "\\" + ("00" + c.toString(8)).slice(-3);
      else s += String.fromCharCode(c);
    });
    return s + ")";
  }
  // Chaîne de métadonnées (titre, auteur) : UTF-16BE avec BOM, en hexadécimal
  function pdfTextString(str) {
    var hex = "<FEFF";
    String(str == null ? "" : str).split("").forEach(function (ch) {
      hex += ("000" + ch.charCodeAt(0).toString(16).toUpperCase()).slice(-4);
    });
    return hex + ">";
  }
  function num(n) { return (Math.round(n * 100) / 100).toString(); }
  function rgb(hex) {
    var h = String(hex || "#000").replace("#", "");
    if (h.length === 3) h = h.split("").map(function (x) { return x + x; }).join("");
    return [0, 2, 4].map(function (i) { return num(parseInt(h.substr(i, 2), 16) / 255); }).join(" ");
  }

  function PDFDoc(opts) {
    opts = opts || {};
    this.w = 595.28; this.h = 841.89;                                  // A4
    this.title = opts.title || "Document";
    this.author = opts.author || "Amas Assurances";
    this.pages = []; this.images = [];
    this.addPage();
  }
  PDFDoc.prototype = {
    addPage: function () { this.cur = []; this.pages.push(this.cur); return this; },
    _op: function (s) { this.cur.push(s); },
    _y: function (y) { return this.h - y; },

    textWidth: function (str, size, bold) {
      var w = 0;
      toWinAnsi(str).forEach(function (c) { w += charWidth(c, bold); });
      return w * (size || 10) / 1000;
    },
    wrap: function (str, maxWidth, size, bold) {
      var self = this, lines = [];
      String(str == null ? "" : str).split("\n").forEach(function (para) {
        var words = para.split(/\s+/), line = "";
        words.forEach(function (word) {
          var test = line ? line + " " + word : word;
          if (self.textWidth(test, size, bold) <= maxWidth || !line) line = test;
          else { lines.push(line); line = word; }
        });
        lines.push(line);
      });
      return lines;
    },
    text: function (str, x, y, o) {
      o = o || {};
      var size = o.size || 10, bold = !!o.bold;
      var s = String(str == null ? "" : str);
      if (o.maxWidth) {                                                  // tronque avec « … » si besoin
        while (s.length > 1 && this.textWidth(s, size, bold) > o.maxWidth) s = s.slice(0, -2) + "…";
      }
      var w = this.textWidth(s, size, bold);
      var tx = o.align === "right" ? x - w : o.align === "center" ? x - w / 2 : x;
      this._op("BT /" + (bold ? "F2" : "F1") + " " + num(size) + " Tf " + rgb(o.color || "#0B1A3D") + " rg 1 0 0 1 " +
        num(tx) + " " + num(this._y(y)) + " Tm " + pdfString(toWinAnsi(s)) + " Tj ET");
      return w;
    },
    paragraph: function (str, x, y, maxWidth, o) {
      o = o || {};
      var size = o.size || 10, lh = o.lineHeight || size * 1.4, self = this;
      this.wrap(str, maxWidth, size, o.bold).forEach(function (line, i) {
        self.text(line, x, y + i * lh, { size: size, bold: o.bold, color: o.color });
      });
      return y + this.wrap(str, maxWidth, size, o.bold).length * lh;
    },
    rect: function (x, y, w, h, o) {
      o = o || {};
      var r = Math.min(o.radius || 0, w / 2, h / 2), X = x, Y = this._y(y + h);
      var path;
      if (!r) path = num(X) + " " + num(Y) + " " + num(w) + " " + num(h) + " re";
      else {
        var k = r * 0.5523;
        path = [
          num(X + r) + " " + num(Y) + " m",
          num(X + w - r) + " " + num(Y) + " l",
          num(X + w - r + k) + " " + num(Y) + " " + num(X + w) + " " + num(Y + r - k) + " " + num(X + w) + " " + num(Y + r) + " c",
          num(X + w) + " " + num(Y + h - r) + " l",
          num(X + w) + " " + num(Y + h - r + k) + " " + num(X + w - r + k) + " " + num(Y + h) + " " + num(X + w - r) + " " + num(Y + h) + " c",
          num(X + r) + " " + num(Y + h) + " l",
          num(X + r - k) + " " + num(Y + h) + " " + num(X) + " " + num(Y + h - r + k) + " " + num(X) + " " + num(Y + h - r) + " c",
          num(X) + " " + num(Y + r) + " l",
          num(X) + " " + num(Y + r - k) + " " + num(X + r - k) + " " + num(Y) + " " + num(X + r) + " " + num(Y) + " c",
          "h"
        ].join(" ");
      }
      var paint = o.fill && o.stroke ? "B" : o.fill ? "f" : "S";
      this._op("q " + (o.fill ? rgb(o.fill) + " rg " : "") + (o.stroke ? rgb(o.stroke) + " RG " + num(o.lineWidth || 1) + " w " : "") + path + " " + paint + " Q");
    },
    line: function (x1, y1, x2, y2, o) {
      o = o || {};
      this._op("q " + rgb(o.color || "#C9D3E8") + " RG " + num(o.width || 0.8) + " w " + num(x1) + " " + num(this._y(y1)) + " m " + num(x2) + " " + num(this._y(y2)) + " l S Q");
    },
    // img = { bytes: Uint8Array (JPEG), w, h } (dimensions en pixels)
    image: function (img, x, y, w, h) {
      var idx = this.images.indexOf(img);
      if (idx < 0) { this.images.push(img); idx = this.images.length - 1; }
      this._op("q " + num(w) + " 0 0 " + num(h) + " " + num(x) + " " + num(this._y(y + h)) + " cm /Im" + (idx + 1) + " Do Q");
    },
    // QR code vectoriel (segments horizontaux fusionnés)
    qr: function (text, x, y, size, o) {
      o = o || {};
      var q = global.QR.matrix(text, o.ecl || "M");
      var cell = size / q.size, ops = [];
      for (var r = 0; r < q.size; r++) {
        var c = 0;
        while (c < q.size) {
          if (!q.modules[r][c]) { c++; continue; }
          var start = c;
          while (c < q.size && q.modules[r][c]) c++;
          ops.push(num(x + start * cell) + " " + num(this._y(y + (r + 1) * cell)) + " " + num((c - start) * cell + 0.05) + " " + num(cell + 0.05) + " re");
        }
      }
      this._op("q " + rgb(o.color || "#0B1A3D") + " rg " + ops.join(" ") + " f Q");
    },

    output: function () {
      var chunks = [], offsets = [], length = 0, self = this;
      function push(part) {
        var bytes = typeof part === "string" ? latin1(part) : part;
        chunks.push(bytes); length += bytes.length;
      }
      function latin1(s) { var a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i) & 255; return a; }
      function obj(n, body) { offsets[n] = length; push(n + " 0 obj\n"); body(); push("\nendobj\n"); }

      var nImages = this.images.length, firstImage = 6, firstPage = firstImage + nImages;
      var total = firstPage + this.pages.length * 2;
      push("%PDF-1.4\n"); push(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));

      obj(1, function () { push("<< /Type /Catalog /Pages 2 0 R >>"); });
      var kids = self.pages.map(function (_, i) { return (firstPage + i * 2) + " 0 R"; }).join(" ");
      obj(2, function () { push("<< /Type /Pages /Kids [" + kids + "] /Count " + self.pages.length + " >>"); });
      obj(3, function () { push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"); });
      obj(4, function () { push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"); });
      var d = new Date(), pad = function (n) { return ("0" + n).slice(-2); };
      var stamp = "D:" + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
      obj(5, function () {
        push("<< /Title " + pdfTextString(self.title) + " /Author " + pdfTextString(self.author) +
          " /Producer (Amas Assurances) /CreationDate (" + stamp + ") >>");
      });
      this.images.forEach(function (img, i) {
        obj(firstImage + i, function () {
          push("<< /Type /XObject /Subtype /Image /Width " + img.w + " /Height " + img.h +
            " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + img.bytes.length + " >>\nstream\n");
          push(img.bytes); push("\nendstream");
        });
      });
      var xobjects = this.images.map(function (_, i) { return "/Im" + (i + 1) + " " + (firstImage + i) + " 0 R"; }).join(" ");
      this.pages.forEach(function (ops, i) {
        var pageNum = firstPage + i * 2, contentNum = pageNum + 1;
        obj(pageNum, function () {
          push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + num(self.w) + " " + num(self.h) + "] " +
            "/Resources << /Font << /F1 3 0 R /F2 4 0 R >>" + (xobjects ? " /XObject << " + xobjects + " >>" : "") + " >> " +
            "/Contents " + contentNum + " 0 R >>");
        });
        var content = ops.join("\n");
        obj(contentNum, function () { push("<< /Length " + content.length + " >>\nstream\n" + content + "\nendstream"); });
      });

      var xref = length;
      var table = "xref\n0 " + total + "\n0000000000 65535 f \n";
      for (var n = 1; n < total; n++) table += ("0000000000" + offsets[n]).slice(-10) + " 00000 n \n";
      push(table + "trailer\n<< /Size " + total + " /Root 1 0 R /Info 5 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");

      var out = new Uint8Array(length), pos = 0;
      chunks.forEach(function (c) { out.set(c, pos); pos += c.length; });
      return out;
    },
    blob: function () { return new Blob([this.output()], { type: "application/pdf" }); }
  };

  // Charge une image (même origine) et la convertit en JPEG intégrable.
  // opts.width : largeur en pixels ; opts.background : couleur de fond (pour la transparence)
  function jpegFromUrl(url, opts) {
    opts = opts || {};
    return new Promise(function (resolve, reject) {
      var im = new Image();
      im.onload = function () {
        var w = opts.width || im.naturalWidth, h = Math.round(w * im.naturalHeight / im.naturalWidth);
        resolve(jpegFromSource(im, w, h, opts.background));
      };
      im.onerror = function () { reject(new Error("Image introuvable : " + url)); };
      im.src = url;
    });
  }
  function jpegFromSource(source, w, h, background) {
    var cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    var ctx = cv.getContext("2d");
    ctx.fillStyle = background || "#FFFFFF";
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(source, 0, 0, w, h);
    var b64 = cv.toDataURL("image/jpeg", 0.92).split(",")[1];
    var bin = atob(b64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes: bytes, w: w, h: h };
  }

  global.PDF = {
    create: function (opts) { return new PDFDoc(opts); },
    jpegFromUrl: jpegFromUrl,
    jpegFromSource: jpegFromSource,
    _toWinAnsi: toWinAnsi
  };
})(window);
