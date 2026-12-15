/* ==========================================================================
   Amas Assurances — QR code (générateur local, aucune dépendance réseau)
   Encodeur QR Model 2 conforme ISO/IEC 18004 : mode octet (UTF-8),
   versions 1 à 40, niveaux de correction L/M/Q/H, choix automatique du masque.
   API :
     QR.matrix(text, ecl?)          -> { size, modules: boolean[][] }
     QR.svg(text, opts?)            -> chaîne SVG (vectorielle, nette à toute taille)
     QR.render(text, size, label?)  -> élément DOM prêt à insérer
   ========================================================================== */
(function (global) {
  "use strict";

  // Index : 0 = L, 1 = M, 2 = Q, 3 = H
  var ECL = { L: 0, M: 1, Q: 2, H: 3 };
  var ECL_FORMAT_BITS = [1, 0, 3, 2];

  var ECC_CODEWORDS_PER_BLOCK = [
    [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30, 26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28],
    [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30, 30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30],
    [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30]
  ];
  var NUM_ERROR_CORRECTION_BLOCKS = [
    [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15, 16, 17, 18, 19, 19, 20, 21, 22, 24, 25],
    [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25, 26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49],
    [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34, 35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68],
    [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37, 40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81]
  ];

  /* ---------------------------------------------------------------- Outils */
  function utf8Bytes(str) {
    if (typeof TextEncoder !== "undefined") return Array.prototype.slice.call(new TextEncoder().encode(str));
    var out = [], s = unescape(encodeURIComponent(str));
    for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
    return out;
  }
  function getBit(x, i) { return ((x >>> i) & 1) !== 0; }

  function numRawDataModules(ver) {
    var result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      var numAlign = Math.floor(ver / 7) + 2;
      result -= (25 * numAlign - 10) * numAlign - 55;
      if (ver >= 7) result -= 36;
    }
    return result;
  }
  function numDataCodewords(ver, ecl) {
    return Math.floor(numRawDataModules(ver) / 8) - ECC_CODEWORDS_PER_BLOCK[ecl][ver] * NUM_ERROR_CORRECTION_BLOCKS[ecl][ver];
  }

  /* --------------------------------------------------- Reed-Solomon GF(256) */
  function gfMul(x, y) {
    var z = 0;
    for (var i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11D);
      z ^= ((y >>> i) & 1) * x;
    }
    return z;
  }
  function rsDivisor(degree) {
    var result = [];
    for (var i = 0; i < degree - 1; i++) result.push(0);
    result.push(1);
    var root = 1;
    for (var k = 0; k < degree; k++) {
      for (var j = 0; j < result.length; j++) {
        result[j] = gfMul(result[j], root);
        if (j + 1 < result.length) result[j] ^= result[j + 1];
      }
      root = gfMul(root, 0x02);
    }
    return result;
  }
  function rsRemainder(data, divisor) {
    var result = divisor.map(function () { return 0; });
    data.forEach(function (b) {
      var factor = b ^ result.shift();
      result.push(0);
      divisor.forEach(function (coef, i) { result[i] ^= gfMul(coef, factor); });
    });
    return result;
  }

  /* ------------------------------------------------------------- Encodage */
  // forceVersion / forceMask : réservés aux tests (comparaison à une implémentation de référence)
  function encode(bytes, ecl, forceVersion, forceMask, boostEcl) {
    var ver, dataUsedBits;
    var minVer = forceVersion || 1, maxVer = forceVersion || 40;
    for (ver = minVer; ; ver++) {
      var ccBits = ver <= 9 ? 8 : 16;
      dataUsedBits = 4 + ccBits + bytes.length * 8;
      if (bytes.length < (1 << ccBits) && dataUsedBits <= numDataCodewords(ver, ecl) * 8) break;
      if (ver >= maxVer) throw new Error("Données trop longues pour un QR code");
    }
    if (boostEcl !== false) {
      for (var e = ecl + 1; e <= 3; e++) if (dataUsedBits <= numDataCodewords(ver, e) * 8) ecl = e;
    }

    // Flux de bits
    var bb = [];
    function append(val, len) { for (var i = len - 1; i >= 0; i--) bb.push((val >>> i) & 1); }
    append(0x4, 4);
    append(bytes.length, ver <= 9 ? 8 : 16);
    bytes.forEach(function (b) { append(b, 8); });
    var capacity = numDataCodewords(ver, ecl) * 8;
    append(0, Math.min(4, capacity - bb.length));
    append(0, (8 - bb.length % 8) % 8);
    for (var pad = 0xEC; bb.length < capacity; pad ^= 0xEC ^ 0x11) append(pad, 8);
    var data = [];
    for (var i = 0; i < bb.length; i += 8) {
      var byte = 0;
      for (var j = 0; j < 8; j++) byte = (byte << 1) | bb[i + j];
      data.push(byte);
    }

    // Blocs + correction d'erreurs + entrelacement
    var numBlocks = NUM_ERROR_CORRECTION_BLOCKS[ecl][ver];
    var blockEccLen = ECC_CODEWORDS_PER_BLOCK[ecl][ver];
    var rawCodewords = Math.floor(numRawDataModules(ver) / 8);
    var numShortBlocks = numBlocks - rawCodewords % numBlocks;
    var shortBlockLen = Math.floor(rawCodewords / numBlocks);
    var divisor = rsDivisor(blockEccLen);
    var blocks = [];
    for (var b = 0, k = 0; b < numBlocks; b++) {
      var dat = data.slice(k, k + shortBlockLen - blockEccLen + (b < numShortBlocks ? 0 : 1));
      k += dat.length;
      var ecc = rsRemainder(dat, divisor);
      if (b < numShortBlocks) dat.push(0);
      blocks.push(dat.concat(ecc));
    }
    var codewords = [];
    for (var c = 0; c < blocks[0].length; c++) {
      for (var bl = 0; bl < blocks.length; bl++) {
        if (c !== shortBlockLen - blockEccLen || bl >= numShortBlocks) codewords.push(blocks[bl][c]);
      }
    }

    return draw(ver, ecl, codewords, forceMask);
  }

  /* ------------------------------------------------------------- Dessin */
  function draw(ver, ecl, codewords, forceMask) {
    var size = ver * 4 + 17;
    var modules = [], isFn = [];
    for (var y = 0; y < size; y++) {
      modules.push(new Array(size).fill(false));
      isFn.push(new Array(size).fill(false));
    }
    function setFn(x, y, dark) { modules[y][x] = dark; isFn[y][x] = true; }

    // Motifs de synchronisation
    for (var i = 0; i < size; i++) { setFn(6, i, i % 2 === 0); setFn(i, 6, i % 2 === 0); }
    // Motifs de repérage (3 coins)
    function finder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) for (var dx = -4; dx <= 4; dx++) {
        var dist = Math.max(Math.abs(dx), Math.abs(dy)), xx = cx + dx, yy = cy + dy;
        if (xx >= 0 && xx < size && yy >= 0 && yy < size) setFn(xx, yy, dist !== 2 && dist !== 4);
      }
    }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    // Motifs d'alignement
    var align = [];
    if (ver > 1) {
      var numAlign = Math.floor(ver / 7) + 2;
      var step = ver === 32 ? 26 : Math.ceil((ver * 4 + 4) / (numAlign * 2 - 2)) * 2;
      align = [6];
      for (var pos = size - 7; align.length < numAlign; pos -= step) align.splice(1, 0, pos);
    }
    var na = align.length;
    for (var ai = 0; ai < na; ai++) for (var aj = 0; aj < na; aj++) {
      if ((ai === 0 && aj === 0) || (ai === 0 && aj === na - 1) || (ai === na - 1 && aj === 0)) continue;
      for (var ady = -2; ady <= 2; ady++) for (var adx = -2; adx <= 2; adx++)
        setFn(align[ai] + adx, align[aj] + ady, Math.max(Math.abs(adx), Math.abs(ady)) !== 1);
    }
    // Informations de format (provisoires) et de version
    function formatBits(mask) {
      var d = ECL_FORMAT_BITS[ecl] << 3 | mask, rem = d;
      for (var r = 0; r < 10; r++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
      var bits = (d << 10 | rem) ^ 0x5412;
      for (var f = 0; f <= 5; f++) setFn(8, f, getBit(bits, f));
      setFn(8, 7, getBit(bits, 6));
      setFn(8, 8, getBit(bits, 7));
      setFn(7, 8, getBit(bits, 8));
      for (f = 9; f < 15; f++) setFn(14 - f, 8, getBit(bits, f));
      for (f = 0; f < 8; f++) setFn(size - 1 - f, 8, getBit(bits, f));
      for (f = 8; f < 15; f++) setFn(8, size - 15 + f, getBit(bits, f));
      setFn(8, size - 8, true);
    }
    formatBits(0);
    if (ver >= 7) {
      var rem = ver;
      for (var r = 0; r < 12; r++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      var vbits = ver << 12 | rem;
      for (var v = 0; v < 18; v++) {
        var bit = getBit(vbits, v), a = size - 11 + v % 3, bb2 = Math.floor(v / 3);
        setFn(a, bb2, bit); setFn(bb2, a, bit);
      }
    }

    // Placement des données en zigzag
    var bitIdx = 0, totalBits = codewords.length * 8;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (var jj = 0; jj < 2; jj++) {
          var x = right - jj;
          var upward = ((right + 1) & 2) === 0;
          var yy = upward ? size - 1 - vert : vert;
          if (!isFn[yy][x] && bitIdx < totalBits) {
            modules[yy][x] = getBit(codewords[bitIdx >>> 3], 7 - (bitIdx & 7));
            bitIdx++;
          }
        }
      }
    }

    function applyMask(mask) {
      for (var my = 0; my < size; my++) for (var mx = 0; mx < size; mx++) {
        var inv;
        switch (mask) {
          case 0: inv = (mx + my) % 2 === 0; break;
          case 1: inv = my % 2 === 0; break;
          case 2: inv = mx % 3 === 0; break;
          case 3: inv = (mx + my) % 3 === 0; break;
          case 4: inv = (Math.floor(mx / 3) + Math.floor(my / 2)) % 2 === 0; break;
          case 5: inv = mx * my % 2 + mx * my % 3 === 0; break;
          case 6: inv = (mx * my % 2 + mx * my % 3) % 2 === 0; break;
          default: inv = ((mx + my) % 2 + mx * my % 3) % 2 === 0;
        }
        if (!isFn[my][mx] && inv) modules[my][mx] = !modules[my][mx];
      }
    }

    function penalty() {
      var result = 0, run, color, hist;
      function addHistory(len, h) { if (h[0] === 0) len += size; h.pop(); h.unshift(len); }
      function countPatterns(h) {
        var n = h[1];
        var core = n > 0 && h[2] === n && h[3] === n * 3 && h[4] === n && h[5] === n;
        return (core && h[0] >= n * 4 && h[6] >= n ? 1 : 0) + (core && h[6] >= n * 4 && h[0] >= n ? 1 : 0);
      }
      function terminate(curColor, curLen, h) {
        if (curColor) { addHistory(curLen, h); curLen = 0; }
        curLen += size;
        addHistory(curLen, h);
        return countPatterns(h);
      }
      for (var py = 0; py < size; py++) {
        color = false; run = 0; hist = [0, 0, 0, 0, 0, 0, 0];
        for (var px = 0; px < size; px++) {
          if (modules[py][px] === color) { run++; if (run === 5) result += 3; else if (run > 5) result++; }
          else { addHistory(run, hist); if (!color) result += countPatterns(hist) * 40; color = modules[py][px]; run = 1; }
        }
        result += terminate(color, run, hist) * 40;
      }
      for (var qx = 0; qx < size; qx++) {
        color = false; run = 0; hist = [0, 0, 0, 0, 0, 0, 0];
        for (var qy = 0; qy < size; qy++) {
          if (modules[qy][qx] === color) { run++; if (run === 5) result += 3; else if (run > 5) result++; }
          else { addHistory(run, hist); if (!color) result += countPatterns(hist) * 40; color = modules[qy][qx]; run = 1; }
        }
        result += terminate(color, run, hist) * 40;
      }
      for (var by = 0; by < size - 1; by++) for (var bx = 0; bx < size - 1; bx++) {
        var c0 = modules[by][bx];
        if (c0 === modules[by][bx + 1] && c0 === modules[by + 1][bx] && c0 === modules[by + 1][bx + 1]) result += 3;
      }
      var dark = 0;
      modules.forEach(function (row) { row.forEach(function (m) { if (m) dark++; }); });
      var total = size * size;
      result += (Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1) * 10;
      return result;
    }

    var mask = forceMask;
    if (mask == null || mask < 0) {
      var best = Infinity;
      for (var m = 0; m < 8; m++) {
        applyMask(m); formatBits(m);
        var p = penalty();
        if (p < best) { best = p; mask = m; }
        applyMask(m);
      }
    }
    applyMask(mask);
    formatBits(mask);
    return { size: size, version: ver, mask: mask, modules: modules };
  }

  /* ---------------------------------------------------------------- API */
  function matrix(text, ecl) {
    return encode(utf8Bytes(String(text)), ECL[ecl || "M"] != null ? ECL[ecl || "M"] : 1);
  }

  // Chemin SVG : une sous-trajectoire par segment horizontal de modules sombres
  function svg(text, opts) {
    opts = opts || {};
    var q = matrix(text, opts.ecl);
    var margin = opts.margin != null ? opts.margin : 2;
    var dim = q.size + margin * 2;
    var d = "";
    for (var y = 0; y < q.size; y++) {
      var x = 0;
      while (x < q.size) {
        if (!q.modules[y][x]) { x++; continue; }
        var start = x;
        while (x < q.size && q.modules[y][x]) x++;
        d += "M" + (start + margin) + " " + (y + margin) + "h" + (x - start) + "v1h-" + (x - start) + "z";
      }
    }
    var px = opts.size ? ' width="' + opts.size + '" height="' + opts.size + '"' : "";
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + dim + " " + dim + '"' + px +
      ' shape-rendering="crispEdges" role="img" aria-label="' + (opts.label || "QR code") + '">' +
      '<rect width="' + dim + '" height="' + dim + '" fill="' + (opts.light || "#fff") + '"/>' +
      '<path d="' + d + '" fill="' + (opts.dark || "#0B1A3D") + '"/></svg>';
  }

  // Élément prêt à insérer (même signature que l'ancienne version)
  function render(data, size, fallbackLabel) {
    size = size || 180;
    var wrap = document.createElement("div");
    wrap.className = "qr-box";
    wrap.style.cssText = "width:" + size + "px;height:" + size + "px;display:grid;place-items:center;background:#fff;border-radius:14px;padding:8px;border:1px solid var(--border)";
    try {
      wrap.innerHTML = svg(data, { size: size - 16, margin: 1, label: "QR code de vérification" });
    } catch (e) {
      wrap.innerHTML = '<div style="text-align:center;color:#1B42A1;font-family:monospace;font-size:.8rem;word-break:break-all">' + (fallbackLabel || "") + '</div>';
    }
    return wrap;
  }

  global.QR = { matrix: matrix, svg: svg, render: render, _encode: encode, _utf8: utf8Bytes };
})(typeof window !== "undefined" ? window : globalThis);
