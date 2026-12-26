/* ==========================================================================
   Amas Assurances — Application de gestion : noyau (window.G)
   Routeur, coquille (menu, barre du haut, navigation mobile), connexion,
   verrouillage automatique et petits outils d'affichage partagés par les
   écrans (js/g/*.js). Toute donnée saisie est échappée avant affichage.
   ========================================================================== */
(function (global) {
  "use strict";
  var UI = global.UI, CI = global.CI, GDB = global.GDB, GSel = global.GSel, GConf = global.GConf;
  var esc = UI.escapeHtml;
  var S = 'stroke="currentColor" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"';
  var DOT = function (x) { return '<circle cx="' + x + '" cy="12" r="1.5" fill="currentColor" stroke="none"/>'; };
  var ICONS = {
    calendar: '<rect x="3.5" y="5" width="17" height="15" rx="2.5" ' + S + '/><path ' + S + ' d="M3.5 10h17M8 3v4M16 3v4"/>',
    alarm: '<circle cx="12" cy="13" r="7.5" ' + S + '/><path ' + S + ' d="M12 9v4l2.5 2M5 4L2.8 6.2M19 4l2.2 2.2"/>',
    edit: '<path ' + S + ' d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4"/>',
    filter: '<path ' + S + ' d="M4 5h16l-6 7.5V19l-4-2v-4.5L4 5z"/>',
    printer: '<path ' + S + ' d="M7 9V4h10v5M7 17H5a2 2 0 01-2-2v-4a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2h-2M7 14h10v6H7v-6z"/>',
    building: '<path ' + S + ' d="M4 20V6a2 2 0 012-2h7a2 2 0 012 2v14M15 10h3a2 2 0 012 2v8M2.5 20h19M8 8h3M8 12h3M8 16h3"/>',
    key: '<circle cx="8" cy="15" r="4" ' + S + '/><path ' + S + ' d="M11 12l8.5-8.5M16 7l3 3M14 9l2 2"/>',
    history: '<path ' + S + ' d="M3.5 12a8.5 8.5 0 102.6-6.1L3.5 8.5M3.5 4v4.5H8M12 8v4.5l3 1.8"/>',
    unlock: '<rect x="5" y="11" width="14" height="9" rx="2" ' + S + '/><path ' + S + ' d="M8 11V7.5a4 4 0 017.6-1.7"/>',
    sms: '<path ' + S + ' d="M5 5h14a2 2 0 012 2v8a2 2 0 01-2 2h-8l-5 4v-4H5a2 2 0 01-2-2V7a2 2 0 012-2z"/><path ' + S + ' d="M8 11h.01M12 11h.01M16 11h.01"/>',
    send: '<path ' + S + ' d="M21 3L10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5 21 3z"/>',
    id: '<rect x="3" y="5" width="18" height="14" rx="2.5" ' + S + '/><circle cx="8.5" cy="11" r="2" ' + S + '/><path ' + S + ' d="M5.5 16c.5-1.5 1.6-2.2 3-2.2s2.5.7 3 2.2M14.5 10h4M14.5 14h3"/>',
    more: DOT(5) + DOT(12) + DOT(19),
    info: '<circle cx="12" cy="12" r="9" ' + S + '/><path ' + S + ' d="M12 11v5M12 7.6v.2"/>',
    tag: '<path ' + S + ' d="M3.5 12.6V5A1.5 1.5 0 015 3.5h7.6a2 2 0 011.4.6l6.4 6.4a2 2 0 010 2.8l-6.1 6.1a2 2 0 01-2.8 0L4.1 14a2 2 0 01-.6-1.4z"/><circle cx="8" cy="8" r="1.3" fill="currentColor" stroke="none"/>',
    briefcase: '<rect x="3" y="7" width="18" height="13" rx="2.5" ' + S + '/><path ' + S + ' d="M9 7V5a2 2 0 012-2h2a2 2 0 012 2v2M3 12.5h18"/>',
    cash: '<rect x="2.5" y="6" width="19" height="12" rx="2.5" ' + S + '/><circle cx="12" cy="12" r="2.6" ' + S + '/><path ' + S + ' d="M6 9.5v.01M18 14.5v.01"/>',
    percent: '<path ' + S + ' d="M19 5L5 19"/><circle cx="7" cy="7" r="2.5" ' + S + '/><circle cx="17" cy="17" r="2.5" ' + S + '/>',
    chevronLeft: '<path ' + S + ' d="M15 6l-6 6 6 6"/>',
    external: '<path ' + S + ' d="M14 4h6v6M20 4l-9 9M18 13.5V18a2 2 0 01-2 2H6a2 2 0 01-2-2V8a2 2 0 012-2h4.5"/>',
    shieldCheck: '<path ' + S + ' d="M12 3l7 3v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6l7-3z"/><path ' + S + ' d="M9 12l2.2 2.2L15.2 10"/>',
    userPlus: '<circle cx="9.5" cy="8" r="3.6" ' + S + '/><path ' + S + ' d="M3 20c0-3.2 2.9-4.9 6.5-4.9 1.7 0 3.2.4 4.3 1.1M18 13v6M15 16h6"/>',
    bank: '<path ' + S + ' d="M3 9.5L12 4l9 5.5M4.5 10v8M9 10v8M15 10v8M19.5 10v8M3 20h18"/>',
    list: '<path ' + S + ' d="M8.5 6.5H20M8.5 12H20M8.5 17.5H20M4 6.5h.01M4 12h.01M4 17.5h.01"/>',
    undo: '<path ' + S + ' d="M8 5L4 9l4 4M4 9h10a6 6 0 010 12h-3"/>',
    note: '<path ' + S + ' d="M5 4h14a1 1 0 011 1v10l-5 5H5a1 1 0 01-1-1V5a1 1 0 011-1z"/><path ' + S + ' d="M15 20v-4a1 1 0 011-1h4M8 9h8M8 13h5"/>',
    receipt: '<path ' + S + ' d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z"/><path ' + S + ' d="M9 8h6M9 12h6"/>',
    ban: '<circle cx="12" cy="12" r="9" ' + S + '/><path ' + S + ' d="M5.7 5.7l12.6 12.6"/>',
    trending: '<path ' + S + ' d="M3 17l6-6 4 4 8-8M15 7h6v6"/>'
  };
  function icon(name, size, cls) {
    if (!ICONS[name]) return UI.icon(name, size, cls);
    var s = size || 22;
    return '<svg class="ic' + (cls ? " " + cls : "") + '" viewBox="0 0 24 24" width="' + s + '" height="' + s + '" aria-hidden="true">' + ICONS[name] + "</svg>";
  }

  /* ------------------------------------------------------------ Affichage */
  var TONES = ["#1B42A1", "#0081D4", "#0E7C86", "#7A4FBF", "#B4530A", "#138A57", "#A63D6B", "#3A4A6E"];
  function tone(str) { var h = 0; str = String(str || ""); for (var i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) >>> 0; return TONES[h % TONES.length]; }
  function avatar(name, cls) { return '<span class="g-avatar ' + (cls || "") + '" style="--av:' + tone(name) + '" aria-hidden="true">' + esc(CI.initials(name)) + "</span>"; }
  function money(n) { return '<span class="g-num">' + esc(CI.num(n)) + "&nbsp;FCFA</span>"; }
  function num(n) { return '<span class="g-num">' + esc(CI.num(n)) + "</span>"; }
  function plate(p) { return p ? '<span class="g-plate">' + esc(p) + "</span>" : '<span class="g-tiny muted">Sans immatriculation</span>'; }
  // Pastille d'échéance : « J-5 », « Aujourd'hui », « Expiré J+3 »
  function dueClass(days) { return days < 0 ? "is-late" : days === 0 ? "is-today" : days <= 7 ? "is-week" : days <= 30 ? "is-month" : "is-ok"; }
  function duePill(days, lost) {
    if (lost) return '<span class="g-pill">Perdu</span>';
    if (days == null) return '<span class="g-pill">Sans contrat</span>';
    var t = days === 0 ? "Aujourd'hui" : days < 0 ? "Expiré " + CI.jLabel(days) : CI.jLabel(days);
    return '<span class="g-pill ' + dueClass(days) + '">' + t + "</span>";
  }
  function statePill(st) {
    var map = { expired: ["is-late", "Expiré"], soon: ["is-week", "Bientôt à échéance"], ok: ["is-ok", "Assuré"], upcoming: ["is-month", "À venir"], lost: ["", "Perdu"], none: ["", "Sans contrat"] };
    var m = map[st.state] || map.none;
    if (st.state === "expired" || st.state === "soon") return duePill(st.days);
    return '<span class="g-pill ' + m[0] + '">' + m[1] + "</span>";
  }
  function contractPill(c) {
    var s = GSel.contractState(c);
    var m = { cancelled: ["is-late", "Annulé"], upcoming: ["is-month", "À venir"], active: ["is-ok", "En cours"], expired: ["", "Terminé"] }[s];
    return '<span class="g-pill ' + m[0] + '">' + m[1] + "</span>";
  }
  var VEH_ICON = { vp: "car", tpc: "truck", tpm: "truck", cyclo: "moto" };
  function vehIcon(v, size) { return icon(VEH_ICON[(v && v.category) || "vp"] || "car", size || 22); }
  function vehSpec(v) {
    if (!v) return "";
    var P = global.PRICING, cat = P.category(v.category || "vp"), bits = [cat ? cat.short : ""];
    if (cat && cat.basis === "fiscalPower") bits.push((v.power || "?") + " CV " + String(v.fuel || "").toLowerCase());
    else if (cat && cat.basis === "payloadKg") bits.push(CI.num(P.payloadOf(v) || 0) + " kg de charge utile");
    else bits.push((v.engineCc || "?") + " cm³");
    if (v.year) bits.push(v.year);
    return bits.filter(Boolean).join(" · ");
  }
  var PILL = { success: "is-ok", warning: "is-today", danger: "is-late", brand: "is-month", sky: "is-week" };
  function pill(label, tone, ic) { return '<span class="g-pill ' + (PILL[tone] || "") + (ic ? " plain" : "") + '">' + (ic ? icon(ic, 13) : "") + esc(label) + "</span>"; }
  // Carte chiffre : { label, value (HTML), unit, sub (HTML), icon, cls, href }
  function kpi(o) {
    var tag = o.href ? "a" : "div";
    return "<" + tag + ' class="g-kpi ' + (o.cls || "") + '"' + (o.href ? ' href="' + esc(o.href) + '"' : "") + '><div class="k"><span class="ic">' + icon(o.icon || "chart", 16) + "</span>" + esc(o.label) +
      '</div><div class="v">' + o.value + (o.unit ? "<small>" + esc(o.unit) + "</small>" : "") + "</div>" + (o.sub ? '<div class="s">' + o.sub + "</div>" : "") + "</" + tag + ">";
  }
  function empty(ic, title, text, action) {
    return '<div class="g-empty">' + icon(ic, 34) + "<b>" + esc(title) + "</b>" + (text ? "<span>" + esc(text) + "</span>" : "") + (action ? '<div style="margin-top:14px">' + action + "</div>" : "") + "</div>";
  }
  function alertBox(kind, html, ic) { return '<div class="g-alert ' + (kind || "") + '">' + icon(ic || (kind === "bad" || kind === "warn" ? "warning" : kind === "ok" ? "checkCircle" : "info"), 19) + "<div>" + html + "</div></div>"; }
  function dl(pairs, cls) {
    return '<dl class="g-dl ' + (cls || "") + '">' + pairs.filter(Boolean).map(function (p) {
      var v = p[1] == null || p[1] === "" ? "" : p[1];
      return "<div><dt>" + esc(p[0]) + '</dt><dd class="' + (v === "" ? "none" : "") + '">' + (v === "" ? "Non renseigné" : (p[2] ? v : esc(v))) + "</dd></div>";
    }).join("") + "</dl>";
  }
  // o : { title, sub (HTML), actions (HTML), back: [href, libellé], photo: nom de photo (bandeau), hero, over }
  function head(o) {
    var back = o.back ? '<a class="g-back" href="' + esc(o.back[0]) + '">' + icon("chevronLeft", 16) + esc(o.back[1]) + "</a>" : "";
    if (o.photo) {
      return back + '<section class="g-cover' + (o.hero ? " is-hero" : "") + '"><img src="assets/photos/' + esc(o.photo) + '.webp" alt="" decoding="async" width="' + (o.hero ? 1600 : 960) + '" height="' + (o.hero ? 1067 : 640) + '"' +
        (o.pos ? ' style="object-position:' + esc(o.pos) + '"' : "") + ' /><div class="g-cover-in"><div>' + (o.over ? '<div class="g-over">' + o.over + "</div>" : "") +
        "<h2>" + esc(o.title) + "</h2>" + (o.sub ? "<p>" + o.sub + "</p>" : "") + "</div>" + (o.actions ? '<div class="g-actions">' + o.actions + "</div>" : "") + "</div></section>";
    }
    return back + '<div class="g-head"><div><h2>' + esc(o.title) + "</h2>" + (o.sub ? "<p>" + o.sub + "</p>" : "") + "</div>" +
      (o.actions ? '<div class="g-actions">' + o.actions + "</div>" : "") + "</div>";
  }

  /* ------------------------------------------------------------ Formulaires */
  // f : { name, label, type, value, options: [[value, label]], hint, ph, full, opt (facultatif), attrs }
  function field(f) {
    var id = "f_" + f.name + "_" + Math.random().toString(36).slice(2, 6), v = f.value == null ? "" : String(f.value), ctl;
    var common = ' id="' + id + '" name="' + esc(f.name) + '"' + (f.attrs || "") + (f.required ? " required" : "");
    if (f.type === "select") {
      ctl = '<select class="g-select"' + common + ">" + (f.options || []).map(function (o) {
        var val = Array.isArray(o) ? o[0] : o, lab = Array.isArray(o) ? o[1] : o;
        return '<option value="' + esc(val) + '"' + (String(val) === v ? " selected" : "") + ">" + esc(lab) + "</option>";
      }).join("") + "</select>";
    } else if (f.type === "textarea") {
      ctl = '<textarea class="textarea"' + common + ' rows="' + (f.rows || 3) + '" placeholder="' + esc(f.ph || "") + '"' + (f.max ? ' maxlength="' + f.max + '"' : "") + ">" + esc(v) + "</textarea>";
    } else {
      ctl = '<input class="input" type="' + (f.type || "text") + '"' + common + ' value="' + esc(v) + '" placeholder="' + esc(f.ph || "") + '"' +
        (f.max ? ' maxlength="' + f.max + '"' : "") + (f.mode ? ' inputmode="' + f.mode + '"' : "") + ' autocomplete="' + (f.auto || "off") + '" />';
    }
    return '<div class="g-field' + (f.full ? " full" : "") + '" data-f="' + esc(f.name) + '"><label for="' + id + '">' + esc(f.label) + (f.opt ? " <i>(facultatif)</i>" : "") + "</label>" + ctl +
      (f.hint ? '<span class="help">' + f.hint + "</span>" : "") + '<span class="err" role="alert"></span></div>';
  }
  function readForm(root) {
    var o = {};
    Array.prototype.forEach.call(root.querySelectorAll("[name]"), function (el) {
      if (el.type === "checkbox") o[el.name] = el.checked;
      else if (el.type === "radio") { if (el.checked) o[el.name] = el.value; }
      else o[el.name] = el.value;
    });
    return o;
  }
  function clearErrors(root) {
    Array.prototype.forEach.call(root.querySelectorAll(".has-error"), function (el) { el.classList.remove("has-error"); });
    Array.prototype.forEach.call(root.querySelectorAll(".err"), function (el) { el.textContent = ""; });
    var g = root.querySelector("[data-form-error]"); if (g) g.hidden = true;
  }
  // Affiche l'erreur à côté du champ fautif (sinon dans l'encadré général, sinon en notification)
  function showError(root, e) {
    var msg = e && e.user ? e.message : "Une erreur est survenue. Réessayez.";
    if (!(e && e.user) && global.console) global.console.error(e);
    var name = e && e.field ? String(e.field).split(".").pop() : null;
    var box = name && root ? root.querySelector('[data-f="' + name + '"]') : null;
    if (box) {
      box.classList.add("has-error");
      var sp = box.querySelector(".err"); if (sp) sp.textContent = msg;
      var input = box.querySelector("input,select,textarea"); if (input) { try { input.focus({ preventScroll: true }); } catch (x) { input.focus(); } }
      box.scrollIntoView({ block: "center", behavior: "smooth" });
      return;
    }
    var g = root ? root.querySelector("[data-form-error]") : null;
    if (g) { g.hidden = false; g.querySelector("div").textContent = msg; g.scrollIntoView({ block: "nearest" }); return; }
    UI.toast(msg, "error");
  }
  function formError() { return '<div class="g-alert bad" data-form-error hidden role="alert">' + icon("warning", 19) + "<div></div></div>"; }
  // Désactive le bouton pendant l'action et affiche l'erreur éventuelle
  function busy(btn, root, fn) {
    if (btn && btn.disabled) return Promise.resolve();
    var old = btn ? btn.innerHTML : "";
    if (root) clearErrors(root);
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spinner"></span> ' + old; }
    var done = function () { if (btn && btn.isConnected) { btn.disabled = false; btn.innerHTML = old; } };
    var p;
    try { p = Promise.resolve(fn()); } catch (e) { p = Promise.reject(e); }
    return p.then(function (r) { done(); return r; }, function (e) { done(); showError(root, e); return undefined; });
  }
  function passField(name, label, auto, ph) {
    return '<div class="g-field" data-f="' + name + '"><label for="p_' + name + '">' + esc(label) + '</label><div class="g-pass"><input class="input" id="p_' + name + '" name="' + name + '" type="password" autocomplete="' + (auto || "current-password") + '" placeholder="' + esc(ph || "") + '" />' +
      '<button type="button" data-eye aria-label="Afficher le mot de passe">' + icon("eye", 19) + '</button></div><span class="err" role="alert"></span></div>';
  }

  // Fenêtre avec formulaire. o : { title, body (HTML), ok, icon, wide, danger, noFocus,
  //   onMount(form, close, backdrop), submit(données, form) -> Promise, done(résultat) }
  function formModal(o) {
    return UI.modal({
      title: esc(o.title), wide: o.wide,
      body: '<form class="g-stack" novalidate>' + o.body + formError() + '<button type="submit" hidden tabindex="-1"></button></form>',
      foot: '<button type="button" class="btn btn-ghost" data-close>' + esc(o.cancel || "Annuler") + '</button><button type="button" class="btn ' + (o.danger ? "btn-danger" : "btn-primary") + '" data-submit>' +
        (o.icon ? icon(o.icon, 18) : "") + esc(o.ok || "Enregistrer") + "</button>",
      onMount: function (bd, close) {
        var form = bd.querySelector("form"), btn = bd.querySelector("[data-submit]");
        function send(e) {
          if (e) e.preventDefault();
          busy(btn, form, function () {
            return Promise.resolve(o.submit(readForm(form), form)).then(function (r) { if (r === false) return; close(); if (o.done) o.done(r); });
          });
        }
        form.addEventListener("submit", send); btn.addEventListener("click", send);
        if (o.onMount) o.onMount(form, close, bd);
        var first = form.querySelector("input:not([type=hidden]):not([type=file]),select,textarea");
        if (first && !o.noFocus) setTimeout(function () { try { first.focus({ preventScroll: true }); } catch (x) { first.focus(); } }, 60);
      }
    });
  }
  // Export CSV (réservé au gérant, tracé dans le journal d'activité)
  function exportCsv(file, headers, rows, detail) {
    if (!can("export")) { UI.toast(GConf.denied("export"), "error"); return Promise.resolve(false); }
    if (!rows.length) { UI.toast("Aucune ligne à exporter.", "info"); return Promise.resolve(false); }
    var blob = new Blob([CI.csv(headers, rows)], { type: "text/csv;charset=utf-8" });
    return UI.saveFile(blob, file + "-" + CI.dayKey(new Date()) + ".csv").then(function (r) {
      if (r === "declined") return false;
      var d = { objet: file, lignes: rows.length }; Object.keys(detail || {}).forEach(function (k) { d[k] = detail[k]; });
      GDB.log("export", d);
      UI.toast(rows.length + " ligne" + (rows.length > 1 ? "s" : "") + " exportée" + (rows.length > 1 ? "s" : "") + ".", "success");
      return true;
    }, function (e) { UI.toast((e && e.message) || "Export impossible.", "error"); return false; });
  }
  // Enregistre un PDF produit par Docs (attestation, reçu, bordereau)
  function savePdf(btn, make, filename) {
    return busy(btn, null, function () {
      return Promise.resolve(make()).then(function (blob) { return UI.saveFile(blob, filename); }).then(function (r) {
        if (r === "saved") UI.toast("Document enregistré.", "success");
        else if (r === "attempted") UI.toast("Téléchargement lancé. S'il ne démarre pas, ouvrez l'application dans un navigateur.", "info");
        return r;
      }, function (e) { var x = new Error((e && e.message) || "Le document n'a pas pu être créé."); x.user = true; throw x; });
    });
  }

  /* ------------------------------------------------------------- Navigation */
  var NAV = [
    { t: "Pilotage", items: [{ r: "accueil", l: "Tableau de bord", i: "grid" }, { r: "echeances", l: "Échéances", i: "alarm", badge: "due" }] },
    { t: "Portefeuille", items: [{ r: "clients", l: "Clients", i: "users" }, { r: "contrats", l: "Contrats", i: "file" }, { r: "sinistres", l: "Sinistres", i: "warning", badge: "claims" }] },
    { t: "Relation client", items: [{ r: "demandes", l: "Demandes clients", i: "headset", badge: "requests", perm: "requests" }, { r: "emails", l: "E-mails", i: "mail", perm: "emails" }] },
    { t: "Finances", items: [{ r: "caisse", l: "Caisse", i: "cash" }, { r: "reversements", l: "Reversements", i: "bank", perm: "remit" }] },
    { t: "Outils", items: [{ r: "tarifs", l: "Tarifs", i: "tag" }] },
    { t: "Administration", items: [{ r: "equipe", l: "Équipe", i: "userPlus", perm: "team" }, { r: "journal", l: "Journal d'activité", i: "history", perm: "audit" }, { r: "parametres", l: "Paramètres", i: "settings", perm: "settings" }] }
  ];
  var views = {}, current = null, route = { name: "", args: [], query: {} }, root = null, timers = [];
  function parseHash() {
    var h = String(global.location.hash || "").replace(/^#\/?/, ""), q = {}, i = h.indexOf("?");
    if (i >= 0) {
      h.slice(i + 1).split("&").forEach(function (kv) { var p = kv.split("="); if (p[0]) { try { q[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ""); } catch (e) { /* paramètre illisible */ } } });
      h = h.slice(0, i);
    }
    var parts = h.split("/").filter(Boolean).map(function (p) { try { return decodeURIComponent(p); } catch (e) { return p; } });
    return { name: parts[0] || "accueil", args: parts.slice(1), query: q };
  }
  function href(name, args, query) {
    var h = "#" + name + (args && args.length ? "/" + args.map(encodeURIComponent).join("/") : "");
    var q = Object.keys(query || {}).filter(function (k) { return query[k] != null && query[k] !== ""; }).map(function (k) { return encodeURIComponent(k) + "=" + encodeURIComponent(query[k]); });
    return h + (q.length ? "?" + q.join("&") : "");
  }
  // go("#clients/c1") ou go("clients", ["c1"], { t: "x" }) : les deux formes sont acceptées
  function go(hash, args, query) {
    hash = String(hash == null ? "" : hash);
    if (args || query || hash.charAt(0) !== "#") hash = href(hash.replace(/^#/, ""), args, query);
    if (global.location.hash === hash) render(); else global.location.hash = hash;
  }
  function can(perm) { return GConf.can(GDB.me, perm); }

  function badges() {
    var me = GDB.me, rc = GSel.renewalCounts(me), todo = GSel.todo(me).length;
    return { due: rc.late + rc.today, dueAlert: rc.late + rc.today > 0, todo: todo,
      claims: GSel.inScope(me, GDB.data.claims).filter(function (c) { return GConf.CLAIM_CLOSED.indexOf(c.status) < 0; }).length,
      requests: global.GMsg ? global.GMsg.requestCounts(me).open : 0 };
  }
  function shell() {
    var me = GDB.me, b = badges(), caps = GDB.caps();
    var nav = NAV.map(function (g) {
      var items = g.items.filter(function (it) { return !it.perm || can(it.perm); });
      if (!items.length) return "";
      return '<div class="g-nav-title">' + g.t + "</div>" + items.map(function (it) {
        var n = it.badge ? b[it.badge] : 0;
        return '<a class="g-link" href="#' + it.r + '" data-nav="' + it.r + '">' + icon(it.i, 20) + "<span>" + (it.r === "caisse" && !can("cash.all") ? "Ma caisse" : it.l) + "</span>" +
          (n ? '<span class="g-count' + (it.badge === "due" ? " is-alert" : "") + '" data-badge="' + it.badge + '">' + n + "</span>" : "") + "</a>";
      }).join("");
    }).join("");
    return '<div class="g-app" id="g-app">' +
      '<aside class="g-side" id="g-side" aria-label="Menu principal">' +
        '<a class="g-brand" href="#accueil" aria-label="Amas Assurances — tableau de bord"><img src="assets/logo-white.png" alt="Amas Assurances" width="1214" height="476" /><span>Espace de gestion</span></a>' +
        (can("sale") ? '<a class="g-cta" href="#vente">' + icon("plus", 19) + "Nouvelle vente</a>" : "") + nav +
        // Ce que voient les clients : leur espace (en démonstration, le compte d'exemple s'ouvre directement) et le site
        '<div class="g-nav-title">Côté client</div>' +
        '<a class="g-link" href="' + (caps.demo ? "app.html#demo" : "app.html#login") + '">' + icon("user", 20) + "<span>Espace client</span></a>" +
        '<a class="g-link" href="index.html">' + icon("globe", 20) + "<span>Site Amas Assurances</span></a>" +
        '<div class="g-side-foot"><a class="g-me" href="#compte" data-nav="compte">' + avatar(me.name, "round") + '<span><span class="n">' + esc(me.name) + '</span><br><span class="r">' + esc(GConf.ROLES[me.role] || "") + "</span></span></a>" +
          '<div class="g-side-actions"><button type="button" class="g-link" data-act="lock">' + icon("lock", 17) + 'Verrouiller</button><button type="button" class="g-link" data-act="logout">' + icon("logout", 17) + "Quitter</button></div></div>" +
      "</aside>" +
      '<div class="g-scrim" data-act="menu-close"></div>' +
      '<div class="g-main">' +
        '<header class="g-top" id="g-top"><button type="button" class="g-ibtn g-only-mob" data-act="menu" aria-label="Ouvrir le menu">' + icon("menu", 22) + '</button><h1 id="g-title"></h1>' +
          '<div class="g-spacer g-only-mob"></div>' +
          '<div class="g-search" role="search">' + icon("search", 18) + '<input type="search" id="g-q" placeholder="Rechercher un client, un téléphone, une immatriculation…" aria-label="Rechercher dans le portefeuille" autocomplete="off" /><div class="g-results" id="g-results" hidden></div></div>' +
          '<div class="g-spacer g-only-desk"></div>' +
          '<button type="button" class="g-ibtn g-only-mob" data-act="search-open" aria-label="Rechercher">' + icon("search", 21) + "</button>" +
          '<a class="g-ibtn" href="#echeances" aria-label="Échéances à traiter : ' + b.due + '">' + icon("bell", 21) + (b.dueAlert ? '<span class="dot" data-bell></span>' : "") + "</a>" +
          (caps.demo ? "" : '<button type="button" class="g-ibtn g-only-desk" data-act="sync" aria-label="Actualiser les données" title="Actualiser les données">' + icon("refresh", 20) + "</button>") +
          '<button type="button" class="g-ibtn" data-act="theme" aria-label="Changer de thème">' + icon(UI.Theme.get() === "dark" ? "sun" : "moon", 20) + "</button>" +
          '<button type="button" class="g-ibtn g-only-desk" data-act="lock" aria-label="Verrouiller l\'application">' + icon("lock", 20) + "</button>" +
        "</header>" +
        (caps.demo ? '<div class="g-banner" role="note">' + icon("info", 17) + '<span class="g-banner-t"><b>Mode démonstration.</b> Données fictives<span class="g-only-desk">, gardées dans ce navigateur uniquement</span>.</span>' +
          '<span class="g-banner-acts"><a class="g-link-btn" href="app.html#demo">Voir l\'espace client</a>' +
          '<button type="button" class="g-link-btn" data-act="reset-demo">Réinitialiser</button></span></div>' : "") +
        '<main class="g-page" id="g-view" tabindex="-1"></main>' +
      "</div>" +
      '<nav class="g-tabbar" aria-label="Navigation">' +
        '<a href="#accueil" data-nav="accueil">' + icon("grid", 22) + "Accueil</a>" +
        '<a href="#clients" data-nav="clients">' + icon("users", 22) + "Clients</a>" +
        (can("sale") ? '<a href="#vente" class="g-fab" aria-label="Nouvelle vente"><span class="c">' + icon("plus", 24) + "</span><em>Vente</em></a>" : "<span></span>") +
        '<a href="#echeances" data-nav="echeances">' + icon("alarm", 22) + "Échéances" + (b.due ? '<span class="bdg">' + b.due + "</span>" : "") + "</a>" +
        '<button type="button" data-act="menu">' + icon("menu", 22) + "Menu</button>" +
      "</nav></div>";
  }
  function markNav() {
    Array.prototype.forEach.call(document.querySelectorAll("[data-nav]"), function (a) {
      var on = a.getAttribute("data-nav") === (current && current.nav ? current.nav : route.name);
      a.classList.toggle("is-active", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
  }
  function setTitle(t) { var h = document.getElementById("g-title"); if (h) h.textContent = t; document.title = t + " — Amas Assurances"; }

  function render(keepScroll) {
    if (!GDB.me) return GDB.recovery ? renderRecovery() : renderLogin(takeNotice());
    stale = false;
    if (!document.getElementById("g-app")) { root.innerHTML = shell(); bindSearch(); if (G.autoMail) setTimeout(G.autoMail, 400); }
    route = parseHash();
    var v = views[route.name], host = document.getElementById("g-view"), y = global.scrollY;
    current = v || null;
    var app = document.getElementById("g-app"); if (app) app.classList.remove("is-open");
    if (!v) { setTitle("Page introuvable"); host.innerHTML = empty("search", "Page introuvable", "Cette adresse ne correspond à aucun écran.", '<a class="btn btn-primary" href="#accueil">Retour au tableau de bord</a>'); markNav(); return; }
    if (v.perm && !can(v.perm)) { setTitle(typeof v.title === "function" ? "Accès réservé" : v.title); host.innerHTML = empty("lock", "Accès réservé au gérant", GConf.denied(v.perm)); markNav(); return; }
    setTitle(typeof v.title === "function" ? v.title(route.args, route.query) : v.title);
    try { v.render(host, route.args, route.query); }
    catch (e) { if (global.console) global.console.error(e); host.innerHTML = empty("warning", "Cet écran n'a pas pu s'afficher", "Rechargez la page. Si le problème continue, prévenez le gérant."); }
    markNav();
    if (keepScroll) global.scrollTo(0, y); else { global.scrollTo(0, 0); }
    if (GDB.locked) showLock();
  }
  // Mise à jour des compteurs du menu sans reconstruire la coquille
  function updateBadges() {
    var app = document.getElementById("g-app");
    if (!app || !GDB.me) return;
    var b = badges();
    Array.prototype.forEach.call(app.querySelectorAll("[data-badge]"), function (el) { var n = b[el.getAttribute("data-badge")]; el.textContent = n; el.hidden = !n; });
  }
  function refresh() {
    if (!GDB.me) return;
    updateBadges();
    render(true);
  }

  /* -------------------------------------------------------------- Recherche */
  function bindSearch() {
    var q = document.getElementById("g-q"), box = document.getElementById("g-results"), sel = -1, list = [];
    if (!q) return;
    function close() { box.hidden = true; sel = -1; }
    function draw() {
      list = GSel.search(GDB.me, q.value, 8);
      if (q.value.trim().length < 2) return close();
      box.hidden = false;
      box.innerHTML = list.length ? list.map(function (r, i) {
        return '<a class="g-result' + (i === sel ? " is-on" : "") + '" href="' + href("clients", [r.client.id]) + '">' + avatar(r.client.name, "sm") + "<span><b>" + esc(r.client.name) + '</b><br><span class="h">' + esc(r.hint || "") + "</span></span></a>";
      }).join("") : '<div class="g-empty" style="padding:22px 14px">Aucun client ne correspond à « ' + esc(q.value.trim()) + " ».</div>";
    }
    q.addEventListener("input", function () { sel = -1; draw(); });
    q.addEventListener("focus", draw);
    q.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (!list.length) return; sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length; draw(); }
      else if (e.key === "Enter" && list.length) { e.preventDefault(); var r = list[Math.max(sel, 0)]; q.value = ""; close(); q.blur(); endSearch(); go(href("clients", [r.client.id])); }
      else if (e.key === "Escape") { q.value = ""; close(); q.blur(); endSearch(); }
    });
    box.addEventListener("click", function () { q.value = ""; close(); endSearch(); });
    document.addEventListener("click", function (e) { if (!e.target.closest(".g-search") && !e.target.closest('[data-act="search-open"]')) { close(); endSearch(); } });
  }
  function endSearch() { var t = document.getElementById("g-top"); if (t) t.classList.remove("is-searching"); }

  /* ------------------------------------------------------- Actions globales */
  var actions = {
    menu: function () { document.getElementById("g-app").classList.toggle("is-open"); },
    "menu-close": function () { document.getElementById("g-app").classList.remove("is-open"); },
    "search-open": function () { document.getElementById("g-top").classList.add("is-searching"); document.getElementById("g-q").focus(); },
    theme: function (el) { UI.Theme.toggle(); el.innerHTML = icon(UI.Theme.get() === "dark" ? "sun" : "moon", 20); },
    lock: function () { GDB.lock(false); showLock(); },
    sync: function (el) {
      busy(el, null, function () { return GDB.sync().then(function () { refresh(); UI.toast("Données à jour.", "success"); }); });
    },
    // Appel, SMS, WhatsApp, e-mail : seuls ces liens sont ouverts
    ext: function (el) {
      var url = el.getAttribute("data-url") || "";
      if (!/^(https:\/\/wa\.me\/\d|tel:\+?\d|sms:\+?\d|mailto:[^\s]+@)/.test(url)) { UI.toast("Numéro ou adresse non renseigné.", "info"); return; }
      UI.openExternal(url, { title: el.getAttribute("data-title") || "Ouvrir", display: el.getAttribute("data-display") || undefined });
    },
    print: function () {
      // Dans une fenêtre d'aperçu intégrée, le navigateur refuse l'impression : on le dit au lieu de rester muet
      if (UI.framed && UI.framed()) return UI.toast("L'impression n'est pas possible dans cet aperçu. Utilisez « Exporter », ou ouvrez le site dans votre navigateur.", "info");
      GDB.log("impression", { objet: document.title.split(" — ")[0] }); global.print();
    },
    logout: function () {
      UI.confirm({ title: "Quitter l'application ?", body: "<p>Vous devrez vous reconnecter pour revenir.</p>", okLabel: "Se déconnecter" }).then(function (ok) {
        if (!ok) return;
        GDB.logout().then(function () { root.innerHTML = ""; renderLogin(); }, function () { root.innerHTML = ""; renderLogin(); });
      });
    },
    "reset-demo": function () {
      UI.confirm({ title: "Réinitialiser la démonstration ?", body: "<p>Toutes les saisies faites dans ce navigateur seront remplacées par le portefeuille d'exemple.</p>", okLabel: "Réinitialiser", danger: true }).then(function (ok) {
        if (!ok) return;
        GDB.resetDemo().then(function () { UI.toast("Démonstration réinitialisée.", "success"); if (!GDB.me) { root.innerHTML = ""; renderLogin(); } else { root.innerHTML = ""; render(); } });
      });
    }
  };
  document.addEventListener("click", function (e) {
    var eye = e.target.closest("[data-eye]");
    if (eye) { var inp = eye.parentNode.querySelector("input"); inp.type = inp.type === "password" ? "text" : "password"; eye.setAttribute("aria-label", inp.type === "password" ? "Afficher le mot de passe" : "Masquer le mot de passe"); return; }
    var a = e.target.closest("[data-act]");
    if (a && !a.disabled) {
      var name = a.getAttribute("data-act"), fn = (current && current.actions && current.actions[name]) || actions[name];
      if (fn) { e.preventDefault(); fn(a, e); return; }
    }
    var row = e.target.closest("[data-go]");
    if (row && !e.target.closest("a,button,input,select,label")) go(row.getAttribute("data-go"));
  });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Enter" || e.key === " ") {
      var r = e.target.closest && e.target.closest("tr[data-go]"); if (r && e.target === r) { e.preventDefault(); go(r.getAttribute("data-go")); }
      // lignes cliquables : même geste au clavier qu'à la souris
      var a = e.target.matches && e.target.matches("tr[data-act][tabindex]") ? e.target : null; if (a) { e.preventDefault(); a.click(); }
    }
    if (e.key === "/" && GDB.me && !GDB.locked && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && !document.querySelector(".modal-backdrop")) {
      var q = document.getElementById("g-q"); if (q) { e.preventDefault(); actions["search-open"](); }
    }
  });

  /* --------------------------------------------------------------- Connexion */
  function loginAside() {
    var feats = [["alarm", "Chaque échéance suivie, aucune relance oubliée"], ["whatsapp", "Relances WhatsApp, appel et SMS en un geste"], ["cash", "Encaissements du jour, reçus et attestations"], ["shieldCheck", "Accès par rôle, verrouillage et journal d'activité"]];
    return '<aside class="g-login-aside"><img class="g-login-photo" src="assets/photos/hero-route.webp" alt="" width="1600" height="1067" decoding="async" /><img src="assets/logo-white.png" alt="Amas Assurances" width="1214" height="476" />' +
      '<div class="g-login-copy"><div><h1>L\'assurance auto, <em>bien suivie</em>.</h1><p>Espace de gestion Amas Assurances : clients, contrats, échéances, relances et encaissements réunis dans une seule application.</p></div>' +
      '<div class="g-login-feats">' + feats.map(function (f) { return '<div class="g-login-feat"><span class="i">' + icon(f[0], 19) + "</span>" + f[1] + "</div>"; }).join("") + "</div></div></aside>";
  }
  function renderLogin(message) {
    current = null; clearLock();
    document.title = "Connexion — Amas Assurances";
    var demo = GDB.caps().demo;
    root.innerHTML = '<div class="g-login">' + loginAside() + '<main class="g-login-main"><div class="g-login-card">' +
      '<div class="g-mlogo">' + UI.logo("index.html") + "</div>" +
      '<div id="g-login-step"></div>' +
      (demo ? '<div class="g-demo"><div class="g-over">Mode démonstration</div><p class="g-small g-soft" style="margin-bottom:10px">Données fictives gardées dans ce navigateur. Entrez d\'un geste :</p>' +
        '<div class="row"><button type="button" class="btn btn-soft btn-sm" data-demo="admin">' + icon("briefcase", 17) + 'Entrer comme gérant</button><button type="button" class="btn btn-ghost btn-sm" data-demo="agent">' + icon("user", 17) + "Entrer comme agent</button></div></div>" : "") +
      '<div class="g-login-links"><a href="app.html#login">' + icon("user", 17) + 'Espace client</a><a href="verify.html">' + icon("qr", 17) + 'Vérifier une attestation</a><a href="index.html">' + icon("home", 17) + "Accueil Amas Assurances</a></div>" +
      "</div></main></div>";
    var step = document.getElementById("g-login-step"), kind = GDB.noticeKind === "ok" ? "ok" : "warn";
    GDB.noticeKind = "";
    function formStep() {
      step.innerHTML = "<h2>Espace de gestion</h2><p class=\"sub\">Réservé à l'équipe Amas Assurances. Vous êtes client&nbsp;? <a href=\"app.html#login\">Ouvrir l'espace client</a></p>" +
        (message ? alertBox(kind, esc(message)) + '<div style="height:14px"></div>' : "") +
        '<form class="g-stack" novalidate>' + field({ name: "email", label: "Adresse e-mail", type: "email", auto: "username", ph: "prenom@amas-assurances.com", mode: "email" }) +
        passField("password", "Mot de passe") + '<div class="g-forgot"><button type="button" class="g-link-btn" data-forgot>Mot de passe oublié ?</button></div>' + formError() +
        '<button type="submit" class="btn btn-primary btn-block btn-lg">' + icon("lock", 19) + "Se connecter</button></form>" +
        '<div class="g-secure">' + icon("shieldCheck", 16) + "<span>Connexion protégée : blocage après 5 essais, verrouillage automatique en cas d'inactivité.</span></div>";
      var form = step.querySelector("form");
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var d = readForm(form);
        busy(form.querySelector("button[type=submit]"), form, function () { return GDB.login(d.email, d.password).then(after); });
      });
      form.querySelector("[data-forgot]").addEventListener("click", function () { forgotStep(readForm(form).email); });
    }
    // Mot de passe oublié : un lien est envoyé par e-mail (jamais de mot de passe en clair)
    function forgotStep(prefill) {
      step.innerHTML = "<h2>Mot de passe oublié</h2><p class=\"sub\">Saisissez l'adresse e-mail de votre compte : vous recevrez un lien pour choisir un nouveau mot de passe.</p>" +
        '<form class="g-stack" novalidate>' + field({ name: "email", label: "Adresse e-mail", type: "email", auto: "username", ph: "prenom@amas-assurances.com", mode: "email", value: prefill || "" }) + formError() +
        '<button type="submit" class="btn btn-primary btn-block btn-lg">' + icon("send", 19) + 'Recevoir le lien</button><button type="button" class="btn btn-ghost btn-block" data-back>Retour à la connexion</button></form>';
      var form = step.querySelector("form"), input = form.querySelector("input");
      form.querySelector("[data-back]").addEventListener("click", function () { message = ""; formStep(); });
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var email = String(readForm(form).email || "").trim();
        busy(form.querySelector("button[type=submit]"), form, function () { return GDB.requestPasswordReset(email).then(function (r) { if (r) sentStep(email, r); }); });
      });
      if (input) input.focus();
    }
    function sentStep(email, r) {
      step.innerHTML = '<span class="g-sent">' + icon("mail", 26) + "</span><h2>" + (r.demo ? "Mode démonstration" : "Consultez votre boîte de réception") + "</h2>" +
        (r.demo ? '<p class="sub">Ici, aucun e-mail n\'est envoyé. Sur le site en ligne, vous recevez un lien par e-mail pour choisir un nouveau mot de passe.</p>'
          : '<p class="sub">Si un compte de l\'équipe correspond à <b>' + esc(email) + "</b>, un e-mail contenant un lien vient de lui être envoyé. Le lien est valable une heure et ne sert qu'une fois.</p>" +
            '<p class="g-small g-soft">Rien reçu après quelques minutes ? Regardez dans les courriers indésirables, ou demandez à votre gérant de vérifier l\'adresse de votre compte.</p>') +
        '<button type="button" class="btn btn-primary btn-block btn-lg" data-back style="margin-top:20px">Retour à la connexion</button>';
      step.querySelector("[data-back]").addEventListener("click", function () { message = ""; formStep(); });
    }
    function codeStep() {
      step.innerHTML = "<h2>Code de sécurité</h2><p class=\"sub\">Saisissez le code à 6 chiffres affiché par votre application d'authentification.</p>" +
        '<form class="g-stack" novalidate><div class="g-field" data-f="code"><label for="g-code">Code à usage unique</label><input class="input g-code" id="g-code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••" /><span class="err" role="alert"></span></div>' +
        formError() + '<button type="submit" class="btn btn-primary btn-block btn-lg">Valider</button><button type="button" class="btn btn-ghost btn-block" data-back>Retour</button></form>';
      var form = step.querySelector("form");
      form.querySelector("#g-code").focus();
      form.querySelector("[data-back]").addEventListener("click", formStep);
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        busy(form.querySelector("button[type=submit]"), form, function () {
          return GDB.verify2fa(readForm(form).code).then(after, function (e) {
            // La connexion est à reprendre (session refermée) : retour au mot de passe, avec l'explication
            if (e && e.user && e.field === "session") { message = e.message; formStep(); return; }
            throw e;
          });
        });
      });
    }
    function after(r) {
      if (!r) return;
      if (r.pending2fa) return codeStep();
      root.innerHTML = "";
      if (GDB.me && GDB.me.mustChange) global.location.hash = "#compte";
      render();
      UI.toast("Bonjour " + (GDB.me.name || "").split(" ")[0] + ".", "success");
    }
    Array.prototype.forEach.call(root.querySelectorAll("[data-demo]"), function (b) {
      b.addEventListener("click", function () {
        var who = b.getAttribute("data-demo") === "admin" ? ["admin@amas-assurances.com", "admin"] : ["agent@amas-assurances.com", "agent"];
        busy(b, step, function () { return GDB.login(who[0], who[1]).then(after); });
      });
    });
    formStep();
  }

  /* ----------------------------------- Nouveau mot de passe (lien reçu par e-mail) */
  function renderRecovery() {
    current = null; clearLock();
    document.title = "Nouveau mot de passe — Amas Assurances";
    root.innerHTML = '<div class="g-login">' + loginAside() + '<main class="g-login-main"><div class="g-login-card">' +
      '<div class="g-mlogo">' + UI.logo("index.html") + '</div><div id="g-login-step"></div></div></main></div>';
    var step = document.getElementById("g-login-step"), rec = GDB.recovery || {};
    function leave() { root.innerHTML = ""; renderLogin(takeNotice()); }
    // Lien devenu inutilisable en cours de route : retour à la connexion, avec l'explication
    function gone(e) {
      if (!e || !e.user || e.field !== "session") return false;
      GDB.notice = e.message;
      GDB.recoveryCancel().then(leave, leave);
      return true;
    }
    function cancelBtn(form) {
      form.querySelector("[data-cancel]").addEventListener("click", function (e) { busy(e.currentTarget, form, function () { return GDB.recoveryCancel().then(leave, leave); }); });
    }
    function codeStep(note) {
      step.innerHTML = "<h2>Code de sécurité</h2><p class=\"sub\">Ce compte est protégé : saisissez le code à 6 chiffres de votre application d'authentification avant de choisir un nouveau mot de passe.</p>" +
        (note ? alertBox("warn", esc(note)) + '<div style="height:14px"></div>' : "") +
        '<form class="g-stack" novalidate><div class="g-field" data-f="code"><label for="g-code">Code à usage unique</label><input class="input g-code" id="g-code" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="••••••" /><span class="err" role="alert"></span></div>' +
        formError() + '<button type="submit" class="btn btn-primary btn-block btn-lg">Valider</button><button type="button" class="btn btn-ghost btn-block" data-cancel>Annuler</button></form>';
      var form = step.querySelector("form");
      form.querySelector("#g-code").focus();
      cancelBtn(form);
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        busy(form.querySelector("button[type=submit]"), form, function () {
          return GDB.recoveryVerify(readForm(form).code).then(function () { passStep(); }, function (err) { if (!gone(err)) throw err; });
        });
      });
    }
    function passStep() {
      step.innerHTML = "<h2>Nouveau mot de passe</h2><p class=\"sub\">" + (rec.email ? "Compte <b>" + esc(rec.email) + "</b>. " : "") + "Choisissez un mot de passe que vous n'utilisez nulle part ailleurs.</p>" +
        '<form class="g-stack" novalidate>' + passField("password", "Nouveau mot de passe", "new-password") + passField("again", "Confirmez le mot de passe", "new-password") +
        '<p class="g-small g-soft">Au moins 10 caractères, avec des lettres et des chiffres.</p>' + formError() +
        '<button type="submit" class="btn btn-primary btn-block btn-lg">' + icon("lock", 19) + 'Enregistrer le mot de passe</button><button type="button" class="btn btn-ghost btn-block" data-cancel>Annuler</button></form>';
      var form = step.querySelector("form");
      form.querySelector("input").focus();
      cancelBtn(form);
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var d = readForm(form);
        busy(form.querySelector("button[type=submit]"), form, function () {
          return GDB.recoveryFinish(d.password, d.again).then(leave, function (err) {
            if (gone(err)) return;
            if (err && err.user && err.field === "code") return codeStep(err.message);
            throw err;
          });
        });
      });
    }
    if (rec.needsCode) codeStep(); else passStep();
  }

  /* ------------------------------------------------------------ Verrouillage */
  function clearLock() { var l = document.getElementById("g-lock"); if (l) l.remove(); var a = document.getElementById("g-app"); if (a) a.removeAttribute("inert"); }
  function showLock() {
    if (document.getElementById("g-lock") || !GDB.me) return;
    Array.prototype.forEach.call(document.querySelectorAll(".modal-backdrop"), function (m) { m.style.visibility = "hidden"; });
    var app = document.getElementById("g-app"); if (app) app.setAttribute("inert", "");
    var el = document.createElement("div");
    el.id = "g-lock"; el.className = "g-lock"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Application verrouillée");
    el.innerHTML = '<img class="g-lock-photo" src="assets/photos/hero-berline.webp" alt="" width="1600" height="1000" decoding="async" /><form class="g-lock-card" novalidate>' + avatar(GDB.me.name, "lg round") + "<h2>" + esc(GDB.me.name) + "</h2><p>Application verrouillée. Saisissez votre mot de passe pour reprendre.</p>" +
      '<div class="g-pass"><input class="input" name="password" type="password" autocomplete="current-password" placeholder="Mot de passe" aria-label="Mot de passe" /><button type="button" data-eye aria-label="Afficher le mot de passe">' + icon("eye", 19) + "</button></div>" +
      '<div class="err" role="alert"></div><button type="submit" class="btn btn-white btn-block">' + icon("unlock", 19) + 'Déverrouiller</button><button type="button" class="g-link-btn" data-out>Se déconnecter</button></form>';
    document.body.appendChild(el);
    var form = el.querySelector("form"), input = form.querySelector("input"), err = form.querySelector(".err");
    setTimeout(function () { input.focus(); }, 50);
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var btn = form.querySelector("button[type=submit]");
      btn.disabled = true; err.textContent = "";
      GDB.unlock(input.value).then(function () {
        clearLock();
        Array.prototype.forEach.call(document.querySelectorAll(".modal-backdrop"), function (m) { m.style.visibility = ""; });
        refresh();
      }, function (x) { btn.disabled = false; input.value = ""; input.focus(); err.textContent = x && x.user ? x.message : "Déverrouillage impossible."; });
    });
    el.querySelector("[data-out]").addEventListener("click", function () {
      Array.prototype.forEach.call(document.querySelectorAll(".modal-backdrop"), function (m) { m.remove(); });
      GDB.logout().then(function () { root.innerHTML = ""; renderLogin(); }, function () { root.innerHTML = ""; renderLogin(); });
    });
  }
  /* ------------------------------------------- Données relues en arrière-plan
     En production, d'autres postes (et les clients, depuis leur espace) modifient les
     données. L'application les relit seule, et ne réaffiche l'écran que si cela ne gêne
     personne : aucune fenêtre ouverte, aucun champ en cours de saisie. */
  var stale = false, syncing = false;
  function takeNotice() { var n = GDB.notice || ""; GDB.notice = ""; return n; }
  function closeModals() { Array.prototype.forEach.call(document.querySelectorAll(".modal-backdrop"), function (m) { m.remove(); }); }
  function editing() {
    if (document.querySelector(".modal-backdrop") || document.getElementById("g-lock")) return true;
    var a = document.activeElement;
    if (a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable)) return true;
    var host = document.getElementById("g-view");
    if (!host) return false;
    // Formulaire commencé (les champs de recherche et de filtre se réaffichent sans rien perdre)
    return Array.prototype.some.call(host.querySelectorAll("form input, form textarea, form select, .g-field input, .g-field textarea, .g-field select"), function (el) {
      if (el.type === "search" || el.type === "hidden" || el.disabled) return false;
      if (el.type === "checkbox" || el.type === "radio") return el.checked !== el.defaultChecked;
      if (el.type === "file") return !!(el.files && el.files.length);
      if (el.tagName === "SELECT") {
        var def = 0;
        for (var i = 0; i < el.options.length; i++) if (el.options[i].defaultSelected) { def = i; break; }
        return el.selectedIndex !== def;
      }
      return el.value !== el.defaultValue;
    });
  }
  function backgroundSync(maxAge) {
    if (syncing || !GDB.me || GDB.locked || document.visibilityState !== "visible" || !GDB.syncDue(maxAge)) return;
    if (document.querySelector(".modal-backdrop")) return;
    syncing = true;
    var end = function () { syncing = false; };
    GDB.sync().then(end, end);
  }
  function watchIdle() {
    var last = 0;
    ["pointerdown", "keydown", "scroll", "touchstart"].forEach(function (ev) {
      global.addEventListener(ev, function () { var n = Date.now(); if (n - last > 2000) { last = n; GDB.touch(); } }, { passive: true, capture: true });
    });
    timers.push(setInterval(function () {
      if (!GDB.me) return;
      if (GDB.sessionLeftMs() <= 0) {
        closeModals();
        return GDB.logout().then(function () { root.innerHTML = ""; renderLogin("Votre session a expiré après 12 heures. Reconnectez-vous."); });
      }
      if (!GDB.locked && GDB.idleMs() > GDB.lockMs()) { GDB.lock(true); showLock(); }
      if (stale && !GDB.locked && !editing()) refresh();
      backgroundSync();
    }, 5000));
    // Retour sur l'onglet : on relit si le dernier relevé date de plus de 30 secondes
    document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible") backgroundSync(30000); });
  }

  /* ---------------------------------------------------------------- Démarrage */
  /* ---- Listes : tableau tant qu'il tient dans sa carte, fiches sinon ----
     La largeur nécessaire dépend du contenu du moment (noms, montants, boutons) : on la mesure, on ne la suppose pas.
     Sur téléphone la feuille de style suffit ; ici on ne règle que les écrans plus larges (classe « is-stacked »). */
  var FIT_MARGIN = 56, fitWatch = null;   // aisance laissée aux colonnes de texte avant de passer en fiches
  function fitTables() {
    var phone = !!(global.matchMedia && global.matchMedia("(max-width: 760px)").matches);
    var list = document.querySelectorAll(".g-table-wrap > table.is-cards");
    for (var i = 0; i < list.length; i++) {
      var t = list[i], wrap = t.parentNode, avail = wrap.clientWidth, stack = false;
      if (!phone && avail) {
        // Mesure sur une copie invisible : la liste affichée ne bouge pas (ni saut de page, ni à-coup)
        var probe = t.cloneNode(true);
        probe.classList.remove("is-stacked");
        probe.setAttribute("aria-hidden", "true");
        probe.style.cssText = "position:absolute;left:0;top:0;visibility:hidden;pointer-events:none;width:min-content";
        wrap.appendChild(probe);
        stack = probe.offsetWidth + FIT_MARGIN > avail;
        wrap.removeChild(probe);
      }
      if (stack !== t.classList.contains("is-stacked")) t.classList.toggle("is-stacked", stack);
    }
    if (fitWatch) fitWatch.takeRecords();   // nos propres copies ne relancent pas la mesure
  }
  function watchTables() {
    if (!global.MutationObserver) return;
    var queued = false;
    function later() { if (queued) return; queued = true; global.requestAnimationFrame(function () { queued = false; fitTables(); }); }
    // Après chaque affichage (écran, recherche, onglet) : avant que le navigateur ne peigne, donc sans à-coup
    fitWatch = new MutationObserver(fitTables);
    fitWatch.observe(document.body, { childList: true, subtree: true });
    global.addEventListener("resize", later);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitTables, function () {});
  }

  function start() {
    root = document.getElementById("root");
    UI.Theme.init();
    watchTables();
    root.innerHTML = '<div class="g-boot"><div><span class="spinner" style="font-size:1.6rem"></span><p style="margin-top:12px">Ouverture de l\'application…</p></div></div>';
    GDB.init().then(function () {
      GDB.on(function (why) {
        if (!GDB.me) { closeModals(); root.innerHTML = ""; return GDB.recovery ? renderRecovery() : renderLogin(takeNotice()); }
        // Relevé d'arrière-plan : les compteurs suivent tout de suite, l'écran dès qu'il est libre
        if (why === "sync" && editing()) { stale = true; return updateBadges(); }
        refresh();
      });
      // navId distingue une vraie navigation d'un simple réaffichage (utile aux assistants)
      global.addEventListener("hashchange", function () {
        // Lien reçu par e-mail ouvert dans l'onglet déjà affiché : la page est relue pour que la session du lien soit prise en compte
        if (GDB.mode === "sb" && /^#(access_token|error|error_code|error_description)=/.test(global.location.hash)) return global.location.reload();
        G.navId++; if (GDB.me) render();
      });
      watchIdle();
      root.innerHTML = "";
      render();
    }, function (e) {
      if (global.console) global.console.error(e);
      // Jamais de données d'exemple quand le serveur ne répond pas : on l'annonce, c'est tout
      var msg = e && e.user ? String(e.message) : "", net = !msg || /^Connexion au serveur impossible/.test(msg);
      root.innerHTML = '<div class="g-boot"><div class="g-boot-card">' + UI.logo("index.html") + '<span class="g-boot-ic">' + icon("warning", 26) + '</span>' +
        '<h2>' + (net ? "Connexion au serveur impossible" : "Espace de gestion indisponible") + '</h2><p>' + esc(net ? "Vérifiez votre accès à Internet, puis réessayez." : msg) +
        '</p><button type="button" class="btn btn-primary" id="g-retry">' + icon("refresh", 17) + ' Réessayer</button></div></div>';
      document.getElementById("g-retry").addEventListener("click", function () { global.location.reload(); });
    });
  }

  global.G = {
    views: views, actions: actions, start: start, go: go, href: href, refresh: refresh, render: render, can: can,
    route: function () { return route; },
    esc: esc, icon: icon, avatar: avatar, money: money, num: num, plate: plate, duePill: duePill, dueClass: dueClass, statePill: statePill,
    contractPill: contractPill, vehIcon: vehIcon, vehSpec: vehSpec, empty: empty, alert: alertBox, dl: dl, head: head, tone: tone,
    field: field, passField: passField, readForm: readForm, clearErrors: clearErrors, showError: showError, formError: formError, busy: busy,
    showLock: showLock, formModal: formModal, exportCsv: exportCsv, savePdf: savePdf, pill: pill, kpi: kpi, navId: 0
  };
})(window);
