/* Symo Print — administration : menu téléphone, tableaux en cartes, constructeurs de tarifs / options / délais, lignes de devis. */
(function () {
  'use strict';
  var d = document, $ = function (s, r) { return (r || d).querySelector(s); }, $$ = function (s, r) { return [].slice.call((r || d).querySelectorAll(s)); };
  function el(tag, attrs, html) { var e = d.createElement(tag); Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); }); if (html) e.innerHTML = html; return e; }
  function inp(val, ph, type, step) { var i = el('input', { type: type || 'text', placeholder: ph || '' }); i.value = val == null ? '' : val; if (step) i.step = step; return i; }
  function sel(opts, val) { var s = el('select'); Object.keys(opts).forEach(function (k) { var o = el('option', { value: k }); o.textContent = opts[k]; if (k === String(val)) o.selected = true; s.appendChild(o); }); return s; }
  function cell(node, text) { var l = el('label', { 'class': 'cf' }), s = el('span', { 'class': 'cf-l' }); s.textContent = text; l.appendChild(s); l.appendChild(node); return l; }
  function xbtn(fn) { var b = el('button', { type: 'button', 'class': 'xbtn', 'aria-label': 'Retirer' }, '×'); b.addEventListener('click', fn); return b; }

  // cases « tout sélectionner », confirmations, bascule du mode de calcul
  $$('[data-checkall]').forEach(function (c) { c.addEventListener('change', function () { $$('input[name="ids[]"]').forEach(function (i) { i.checked = c.checked; }); }); });
  var pm = $('select[name=pricing_model]'); if (pm) pm.addEventListener('change', function () { $('#m-tiers').hidden = pm.value === 'area'; $('#m-area').hidden = pm.value !== 'area'; });

  // ----- constructeur générique
  function Builder(host) {
    var kind = host.getAttribute('data-builder'), hidden = d.getElementById(host.getAttribute('data-target')), data;
    try { data = JSON.parse(hidden.value || '[]'); } catch (e) { data = []; }
    function save() { hidden.value = JSON.stringify(data); var raw = $('#groups_raw'); if (kind === 'groups' && raw) raw.value = JSON.stringify(data, null, 1); }
    function rowGrid(cols) { var r = el('div', { 'class': 'tier-row' }); r.style.gridTemplateColumns = cols; return r; }

    function renderTiers(isArea) {
      host.innerHTML = ''; var head = el('div', { 'class': 'tier-row' }); head.style.fontWeight = '700'; head.innerHTML = '<span>À partir de (quantité)</span><span>' + (isArea ? 'Coefficient (1 = prix normal, 0,9 = -10 %)' : 'Prix unitaire (FCFA)') + '</span><span></span>'; host.appendChild(head);
      data.forEach(function (t, i) { var r = el('div', { 'class': 'tier-row' }), a = inp(t[0], '', 'number'), b = inp(t[1], '', 'number', isArea ? '0.01' : '1'); a.addEventListener('input', function () { t[0] = +a.value; save(); }); b.addEventListener('input', function () { t[1] = +b.value; save(); }); r.appendChild(a); r.appendChild(b); r.appendChild(xbtn(function () { data.splice(i, 1); renderTiers(isArea); save(); })); host.appendChild(r); });
      var add = el('button', { type: 'button', 'class': 'btn btn-g btn-sm' }, '+ Ajouter un palier'); add.addEventListener('click', function () { var last = data[data.length - 1] || [0, isArea ? 1 : 0]; data.push([last[0] + 1, last[1]]); renderTiers(isArea); save(); }); host.appendChild(add);
    }
    function renderDelays() {
      host.innerHTML = ''; data.forEach(function (x, i) {
        var r = el('div', { 'class': 'ch-row' }); r.style.gridTemplateColumns = '1.4fr 1fr 90px 90px 110px 40px'; x.days = x.days || [3, 5];
        var lab = inp(x.label, 'Libellé'), key = inp(x.key, 'clé (auto)'), d1 = inp(x.days[0], 'Jours min', 'number'), d2 = inp(x.days[1], 'Jours max', 'number'), pc = inp(x.percent || 0, '% majoration', 'number', '1');
        lab.addEventListener('input', function () { x.label = lab.value; if (!x.key || x.key === x._auto) { x._auto = lab.value.toLowerCase().replace(/[^a-z0-9]+/g, '-'); x.key = x._auto; key.value = x.key; } save(); }); key.addEventListener('input', function () { x.key = key.value; save(); });
        d1.addEventListener('input', function () { x.days[0] = +d1.value; save(); }); d2.addEventListener('input', function () { x.days[1] = +d2.value; save(); }); pc.addEventListener('input', function () { x.percent = +pc.value; save(); });
        [[lab, 'Libellé du délai'], [key, 'Clé'], [d1, 'Jours minimum'], [d2, 'Jours maximum'], [pc, 'Majoration en %']].forEach(function (p) { p[0].setAttribute('aria-label', p[1]); p[0].title = p[1]; });
        [[lab, 'Libellé'], [key, 'Clé'], [d1, 'Jours min.'], [d2, 'Jours max.'], [pc, 'Majoration %']].forEach(function (p) { r.appendChild(cell(p[0], p[1])); }); r.appendChild(xbtn(function () { data.splice(i, 1); renderDelays(); save(); })); host.appendChild(r); });
      var h = el('div', { 'class': 'muted' }, 'Colonnes : libellé · clé · jours min · jours max · majoration %'); host.insertBefore(h, host.firstChild);
      var add = el('button', { type: 'button', 'class': 'btn btn-g btn-sm' }, '+ Ajouter un délai'); add.addEventListener('click', function () { data.push({ key: 'delai-' + (data.length + 1), label: 'Nouveau délai', days: [2, 3], percent: 0 }); renderDelays(); save(); }); host.appendChild(add);
    }
    function renderGroups() {
      host.innerHTML = '';
      data.forEach(function (g, gi) {
        g.choices = g.choices || []; var box = el('div', { 'class': 'bldr' }), h = el('div', { 'class': 'h' });
        var lab = inp(g.label, 'Question (ex. Format)'), key = inp(g.key, 'clé'), type = sel({ radio: 'Boutons', select: 'Liste déroulante', checkbox: 'Cases à cocher', text: 'Texte libre' }, g.type || 'radio'), req = el('label', { 'class': 'chk' }, '<input type="checkbox"> <span>Obligatoire</span>'), si = inp(g.show_if ? JSON.stringify(g.show_if) : '', 'afficher si (JSON, ex. {"faces":["rv"]})');
        lab.style.fontWeight = '700'; lab.style.minWidth = '220px'; si.style.minWidth = '260px'; req.firstChild.checked = !!g.required;
        lab.addEventListener('input', function () { g.label = lab.value; if (!g.key || g._auto === g.key) { g._auto = lab.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); g.key = g._auto; key.value = g.key; } save(); }); key.addEventListener('input', function () { g.key = key.value; save(); });
        type.addEventListener('change', function () { g.type = type.value; save(); }); req.firstChild.addEventListener('change', function () { g.required = req.firstChild.checked; save(); });
        si.addEventListener('input', function () { try { g.show_if = si.value.trim() ? JSON.parse(si.value) : null; si.style.borderColor = ''; } catch (e) { si.style.borderColor = 'var(--bad)'; } save(); });
        [[lab, 'Question posée au client'], [key, 'Clé (identifiant)'], [type, 'Type de choix'], [si, 'Afficher si (JSON)']].forEach(function (p) { p[0].setAttribute('aria-label', p[1]); p[0].title = p[1]; });
        [lab, key, type, req, si].forEach(function (n) { h.appendChild(n); });
        var up = el('button', { type: 'button', 'class': 'btn btn-g btn-sm' }, '↑'), dn = el('button', { type: 'button', 'class': 'btn btn-g btn-sm' }, '↓'), rm = el('button', { type: 'button', 'class': 'btn btn-d btn-sm' }, 'Supprimer le groupe');
        up.addEventListener('click', function () { if (gi > 0) { data.splice(gi - 1, 0, data.splice(gi, 1)[0]); renderGroups(); save(); } }); dn.addEventListener('click', function () { if (gi < data.length - 1) { data.splice(gi + 1, 0, data.splice(gi, 1)[0]); renderGroups(); save(); } }); rm.addEventListener('click', function () { if (confirm('Supprimer ce groupe d\'options ?')) { data.splice(gi, 1); renderGroups(); save(); } });
        h.appendChild(up); h.appendChild(dn); h.appendChild(rm); box.appendChild(h);
        var hd = el('div', { 'class': 'ch-row muted' }); hd.style.fontSize = '12px'; hd.innerHTML = '<span>Choix</span><span>Clé · description</span><span>Impact prix</span><span>Valeur</span><span>Badge</span><span>Défaut</span>'; box.appendChild(hd);
        g.choices.forEach(function (c, ci) {
          c.price = c.price || { mode: 'fixed', value: 0 }; var r = el('div', { 'class': 'ch-row' }), cl = inp(c.label, 'Libellé du choix'), ck = inp(c.key, 'clé'), mode = sel({ fixed: 'Fixe (par commande)', per_unit: 'Par unité', percent: '% du prix de base', per_m2: 'Par m²' }, c.price.mode), val = inp(c.price.value, 'Montant', 'number', 'any'), bd = inp(c.badge || '', 'Badge'), df = el('label', { 'class': 'chk' }, '<input type="radio" name="def' + gi + '"> <span class="ch-l">Choix par défaut</span>');
          df.firstChild.checked = g.default === c.key; cl.addEventListener('input', function () { c.label = cl.value; if (!c.key || c._auto === c.key) { c._auto = cl.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); c.key = c._auto; ck.value = c.key; } save(); });
          ck.addEventListener('input', function () { c.key = ck.value; save(); }); mode.addEventListener('change', function () { c.price.mode = mode.value; save(); }); val.addEventListener('input', function () { c.price.value = +val.value; save(); }); bd.addEventListener('input', function () { c.badge = bd.value; save(); });
          df.firstChild.addEventListener('change', function () { g.default = c.key; save(); });
          [[cl, 'Libellé du choix'], [ck, 'Clé'], [mode, 'Impact sur le prix'], [val, 'Valeur de l\'impact'], [bd, 'Badge']].forEach(function (p) { p[0].setAttribute('aria-label', p[1]); p[0].title = p[1]; }); df.firstChild.setAttribute('aria-label', 'Choix par défaut');
          [[cl, 'Choix'], [ck, 'Clé'], [mode, 'Impact prix'], [val, 'Valeur'], [bd, 'Badge']].forEach(function (p) { r.appendChild(cell(p[0], p[1])); }); r.appendChild(df); var x = xbtn(function () { g.choices.splice(ci, 1); renderGroups(); save(); }); r.appendChild(x); r.style.gridTemplateColumns = '1.3fr 1fr 150px 100px 100px 70px 34px'; box.appendChild(r);
        });
        var addc = el('button', { type: 'button', 'class': 'btn btn-g btn-sm' }, '+ Ajouter un choix'); addc.addEventListener('click', function () { g.choices.push({ key: '', label: '', price: { mode: 'fixed', value: 0 } }); renderGroups(); save(); }); box.appendChild(addc); host.appendChild(box);
      });
      var addg = el('button', { type: 'button', 'class': 'btn btn-o' }, '+ Ajouter un groupe d\'options'); addg.addEventListener('click', function () { data.push({ key: '', label: '', type: 'radio', required: true, default: null, help: '', show_if: null, choices: [{ key: '', label: '', price: { mode: 'fixed', value: 0 } }] }); renderGroups(); save(); }); host.appendChild(addg);
    }
    if (kind === 'tiers') renderTiers(false); else if (kind === 'atiers') renderTiers(true); else if (kind === 'delays') renderDelays(); else if (kind === 'groups') { renderGroups(); var raw = $('#groups_raw'); if (raw) { raw.value = JSON.stringify(data, null, 1); $('#groups_apply').addEventListener('click', function () { try { data = JSON.parse(raw.value); renderGroups(); save(); } catch (e) { alert('JSON invalide : ' + e.message); } }); } }
    save();
  }
  $$('[data-builder]').forEach(Builder);

  // ----- lignes de devis : total recalculé en direct (même arrondi que le serveur), une ligne au minimum, cartes lisibles sur téléphone
  (function () { var qt = $('#qlines'), tb = qt && $('tbody', qt); if (!tb) return;
    var step = Math.max(1, +qt.getAttribute('data-step') || 5), mg = $('[name=margin_pct]'), locked = !!$('[name="l_desc[]"][readonly]', tb);
    var cur = qt.getAttribute('data-cur') || 'FCFA', fmt = function (n) { return Math.round(n).toLocaleString('fr-FR') + '\u00a0' + cur; };
    var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    function total() {
      var m = +(mg && mg.value) || 0, t = 0;
      $$('tr', tb).forEach(function (r) {
        var q = +r.querySelector('[name="l_qty[]"]').value || 0, u = +r.querySelector('[name="l_unit[]"]').value || 0, fu = Math.round(u * (100 + m) / 100 / step) * step, lt = q * fu, c = r.querySelector('.l-tot');
        t += lt; c.textContent = fmt(lt); if (m && u) { var s = el('small', { 'class': 'l-cli' }); s.textContent = 'prix client : ' + fmt(fu) + ' / unité'; c.appendChild(s); }
      });
      $('#qtotal').textContent = fmt(t);
    }
    function row(desc, sub) {
      return el('tr', {}, '<td data-label="Désignation"><input class="inp" name="l_desc[]" maxlength="190" placeholder="À écrire : ex. bâche 510 g" aria-label="Désignation" value="' + esc(desc || '') + '"></td><td data-label="Détails"><textarea class="inp q-sub" name="l_sub[]" rows="1" maxlength="400" placeholder="Format, papier, finitions…" aria-label="Détails">' + esc(sub || '') + '</textarea></td>' +
        '<td data-label="Quantité"><input class="inp num" type="number" min="1" step="1" inputmode="numeric" name="l_qty[]" value="1" aria-label="Quantité"></td><td data-label="Prix unitaire"><input class="inp num" type="number" min="0" step="1" inputmode="numeric" name="l_unit[]" value="0" aria-label="Prix unitaire en FCFA"></td>' +
        '<td data-label="Total" class="right l-tot"></td><td class="q-rm"><button type="button" class="xbtn" data-rm aria-label="Retirer cette ligne" title="Retirer cette ligne">×</button></td>');
    }
    var fit = function (t) { t.style.height = 'auto'; t.style.height = (t.scrollHeight + 3) + 'px'; };   // la case « Détails » s'agrandit avec le texte
    tb.addEventListener('input', function (e) { if (e.target.matches('textarea')) fit(e.target); total(); }); if (mg) mg.addEventListener('input', total);
    $$('textarea', tb).forEach(fit); window.addEventListener('resize', function () { $$('textarea', tb).forEach(fit); });
    if (!locked) {
      tb.addEventListener('click', function (e) {
        var b = e.target.closest('[data-rm]'); if (!b) return; var r = b.closest('tr'), filled = $$('input', r).some(function (i) { return i.name !== 'l_qty[]' && i.value.trim() !== '' && i.value !== '0'; });
        if (filled && !confirm('Retirer cette ligne du devis ?')) return;
        r.remove(); if (!$('tr', tb)) { var nr = row(); tb.appendChild(nr); $$('textarea', nr).forEach(fit); } total();
      });
      var add = $('#addline'); if (add) add.addEventListener('click', function () { var r = row(); tb.appendChild(r); $$('textarea', r).forEach(fit); total(); var f = $('input', r); if (f) f.focus(); });
    }
    total();
    // une ligne avec un prix, des détails ou une quantité mais SANS désignation ne serait pas enregistrée par le serveur :
    // on arrête l'envoi du formulaire sur ce champ, avec un message clair, au lieu de perdre la ligne en silence
    var form = qt.closest('form'), check = function () {
      var bad = null;
      $$('tr', tb).forEach(function (r) {
        var de = $('[name="l_desc[]"]', r); if (!de || de.readOnly) return; de.setCustomValidity('');
        var used = (+$('[name="l_unit[]"]', r).value || 0) > 0 || $('[name="l_sub[]"]', r).value.trim() !== '' || (+$('[name="l_qty[]"]', r).value || 1) > 1;
        if (!bad && used && de.value.trim() === '') { de.setCustomValidity('Écrivez la désignation de cette ligne (ex. « Bâche 510 g imprimée ») : sans elle, la ligne ne peut pas être enregistrée.'); bad = de; }
      });
      if (bad) { bad.focus(); bad.reportValidity(); return false; }
      return true;
    };
    tb.addEventListener('input', function (e) { if (e.target.name === 'l_desc[]') e.target.setCustomValidity(''); });
    if (form) {
      form.addEventListener('submit', function (e) { if (!check()) e.preventDefault(); });
      // envoi au client : d'abord la vérification des lignes, puis la question « Envoyer ce devis par e-mail à … ? »
      $$('[data-confirm-send]', form).forEach(function (b) { b.addEventListener('click', function (e) { if (!check()) { e.preventDefault(); return; } if (!confirm(b.getAttribute('data-confirm-send') || 'Envoyer ce devis au client ?')) e.preventDefault(); }); });
    }
  })();


  // ----- bouton « Imprimer » (la politique de sécurité interdit onclick="…")
  $$('[data-print]').forEach(function (b) { b.addEventListener('click', function () { window.print(); }); });

  // ----- tableaux : chaque case reçoit le titre de sa colonne, pour l'afficher en carte sur téléphone
  $$('table.tbl').forEach(function (t) {
    var hs = $$('thead th', t).map(function (h) { return h.textContent.trim(); }); if (!hs.length) return; t.classList.add('tbl-cards');
    $$('tbody tr', t).forEach(function (r) { var first = true; [].slice.call(r.children).forEach(function (c, i) { if (!c.hasAttribute('data-label')) c.setAttribute('data-label', c.colSpan > 1 ? '' : (hs[i] || '')); if (first && c.getAttribute('data-label') && c.textContent.trim()) { c.classList.add('td-h'); first = false; } }); });
  });

  // ----- menu de l'administration sur téléphone : tiroir latéral, fermé par le fond, la touche Échap ou un lien
  (function () { var body = d.body, drawer = $('#adm-nav'); if (!drawer) return;
    var openers = $$('[data-nav-open]'), last = null;
    var setOpen = function (on) {
      body.classList.toggle('nav-open', on); openers.forEach(function (o) { o.setAttribute('aria-expanded', on ? 'true' : 'false'); });
      if (on) { last = d.activeElement; var f = $('.adm-nav-close', drawer) || $('a', drawer); if (f) f.focus(); } else if (last && last.focus) { last.focus(); }
    };
    openers.forEach(function (o) { o.addEventListener('click', function () { setOpen(!body.classList.contains('nav-open')); }); });
    $$('[data-nav-close]').forEach(function (c) { c.addEventListener('click', function () { setOpen(false); }); });
    d.addEventListener('keydown', function (e) { if (e.key === 'Escape' && body.classList.contains('nav-open')) setOpen(false); });
    var here = $('a.on', drawer); if (here && drawer.scrollHeight > drawer.clientHeight) { var nv = $('.adm-nav-links', drawer) || drawer; nv.scrollTop = Math.max(0, here.offsetTop - nv.clientHeight / 2); }
  })();

  // ----- mot de passe de la boîte d'envoi (Réglages) : case « Afficher ce que je tape » pour vérifier la saisie sur téléphone ; masqué de nouveau à l'envoi
  $$('[data-show-pw]').forEach(function (c) { var i = d.getElementById(c.getAttribute('data-show-pw')); if (!i) return;
    c.addEventListener('change', function () { i.type = c.checked ? 'text' : 'password'; });
    if (i.form) i.form.addEventListener('submit', function () { i.type = 'password'; c.checked = false; });
  });
})();
