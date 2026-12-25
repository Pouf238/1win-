/* Symo Print — fiche produit : « Voir mon logo sur cet article » (25 déc. 2026).
   Le client choisit l'image de son logo : elle prend la place du logo Symo Print sur la photo de l'article, au même endroit, avec la même lumière.
   Il peut ensuite la déplacer du doigt, changer sa taille, la passer en blanc, retirer son fond.
   Tout se fait dans le navigateur (dessin sur un canvas) : le fichier n'est PAS envoyé au site. Le logo est gardé le temps de la visite (onglet ouvert) pour
   l'afficher aussi sur les autres articles. Sans JavaScript, le bloc reste caché et la fiche ne change pas.
   Données : <script id="pzones"> = { adresse de la photo : { nu : adresse de la même photo sans logo, z : [zones] } } (voir product_tryon() et zones.json). */
(function () {
  'use strict';
  var d = document, gal = d.querySelector('[data-gallery]'), ui = d.querySelector('[data-tryon]'), data = null;
  try { data = JSON.parse(d.getElementById('pzones').textContent); } catch (e) { data = null; }
  if (!gal || !ui || !data || !Object.keys(data).length || !d.createElement('canvas').getContext || !window.URL || !window.Uint8ClampedArray) return;
  var main = gal.querySelector('.main'), gz = main ? main.querySelector('.gz') : null, gimg = d.getElementById('gimg'); if (!gz || !gimg) return;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var S = 1024, A = 2476 / 756;   // côté du canvas (les photos font 1024 px) ; proportions du logo Symo Print, qui a servi à tracer les zones
  var $ = function (q) { return ui.querySelector(q); }, file = d.getElementById('tryfile'), range = d.getElementById('trysize');
  var paneA = $('.try-a'), paneB = $('.try-b'), okMsg = $('.try-ok'), msg = $('.try-msg'), bWhite = $('[data-try=white]'), bBg = $('[data-try=bg]'), bJoin = $('[data-try=join]');
  var cv = d.createElement('canvas'); cv.width = cv.height = S; cv.className = 'try-cv'; cv.hidden = true; cv.setAttribute('aria-hidden', 'true'); gz.appendChild(cv);
  var cx = cv.getContext('2d', { willReadFrequently: true });
  var st = { on: false, raw: null, vars: {}, k: 1, tx: 0, ty: 0, white: null, bg: true, file: null, joined: false, name: '' };
  var nus = {}, urls = {}, hds = [], boxes = [], cur = gimg.getAttribute('src'), raf = 0, anim = 0;
  [].forEach.call(gal.querySelectorAll('.thumbs button.on'), function (b) { cur = b.getAttribute('data-img') || cur; });
  ui.hidden = false;

  /* ---------- préparation du logo du client ---------- */
  function work(img) {   // image → canvas de travail (900 px au plus : assez pour une photo de 1024 px, léger pour un téléphone)
    var w = img.naturalWidth || img.width || 600, h = img.naturalHeight || img.height || 300, k = Math.min(1, 900 / Math.max(w, h)), c = d.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k)); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c;
  }
  function border(p, w, h) {   // le tour de l'image est-il d'une seule couleur pleine (fond blanc d'un JPG, par exemple) ? → [r, v, b], sinon null
    var xs = [], x, y, step = Math.max(1, Math.round((w + h) / 240));
    function add(x, y) { var k = (y * w + x) * 4; xs.push([p[k], p[k + 1], p[k + 2], p[k + 3]]); }
    for (x = 0; x < w; x += step) { add(x, 0); add(x, h - 1); } for (y = 0; y < h; y += step) { add(0, y); add(w - 1, y); }
    var op = xs.filter(function (c) { return c[3] > 240; }); if (op.length < xs.length * .9) return null;   // tour déjà transparent : il n'y a pas de fond à retirer
    var med = [0, 1, 2].map(function (k) { var a = op.map(function (c) { return c[k]; }).sort(function (a, b) { return a - b; }); return a[a.length >> 1]; });
    var near = op.filter(function (c) { return Math.max(Math.abs(c[0] - med[0]), Math.abs(c[1] - med[1]), Math.abs(c[2] - med[2])) < 34; }).length;
    return near >= op.length * .93 ? med : null;
  }
  function variant(noBg, white) {   // logo prêt à poser : fond retiré (ou non), tout en blanc (ou non), marges vides rognées
    var key = (noBg ? 'n' : 'f') + (white ? 'b' : 'c'); if (st.vars[key] !== undefined) return st.vars[key];
    var src = st.raw, w = src.width, h = src.height, c = d.createElement('canvas'); c.width = w; c.height = h; var g = c.getContext('2d'); g.drawImage(src, 0, 0);
    var id = g.getImageData(0, 0, w, h), p = id.data, n = w * h, i, k, bgc = noBg ? st.bgc : null, x0 = w, y0 = h, x1 = -1, y1 = -1, x, y, sl = 0, sa = 0;
    for (i = 0; i < n; i++) {
      k = i * 4;
      if (bgc) { var dist = Math.max(Math.abs(p[k] - bgc[0]), Math.abs(p[k + 1] - bgc[1]), Math.abs(p[k + 2] - bgc[2])); if (dist < 74) p[k + 3] = dist <= 26 ? 0 : Math.round(p[k + 3] * (dist - 26) / 48); }   // couleur du fond : transparente (bord adouci)
      if (p[k + 3] > 20) { x = i % w; y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; sl += (.299 * p[k] + .587 * p[k + 1] + .114 * p[k + 2]) * p[k + 3]; sa += p[k + 3]; }
      if (white) p[k] = p[k + 1] = p[k + 2] = 255;
    }
    if (x1 < x0 || y1 < y0) return (st.vars[key] = null);   // plus rien de visible
    g.putImageData(id, 0, 0); var o = d.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1; o.getContext('2d').drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
    o.lum = sa ? sl / sa / 255 : 1; return (st.vars[key] = o);
  }
  function whiteFor(z) { if (st.white !== null) return st.white; var v = variant(st.bg, false) || variant(false, false); return !!(z.b && v && v.lum < .5); }   // surface foncée et logo foncé : en blanc d'office (le client peut revenir aux couleurs)
  function pick(z) { return variant(st.bg, whiteFor(z)) || variant(false, whiteFor(z)) || variant(false, false); }

  /* ---------- géométrie : où poser le logo dans la zone ---------- */
  function homo(s, t) {   // transformation en perspective de 4 points vers 4 points (8 inconnues)
    var M = [], i, j, k, c, r, f, row;
    for (i = 0; i < 4; i++) { var x = s[i][0], y = s[i][1], u = t[i][0], v = t[i][1]; M.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]); M.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]); }
    for (c = 0; c < 8; c++) {
      r = c; for (j = c + 1; j < 8; j++) if (Math.abs(M[j][c]) > Math.abs(M[r][c])) r = j; row = M[c]; M[c] = M[r]; M[r] = row; if (Math.abs(M[c][c]) < 1e-12) return null;
      for (j = 0; j < 8; j++) if (j !== c) { f = M[j][c] / M[c][c]; for (k = c; k < 9; k++) M[j][k] -= f * M[c][k]; }
    }
    return M.map(function (row, i) { return row[8] / row[i]; });
  }
  function mp(H, u, v) { var w = H[6] * u + H[7] * v + 1; return [(H[0] * u + H[1] * v + H[2]) / w, (H[3] * u + H[4] * v + H[5]) / w]; }
  function quad(z) { return z.q.map(function (p) { return [p[0] * S / 100, p[1] * S / 100]; }); }
  function mip(lg, wpx) {   // copie du logo ramenée près de sa taille d'arrivée (net, sans scintillement), couleurs déjà multipliées par l'opacité
    var w = Math.min(lg.width, Math.max(16, Math.round(Math.pow(1.25, Math.ceil(Math.log(Math.max(8, wpx) * 1.3) / Math.log(1.25)))))); lg.mips = lg.mips || {};
    if (lg.mips[w]) return lg.mips[w]; if (Object.keys(lg.mips).length > 5) lg.mips = {};
    var src = lg, cw = lg.width, ch = lg.height, h = Math.max(1, Math.round(lg.height * w / lg.width)), c, g;
    while (cw / 2 >= w) { cw = Math.max(1, cw >> 1); ch = Math.max(1, ch >> 1); c = d.createElement('canvas'); c.width = cw; c.height = ch; g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, cw, ch); src = c; }   // réduction par moitiés : garde les traits fins
    c = d.createElement('canvas'); c.width = w; c.height = h; g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, w, h);
    var id = g.getImageData(0, 0, w, h).data, pm = new Float32Array(w * h * 4), i, al;
    for (i = 0; i < w * h * 4; i += 4) { al = id[i + 3] / 255; pm[i] = id[i] / 255 * al; pm[i + 1] = id[i + 1] / 255 * al; pm[i + 2] = id[i + 2] / 255 * al; pm[i + 3] = al; }
    return (lg.mips[w] = { w: w, h: h, pm: pm });
  }
  var UNIT = [[0, 0], [1, 0], [1, 1], [0, 1]], SMAX = Math.sin(1.5), pool = new Float32Array(0);
  /* Le logo posé dans la zone, point par point : pour chaque point de la photo, on retrouve le point du logo qui s'y imprime
     (perspective de la surface, puis arrondi du cylindre pour un mug ou une bouteille). Renvoie le rectangle occupé et ses couleurs (0 à 1), ou null. */
  function warp(z, lg) {
    var Q = quad(z), H = homo(UNIT, Q), Hi = homo(Q, UNIT); if (!H || !Hi) return null;
    var ar = lg.width / lg.height, wl = Math.sqrt(ar / A), hl = Math.sqrt(A / ar), f = Math.min(1, 1.3 / wl, 2.1 / hl); wl *= f * st.k; hl *= f * st.k;   // même surface que le logo d'exemple, quelle que soit la forme du logo du client
    var th = (z.cyl || 0) * Math.PI / 180, sth = th ? Math.sin(th) : 0, tx = st.tx, ty = st.ty, xs = [], ys = [], n = th ? 16 : 4, i, x, y;
    function fw(t, v) { var u; if (th) u = (Math.sin(Math.max(-1.5, Math.min(1.5, th * (2 * tx + (2 * t - 1) * wl)))) / sth + 1) / 2; else u = .5 + tx + (t - .5) * wl; return mp(H, u, .5 + ty + (v - .5) * hl); }
    for (i = 0; i <= n; i++) [fw(i / n, 0), fw(i / n, 1), fw(0, i / n), fw(1, i / n)].forEach(function (p) { xs.push(p[0]); ys.push(p[1]); });
    var x0 = Math.max(0, Math.floor(Math.min.apply(null, xs)) - 2), y0 = Math.max(0, Math.floor(Math.min.apply(null, ys)) - 2), x1 = Math.min(S, Math.ceil(Math.max.apply(null, xs)) + 2), y1 = Math.min(S, Math.ceil(Math.max.apply(null, ys)) + 2), w = x1 - x0, h = y1 - y0;
    if (w < 2 || h < 2) return null;
    var pa = fw(0, .5), pb = fw(1, .5), m = mip(lg, Math.hypot(pb[0] - pa[0], pb[1] - pa[1])), mw = m.w, mh = m.h, pm = m.pm, need = w * h * 4;
    if (pool.length < need) pool = new Float32Array(need); else pool.fill(0, 0, need);
    var L = pool, X, Y, den, u, v, t, sp, fx, fy, ix, iy, ax, ay, k, o, w00, w10, w01, w11, r, g, bl, al, k2;
    for (y = 0; y < h; y++) for (x = 0; x < w; x++) {
      X = x0 + x + .5; Y = y0 + y + .5; den = Hi[6] * X + Hi[7] * Y + 1; if (den <= 1e-6) continue;
      u = (Hi[0] * X + Hi[1] * Y + Hi[2]) / den; v = (Hi[3] * X + Hi[4] * Y + Hi[5]) / den;
      if (th) { sp = (2 * u - 1) * sth; if (sp < -SMAX || sp > SMAX) continue; t = ((Math.asin(sp) / th - 2 * tx) / wl + 1) / 2; } else t = (u - .5 - tx) / wl + .5;
      fx = t * mw - .5; fy = ((v - .5 - ty) / hl + .5) * mh - .5; if (fx <= -1 || fy <= -1 || fx >= mw || fy >= mh) continue;
      ix = Math.floor(fx); iy = Math.floor(fy); ax = fx - ix; ay = fy - iy; w00 = (1 - ax) * (1 - ay); w10 = ax * (1 - ay); w01 = (1 - ax) * ay; w11 = ax * ay; r = g = bl = al = 0;
      if (iy >= 0) { if (ix >= 0) { k2 = (iy * mw + ix) * 4; r += pm[k2] * w00; g += pm[k2 + 1] * w00; bl += pm[k2 + 2] * w00; al += pm[k2 + 3] * w00; } if (ix + 1 < mw) { k2 = (iy * mw + ix + 1) * 4; r += pm[k2] * w10; g += pm[k2 + 1] * w10; bl += pm[k2 + 2] * w10; al += pm[k2 + 3] * w10; } }
      if (iy + 1 < mh) { if (ix >= 0) { k2 = ((iy + 1) * mw + ix) * 4; r += pm[k2] * w01; g += pm[k2 + 1] * w01; bl += pm[k2 + 2] * w01; al += pm[k2 + 3] * w01; } if (ix + 1 < mw) { k2 = ((iy + 1) * mw + ix + 1) * 4; r += pm[k2] * w11; g += pm[k2 + 1] * w11; bl += pm[k2 + 2] * w11; al += pm[k2 + 3] * w11; } }
      if (al < .004) continue; k = (y * w + x) * 4; L[k] = r / al; L[k + 1] = g / al; L[k + 2] = bl / al; L[k + 3] = al;
    }
    return { x: x0, y: y0, w: w, h: h, L: L };
  }
  function blur(a, w, h, r) {   // flou rapide de la clarté (2 passes en ligne, 2 en colonne)
    var b = new Float32Array(a.length), pass, x, y, s, i, n = 2 * r + 1;
    for (pass = 0; pass < 2; pass++) {
      for (y = 0; y < h; y++) { s = 0; for (x = -r; x <= r; x++) s += a[y * w + Math.min(w - 1, Math.max(0, x))]; for (x = 0; x < w; x++) { b[y * w + x] = s / n; s += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)]; } }
      for (x = 0; x < w; x++) { s = 0; for (y = -r; y <= r; y++) s += b[Math.min(h - 1, Math.max(0, y)) * w + x]; for (y = 0; y < h; y++) { a[y * w + x] = s / n; s += b[Math.min(h - 1, y + r + 1) * w + x] - b[Math.max(0, y - r) * w + x]; } }
    }
    return a;
  }
  /* ---------- encrage : le logo prend la lumière et le grain de la photo (même calcul que pour le logo d'exemple) ----------
     « mult » : encre sur surface claire (la couleur du support passe à travers) ; « norm » : couleur pleine, ombrée comme le support (kraft, textile foncé, métal). */
  function ink(g, z, b, rev, white) {
    var L = b.L, B = g.getImageData(b.x, b.y, b.w, b.h), P = B.data, n = b.w * b.h, o = z.o || .92, norm = z.m === 'norm' || white, i, k, a;
    var lo = z.ombre == null ? .5 : z.ombre, tex = z.tex == null ? (norm ? .6 : 0) : z.tex, lum = null, soft = null, ref = 1, edge = rev == null ? 0 : rev * (b.w + 16);
    if (norm || tex) { lum = new Float32Array(n); for (i = 0; i < n; i++) { k = i * 4; lum[i] = (.299 * P[k] + .587 * P[k + 1] + .114 * P[k + 2]) / 255; } soft = blur(new Float32Array(lum), b.w, b.h, 3); }
    if (norm) { var hist = new Uint32Array(256), cnt = 0, acc = 0; for (i = 0; i < n; i++) if (L[i * 4 + 3] > .5) { hist[(lum[i] * 255) | 0]++; cnt++; } for (k = 0; k < 256 && cnt; k++) { acc += hist[k]; if (acc >= cnt * .92) { ref = Math.max(.03, k / 255); break; } } }
    for (i = 0; i < n; i++) {
      k = i * 4; a = L[k + 3] * o; if (a <= 0) continue;
      if (rev != null) { var q = (edge - i % b.w) / 16; if (q <= 0) continue; if (q < 1) a *= q; }   // passage d'impression : le logo apparaît derrière le trait qui avance
      var br = P[k] / 255, bg = P[k + 1] / 255, bb = P[k + 2] / 255, R = L[k], G = L[k + 1], Bl = L[k + 2];
      if (norm) { var sh = Math.max(lo, Math.min(1.12, lo + (1 - lo) * soft[i] / ref)); R *= sh; G *= sh; Bl *= sh; } else { R *= br; G *= bg; Bl *= bb; }
      if (tex) { var tq = (lum[i] - soft[i]) * tex; R += tq; G += tq; Bl += tq; }
      P[k] = (br * (1 - a) + R * a) * 255; P[k + 1] = (bg * (1 - a) + G * a) * 255; P[k + 2] = (bb * (1 - a) + Bl * a) * 255;
    }
    g.putImageData(B, b.x, b.y);
    if (rev != null && rev < 1) {   // le trait lumineux (tête d'impression)
      var x = b.x + Math.min(b.w, edge), gr = g.createLinearGradient(x - 12, 0, x + 4, 0); gr.addColorStop(0, 'rgba(239,150,59,0)'); gr.addColorStop(.7, 'rgba(239,150,59,.75)'); gr.addColorStop(.9, 'rgba(255,255,255,.95)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(x - 12, b.y - 6, 16, b.h + 12);
    }
  }
  function compose(g, src, rev) {   // photo sans logo + logo du client dans chaque zone ; renvoie les rectangles occupés
    var it = data[src], nu = nus[src], out = []; if (!it || !nu || !st.raw) return out;
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(nu, 0, 0, S, S);
    it.z.forEach(function (z) { var lg = pick(z), b = lg ? warp(z, lg) : null; if (b) { ink(g, z, b, rev, whiteFor(z)); b.L = null; } out.push(b); });
    return out;
  }
  function nude(src, cb) { if (nus[src]) { cb(); return; } var im = new Image(); im.decoding = 'async'; im.onload = function () { nus[src] = im; cb(); }; im.onerror = function () { say("La photo n'a pas pu être chargée. Vérifiez votre connexion, puis réessayez."); }; im.src = data[src].nu; }

  /* ---------- affichage dans la fiche ---------- */
  function view() {   // place du canvas dans le cadre de la photo : décalage et pixels d'écran par pixel du canvas
    var r = cv.getBoundingClientRect(), m = main.getBoundingClientRect(), cs = getComputedStyle(cv), pl = parseFloat(cs.paddingLeft) || 0, pt = parseFloat(cs.paddingTop) || 0;
    var w = r.width - pl - (parseFloat(cs.paddingRight) || 0), h = r.height - pt - (parseFloat(cs.paddingBottom) || 0), side = Math.min(w, h);
    return { x: r.left - m.left + pl + (w - side) / 2, y: r.top - m.top + pt + (h - side) / 2, k: side / S };
  }
  function handles() {   // une poignée par logo : on le déplace du doigt, on le pince pour changer sa taille
    var v = view(), it = data[cur]; if (!it) return;
    boxes.forEach(function (b, i) {
      var h = hds[i]; if (!h) { h = hds[i] = d.createElement('div'); h.className = 'try-hd'; h.setAttribute('aria-hidden', 'true'); main.appendChild(h); grab(h, i); }
      if (!b) { h.hidden = true; return; } h.hidden = false;
      var w = Math.max(48, b.w * v.k), hh = Math.max(48, b.h * v.k); h.style.width = w + 'px'; h.style.height = hh + 'px'; h.style.left = (v.x + (b.x + b.w / 2) * v.k - w / 2) + 'px'; h.style.top = (v.y + (b.y + b.h / 2) * v.k - hh / 2) + 'px';
    });
    for (var i = boxes.length; i < hds.length; i++) hds[i].hidden = true;
  }
  function paint(rev) { boxes = compose(cx, cur, rev); handles(); }
  function later() { if (!raf) raf = requestAnimationFrame(function () { raf = 0; if (st.on && data[cur] && nus[cur]) { paint(null); keep(); } }); }
  var keepT = 0;
  function keep() { clearTimeout(keepT); keepT = setTimeout(function () { snap(cur, cv); save(); }, 260); }   // après le geste : image prête pour la visionneuse et les miniatures, réglages mémorisés
  function snap(src, canvas, cb) {
    canvas.toBlob(function (bl) {
      if (!bl || !st.on) return; if (urls[src]) URL.revokeObjectURL(urls[src]); urls[src] = URL.createObjectURL(bl);
      [].forEach.call(gal.querySelectorAll('.thumbs button'), function (b) { if (b.getAttribute('data-img') !== src) return; var t = b.querySelector('img'); if (!t) return; if (!t.getAttribute('data-o')) t.setAttribute('data-o', t.getAttribute('src')); t.src = urls[src]; });
      var mini = d.querySelector('.try-mini img'); if (mini && src === firstZone()) mini.src = urls[src];
      if (cb) cb();
    }, 'image/jpeg', .9);
  }
  function firstZone() { var t = [].slice.call(gal.querySelectorAll('.thumbs button')).map(function (b) { return b.getAttribute('data-img'); }).filter(function (s) { return data[s]; }); return t[0] || Object.keys(data)[0]; }
  function others() {   // les autres photos de l'article qui portent un logo reçoivent aussi celui du client (une par une, sans bloquer la page)
    var list = Object.keys(data).filter(function (s) { return s !== cur && !urls[s]; }), c2 = null;
    (function next() {
      var src = list.shift(); if (!src || !st.on) return;
      nude(src, function () { if (!st.on) return; if (!c2) { c2 = d.createElement('canvas'); c2.width = c2.height = S; } compose(c2.getContext('2d', { willReadFrequently: true }), src, null); snap(src, c2, function () { setTimeout(next, 60); }); });
    })();
  }
  function show(first) {   // la photo affichée a une zone : le canvas prend la place de l'image
    if (!st.on) return; var it = data[cur];
    cancelAnimationFrame(anim); if (!it) { cv.hidden = true; main.classList.remove('try-on'); hds.forEach(function (h) { h.hidden = true; }); return; }
    var src = cur; nude(src, function () {
      if (!st.on || cur !== src) return; cv.hidden = false; main.classList.add('try-on'); bWhite.setAttribute('aria-pressed', whiteFor(it.z[0]) ? 'true' : 'false');
      if (!first || reduce) { paint(null); keep(); return; }
      var t0 = 0; main.classList.add('try-run');   // passage d'impression : le logo apparaît de gauche à droite derrière un trait lumineux
      anim = requestAnimationFrame(function step(t) { if (!t0) t0 = t; var r = Math.min(1, (t - t0) / 900), e = 1 - Math.pow(1 - r, 2.2); paint(r < 1 ? e : null); if (r < 1) anim = requestAnimationFrame(step); else { main.classList.remove('try-run'); if (!st.again) hint(); keep(); others(); } });
    });
  }
  function drop() { Object.keys(urls).forEach(function (s) { URL.revokeObjectURL(urls[s]); }); urls = {}; }
  function steady(fn) {   // le bloc change de hauteur : s'il est au-dessus de l'écran (fichier ajouté plus bas dans la page), ce que le client regarde ne doit pas bouger. Chrome et Firefox le font seuls ; Safari non.
    var auto = window.CSS && CSS.supports && CSS.supports('overflow-anchor', 'auto'), r0 = ui.getBoundingClientRect(); fn();
    if (!auto && r0.bottom <= 0) window.scrollBy(0, ui.getBoundingClientRect().height - r0.height);
  }
  function hint() { var h = hds.filter(function (x) { return !x.hidden; })[0]; if (h) { h.classList.add('tip'); setTimeout(function () { h.classList.remove('tip'); }, 2600); } }
  function say(t) { msg.textContent = t || ''; msg.hidden = !t; }

  /* ---------- gestes sur le logo ---------- */
  function grab(h, zi) {
    var pts = {}, np = 0, last = null, d0 = 0, moved = 0;
    function dist() { var k = Object.keys(pts); return Math.max(1, Math.hypot(pts[k[0]].x - pts[k[1]].x, pts[k[0]].y - pts[k[1]].y)); }
    h.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return; e.preventDefault(); try { h.setPointerCapture(e.pointerId); } catch (er) {}
      pts[e.pointerId] = { x: e.clientX, y: e.clientY }; np = Object.keys(pts).length; if (np === 1) { last = { x: e.clientX, y: e.clientY }; moved = 0; } else if (np === 2) d0 = dist(); h.classList.add('on');
    });
    h.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId]) return; pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (np >= 2) { var nd = dist(); size(st.k * nd / d0); d0 = nd; moved = 99; return; }
      var z = data[cur] && data[cur].z[zi]; if (!z || !last) return; var v = view(), dx = (e.clientX - last.x) / v.k, dy = (e.clientY - last.y) / v.k; moved += Math.abs(e.clientX - last.x) + Math.abs(e.clientY - last.y); last = { x: e.clientX, y: e.clientY }; if (moved < 4) return;
      var Q = quad(z), ux = (Q[1][0] - Q[0][0] + Q[2][0] - Q[3][0]) / 2, uy = (Q[1][1] - Q[0][1] + Q[2][1] - Q[3][1]) / 2, vx = (Q[3][0] - Q[0][0] + Q[2][0] - Q[1][0]) / 2, vy = (Q[3][1] - Q[0][1] + Q[2][1] - Q[1][1]) / 2, det = ux * vy - uy * vx; if (Math.abs(det) < 1e-6) return;
      st.tx = Math.max(-1.6, Math.min(1.6, st.tx + (dx * vy - dy * vx) / det)); st.ty = Math.max(-3.2, Math.min(3.2, st.ty + (ux * dy - uy * dx) / det)); later();   // déplacement compté dans le plan de la surface (il suit la perspective)
    });
    function up(e) {
      if (!pts[e.pointerId]) return; delete pts[e.pointerId]; np = Object.keys(pts).length; try { h.releasePointerCapture(e.pointerId); } catch (er) {}
      if (np === 1) { var k = Object.keys(pts)[0]; last = { x: pts[k].x, y: pts[k].y }; return; } if (np) return; h.classList.remove('on'); last = null;
      if (moved < 6 && e.type === 'pointerup') d.dispatchEvent(new CustomEvent('sp:voir'));   // simple appui sur le logo : la photo s'ouvre en grand
    }
    h.addEventListener('pointerup', up); h.addEventListener('pointercancel', up);
  }
  function size(k) { st.k = Math.max(.35, Math.min(2.4, k)); range.value = String(Math.round(st.k * 100)); later(); }

  /* ---------- mise en route, réglages, arrêt ---------- */
  function start(img, f, opt) {
    opt = opt || {}; st.again = !!opt.again; st.raw = work(img); st.vars = {}; st.file = f || null; st.joined = !!opt.joined; st.name = f ? f.name : (opt.name || '');
    var g = st.raw.getContext('2d'), p = g.getImageData(0, 0, st.raw.width, st.raw.height).data; st.bgc = border(p, st.raw.width, st.raw.height);
    var light = st.bgc && (.299 * st.bgc[0] + .587 * st.bgc[1] + .114 * st.bgc[2]) > 200; st.bg = opt.bg != null ? opt.bg : !!light;   // fond clair et uni : retiré d'office ; fond foncé : gardé (le client choisit)
    if (!variant(st.bg, false) && !variant(false, false)) { say("Cette image est vide. Choisissez une autre image."); return; }
    if (opt.k) { st.k = opt.k; st.tx = opt.tx || 0; st.ty = opt.ty || 0; st.white = opt.white == null ? null : opt.white; } else { st.k = 1; st.tx = st.ty = 0; st.white = null; }
    drop();
    if (!data[cur]) { st.on = false; d.dispatchEvent(new CustomEvent('sp:photo-go', { detail: { src: firstZone() } })); if (!data[cur]) cur = firstZone(); }   // la photo affichée n'a pas de logo : on passe à la première qui en a un
    st.on = true;
    steady(function () {   // tout ce qui change la hauteur du bloc est fait ici, d'un coup
      say(''); paneA.hidden = true; paneB.hidden = false; bBg.hidden = !st.bgc; bBg.setAttribute('aria-pressed', st.bg ? 'true' : 'false');
      if (bJoin) { var ok = st.file && !st.joined && d.getElementById('fileinp') && allowed(st.file.name); bJoin.hidden = !ok; bJoin.disabled = false; bJoin.textContent = 'Joindre ce logo à ma demande'; }
      okMsg.textContent = 'Votre logo est posé sur la photo. Déplacez-le avec le doigt.';
    });
    gal.classList.add('essai'); range.value = String(Math.round(st.k * 100));
    show(!opt.quiet);
  }
  function allowed(name) { var ext = (name.split('.').pop() || '').toLowerCase(), c = null; try { c = JSON.parse(d.getElementById('pcfg').textContent); } catch (e) {} return !!(c && c.files && c.files.indexOf(ext) > -1); }
  function stop() {
    st.on = false; cancelAnimationFrame(anim); cv.hidden = true; main.classList.remove('try-on', 'try-run'); gal.classList.remove('essai'); hds.forEach(function (h) { h.hidden = true; });
    [].forEach.call(gal.querySelectorAll('.thumbs img[data-o]'), function (t) { t.src = t.getAttribute('data-o'); t.removeAttribute('data-o'); });
    drop(); st.raw = null; st.vars = {}; st.file = null;
    steady(function () { paneB.hidden = true; paneA.hidden = false; say(''); }); var mini = d.querySelector('.try-mini'); if (mini) mini.remove(); try { sessionStorage.removeItem('sp_logo'); } catch (e) {}
  }
  function take(f, opt) {   // un fichier choisi par le client
    if (!f) return; var okType = /^image\/(png|jpe?g|webp|svg\+xml|gif)$/i.test(f.type) || /\.(png|jpe?g|webp|svg|gif)$/i.test(f.name);
    if (!okType) { if (!(opt && opt.silent)) say("L'aperçu se fait avec une image : PNG, JPG ou SVG. Pour un PDF ou un autre fichier, envoyez-le avec votre demande : notre équipe vous montre le rendu avant l'impression."); return; }
    if (f.size > 30 * 1048576) { say('Cette image est trop lourde pour l\'aperçu (30 Mo au plus).'); return; }
    var u = URL.createObjectURL(f), im = new Image(); im.onload = function () { try { start(im, f, opt); } catch (er) { stop(); say("Cette image n'a pas pu être lue. Essayez avec un PNG ou un JPG."); } URL.revokeObjectURL(u); }; im.onerror = function () { URL.revokeObjectURL(u); say("Cette image n'a pas pu être lue. Essayez avec un PNG ou un JPG."); }; im.src = u;
  }
  function save() {   // logo et réglages gardés pour la visite (cet onglet) : ils reviennent sur les autres articles
    if (!st.on || !st.raw) return;
    try { var c = st.raw, k = Math.min(1, 520 / Math.max(c.width, c.height)), s = d.createElement('canvas'); s.width = Math.max(1, Math.round(c.width * k)); s.height = Math.max(1, Math.round(c.height * k)); s.getContext('2d').drawImage(c, 0, 0, s.width, s.height);
      var u = s.toDataURL('image/png'); if (u.length < 900000) sessionStorage.setItem('sp_logo', JSON.stringify({ u: u, white: st.white, bg: st.bg, name: st.name })); } catch (e) {}
  }
  file.addEventListener('change', function () { var f = file.files && file.files[0]; file.value = ''; take(f); });
  range.addEventListener('input', function () { st.k = Math.max(.35, Math.min(2.4, (+range.value || 100) / 100)); later(); });
  ui.addEventListener('click', function (e) {
    var b = e.target.closest('[data-try]'); if (!b || !st.on) return; var a = b.getAttribute('data-try'), it = data[cur];
    if (a === 'off') { stop(); return; }
    if (a === 'reset') { st.k = 1; st.tx = st.ty = 0; range.value = '100'; later(); return; }
    if (a === 'white') { st.white = !(it ? whiteFor(it.z[0]) : !!st.white); b.setAttribute('aria-pressed', st.white ? 'true' : 'false'); drop(); later(); setTimeout(others, 400); return; }
    if (a === 'bg') { st.bg = !st.bg; b.setAttribute('aria-pressed', st.bg ? 'true' : 'false'); drop(); later(); setTimeout(others, 400); return; }
    if (a === 'join' && st.file) { d.dispatchEvent(new CustomEvent('sp:joindre', { detail: { file: st.file } })); st.joined = true; b.disabled = true; b.textContent = 'Logo joint à votre demande'; }
  });
  d.addEventListener('sp:photo', function (e) { cur = e.detail.src; if (st.on) show(false); });
  window.addEventListener('resize', function () { if (st.on && !cv.hidden) handles(); });
  /* un fichier ajouté plus bas dans « Votre fichier » (assets/js/configurator.js) : si c'est une image, le rendu s'affiche tout de suite, là où le client vient d'agir */
  d.addEventListener('sp:fichier', function (e) {
    var f = e.detail && e.detail.file; if (!f || e.detail.from === 'essai') return; if (!(/^image\/(png|jpe?g|webp|svg\+xml)$/i.test(f.type) || /\.(png|jpe?g|svg)$/i.test(f.name))) return;
    take(f, { joined: true, silent: true });
    var list = d.getElementById('flist'); if (!list || d.querySelector('.try-mini')) return;
    var box = d.createElement('div'); box.className = 'try-mini'; var im = d.createElement('img'); im.alt = 'Aperçu : votre logo sur l\'article'; im.width = 96; im.height = 96;
    var tx = d.createElement('div'), s1 = d.createElement('strong'), s2 = d.createElement('span'), bt = d.createElement('button'); s1.textContent = 'Voilà votre logo sur l\'article'; s2.textContent = 'Aperçu indicatif, fait sur votre appareil.'; bt.type = 'button'; bt.className = 'btn btn-o btn-sm'; bt.textContent = 'Voir en grand';
    bt.addEventListener('click', function () { d.dispatchEvent(new CustomEvent('sp:photo-go', { detail: { src: firstZone() } })); d.dispatchEvent(new CustomEvent('sp:voir')); });
    tx.appendChild(s1); tx.appendChild(s2); tx.appendChild(bt); box.appendChild(im); box.appendChild(tx); list.parentNode.insertBefore(box, list.nextSibling);
  });
  window.SPEssai = { pic: function (src) { return st.on && urls[src] ? urls[src] : null; } };
  /* logo déjà choisi sur un autre article pendant cette visite : il revient ici */
  try { var mem = JSON.parse(sessionStorage.getItem('sp_logo') || 'null'); if (mem && mem.u) { var im0 = new Image(); im0.onload = function () { try { start(im0, null, { white: mem.white, bg: mem.bg, name: mem.name, k: 1, again: true }); } catch (er) { stop(); } }; im0.src = mem.u; } } catch (e) {}
})();
