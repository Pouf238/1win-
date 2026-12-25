/* ==========================================================================
   Amas Assurances — Helpers UI partagés : thème, icônes, toast, modal, format
   ========================================================================== */
(function (global) {
  "use strict";

  /* ---- Inline SVG icons (stroke = currentColor) ---- */
  var P = 'stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"';
  var ICONS = {
    shield: '<path '+P+' d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z"/>',
    car: '<path '+P+' d="M5 11l1.5-4A2 2 0 018.4 6h7.2a2 2 0 011.9 1.4L19 11M5 11h14v5H5v-5zm0 0v0M5 16v2m14-2v2"/><circle cx="8" cy="13.5" r="1.1" fill="currentColor" stroke="none"/><circle cx="16" cy="13.5" r="1.1" fill="currentColor" stroke="none"/>',
    bolt: '<path '+P+' d="M13 3L5 13h6l-1 8 8-10h-6l1-8z"/>',
    truck: '<path '+P+' d="M14 18V6a2 2 0 00-2-2H4a2 2 0 00-2 2v11a1 1 0 001 1h2M15 18H9M19 18h2a1 1 0 001-1v-3.65a1 1 0 00-.22-.62l-3.48-4.35A1 1 0 0017.52 8H14"/><circle cx="17" cy="18" r="2" '+P+'/><circle cx="7" cy="18" r="2" '+P+'/>',
    moto: '<circle cx="5.5" cy="16.5" r="3.2" '+P+'/><circle cx="18.5" cy="16.5" r="3.2" '+P+'/><path '+P+' d="M5.5 16.5L9 11h6l3.5 5.5M15 11l-2-4h3M9 11L7.5 9H5"/>',
    check: '<path '+P+' d="M5 12.5l4.5 4.5L19 7"/>',
    checkCircle: '<circle cx="12" cy="12" r="9" '+P+'/><path '+P+' d="M8.5 12.2l2.4 2.4L16 9.5"/>',
    file: '<path '+P+' d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8l-5-5z"/><path '+P+' d="M14 3v5h5M9 13h6M9 17h6"/>',
    bell: '<path '+P+' d="M18 8a6 6 0 10-12 0c0 7-3 8-3 8h18s-3-1-3-8M13.7 20a2 2 0 01-3.4 0"/>',
    user: '<circle cx="12" cy="8" r="4" '+P+'/><path '+P+' d="M4 20c0-3.3 3.6-5 8-5s8 1.7 8 5"/>',
    users: '<circle cx="9" cy="8" r="3.4" '+P+'/><path '+P+' d="M3 20c0-3 2.7-4.6 6-4.6S15 17 15 20M16 5.2a3.4 3.4 0 010 6.4M21 20c0-2.4-1.7-3.9-4-4.4"/>',
    plus: '<path '+P+' d="M12 5v14M5 12h14"/>',
    chevron: '<path '+P+' d="M9 6l6 6-6 6"/>',
    chevronDown: '<path '+P+' d="M6 9l6 6 6-6"/>',
    arrowRight: '<path '+P+' d="M5 12h14M13 6l6 6-6 6"/>',
    arrowLeft: '<path '+P+' d="M19 12H5M11 6l-6 6 6 6"/>',
    home: '<path '+P+' d="M4 11l8-7 8 7M6 10v9h12v-9"/>',
    grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.5" '+P+'/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" '+P+'/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" '+P+'/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" '+P+'/>',
    chart: '<path '+P+' d="M4 20h16M7 16v-4m5 4V8m5 8v-7"/>',
    gift: '<path '+P+' d="M20 12v8H4v-8M2 8h20v4H2V8zm10 0v12M12 8S10.5 3.5 7.5 5 12 8 12 8zm0 0s1.5-4.5 4.5-3S12 8 12 8z"/>',
    wallet: '<path '+P+' d="M3 7a2 2 0 012-2h12a2 2 0 012 2v0H5a2 2 0 00-2 2v8a2 2 0 002 2h14a2 2 0 002-2v-7a2 2 0 00-2-2"/><circle cx="17" cy="13" r="1.3" fill="currentColor" stroke="none"/>',
    camera: '<path '+P+' d="M4 8a2 2 0 012-2h1.5l1-2h5l1 2H20a2 2 0 012 2v9a2 2 0 01-2 2H4a2 2 0 01-2-2V8z"/><circle cx="12" cy="13" r="3.2" '+P+'/>',
    robot: '<rect x="5" y="8" width="14" height="10" rx="2.5" '+P+'/><path '+P+' d="M12 5v3M9 18v2m6-2v2M2.5 12.5v2m19-2v2"/><circle cx="9.5" cy="13" r="1.1" fill="currentColor" stroke="none"/><circle cx="14.5" cy="13" r="1.1" fill="currentColor" stroke="none"/>',
    sun: '<circle cx="12" cy="12" r="4" '+P+'/><path '+P+' d="M12 2v2m0 16v2M4 12H2m20 0h-2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19"/>',
    moon: '<path '+P+' d="M20 14.5A8 8 0 119.5 4a6.5 6.5 0 0010.5 10.5z"/>',
    logout: '<path '+P+' d="M15 12H4m7-4l-4 4 4 4M9 4h7a2 2 0 012 2v12a2 2 0 01-2 2H9"/>',
    qr: '<rect x="4" y="4" width="6" height="6" rx="1" '+P+'/><rect x="14" y="4" width="6" height="6" rx="1" '+P+'/><rect x="4" y="14" width="6" height="6" rx="1" '+P+'/><path '+P+' d="M14 14h2v2m4-2v6m-6 0h2m2-2h2"/>',
    map: '<path '+P+' d="M9 4l6 2 6-2v14l-6 2-6-2-6 2V6l6-2zm0 0v14m6-12v14"/>',
    phone: '<path '+P+' d="M5 4h3l2 5-2 1a11 11 0 005 5l1-2 5 2v3a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2" '+P+'/><path '+P+' d="M4 7l8 6 8-6"/>',
    whatsapp: '<path '+P+' d="M4 20l1.4-4.2A8 8 0 1112 20a8 8 0 01-4.2-1.1L4 20z"/><path '+P+' d="M9 9.5c0 3 2.5 5 4.5 5 .8 0 1.3-.6 1-1.3l-1-1-1 .6c-.8-.3-1.6-1.1-1.9-1.9l.6-1-.9-1c-.7-.3-1.3.2-1.3.9z"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="2" '+P+'/><path '+P+' d="M8 11V8a4 4 0 018 0v3"/>',
    search: '<circle cx="11" cy="11" r="6" '+P+'/><path '+P+' d="M20 20l-3.5-3.5"/>',
    download: '<path '+P+' d="M12 4v10m-4-4l4 4 4-4M5 19h14"/>',
    clock: '<circle cx="12" cy="12" r="9" '+P+'/><path '+P+' d="M12 7v5l3.5 2"/>',
    star: '<path '+P+' d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 17l-5.2 2.6 1-5.8L3.5 9.7l5.9-.9L12 3.5z"/>',
    settings: '<circle cx="12" cy="12" r="3" '+P+'/><path '+P+' d="M19.4 13.5a7.9 7.9 0 000-3l1.8-1.3-1.8-3.1-2.1.8a8 8 0 00-2.6-1.5L14.2 2H9.8l-.5 2.4A8 8 0 006.7 6l-2.1-.8-1.8 3.1L4.6 9.5a7.9 7.9 0 000 3l-1.8 1.3 1.8 3.1 2.1-.8a8 8 0 002.6 1.5l.5 2.4h4.4l.5-2.4a8 8 0 002.6-1.5l2.1.8 1.8-3.1-1.8-1.3z"/>',
    warning: '<path '+P+' d="M12 4l9 16H3l9-16zM12 10v4m0 3h.01"/>',
    x: '<path '+P+' d="M6 6l12 12M18 6L6 18"/>',
    menu: '<path '+P+' d="M4 7h16M4 12h16M4 17h16"/>',
    globe: '<circle cx="12" cy="12" r="9" '+P+'/><path '+P+' d="M3 12h18M12 3c2.5 2.5 2.5 15 0 18-2.5-3-2.5-15.5 0-18z"/>',
    refresh: '<path '+P+' d="M4 12a8 8 0 0114-5l2 2m0-4v4h-4M20 12a8 8 0 01-14 5l-2-2m0 4v-4h4"/>',
    location: '<path '+P+' d="M12 21s7-6 7-11a7 7 0 10-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5" '+P+'/>',
    calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.5" '+P+'/><path '+P+' d="M3.5 10h17M8 3v4M16 3v4"/>',
    ban: '<circle cx="12" cy="12" r="9" '+P+'/><path '+P+' d="M5.7 5.7l12.6 12.6"/>',
    send: '<path '+P+' d="M21 3L10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5 21 3z"/>',
    briefcase: '<rect x="3" y="7" width="18" height="13" rx="2.5" '+P+'/><path '+P+' d="M9 7V5a2 2 0 012-2h2a2 2 0 012 2v2M3 12.5h18"/>',
    headset: '<path '+P+' d="M4 13v-1a8 8 0 0116 0v1M4 13a2 2 0 012 2v2a2 2 0 01-2 2 2 2 0 01-2-2v-2a2 2 0 012-2zm16 0a2 2 0 00-2 2v2a2 2 0 002 2 2 2 0 002-2v-2a2 2 0 00-2-2zM18 19a4 4 0 01-4 3h-2"/>',
    upload: '<path '+P+' d="M12 16V5m-4 4l4-4 4 4M5 19h14"/>',
    image: '<rect x="3" y="5" width="18" height="14" rx="2" '+P+'/><circle cx="9" cy="10" r="1.6" '+P+'/><path '+P+' d="M21 16l-5-5-8 8"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2" '+P+'/><path '+P+' d="M16 10l5-3v10l-5-3"/>',
    share: '<circle cx="18" cy="5" r="2.5" '+P+'/><circle cx="6" cy="12" r="2.5" '+P+'/><circle cx="18" cy="19" r="2.5" '+P+'/><path '+P+' d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2" '+P+'/><path '+P+' d="M15 9V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7a2 2 0 002 2h3"/>',
    eye: '<path '+P+' d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3" '+P+'/>',
    sparkles: '<path '+P+' d="M12 3l1.8 4.7 4.7 1.8-4.7 1.8L12 16l-1.8-4.7-4.7-1.8 4.7-1.8L12 3zM19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2-2.2-.8 2.2-.8L19 15z"/>',
    trash: '<path '+P+' d="M4 7h16M10 11v6m4-6v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3"/>'
  };

  function icon(name, size, cls) {
    var body = ICONS[name] || ICONS.shield;
    var s = size || 22;
    return '<svg class="ic'+(cls ? ' '+cls : '')+'" viewBox="0 0 24 24" width="'+s+'" height="'+s+'" aria-hidden="true">'+body+'</svg>';
  }

  /* ---- Logo officiel Amas Assurances ----
     reversed = true : version blanche forcée (sur fond bleu), sinon couleur/blanc selon le thème */
  function logo(href, reversed) {
    return '<a href="' + (href || 'index.html') + '" class="logo' + (reversed ? ' is-reversed' : '') + '" aria-label="Amas Assurances — accueil">' +
      '<img class="logo-img on-light" src="assets/logo.png" alt="Amas Assurances" width="1214" height="476" />' +
      '<img class="logo-img on-dark" src="assets/logo-white.png" alt="" aria-hidden="true" width="1214" height="476" /></a>';
  }

  /* ---- Stockage local sûr (navigation privée / iframe : repli en mémoire) ---- */
  var memoryStore = {};
  var storage = {
    get: function (k) { try { var v = global.localStorage.getItem(k); return v != null ? v : (k in memoryStore ? memoryStore[k] : null); } catch (e) { return k in memoryStore ? memoryStore[k] : null; } },
    set: function (k, v) { memoryStore[k] = String(v); try { global.localStorage.setItem(k, String(v)); return true; } catch (e) { return false; } },
    remove: function (k) { delete memoryStore[k]; try { global.localStorage.removeItem(k); } catch (e) { /* ignoré */ } }
  };

  /* ---- Theme ---- */
  var Theme = {
    get: function () { return storage.get('amas_theme') || 'light'; },
    set: function (t) {
      document.documentElement.setAttribute('data-theme', t);
      storage.set('amas_theme', t);
      var m = document.querySelector('meta[name="theme-color"]');
      if (m) m.setAttribute('content', t === 'dark' ? '#071230' : '#FFFFFF');
    },
    toggle: function () { this.set(this.get() === 'dark' ? 'light' : 'dark'); return this.get(); },
    init: function () { this.set(this.get()); }
  };

  /* ---- Toast ---- */
  function toast(msg, type) {
    type = type || 'info';
    var wrap = document.querySelector('.toast-wrap');
    if (!wrap) { wrap = document.createElement('div'); wrap.className = 'toast-wrap'; document.body.appendChild(wrap); }
    var el = document.createElement('div');
    el.className = 'toast ' + (type === 'success' ? 'ok' : type === 'error' ? 'err' : 'info');
    var ic = type === 'error' ? 'warning' : type === 'success' ? 'checkCircle' : 'bell';
    el.innerHTML = icon(ic, 22) + '<span></span>';
    el.querySelector('span').textContent = String(msg == null ? '' : msg);
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    wrap.appendChild(el);
    setTimeout(function () { el.style.opacity = '0'; el.style.transform = 'translateY(8px)'; setTimeout(function () { el.remove(); }, 250); }, 3400);
  }

  /* ---- Modal ---- */
  function modal(opts) {
    var bd = document.createElement('div');
    bd.className = 'modal-backdrop';
    bd.innerHTML =
      '<div class="modal' + (opts.wide ? ' modal-wide' : '') + '" role="dialog" aria-modal="true">' +
        '<div class="modal-head"><div class="row-between"><h3 style="font-size:1.15rem">' + (opts.title || '') + '</h3>' +
        '<button class="btn btn-ghost btn-icon btn-sm" data-close aria-label="Fermer">' + icon('x', 18) + '</button></div></div>' +
        '<div class="modal-body">' + (opts.body || '') + '</div>' +
        (opts.foot ? '<div class="modal-foot">' + opts.foot + '</div>' : '') +
      '</div>';
    document.body.appendChild(bd);
    var closed = false;
    function onKey(e) { if (e.key === 'Escape' && document.body.lastElementChild === bd) close(); }
    function close() {
      if (closed) return;
      closed = true; bd.remove(); document.removeEventListener('keydown', onKey);
      if (opts.onClose) opts.onClose();
    }
    bd.addEventListener('click', function (e) { if (e.target === bd || e.target.closest('[data-close]')) close(); });
    document.addEventListener('keydown', onKey);
    if (opts.onMount) opts.onMount(bd, close);
    return { el: bd, close: close };
  }

  /* ---- Format helpers ---- */
  function fcfa(n) {
    return new Intl.NumberFormat('fr-FR').format(Math.round(n)) + ' FCFA';
  }
  function fdate(d, opts) {
    var dt = (d instanceof Date) ? d : new Date(d);
    var loc = document.documentElement.getAttribute('lang') === 'en' ? 'en-GB' : 'fr-FR';
    return dt.toLocaleDateString(loc, opts || { day: '2-digit', month: 'short', year: 'numeric' });
  }
  function daysBetween(a, b) {
    return Math.ceil((new Date(b) - new Date(a)) / 86400000);
  }
  function uid(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }
  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  /* ---- Contexte d'affichage ----
     framed() : la page est affichée dans un cadre (aperçu Claude, intégration) ;
     dans l'aperçu sécurisé, les fenêtres externes et téléchargements directs sont bloqués. */
  function framed() { try { return global.self !== global.top; } catch (e) { return true; } }
  function policyAllows(feature) {
    try {
      var p = document.permissionsPolicy || document.featurePolicy;
      return p && p.allowsFeature ? p.allowsFeature(feature) : true;
    } catch (e) { return true; }
  }

  /* ---- Capacités de l'aperçu Claude (téléchargements, IA) ----
     cap(name, waitMs) -> Promise<namespace | null>. Hors aperçu : null immédiatement. */
  var caps = {};
  function cap(name, waitMs) {
    var c = global.claude;
    if (!c || typeof c.use !== "function") return Promise.resolve(null);
    if (!caps[name]) {
      var entry = caps[name] = { settled: false, value: null, promise: null };
      entry.promise = Promise.resolve().then(function () { return c.use(name); })
        .then(function (ns) { entry.value = ns || null; return entry.value; }, function () { return null; })
        .then(function (v) { entry.settled = true; return v; });
    }
    var e = caps[name];
    if (e.settled) return Promise.resolve(e.value);
    return Promise.race([e.promise, new Promise(function (r) { setTimeout(function () { r(null); }, waitMs || 8000); })]);
  }
  function capNow(name) { var e = caps[name]; return e && e.settled ? e.value : undefined; }

  /* ---- Copier (presse-papier, repli execCommand, puis copie manuelle) ---- */
  function flash(btn, html) {
    if (!btn || btn._flashing) return;
    btn._flashing = true;
    var prev = btn.innerHTML;
    btn.innerHTML = html || (icon('check', 16) + ' Copié');
    setTimeout(function () { btn.innerHTML = prev; btn._flashing = false; }, 1600);
  }
  function legacyCopy(text) {
    var ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:-1000px;left:0;opacity:0';
    document.body.appendChild(ta); ta.select();
    var done = false;
    try { done = document.execCommand('copy'); } catch (e) { done = false; }
    ta.remove();
    return done;
  }
  function manualCopy(text) {
    modal({
      title: 'Copier le texte',
      body: '<p class="muted" style="font-size:.9rem;margin-bottom:10px">Sélectionnez le texte ci-dessous puis copiez-le (Ctrl+C ou appui long).</p>' +
        '<textarea class="textarea mono" readonly style="min-height:120px">' + escapeHtml(text) + '</textarea>',
      onMount: function (bd) { var t = bd.querySelector('textarea'); t.focus(); t.select(); }
    });
  }
  function copy(text, btn) {
    function ok() { toast('Copié dans le presse-papier', 'success'); flash(btn); }
    function fallback() { if (legacyCopy(text)) ok(); else manualCopy(text); }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(ok, fallback);
    }
    fallback();
    return Promise.resolve();
  }

  /* ---- Enregistrer un fichier généré ----
     Aperçu Claude : capacité « downloads » (le visiteur confirme) ; ailleurs : téléchargement classique. */
  function saveFile(data, filename) {
    var blob = data instanceof Blob ? data : new Blob([data]);
    return cap('downloads', 6000).then(function (dl) {
      if (dl) {
        return dl.save({ filename: filename, data: blob }).then(function () { return 'saved'; }, function (e) {
          var code = e && e.code;
          if (code === 'declined') return 'declined';
          if (code === 'rate_limited') throw new Error('Un téléchargement attend déjà votre confirmation.');
          if (code === 'host_unavailable') throw new Error("Cette application ne peut pas enregistrer de fichier : ouvrez le lien dans un navigateur.");
          throw new Error("Téléchargement indisponible dans cet aperçu.");
        });
      }
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = filename; a.rel = 'noopener'; a.style.display = 'none';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
      return framed() ? 'attempted' : 'saved';
    });
  }

  /* ---- Ouvrir un lien externe (WhatsApp, e-mail, téléphone, carte) ----
     Si l'aperçu bloque l'ouverture, on propose : QR code à scanner avec le téléphone + copie. */
  function openExternal(url, opts) {
    opts = opts || {};
    var isProto = /^(mailto|tel|sms):/i.test(url);
    if (!framed() && isProto) { global.location.href = url; return true; }
    var w = null;
    try { w = global.open(url, '_blank'); } catch (e) { w = null; }
    if (w) { try { w.opener = null; } catch (e) { /* ignoré */ } return true; }
    externalFallback(url, opts);
    return false;
  }
  function externalFallback(url, opts) {
    var target = opts.display || url.replace(/^(mailto|tel|sms):/i, '');
    var qr = '';
    try { qr = global.QR && url.length < 1200 ? global.QR.svg(url, { size: 210, margin: 2, ecl: 'L', label: 'QR code du lien' }) : ''; } catch (e) { qr = ''; }
    modal({
      title: opts.title || 'Ouvrir le lien',
      body:
        '<p class="muted" style="font-size:.9rem">' + escapeHtml(opts.reason || "L'aperçu sécurisé ne peut pas ouvrir cette application directement.") + '</p>' +
        (qr ? '<div class="ext-qr">' + qr + '<div class="muted" style="font-size:.82rem;margin-top:8px">Scannez avec l\'appareil photo de votre téléphone</div></div>' : '') +
        '<div class="ext-target mono">' + escapeHtml(target.length > 160 ? target.slice(0, 157) + '…' : target) + '</div>',
      foot:
        (opts.copyText ? '<button class="btn btn-primary" data-copy-msg style="flex:1">' + icon('copy', 16) + ' ' + escapeHtml(opts.copyLabel || 'Copier le message') + '</button>' : '') +
        '<button class="btn btn-ghost" data-copy-url style="flex:1">' + icon('copy', 16) + ' ' + escapeHtml(opts.urlLabel || 'Copier le lien') + '</button>',
      onMount: function (bd) {
        var m = bd.querySelector('[data-copy-msg]'), u = bd.querySelector('[data-copy-url]');
        if (m) m.addEventListener('click', function () { copy(opts.copyText, m); });
        u.addEventListener('click', function () { copy(opts.copyValue || target, u); });
      }
    });
  }

  /* ---- Confirmation (remplace window.confirm, bloqué dans l'aperçu) ---- */
  function confirmBox(opts) {
    return new Promise(function (resolve) {
      var answered = false;
      modal({
        title: opts.title || 'Confirmer',
        body: opts.body || '',
        foot: '<button class="btn btn-ghost" data-close style="flex:1">' + escapeHtml(opts.cancelLabel || 'Annuler') + '</button>' +
          '<button class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" data-ok style="flex:1">' + escapeHtml(opts.okLabel || 'Confirmer') + '</button>',
        onMount: function (bd, close) {
          bd.querySelector('[data-ok]').addEventListener('click', function () { answered = true; close(); resolve(true); });
        },
        onClose: function () { if (!answered) resolve(false); }
      });
    });
  }

  /* ---- Images : réduction + compression JPEG (photos de carte grise, sinistres) ---- */
  // Charge une image locale : URL blob:, puis data:, puis createImageBitmap (selon ce que la page autorise)
  function loadImage(file) {
    function viaUrl(url, revoke) {
      return new Promise(function (resolve, reject) {
        var img = new Image();
        img.onload = function () { if (revoke) URL.revokeObjectURL(url); resolve({ src: img, w: img.naturalWidth, h: img.naturalHeight }); };
        img.onerror = function () { if (revoke) URL.revokeObjectURL(url); reject(new Error('load')); };
        img.src = url;
      });
    }
    function viaDataUrl() {
      return new Promise(function (resolve, reject) {
        var fr = new FileReader();
        fr.onload = function () { viaUrl(String(fr.result), false).then(resolve, reject); };
        fr.onerror = function () { reject(new Error('read')); };
        fr.readAsDataURL(file);
      });
    }
    function viaBitmap() {
      if (!global.createImageBitmap) return Promise.reject(new Error('bitmap'));
      return global.createImageBitmap(file).then(function (b) { return { src: b, w: b.width, h: b.height }; });
    }
    var first;
    try { first = viaUrl(URL.createObjectURL(file), true); } catch (e) { first = Promise.reject(e); }
    return first.catch(viaDataUrl).catch(viaBitmap);
  }
  function imageToJpeg(file, maxSide, quality) {
    return loadImage(file).then(function (im) {
      if (!im.w || !im.h) throw new Error('empty');
      var scale = Math.min(1, (maxSide || 1280) / Math.max(im.w, im.h));
      var w = Math.max(1, Math.round(im.w * scale)), h = Math.max(1, Math.round(im.h * scale));
      var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      var ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); ctx.drawImage(im.src, 0, 0, w, h);
      if (im.src.close) im.src.close();
      var dataUrl = cv.toDataURL('image/jpeg', quality || 0.8);
      return new Promise(function (resolve) {
        cv.toBlob(function (blob) {
          if (!blob) { var bin = atob(dataUrl.split(',')[1]), arr = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i); blob = new Blob([arr], { type: 'image/jpeg' }); }
          resolve({ dataUrl: dataUrl, blob: blob, w: w, h: h });
        }, 'image/jpeg', quality || 0.8);
      });
    }).catch(function () {
      throw new Error("Image illisible. Choisissez une photo JPEG ou PNG (les photos HEIC de certains iPhone ne sont pas prises en charge par ce navigateur).");
    });
  }
  function fileSize(n) { return n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' Ko'; }

  // Démarre tôt la résolution des capacités (sans rien demander au visiteur)
  cap('downloads'); cap('sample');

  global.UI = {
    icon: icon, ICONS: ICONS, logo: logo, Theme: Theme, toast: toast, modal: modal, fcfa: fcfa, fdate: fdate,
    daysBetween: daysBetween, uid: uid, escapeHtml: escapeHtml, copy: copy, flash: flash, storage: storage,
    framed: framed, policyAllows: policyAllows, cap: cap, capNow: capNow, saveFile: saveFile,
    openExternal: openExternal, confirm: confirmBox, imageToJpeg: imageToJpeg, fileSize: fileSize
  };
})(window);
