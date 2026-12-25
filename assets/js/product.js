/* Symo Print — fiche produit : galerie pilotée par les options choisies, visionneuse plein écran avec zoom, lignes d'options repliables avec valeur choisie.
   Sans dépendance, aucune donnée collectée. Sans JavaScript la fiche reste complète : image principale, miniatures non actives, toutes les options ouvertes. */
(function () {
  'use strict';
  var d = document, root = d.documentElement;
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var gal = d.querySelector('[data-gallery]'), form = d.getElementById('cfg');

  /* ---------- galerie : miniatures, image principale en fondu ---------- */
  var thumbs = gal ? [].slice.call(gal.querySelectorAll('.thumbs button')) : [], cur = 0, timer = null;
  thumbs.forEach(function (b, i) { if (b.classList.contains('on')) cur = i; });
  function info(b) { return { src: b.getAttribute('data-img'), srcset: b.getAttribute('data-srcset') || '', title: b.getAttribute('data-title') || '', mock: b.getAttribute('data-mock') === '1' }; }
  function swap(b) {
    var img = d.getElementById('gimg'); if (!img) return; var it = info(b); if (img.getAttribute('src') === it.src) return;
    /* copies réduites (téléphones) de la nouvelle photo : srcset remplacé avec l'adresse */
    var apply = function () { if (it.srcset) img.srcset = it.srcset; else img.removeAttribute('srcset'); img.src = it.src; img.alt = it.title; img.classList.toggle('mock', it.mock); img.classList.remove('out'); };
    clearTimeout(timer); if (reduce) { apply(); return; } img.classList.add('out'); timer = setTimeout(apply, 150);
  }
  var count = null, swipedAt = 0;
  function select(i) {
    var b = thumbs[i]; if (!b) return; cur = i;
    thumbs.forEach(function (x) { var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    if (count) count.textContent = (i + 1) + ' / ' + thumbs.length;
    d.dispatchEvent(new CustomEvent('sp:photo', { detail: { src: b.getAttribute('data-img'), i: i } }));   // suivi par l'essai du logo (assets/js/essai.js)
    swap(b); if (b.scrollIntoView && b.parentNode.scrollWidth > b.parentNode.clientWidth) b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
  }
  thumbs.forEach(function (b, i) { b.addEventListener('click', function () { select(i); }); });
  d.addEventListener('sp:photo-go', function (e) { for (var k = 0; k < thumbs.length; k++) if (thumbs[k].getAttribute('data-img') === e.detail.src) { if (k !== cur) select(k); return; } });

  /* ---------- faire défiler les photos : flèches sur l'image principale, glissement du doigt, compteur ---------- */
  function step(k) { if (thumbs.length > 1) select((cur + k + thumbs.length) % thumbs.length); }
  function swipe(el, go) {   // glissement horizontal net (pas un défilement vertical de la page)
    var x0 = null, y0 = 0;
    el.addEventListener('touchstart', function (e) { var t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; }, { passive: true });
    el.addEventListener('touchend', function (e) {
      if (x0 === null) return; var t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; x0 = null;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) { swipedAt = Date.now(); go(dx < 0 ? 1 : -1); }
    }, { passive: true });
  }
  var gmain = gal ? gal.querySelector('.main') : null;
  if (gmain && thumbs.length > 1) {
    [['g-nav g-prev', 'Image précédente', '‹', -1], ['g-nav g-next', 'Image suivante', '›', 1]].forEach(function (a) {
      var b = btn(a[0], a[1], a[2]); b.addEventListener('click', function (e) { e.preventDefault(); step(a[3]); }); gmain.appendChild(b);
    });
    count = d.createElement('span'); count.className = 'g-count'; count.setAttribute('aria-hidden', 'true'); count.textContent = (cur + 1) + ' / ' + thumbs.length; gmain.appendChild(count);
    swipe(gmain, step);
  }

  /* ---------- outils de la fiche : partager (feuille de partage du téléphone, sinon lien WhatsApp), imprimer, accès rapide aux onglets ---------- */
  var sh = d.querySelector('[data-share]');
  if (sh && navigator.share) sh.addEventListener('click', function (e) { e.preventDefault(); navigator.share({ title: sh.getAttribute('data-share-title'), url: sh.getAttribute('data-share-url') }).catch(function () {}); });
  var pr = d.querySelector('[data-print]'); if (pr) pr.addEventListener('click', function () { window.print(); });
  [].slice.call(d.querySelectorAll('[data-tab-go]')).forEach(function (a) { a.addEventListener('click', function () { var b = d.querySelector('[data-tab="' + a.getAttribute('data-tab-go') + '"]'); if (b) b.click(); }); });

  /* ---------- le visuel suit les options (pliage, orientation…) ---------- */
  var vis = null; try { var vel = d.getElementById('pvis'); vis = vel ? JSON.parse(vel.textContent) : null; } catch (e) { vis = null; }
  function chosen(g) { var el = form.querySelector('input[name="opt[' + g + ']"]:checked'); return el ? el.value : ''; }
  function visualName() {
    var vals = []; for (var i = 0; i < vis.groups.length; i++) { var v = chosen(vis.groups[i]); if (!v) break; vals.push(v); }
    while (vals.length) { var k = vals.join('|'); if (vis.map[k]) return vis.map[k]; vals.pop(); } return '';
  }
  function sync() {
    var n = visualName(); if (!n) return;
    for (var i = 0; i < thumbs.length; i++) if (thumbs[i].getAttribute('data-key') === n) { if (i !== cur) select(i); return; }
  }
  if (vis && form && thumbs.length) form.addEventListener('change', sync);

  /* ---------- visionneuse plein écran (25 déc. 2026) ----------
     La photo s'ouvre depuis sa place dans la page. Deux doigts écartés, double appui ou molette : on agrandit (jusqu'à 4 fois) ; un doigt : on se déplace dans la photo.
     À taille normale : glisser à gauche ou à droite change de photo, glisser vers le bas ferme. Clavier : flèches, + et −, Échap. */
  var lb = null, back = null, MAXZ = 4;
  function box(m) {   // rectangle réellement occupé par l'image dans sa case (ajustée sans être coupée, marges intérieures comprises)
    var r = m.getBoundingClientRect(), cs = getComputedStyle(m), pl = parseFloat(cs.paddingLeft) || 0, pt = parseFloat(cs.paddingTop) || 0;
    var w = r.width - pl - (parseFloat(cs.paddingRight) || 0), h = r.height - pt - (parseFloat(cs.paddingBottom) || 0), nw = m.naturalWidth || m.width || 1, nh = m.naturalHeight || m.height || 1, k = Math.min(w / nw, h / nh);
    return { x: r.left + pl + (w - nw * k) / 2, y: r.top + pt + (h - nh * k) / 2, w: nw * k, h: nh * k };
  }
  function closeLb() {
    if (!lb) return; var el = lb; lb = null; root.classList.remove('lb-lock'); d.removeEventListener('keydown', onKey, true); window.removeEventListener('resize', el.fit);
    el.leave(); el.classList.remove('in'); setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, reduce ? 0 : 300);
    if (back && back.focus) { try { back.focus({ preventScroll: true }); } catch (e) { back.focus(); } } back = null;
  }
  function onKey(e) {
    if (!lb) return;
    if (e.key === 'Escape') { e.preventDefault(); closeLb(); return; }
    if (e.key === 'ArrowRight') { e.preventDefault(); lb.go(1); return; }
    if (e.key === 'ArrowLeft') { e.preventDefault(); lb.go(-1); return; }
    if (e.key === '+' || e.key === '=') { e.preventDefault(); lb.zoom(1.5); return; }
    if (e.key === '-') { e.preventDefault(); lb.zoom(1 / 1.5); return; }
    if (e.key === 'Tab') {
      var f = [].slice.call(lb.querySelectorAll('button')).filter(function (x) { return !x.disabled && x.offsetParent !== null; }); if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && d.activeElement === first) { last.focus(); e.preventDefault(); } else if (!e.shiftKey && d.activeElement === last) { first.focus(); e.preventDefault(); }
    }
  }
  function btn(cls, label, txt) { var b = d.createElement('button'); b.type = 'button'; b.className = cls; b.setAttribute('aria-label', label); b.textContent = txt; return b; }
  function div(cls) { var e = d.createElement('div'); e.className = cls; return e; }
  function essai(src) { return window.SPEssai && window.SPEssai.pic ? window.SPEssai.pic(src) : null; }   // photo avec le logo du client, si l'essai est en cours (assets/js/essai.js)
  function openLb() {
    var g = d.getElementById('gimg'); if (lb || !thumbs.length && !g) return; back = d.activeElement;
    var list = thumbs.length ? thumbs.map(info) : [{ src: g.getAttribute('src'), title: g.getAttribute('alt') || '', mock: false }], i = thumbs.length ? cur : 0;
    var from = (function () { var c = gal ? gal.querySelector('.main canvas:not([hidden])') : null; return c || g; })();   // image visible dans la page (photo, ou essai du logo)
    var el = div('vz'); el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Image agrandie');
    var top = div('vz-top'), t = d.createElement('h2'), c = d.createElement('span'), x = btn('vz-x', 'Fermer', '✕'); t.className = 'vz-t'; c.className = 'vz-c'; c.setAttribute('aria-live', 'polite');
    top.appendChild(t); top.appendChild(c); top.appendChild(x);
    var wr = div('vz-w'), st = div('vz-s'), m = div('vz-m'), im = d.createElement('img'); im.className = 'vz-i'; im.alt = ''; im.draggable = false; m.appendChild(im); st.appendChild(m);
    var pv = btn('vz-n vz-prev', 'Image précédente', '‹'), nx = btn('vz-n vz-next', 'Image suivante', '›'); wr.appendChild(st); wr.appendChild(pv); wr.appendChild(nx);
    var ft = div('vz-ft'), hint = d.createElement('p'), row = div('vz-row'), strip = div('vz-th'), zo = btn('vz-b', 'Réduire', '−'), zi = btn('vz-b', 'Agrandir', '+'); hint.className = 'vz-h';
    var touch = window.matchMedia && matchMedia('(hover: none)').matches; hint.textContent = touch ? 'Écartez deux doigts, ou touchez deux fois, pour agrandir' : 'Molette ou double clic pour agrandir';
    var ths = list.length > 1 ? list.map(function (it, k) {
      var b = btn('vz-tb', 'Image ' + (k + 1) + ' sur ' + list.length, ''), ti = d.createElement('img'), src = thumbs[k] ? thumbs[k].querySelector('img') : null; ti.alt = ''; ti.src = src ? (src.currentSrc || src.src) : it.src; if (it.mock) ti.className = 'mock';
      b.appendChild(ti); b.addEventListener('click', function () { show(k, k > i ? 1 : -1); }); strip.appendChild(b); return b;
    }) : [];
    row.appendChild(zo); row.appendChild(strip); row.appendChild(zi); ft.appendChild(hint); ft.appendChild(row); el.appendChild(top); el.appendChild(wr); el.appendChild(ft);

    var s = 1, tx = 0, ty = 0, bw = 0, bh = 0, nat = { w: from.naturalWidth || from.width || 4, h: from.naturalHeight || from.height || 3 };
    function fit() {   // taille de l'image à l'échelle 1 : la plus grande qui tient dans la zone
      var W = st.clientWidth, H = st.clientHeight, nw = im.naturalWidth || nat.w, nh = im.naturalHeight || nat.h, k = Math.min(W / nw, H / nh);
      bw = nw * k; bh = nh * k; m.style.width = bw + 'px'; m.style.height = bh + 'px'; m.style.left = (W - bw) / 2 + 'px'; m.style.top = (H - bh) / 2 + 'px';
    }
    function clamp() { var mx = Math.max(0, (bw * s - st.clientWidth) / 2), my = Math.max(0, (bh * s - st.clientHeight) / 2); tx = Math.max(-mx, Math.min(mx, tx)); ty = Math.max(-my, Math.min(my, ty)); }
    function apply(anim) {
      m.classList.toggle('mv', !!anim && !reduce); m.style.opacity = ''; m.style.transform = 'translate(' + tx.toFixed(1) + 'px,' + ty.toFixed(1) + 'px) scale(' + s.toFixed(3) + ')';
      el.classList.toggle('zoomed', s > 1.01); zo.disabled = s <= 1.01; zi.disabled = s >= MAXZ - .01;
    }
    function zoomAt(ns, px, py, anim) {   // (px, py) : point de l'écran qui reste sous le doigt pendant qu'on agrandit
      ns = Math.max(1, Math.min(MAXZ, ns)); var r = st.getBoundingClientRect(), cx = px - r.left - r.width / 2, cy = py - r.top - r.height / 2;
      tx = cx - (cx - tx) * ns / s; ty = cy - (cy - ty) * ns / s; s = ns; if (s <= 1.01) { s = 1; tx = ty = 0; } clamp(); apply(anim); if (s > 1.01) hint.classList.add('off');
    }
    function mid() { var r = st.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }
    el.zoom = function (f) { var c0 = mid(); zoomAt(s * f, c0[0], c0[1], true); };
    el.fit = function () { fit(); clamp(); apply(); };
    function show(n, dir) {
      i = (n + list.length) % list.length; var it = list[i], alt = essai(it.src), small = '';
      s = 1; tx = ty = 0; el.style.removeProperty('--vz-o'); im.classList.toggle('mock', it.mock); im.alt = it.title;
      if (!alt && i === cur && g && g.currentSrc && g.currentSrc !== it.src && g.getAttribute('src') === it.src) small = g.currentSrc;   // copie réduite déjà à l'écran : affichée tout de suite, la grande la remplace dès qu'elle est là
      im.onload = function () { fit(); clamp(); apply(); };
      if (small) { im.src = small; var big = new Image(); big.onload = function () { if (lb === el && list[i] === it) im.src = it.src; }; big.src = it.src; } else im.src = alt || it.src;
      fit(); apply();
      if (dir && !reduce) { m.classList.remove('mv'); m.style.transform = 'translate(' + (dir * 70) + 'px,0)'; m.style.opacity = '0'; m.getBoundingClientRect(); requestAnimationFrame(function () { apply(true); }); }
      t.textContent = it.title; c.textContent = list.length > 1 ? (i + 1) + ' / ' + list.length : ''; pv.hidden = nx.hidden = list.length < 2;
      ths.forEach(function (b, k) { b.classList.toggle('on', k === i); if (k === i && b.scrollIntoView && strip.scrollWidth > strip.clientWidth) b.scrollIntoView({ block: 'nearest', inline: 'center' }); });
      if (thumbs.length && i !== cur) select(i);   // la fiche suit la visionneuse : à la fermeture, la même photo est à l'écran
    }
    el.go = function (k) { if (list.length > 1) show(i + k, k); };
    el.leave = function () {   // la photo retourne à sa place dans la page
      var to = gal ? (gal.querySelector('.main canvas:not([hidden])') || d.getElementById('gimg')) : null; if (reduce || !to) return;
      var o = box(to), r0 = st.getBoundingClientRect(); if (o.w < 10 || o.y + o.h < 0 || o.y > window.innerHeight) { m.classList.add('mv'); m.style.opacity = '0'; return; }
      m.classList.add('mv'); m.style.transform = 'translate(' + (o.x + o.w / 2 - r0.left - r0.width / 2).toFixed(1) + 'px,' + (o.y + o.h / 2 - r0.top - r0.height / 2).toFixed(1) + 'px) scale(' + (o.w / Math.max(1, bw)).toFixed(4) + ')';
    };

    /* doigts et souris */
    var pts = {}, np = 0, g0 = null, drag = null, moved = 0, lastTap = 0, lastX = 0, lastY = 0;
    function two() { var k = Object.keys(pts), a = pts[k[0]], b2 = pts[k[1]]; return { d: Math.max(1, Math.hypot(a.x - b2.x, a.y - b2.y)), x: (a.x + b2.x) / 2, y: (a.y + b2.y) / 2 }; }
    st.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse' && e.button !== 0) return; try { st.setPointerCapture(e.pointerId); } catch (er) {}
      pts[e.pointerId] = { x: e.clientX, y: e.clientY }; np = Object.keys(pts).length; m.classList.remove('mv');
      if (np === 1) { drag = { x: e.clientX, y: e.clientY, tx: tx, ty: ty, on: m.contains(e.target), ax: '' }; moved = 0; }
      else if (np === 2) { var w = two(); g0 = { d: w.d, x: w.x, y: w.y }; drag = null; moved = 99; }
    });
    st.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId]) return; pts[e.pointerId] = { x: e.clientX, y: e.clientY };
      if (np >= 2 && g0) { var w = two(); zoomAt(s * w.d / g0.d, w.x, w.y); tx += w.x - g0.x; ty += w.y - g0.y; g0 = { d: w.d, x: w.x, y: w.y }; clamp(); apply(); return; }
      if (!drag) return; var dx = e.clientX - drag.x, dy = e.clientY - drag.y; moved = Math.max(moved, Math.abs(dx) + Math.abs(dy));
      if (s > 1.01) { tx = drag.tx + dx; ty = drag.ty + dy; clamp(); apply(); return; }
      if (moved < 9 || drag.ax === 'z') return; if (!drag.ax) drag.ax = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (drag.ax === 'x' && list.length > 1) m.style.transform = 'translate(' + dx.toFixed(1) + 'px,0)';
      else if (drag.ax === 'y' && dy > 0) { m.style.transform = 'translate(0,' + dy.toFixed(1) + 'px) scale(' + Math.max(.8, 1 - dy / 900).toFixed(3) + ')'; el.style.setProperty('--vz-o', Math.max(.3, 1 - dy / 380).toFixed(2)); }
    });
    function up(e) {
      if (!pts[e.pointerId]) return; delete pts[e.pointerId]; np = Object.keys(pts).length; try { st.releasePointerCapture(e.pointerId); } catch (er) {}
      if (np === 1) { var k = Object.keys(pts)[0]; drag = { x: pts[k].x, y: pts[k].y, tx: tx, ty: ty, on: true, ax: 'z' }; g0 = null; return; }   // un doigt reste posé : il reprend le déplacement
      if (np > 0) return; g0 = null; var dg = drag; drag = null; if (!dg) return; var dx = e.clientX - dg.x, dy = e.clientY - dg.y;
      if (s <= 1.01) {
        if (dg.ax === 'x' && Math.abs(dx) > 56 && list.length > 1) { show(i + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1); return; }
        if (dg.ax === 'y' && dy > 96) { closeLb(); return; }
        el.style.removeProperty('--vz-o'); apply(true);
      }
      if (moved > 8 || e.type !== 'pointerup') return; var now = Date.now();
      if (now - lastTap < 330 && Math.hypot(e.clientX - lastX, e.clientY - lastY) < 40) { lastTap = 0; zoomAt(s > 1.01 ? 1 : 2.6, e.clientX, e.clientY, true); return; }   // double appui : agrandit à cet endroit, ou revient à la taille normale
      lastTap = now; lastX = e.clientX; lastY = e.clientY; if (!dg.on && s <= 1.01) closeLb();   // appui à côté de la photo : on ferme
    }
    st.addEventListener('pointerup', up); st.addEventListener('pointercancel', up);
    st.addEventListener('wheel', function (e) { e.preventDefault(); zoomAt(s * (e.deltaY < 0 ? 1.2 : 1 / 1.2), e.clientX, e.clientY); }, { passive: false });
    ['gesturestart', 'gesturechange'].forEach(function (n) { el.addEventListener(n, function (e) { e.preventDefault(); }); });   // iPhone : le zoom de toute la page ne doit pas se mêler au zoom de la photo
    x.addEventListener('click', closeLb); pv.addEventListener('click', function () { el.go(-1); }); nx.addEventListener('click', function () { el.go(1); });
    zo.addEventListener('click', function () { el.zoom(1 / 1.6); }); zi.addEventListener('click', function () { el.zoom(1.6); });

    d.body.appendChild(el); lb = el; root.classList.add('lb-lock'); d.addEventListener('keydown', onKey, true); window.addEventListener('resize', el.fit); show(i);
    var o = reduce ? null : box(from);
    if (o && (o.w < 10 || o.y + o.h < 0 || o.y > window.innerHeight)) { o = null; m.style.transform = 'scale(.94)'; m.style.opacity = '0'; m.getBoundingClientRect(); }   // photo hors de l'écran (ouverture depuis le bas de la page) : simple apparition
    if (o) {   // départ : la photo est exactement là où elle se trouve dans la page, puis elle prend sa place en grand
      var r0 = st.getBoundingClientRect(); m.style.transform = 'translate(' + (o.x + o.w / 2 - r0.left - r0.width / 2).toFixed(1) + 'px,' + (o.y + o.h / 2 - r0.top - r0.height / 2).toFixed(1) + 'px) scale(' + (o.w / Math.max(1, bw)).toFixed(4) + ')'; m.getBoundingClientRect();
    }
    requestAnimationFrame(function () { el.classList.add('in'); apply(true); try { x.focus({ preventScroll: true }); } catch (er) { x.focus(); } });
    setTimeout(function () { hint.classList.add('off'); }, 4200);
  }
  if (gal) gal.addEventListener('click', function (e) { if (Date.now() - swipedAt < 450) return; if (e.target.closest('[data-zoom]')) openLb(); });
  d.addEventListener('sp:voir', function () { openLb(); });   // demandé par l'essai du logo (« Voir en grand »)

  /* ---------- options repliables : libellé, valeur choisie, flèche ---------- */
  if (form) {
    var groups = [].slice.call(form.querySelectorAll('.og[data-group]')).filter(function (g) { return g.querySelectorAll('.opt input[type=radio]').length > 1; });
    if (groups.length) form.classList.add('og-js');
    groups.forEach(function (g, gi) {
      var h = g.querySelector(':scope > h3'); if (!h) return;
      var open = gi === 0, id = 'ogb-' + g.getAttribute('data-group');
      var b = d.createElement('button'); b.type = 'button'; b.className = 'og-t'; b.setAttribute('aria-expanded', open ? 'true' : 'false'); b.setAttribute('aria-controls', id);
      while (h.firstChild) b.appendChild(h.firstChild);
      var v = d.createElement('span'); v.className = 'og-v'; var ch = d.createElement('span'); ch.className = 'og-c'; ch.setAttribute('aria-hidden', 'true');
      b.appendChild(v); b.appendChild(ch); h.appendChild(b);
      var body = d.createElement('div'); body.className = 'og-b'; body.id = id; var inner = d.createElement('div'); inner.className = 'og-bi';
      while (h.nextSibling) inner.appendChild(h.nextSibling); body.appendChild(inner); g.appendChild(body); g.classList.toggle('open', open);
      function summary() {
        var inp = g.querySelector('input:checked'), lab = inp && inp.closest('.opt'); if (!lab) { v.textContent = ''; return; }
        var t = lab.querySelector('b'), pm = lab.querySelector('.pm'); v.textContent = (t ? t.textContent : '') + (pm && pm.textContent.trim() ? ' · ' + pm.textContent.trim() : '');
      }
      summary(); g.addEventListener('change', summary);
      b.addEventListener('click', function () { var o = !g.classList.contains('open'); g.classList.toggle('open', o); b.setAttribute('aria-expanded', o ? 'true' : 'false'); });
    });
  }
})();
