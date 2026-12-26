/* ==========================================================================
   Amas Assurances — Gestion : échéances et relances
   Les contrats qui arrivent à échéance ou viennent d'expirer, la fiche de
   relance (WhatsApp, appel, SMS, e-mail), le suivi des rappels et les
   contrats non renouvelés.
   ========================================================================== */
(function (global) {
  "use strict";
  var G = global.G, UI = global.UI, CI = global.CI, GDB = global.GDB, GSel = global.GSel, GConf = global.GConf;
  var esc = G.esc, icon = G.icon;
  var TABS = [["afaire", "À relancer"], ["retard", "Expirés"], ["jour", "Aujourd'hui"], ["semaine", "7 jours"], ["mois", "30 jours"], ["perdus", "Non renouvelés"]];
  var CH_ICON = { whatsapp: "whatsapp", appel: "phone", sms: "sms", email: "mail", agence: "building" };
  var view = { q: "", g: "" };

  function rowsFor(tab, me) {
    if (tab === "perdus") return GSel.renewals(me, { from: -90, to: 30, lost: true });
    var all = GSel.renewals(me, { from: -90, to: 30 });
    if (tab === "afaire") return all.filter(function (r) { return GSel.relanceDue(r); }).sort(function (a, b) { return Math.abs(a.days) - Math.abs(b.days) || a.days - b.days; });
    if (tab === "retard") return all.filter(function (r) { return r.days < 0; }).sort(function (a, b) { return b.days - a.days; });
    if (tab === "jour") return all.filter(function (r) { return r.days === 0; });
    if (tab === "semaine") return all.filter(function (r) { return r.days >= 1 && r.days <= 7; });
    return all.filter(function (r) { return r.days >= 8 && r.days <= 30; });
  }
  function lastText(r) {
    if (r.followUp) {
      var d = CI.daysLeft(r.followUp.followUpAt);
      return '<span class="g-pill ' + (d <= 0 ? "is-today" : "is-month") + ' plain">' + icon("clock", 13) + "Rappel " + (d === 0 ? "aujourd'hui" : d < 0 ? "en retard" : "le " + esc(CI.fdateShort(r.followUp.followUpAt))) + "</span>";
    }
    if (!r.last) return '<span class="g-small muted">Jamais relancé</span>';
    var out = r.last.outcome && GConf.OUTCOMES[r.last.outcome];
    return '<span class="g-small g-last">' + icon(CH_ICON[r.last.channel] || "send", 14) + "<span>" + esc(CI.fdateShort(r.last.createdAt)) + (out ? " · " + esc(out.label) : "") + (r.count > 1 ? ' <span class="muted">(' + r.count + ")</span>" : "") + "</span></span>";
  }
  function rowHtml(r, tab) {
    var c = r.client, v = r.vehicle, lost = tab === "perdus";
    var act = lost ? '<button type="button" class="btn btn-ghost btn-sm" data-act="unlost" data-id="' + esc(r.contract.id) + '">Remettre en suivi</button>'
      : (c.noReminder ? '<span class="g-pill plain">' + icon("ban", 13) + "Ne pas relancer</span>" : '<button type="button" class="btn ' + (GSel.relanceDue(r) ? "btn-primary" : "btn-soft") + ' btn-sm" data-act="relance" data-id="' + esc(r.contract.id) + '">' + icon("send", 15) + "Relancer</button>") +
        (G.can("sale") ? '<a class="btn btn-ghost btn-sm" href="' + G.href("vente", [], { c: c.id, v: v.id }) + '" title="Renouveler le contrat" aria-label="Renouveler le contrat">' + icon("refresh", 15) + '<span class="g-acts-l">Renouveler</span></a>' : "");
    return '<tr><td class="c-main"><a class="g-who" href="' + G.href("clients", [c.id]) + '">' + G.avatar(c.name) + '<div class="t"><span class="n">' + esc(c.name) + '</span><span class="d">' + esc(CI.phone.format(c.phone)) + (c.commune ? " · " + esc(c.commune) : "") + "</span></div></a></td>" +
      '<td class="c-main"><div class="g-who">' + G.vehThumb(v, "s") + '<div class="t"><span class="n" style="font-weight:600">' + esc(GSel.vehicleLabel(v)) + '</span><span class="d">' + esc(v.plate || "Sans immatriculation") + "</span></div></div></td>" +
      '<td data-l="Échéance" class="c-due"><span class="g-num g-small g-nowrap">' + esc(CI.fdate(r.contract.endDate)) + "</span> " + G.duePill(r.days, lost) + "</td>" +
      '<td data-l="Renouvellement" class="g-right">' + G.money(r.price) + '<div class="g-tiny muted">' + r.months + " mois</div></td>" +
      '<td class="c-wide" data-l="' + (lost ? "Motif" : "Suivi") + '">' + (lost ? '<span class="g-small">' + esc((r.contract.lost && r.contract.lost.reason) || "") + "</span>" : lastText(r)) + "</td>" +
      '<td class="c-end c-wide"><div class="g-acts">' + act + "</div></td></tr>";
  }
  function emptyFor(tab) {
    if (tab === "afaire") return G.empty("checkCircle", "Aucune relance à faire", "Tous les clients concernés ont été contactés. Les prochains apparaîtront ici au fil des échéances.");
    if (tab === "perdus") return G.empty("checkCircle", "Aucun contrat non renouvelé", "Les contrats que vous marquez comme perdus sont rangés ici.");
    if (tab === "retard") return G.empty("checkCircle", "Aucun contrat expiré", "Aucun contrat n'a expiré sans renouvellement depuis 90 jours.");
    return G.empty("calendar", "Aucune échéance sur cette période", "");
  }
  function render(host, args, query) {
    var me = GDB.me, admin = me.role === "admin", rc = GSel.renewalCounts(me);
    var tab = TABS.some(function (t) { return t[0] === (query && query.t); }) ? query.t : "afaire";
    var counts = { afaire: rc.due, retard: rc.late, jour: rc.today, semaine: rc.week, mois: rc.month, perdus: rc.lost };
    var all = rowsFor(tab, me), shown = [], amount = 0;
    GSel.renewals(me, { from: -90, to: 30 }).forEach(function (r) { amount += r.price; });
    // Rappels programmés qui ne figurent pas déjà dans la liste (devis, promesses hors échéance)
    var inRows = {}; rowsFor("afaire", me).forEach(function (r) { inRows[r.client.id] = 1; });
    var todo = tab === "afaire" ? GSel.todo(me).filter(function (i) { return !inRows[i.clientId]; }) : [];
    host.innerHTML = G.head({ photo: "moto-route", pos: "50% 62%", title: "Échéances et relances",
        sub: "<b>" + rc.due + "</b> relance" + (rc.due > 1 ? "s" : "") + " à faire · <b>" + rc.late + "</b> contrat" + (rc.late > 1 ? "s expirés" : " expiré") + " · <b>" + esc(CI.num(amount)) + "</b> FCFA de primes à renouveler",
        actions: G.can("export") ? '<button type="button" class="btn btn-ghost" data-act="export">' + icon("download", 18) + "Exporter la liste</button>" : "" }) +
      '<div class="g-tabs" role="tablist" aria-label="Période">' + TABS.map(function (t) {
        return '<a class="g-tab' + (t[0] === tab ? " is-active" : "") + '" role="tab" aria-selected="' + (t[0] === tab) + '" href="' + G.href("echeances", [], { t: t[0] }) + '">' + esc(t[1]) + '<span class="n">' + counts[t[0]] + "</span></a>";
      }).join("") + "</div>" +
      (todo.length ? '<div class="g-card" style="margin-bottom:14px"><div class="g-card-h"><h3>Rappels programmés</h3><span class="g-small g-soft">' + todo.length + '</span></div><div class="g-card-b flush"><div class="g-list">' + todo.map(function (i) {
        var c = GSel.client(i.clientId), late = CI.daysLeft(i.followUpAt) < 0;
        return '<div class="g-row"><a class="g-who" style="flex:1" href="' + G.href("clients", [c.id]) + '">' + G.avatar(c.name) + '<span class="t"><span class="n">' + esc(c.name) + '</span><span class="d">' + esc(GConf.KINDS[i.kind] || "Note") + (i.note ? " · " + esc(i.note) : "") + "</span></span></a>" +
          '<span class="g-pill ' + (late ? "is-late" : "is-today") + ' plain">' + icon("clock", 13) + (late ? "Prévu le " + esc(CI.fdateShort(i.followUpAt)) : "Aujourd'hui") + '</span><button type="button" class="btn btn-soft btn-sm" data-act="followup-done" data-id="' + esc(i.id) + '">Fait</button></div>';
      }).join("") + "</div></div></div>" : "") +
      '<div class="g-toolbar"><div class="g-filter">' + icon("search", 18) + '<input type="search" id="rn-q" placeholder="Client, téléphone, immatriculation…" value="' + esc(view.q) + '" aria-label="Filtrer les échéances" autocomplete="off" /></div>' +
      (admin ? G.select("rn-g", [["", "Tous les gestionnaires"]].concat(GSel.team().map(function (u) { return [u.id, u.name]; })), view.g, "Filtrer par gestionnaire") : "") + "</div>" +
      '<div class="g-card"><div class="g-table-wrap"><table class="g-table is-cards"><thead><tr><th>Client</th><th>Véhicule</th><th>Échéance</th><th class="g-right">Renouvellement</th><th>' + (tab === "perdus" ? "Motif" : "Suivi") + '</th><th></th></tr></thead><tbody id="rn-body"></tbody></table></div></div>' +
      '<p class="g-tiny muted" id="rn-count" style="margin-top:10px" aria-live="polite"></p>';
    var body = host.querySelector("#rn-body"), count = host.querySelector("#rn-count");
    function draw() {
      var q = CI.fold(view.q).trim(), qd = q.replace(/\D/g, ""), qp = CI.plateKey(view.q);
      shown = all.filter(function (r) {
        if (view.g && r.client.agentId !== view.g) return false;
        if (!q) return true;
        return CI.fold(r.client.name).indexOf(q) >= 0 || (qd.length >= 3 && String(r.client.phone || "").indexOf(qd) >= 0) || (qp.length >= 3 && CI.plateKey(r.vehicle.plate).indexOf(qp) >= 0);
      });
      body.innerHTML = shown.length ? shown.map(function (r) { return rowHtml(r, tab); }).join("") : '<tr><td colspan="6">' + (all.length ? G.empty("search", "Aucun résultat", "Modifiez la recherche.") : emptyFor(tab)) + "</td></tr>";
      var sum = shown.reduce(function (a, r) { return a + r.price; }, 0);
      count.textContent = shown.length ? G.plural(shown.length, "contrat") + " · " + CI.fcfa(sum) + " de primes à renouveler." : "";
    }
    host.querySelector("#rn-q").addEventListener("input", function (e) { view.q = e.target.value; draw(); });
    var g = host.querySelector("#rn-g"); if (g) g.addEventListener("change", function () { view.g = g.value; draw(); });
    actions["export"] = function (el) {
      G.busy(el, null, function () {
        return G.exportCsv("echeances", ["Client", "Téléphone", "WhatsApp", "Commune", "Véhicule", "Immatriculation", "Contrat", "Échéance", "Jours restants", "Renouvellement (mois)", "Prime de renouvellement", "Relances", "Dernière relance", "Gestionnaire"],
          shown.map(function (r) {
            return [r.client.name, CI.phone.format(r.client.phone), CI.phone.format(r.client.whatsapp || ""), r.client.commune || "", GSel.vehicleLabel(r.vehicle), r.vehicle.plate || "", r.contract.number, CI.fdate(r.contract.endDate), r.days, r.months, r.price,
              r.count, r.last ? CI.fdate(r.last.createdAt) : "", GSel.staffName(r.client.agentId)];
          }), { periode: TABS.filter(function (t) { return t[0] === tab; })[0][1] });
      });
    };
    draw();
  }

  /* ------------------------------------------------------ Fiche de relance */
  function rowOf(contractId) {
    var c = GSel.contract(contractId); if (!c) return null;
    var v = GSel.vehicle(c.vehicleId), cl = GSel.client(c.clientId);
    if (!v || !cl || !GSel.canSeeClient(GDB.me, cl)) return null;
    var q = global.PRICING.quote(v, c.months), rel = GSel.relancesOf(c.id);
    return { contract: c, vehicle: v, client: cl, days: CI.daysLeft(c.endDate), price: q && q.ok ? q.price : c.price, months: c.months, last: rel[0] || null, count: rel.length, followUp: GSel.pendingFollowUp(cl.id) };
  }
  function relanceSheet(contractId) {
    var r = rowOf(contractId);
    if (!r) return UI.toast("Contrat introuvable.", "error");
    if (!G.can("relance")) return UI.toast(GConf.denied("relance"), "error");
    var cl = r.client, v = r.vehicle, s = GSel.settings(), wa = cl.whatsapp || cl.phone, mobile = CI.phone.isMobile(wa);
    var ctx = { client: cl, vehicle: v, contract: r.contract, days: r.days, price: r.price, months: r.months, settings: s, agent: GDB.me };
    var chans = [["whatsapp", "WhatsApp", !!CI.phone.wa(wa)], ["appel", "Appel", !!CI.phone.tel(cl.phone)], ["sms", "SMS", !!CI.phone.sms(cl.phone)]];
    var mailOk = !!(global.GMsg && G.can("emails") && !global.GMsg.block(cl, "rappel_avant"));
    if (mailOk) chans.push(["email", "E-mail", true]);
    var state = { ch: mobile && chans[0][2] ? "whatsapp" : "appel", out: "", msgs: {} };
    var OUT = { whatsapp: ["envoye", "promesse", "rappeler", "refus"], sms: ["envoye", "promesse", "rappeler", "refus"], email: ["envoye", "promesse", "rappeler", "refus"], appel: ["joint", "promesse", "rappeler", "injoignable", "refus"] };
    var FOLLOW = { envoye: 3, joint: 0, injoignable: 1, promesse: 2, rappeler: 1, refus: 0 };
    var last = r.last ? (GConf.CHANNELS[r.last.channel] || "Relance") + " le " + CI.fdate(r.last.createdAt) + (r.last.outcome && GConf.OUTCOMES[r.last.outcome] ? " — " + GConf.OUTCOMES[r.last.outcome].label : "") : "Jamais relancé";
    var body = '<div class="g-sheet-h" style="flex-wrap:wrap">' + G.vehThumb(v, "t") + '<div style="flex:1;min-width:200px"><div class="g-strong">' + esc(cl.name) + '</div><div class="g-small g-soft">' + esc(GSel.vehicleLabel(v)) + (v.plate ? " · " + esc(v.plate) : "") + " · échéance le " + esc(CI.fdate(r.contract.endDate)) + "</div>" +
        '<div class="g-tiny muted" style="margin-top:3px">' + esc(last) + (r.count > 1 ? " · " + r.count + " relances" : "") + '</div></div><div style="text-align:right">' + G.duePill(r.days) + '<div class="g-strong g-num" style="margin-top:5px">' + esc(CI.num(r.price)) + ' FCFA</div><div class="g-tiny muted">' + r.months + " mois</div></div></div>" +
      (cl.noReminder ? G.alert("warn", "<b>Ce client a demandé à ne plus être relancé.</b> Vous pouvez seulement noter un contact qu'il a lui-même engagé.", "ban") : "") +
      '<div><div class="g-label" style="margin-bottom:8px">Moyen de contact</div><div class="g-chan g-chan-' + chans.length + '" role="radiogroup" aria-label="Moyen de contact" style="grid-template-columns:repeat(' + chans.length + ',minmax(0,1fr))">' + chans.map(function (c) {
        return '<button type="button" class="g-opt" role="radio" data-ch="' + c[0] + '"' + (c[2] ? "" : " disabled") + ' style="align-items:center;text-align:center;min-height:58px;justify-content:center">' + icon(CH_ICON[c[0]], 20) + '<span class="a">' + c[1] + "</span></button>";
      }).join("") + '</div><div class="g-field" data-f="channel"><span class="err" role="alert"></span></div></div>' +
      '<div data-zone="msg">' + G.field({ name: "msg", label: "Message", type: "textarea", rows: 6, max: 1200 }) + '<p class="g-tiny muted" style="margin-top:6px" data-len></p></div>' +
      '<div data-zone="call" hidden>' + G.alert("", "À dire au client : son assurance <b>" + esc(r.days < 0 ? "a expiré le " : r.days === 0 ? "expire aujourd'hui, le " : "expire le ") + esc(CI.fdate(r.contract.endDate)) + "</b>. Renouvellement " + r.months + " mois : <b>" + esc(CI.fcfa(r.price)) +
        "</b>. Paiement par Wave, Orange Money, MTN MoMo, Moov Money ou en agence.", "phone") + "</div>" +
      '<div class="g-quick"><button type="button" class="g-qbtn wa" data-open></button><span class="g-small g-soft" data-num style="align-self:center"></span></div>' +
      '<div><div class="g-label" style="margin-bottom:8px">Résultat</div><div class="g-chips" data-outs role="radiogroup" aria-label="Résultat de la relance"></div><div class="g-field" data-f="outcome"><span class="err" role="alert"></span></div></div>' +
      '<div class="g-form">' + G.field({ name: "note", label: "Note", opt: true, max: 300, ph: "Ex. : paiera vendredi par Wave" }) +
        G.field({ name: "followUpAt", label: "Me le rappeler le", type: "date", opt: true, attrs: ' min="' + CI.dayKey(new Date()) + '"' }) + "</div>";
    G.formModal({
      title: "Relancer " + cl.name, wide: true, body: body, ok: "Enregistrer la relance", icon: "check", noFocus: true,
      onMount: function (form, close, bd) {
        var msg = form.elements.msg, openBtn = form.querySelector("[data-open]"), outs = form.querySelector("[data-outs]"), num = form.querySelector("[data-num]"), len = form.querySelector("[data-len]"), follow = form.elements.followUpAt, touched = false;
        var foot = bd.querySelector(".modal-foot");
        if (foot && G.can("sale")) foot.insertAdjacentHTML("afterbegin", '<a class="btn btn-ghost" href="' + G.href("vente", [], { c: cl.id, v: v.id }) + '" data-close style="margin-right:auto">' + icon("refresh", 17) + "Renouveler maintenant</a>");
        function mailDraft() { var k = r.days < 0 ? "rappel_apres" : r.days === 0 ? "rappel_jour" : "rappel_avant"; var m = global.GMsg.fill(k, global.GMsg.ctxFor(cl, r.contract)); m.kind = k; return m; }
        function urlFor(ch) {
          var text = msg.value.trim();
          if (ch === "whatsapp") return CI.phone.wa(wa, text);
          if (ch === "sms") return CI.phone.sms(cl.phone, text);
          if (ch === "appel") return CI.phone.tel(cl.phone);
          return "";
        }
        function paintOuts() {
          outs.innerHTML = OUT[state.ch].map(function (k) { return '<button type="button" class="g-chip' + (state.out === k ? " is-active" : "") + '" role="radio" aria-checked="' + (state.out === k) + '" data-out="' + k + '">' + esc(GConf.OUTCOMES[k].label) + "</button>"; }).join("");
        }
        function setOut(k) {
          state.out = k; paintOuts();
          if (!touched) follow.value = FOLLOW[k] ? CI.dayKey(CI.addDays(new Date(), FOLLOW[k])) : "";
        }
        function setCh(ch) {
          if (msg.value && state.ch) state.msgs[state.ch] = msg.value;
          state.ch = ch;
          Array.prototype.forEach.call(form.querySelectorAll("[data-ch]"), function (b) { var on = b.getAttribute("data-ch") === ch; b.classList.toggle("is-active", on); b.setAttribute("aria-checked", on ? "true" : "false"); });
          var call = ch === "appel";
          form.querySelector('[data-zone="msg"]').hidden = call; form.querySelector('[data-zone="call"]').hidden = !call;
          if (!call) msg.value = state.msgs[ch] != null ? state.msgs[ch] : ch === "email" ? mailDraft().body : GConf.relanceMessage(ctx, ch);
          msg.rows = ch === "email" ? 12 : 6;
          openBtn.className = "g-qbtn " + (ch === "whatsapp" ? "wa" : "call");
          openBtn.innerHTML = icon(CH_ICON[ch], 18) + (ch === "whatsapp" ? "Ouvrir WhatsApp" : ch === "sms" ? "Ouvrir le SMS" : ch === "email" ? "Envoyé à l'enregistrement" : "Appeler");
          openBtn.disabled = ch === "email"; openBtn.hidden = ch === "email";
          num.textContent = ch === "email" ? cl.email : CI.phone.format(ch === "whatsapp" ? wa : cl.phone);
          setOut(call ? "" : "envoye"); count();
        }
        function count() { var n = msg.value.length; len.textContent = state.ch === "sms" ? n + " caractères · " + Math.max(1, Math.ceil(n / 153)) + " SMS" : n + " caractères"; }
        form.addEventListener("click", function (e) {
          var b = e.target.closest("[data-ch]"); if (b && !b.disabled) return setCh(b.getAttribute("data-ch"));
          var o = e.target.closest("[data-out]"); if (o) return setOut(o.getAttribute("data-out"));
          if (e.target.closest("[data-open]")) {
            var url = urlFor(state.ch);
            if (!url) return UI.toast("Numéro ou adresse non renseigné.", "info");
            UI.openExternal(url, { title: (GConf.CHANNELS[state.ch] || "Contact") + " — " + cl.name, display: num.textContent });
          }
        });
        msg.addEventListener("input", count);
        follow.addEventListener("input", function () { touched = true; });
        setCh(state.ch);
      },
      submit: function (d) {
        if (!state.out) throw GDB.fail(state.ch === "appel" ? "Indiquez le résultat de l'appel." : "Indiquez le résultat de la relance.", "outcome");
        var log = function () { return GDB.addInteraction({ clientId: cl.id, contractId: r.contract.id, kind: "relance", channel: state.ch, outcome: state.out, note: d.note, followUpAt: d.followUpAt || null }); };
        if (state.ch !== "email" || state.out !== "envoye") return log();
        // E-mail : le message part par l'application, puis la relance est notée
        var k = r.days < 0 ? "rappel_apres" : r.days === 0 ? "rappel_jour" : "rappel_avant";
        var subject = global.GMsg.fill(k, global.GMsg.ctxFor(cl, r.contract)).subject;
        return GDB.sendEmail({ clientId: cl.id, kind: k, subject: subject, body: d.msg, contractId: r.contract.id }).then(log);
      },
      done: function () {
        UI.toast("Relance enregistrée.", "success"); G.refresh();
        if (state.out === "refus") lostSheet(r.contract.id);
      }
    });
  }
  function lostSheet(contractId) {
    var c = GSel.contract(contractId); if (!c) return;
    var cl = GSel.client(c.clientId);
    G.formModal({
      title: "Contrat non renouvelé", ok: "Classer comme non renouvelé", icon: "check",
      body: '<p class="g-small g-soft">' + esc(cl ? cl.name : "") + " ne renouvelle pas le contrat " + esc(c.number) + ". Il sort des relances et reste dans l'historique.</p>" +
        G.field({ name: "reason", label: "Motif", type: "select", options: GConf.LOST_REASONS.map(function (x) { return [x, x]; }) }) +
        G.field({ name: "more", label: "Précision", opt: true, max: 80, ph: "Ex. : nom du nouvel assureur" }),
      submit: function (d) { return GDB.markLost(c.id, d.reason + (String(d.more || "").trim() ? " : " + String(d.more).trim() : "")); },
      done: function () { UI.toast("Contrat classé non renouvelé.", "success"); G.refresh(); }
    });
  }

  var actions = {
    unlost: function (el) { G.busy(el, null, function () { return GDB.markLost(el.getAttribute("data-id"), null).then(function () { UI.toast("Contrat remis dans les relances.", "success"); G.refresh(); }); }); },
    "followup-done": function (el) { G.busy(el, null, function () { return GDB.doneFollowUp(el.getAttribute("data-id")).then(function () { UI.toast("Rappel classé.", "success"); G.refresh(); }); }); }
  };
  // Disponibles depuis tous les écrans (tableau de bord, fiche client, contrat)
  G.actions.relance = function (el) { relanceSheet(el.getAttribute("data-id")); };
  G.actions.lost = function (el) { lostSheet(el.getAttribute("data-id")); };
  G.relanceSheet = relanceSheet; G.lostSheet = lostSheet;

  G.views.echeances = { title: "Échéances", render: render, actions: actions };
})(window);
