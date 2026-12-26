/* ==========================================================================
   Amas Assurances — Gestion : e-mails aux clients et demandes des clients
   Journal des envois, envois automatiques, modèles, message d'information,
   rédaction d'un e-mail à un client, et traitement des demandes déposées par
   les clients depuis leur espace.
   ========================================================================== */
(function (global) {
  "use strict";
  var G = global.G, UI = global.UI, CI = global.CI, GDB = global.GDB, GSel = global.GSel, GConf = global.GConf, GMsg = global.GMsg;
  var esc = G.esc, icon = G.icon;
  var view = { q: "", kind: "", limit: 60 };
  var STATUS = { "envoyé": ["success", "Envoyé"], "simulé": ["brand", "Simulé"], "échec": ["danger", "Échec"], "en attente": ["warning", "En attente"] };

  function statusPill(e) { var s = STATUS[e.status] || ["", e.status || ""]; return G.pill(s[1], s[0]); }
  function kindPill(e) { var k = GMsg.KINDS[e.kind] || { label: e.kind, tone: "" }; return G.pill(k.label, k.tone); }
  function sender(e) { return e.auto ? "Automatique" : GSel.staffName(e.sentBy); }
  function stepLabel(t) { return t > 0 ? "J-" + t : t === 0 ? "Jour J" : "J+" + (-t); }
  function demoNote() {
    return GDB.mode === "demo" ? G.alert("", "<b>Démonstration :</b> aucun e-mail n'est réellement envoyé. Chaque message est préparé et tracé ici avec l'état « Simulé ». En production, l'envoi est assuré par le serveur.", "info") : "";
  }

  /* ------------------------------------------------------------ Un e-mail */
  function showEmail(id) {
    var e = (GDB.data.emails || []).filter(function (x) { return x.id === id; })[0];
    if (!e) return;
    var c = GSel.client(e.clientId);
    UI.modal({ title: esc(e.subject), wide: true,
      body: '<div class="g-stack">' + G.dl([["Destinataire", (c ? c.name + " — " : "") + e.to], ["Envoyé le", CI.fstamp(e.createdAt)], ["Type", (GMsg.KINDS[e.kind] || {}).label || e.kind], ["Par", sender(e)],
          ["État", (STATUS[e.status] || ["", e.status])[1] + (e.error ? " — " + e.error : "")]]) +
        '<div class="g-mail">' + esc(e.body) + "</div></div>",
      foot: (c ? '<a class="btn btn-ghost" href="' + G.href("clients", [c.id]) + '" data-close>' + icon("user", 17) + "Fiche du client</a>" : "") + '<button type="button" class="btn btn-primary" data-close>Fermer</button>' });
  }

  /* ------------------------------------------------- Écrire à un client */
  function compose(clientId, o) {
    o = o || {};
    var cl = GSel.client(clientId);
    if (!cl || !GSel.canSeeClient(GDB.me, cl)) return UI.toast("Client introuvable.", "error");
    if (!G.can("emails")) return UI.toast(GConf.denied("emails"), "error");
    var why = GMsg.block(cl, o.kind || "libre");
    if (why) return UI.toast(why, "info");
    var ct = o.contractId ? GSel.contract(o.contractId) : null;
    if (!ct) { var st = GSel.clientState(cl.id); ct = st && st.contract ? st.contract : null; }
    var choices = [["libre", "Message libre"]];
    if (ct && !GMsg.block(cl, "rappel_avant")) choices.push(["rappel", "Rappel d'échéance — " + ct.number]);
    if (ct) choices.push(["contrat", "Confirmation du contrat — " + ct.number]);
    function draft(key) {
      if (key === "rappel") { var d = CI.daysLeft(ct.endDate), k = d < 0 ? "rappel_apres" : d === 0 ? "rappel_jour" : "rappel_avant"; return { kind: k, mail: GMsg.fill(k, GMsg.ctxFor(cl, ct)) }; }
      if (key === "contrat") return { kind: "contrat", mail: GMsg.fill("contrat", GMsg.ctxFor(cl, ct)) };
      return { kind: "libre", mail: GMsg.fill("libre", GMsg.ctxFor(cl, null), { subject: o.subject || "", body: o.body || "Bonjour {nom},\n\n" }) };
    }
    var start = o.kind && /^rappel/.test(o.kind) && choices.length > 1 ? "rappel" : "libre", cur = draft(start);
    G.formModal({
      title: "E-mail à " + cl.name, wide: true, ok: "Envoyer l'e-mail", icon: "send",
      body: '<div class="g-sheet-h">' + G.avatar(cl.name) + '<div style="flex:1;min-width:0"><div class="g-strong">' + esc(cl.name) + '</div><div class="g-small g-soft" style="overflow-wrap:anywhere">' + esc(GMsg.emailOf(cl)) + "</div></div></div>" +
        (choices.length > 1 ? G.field({ name: "tpl", label: "Modèle", type: "select", options: choices, value: start }) : "") +
        G.field({ name: "subject", label: "Objet", value: cur.mail.subject, max: 150 }) +
        G.field({ name: "body", label: "Message", type: "textarea", rows: 12, value: cur.mail.body, max: 5000, hint: "La signature et les coordonnées de l'agence figurent en bas du message." }) +
        (GDB.mode === "demo" ? '<p class="g-tiny muted">Démonstration : le message est tracé dans le journal, sans envoi réel.</p>' : ""),
      onMount: function (form) {
        var sel = form.elements.tpl;
        if (sel) sel.addEventListener("change", function () { cur = draft(sel.value); form.elements.subject.value = cur.mail.subject; form.elements.body.value = cur.mail.body; });
      },
      submit: function (d) { return GDB.sendEmail({ clientId: cl.id, kind: cur.kind, subject: d.subject, body: d.body, contractId: cur.kind === "libre" ? null : (ct && ct.id), requestId: o.requestId || null }); },
      done: function (row) {
        // On n'annonce « envoyé » que si le message est réellement parti
        var st = row && row.status;
        if (GDB.mode === "demo") UI.toast("E-mail tracé dans le journal (démonstration).", "success");
        else if (st === "en attente") UI.toast("E-mail enregistré : il partira dans quelques minutes.", "info");
        else if (st === "échec") UI.toast("L'e-mail n'a pas pu partir. Consultez le journal des e-mails.", "error");
        else UI.toast("E-mail envoyé.", "success");
        if (o.done) o.done(row); G.refresh();
      }
    });
  }

  /* ------------------------------------------------------- Écran E-mails */
  var TABS = [["journal", "Journal des envois"], ["auto", "Envois automatiques"], ["modeles", "Modèles"]];
  function journal(me) {
    var all = GMsg.emails(me), q = CI.fold(view.q).trim();
    var list = all.filter(function (e) {
      if (view.kind && (GMsg.KINDS[e.kind] || {}).group !== view.kind) return false;
      if (!q) return true;
      var c = GSel.client(e.clientId);
      return CI.fold(e.subject).indexOf(q) >= 0 || CI.fold(e.to).indexOf(q) >= 0 || (c && CI.fold(c.name).indexOf(q) >= 0);
    });
    var groups = [["", "Tous les types"], ["echeance", "Rappels d'échéance"], ["contrat", "Contrats"], ["sinistre", "Sinistres"], ["demande", "Réponses aux demandes"], ["information", "Informations"], ["libre", "Messages"], ["bienvenue", "Bienvenue"]];
    var rows = list.slice(0, view.limit).map(function (e) {
      var c = GSel.client(e.clientId);
      return '<tr class="is-link" data-act="open" data-id="' + esc(e.id) + '" tabindex="0"><td class="c-main"><div class="g-who">' + G.avatar(c ? c.name : e.to) + '<div class="t"><span class="n">' + esc(c ? c.name : e.to) + '</span><span class="d">' + esc(e.to) + "</span></div></div></td>" +
        '<td class="c-main c-text"><span class="g-strong" style="font-weight:600">' + esc(e.subject) + "</span></td>" +
        '<td data-l="Type">' + kindPill(e) + "</td>" +
        '<td data-l="Envoyé le" class="g-nowrap g-small"><span class="g-num">' + esc(CI.fdateShort(e.createdAt)) + " · " + esc(CI.ftime(e.createdAt)) + "</span></td>" +
        '<td data-l="Par" class="g-small">' + esc(sender(e)) + "</td>" +
        '<td data-l="État" class="c-end">' + statusPill(e) + "</td></tr>";
    }).join("");
    return '<div class="g-toolbar"><div class="g-filter">' + icon("search", 18) + '<input type="search" id="em-q" placeholder="Client, adresse ou objet…" value="' + esc(view.q) + '" aria-label="Filtrer les e-mails" autocomplete="off" /></div>' +
      G.select("em-kind", groups, view.kind, "Filtrer par type") + "</div>" +
      '<div class="g-card"><div class="g-table-wrap"><table class="g-table is-cards"><thead><tr><th>Destinataire</th><th>Objet</th><th>Type</th><th>Envoyé le</th><th>Par</th><th class="g-right">État</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="6">' + (all.length ? G.empty("search", "Aucun e-mail ne correspond", "Modifiez la recherche ou le filtre.") : G.empty("mail", "Aucun e-mail pour l'instant", "Les rappels d'échéance et les messages envoyés aux clients apparaîtront ici.")) + "</td></tr>") +
      "</tbody></table></div>" + (list.length > view.limit ? '<div class="g-more"><button type="button" class="btn btn-ghost btn-sm" data-act="more">Afficher plus (' + (list.length - view.limit) + " restants)</button></div>" : "") + "</div>" +
      '<p class="g-tiny muted" style="margin-top:10px">' + G.plural(list.length, "e-mail") + (list.length !== all.length ? " sur " + all.length : "") + ".</p>";
  }
  function automatic(me) {
    var s = GSel.settings(), em = s.email, admin = G.can("emails.admin"), due = GMsg.due(), up = GMsg.upcoming(new Date(), 14), cov = GMsg.coverage(me);
    var today = CI.dayKey(new Date()), sentToday = (GDB.data.emails || []).filter(function (e) { return e.auto && CI.dayKey(e.createdAt) === today; }).length;
    var html = '<div class="g-grid c2">';
    html += '<div class="g-card"><div class="g-card-h"><h3>Rappels d\'échéance</h3>' + G.pill(em.auto && em.events.echeance ? "Activés" : "Désactivés", em.auto && em.events.echeance ? "success" : "danger") + '</div><div class="g-card-b">' +
      '<p class="g-small g-soft">Chaque client qui a une adresse e-mail est prévenu automatiquement, sans intervention de l\'équipe.</p>' +
      '<div class="g-sched"><div><span class="k">Avant l\'échéance</span><div class="g-chips">' + em.beforeDays.map(function (d) { return '<span class="g-jx">J-' + d + "</span>"; }).join("") + "</div></div>" +
      '<div><span class="k">Le jour même</span><div class="g-chips"><span class="g-jx is-today">Jour J</span></div></div>' +
      '<div><span class="k">Après l\'expiration</span><div class="g-chips">' + (em.afterDays.length ? em.afterDays.map(function (d) { return '<span class="g-jx is-late">J+' + d + "</span>"; }).join("") : '<span class="g-small muted">Aucune relance</span>') + "</div></div></div>" +
      '<p class="g-tiny muted" style="margin-top:12px">Un contrat court n\'est pas relancé dès sa souscription : pour un contrat d\'un mois, les rappels commencent à J-7. Les envois s\'arrêtent dès que le contrat est renouvelé.</p>' +
      (admin ? '<div class="row" style="gap:8px;margin-top:14px;flex-wrap:wrap"><button type="button" class="btn btn-soft btn-sm" data-act="schedule">' + icon("edit", 16) + "Modifier le calendrier</button>" +
        '<button type="button" class="btn btn-ghost btn-sm" data-act="toggle-auto">' + (em.auto ? "Suspendre tous les envois automatiques" : "Réactiver les envois automatiques") + "</button></div>" : "") + "</div></div>";
    html += '<div class="g-card"><div class="g-card-h"><h3>Aujourd\'hui</h3></div><div class="g-card-b">' +
      '<div class="g-kpis" style="grid-template-columns:repeat(2,minmax(0,1fr))">' + G.kpi({ label: "Envoyés", value: String(sentToday), icon: "send", cls: "is-ok", sub: "e-mails automatiques" }) +
        G.kpi({ label: "À envoyer", value: String(due.length), icon: "clock", cls: due.length ? "is-today" : "", sub: due.length ? "rappels en attente" : "rien en attente" }) + "</div>" +
      (due.length ? '<div class="g-list" style="margin-top:12px">' + due.slice(0, 5).map(function (r) {
        return '<div class="g-row" style="padding-left:0;padding-right:0"><span class="t"><span class="n">' + esc(r.client.name) + '</span><span class="d">' + esc(GSel.vehicleLabel(r.vehicle)) + " · " + esc((GMsg.KINDS[r.kind] || {}).label) + "</span></span>" + G.duePill(r.days) + "</div>";
      }).join("") + "</div>" : "") +
      (admin && due.length ? '<button type="button" class="btn btn-primary btn-sm" data-act="run" style="margin-top:14px">' + icon("send", 16) + "Envoyer les " + due.length + " rappels maintenant</button>" : "") +
      '<p class="g-tiny muted" style="margin-top:12px">' + (GDB.mode === "demo" ? "En démonstration, les rappels du jour sont préparés à l'ouverture de l'application." : "Les rappels partent chaque matin, automatiquement.") + "</p></div></div></div>";
    // Autres messages automatiques
    html += '<div class="g-grid c2" style="margin-top:16px"><div class="g-card"><div class="g-card-h"><h3>Messages envoyés tout seuls</h3></div><div class="g-card-b flush"><div class="g-list">' +
      Object.keys(GMsg.GROUPS).map(function (k) {
        var on = em.auto && em.events[k] !== false;
        var note = { echeance: "Selon le calendrier ci-dessus.", contrat: "Dès qu'un contrat est payé, en ligne ou à l'agence, avec le lien de vérification de l'attestation.", sinistre: "À la déclaration, puis à chaque étape du dossier.", bienvenue: "Quand un client crée son espace en ligne." }[k];
        return '<div class="g-row"><span class="t"><span class="n">' + esc(GMsg.GROUPS[k]) + '</span><span class="d" style="white-space:normal">' + esc(note) + "</span></span>" +
          (admin ? '<button type="button" class="g-toggle' + (on ? " is-on" : "") + '" role="switch" aria-checked="' + on + '" aria-label="' + esc(GMsg.GROUPS[k]) + '" data-act="toggle-event" data-id="' + k + '"' + (em.auto ? "" : " disabled") + "><i></i></button>" : G.pill(on ? "Activé" : "Désactivé", on ? "success" : "")) + "</div>";
      }).join("") + "</div></div></div>";
    html += '<div class="g-card"><div class="g-card-h"><h3>Expéditeur et couverture</h3>' + (admin ? '<button type="button" class="g-link-btn g-small" data-act="sender">Modifier</button>' : "") + '</div><div class="g-card-b">' +
      G.dl([["Nom affiché", em.senderName], ["Réponses reçues sur", em.replyTo || s.agency.email], ["Signature", em.signature]]) +
      '<div style="margin-top:16px"><div class="row-between g-small"><span class="g-strong">' + cov.withEmail + " clients sur " + cov.clients + ' ont une adresse e-mail</span><span class="g-soft">' + (cov.clients ? Math.round(cov.withEmail / cov.clients * 100) : 0) + ' %</span></div>' +
      '<div class="g-meter" style="margin-top:6px"><i style="width:' + (cov.clients ? Math.round(cov.withEmail / cov.clients * 100) : 0) + '%"></i></div>' +
      '<p class="g-tiny muted" style="margin-top:8px">' + (cov.without ? G.plural(cov.without, "client") + " sans adresse : ils restent à relancer par WhatsApp, appel ou SMS depuis l'écran Échéances." : "Tous les clients ont une adresse.") +
      (cov.blocked ? " " + G.plural(cov.blocked, "client") + " ne souhaite" + (cov.blocked > 1 ? "nt" : "") + " pas recevoir de rappel." : "") + "</p></div></div></div></div>";
    // Prochains envois
    html += '<div class="g-card" style="margin-top:16px"><div class="g-card-h"><h3>Prochains rappels (14 jours)</h3><span class="g-small g-soft">' + up.length + '</span></div><div class="g-card-b flush">' +
      (up.length ? '<div class="g-list">' + up.slice(0, 12).map(function (u) {
        return '<a class="g-row" href="' + G.href("clients", [u.client.id]) + '"><span class="g-day"><b>' + esc(String(u.at.getDate())) + "</b>" + esc(u.at.toLocaleDateString("fr-FR", { month: "short" }).replace(".", "")) + '</span><span class="t"><span class="n">' + esc(u.client.name) + '</span><span class="d">' + esc(GSel.vehicleLabel(u.vehicle)) + (u.vehicle.plate ? " · " + esc(u.vehicle.plate) : "") + " · échéance le " + esc(CI.fdate(u.contract.endDate)) + "</span></span>" +
          '<span class="g-jx' + (u.step < 0 ? " is-late" : u.step === 0 ? " is-today" : "") + '">' + stepLabel(u.step) + "</span></a>";
      }).join("") + "</div>" + (up.length > 12 ? '<div class="g-more g-tiny muted">et ' + (up.length - 12) + " autres dans les 14 jours</div>" : "") : G.empty("calendar", "Aucun rappel prévu", "Aucune échéance ne franchit un seuil de rappel dans les 14 prochains jours.")) + "</div></div>";
    return html;
  }
  function models() {
    var s = GSel.settings();
    return '<div class="g-card"><div class="g-card-b flush"><div class="g-list">' + Object.keys(GMsg.TEMPLATES).map(function (k) {
      var t = GMsg.template(k, s), custom = !!(s.emailTemplates && s.emailTemplates[k]);
      return '<div class="g-row"><span class="t"><span class="n">' + esc(GMsg.KINDS[k].label) + (custom ? ' <span class="g-pill is-month" style="margin-left:6px">Personnalisé</span>' : "") + '</span><span class="d">' + esc(t.subject) + "</span></span>" +
        '<button type="button" class="btn btn-soft btn-sm" data-act="model" data-id="' + k + '">' + icon("edit", 15) + "Modifier</button></div>";
    }).join("") + "</div></div></div>" +
      '<p class="g-tiny muted" style="margin-top:10px">La signature, les coordonnées de l\'agence et la mention de désinscription sont ajoutées automatiquement en bas de chaque message.</p>';
  }
  function sampleCtx() {
    var r = GSel.renewals(GDB.me, { from: -30, to: 60 })[0];
    if (r) return GMsg.ctxFor(r.client, r.contract, { statut: GConf.CLAIM_STEPS[1], dossier: GConf.CLAIM_TYPES[0], detail: GConf.CLAIM_NOTES[GConf.CLAIM_STEPS[1]] || "", objet: GMsg.REQUEST_TYPES[1] });
    return GMsg.ctxFor({ type: "particulier", civility: "M.", lastName: "Kouassi", firstName: "Yao", name: "KOUASSI Yao" }, null, {});
  }
  function editModel(k) {
    var s = GSel.settings(), t = GMsg.template(k, s), custom = !!(s.emailTemplates && s.emailTemplates[k]);
    G.formModal({
      title: "Modèle : " + GMsg.KINDS[k].label, wide: true, ok: "Enregistrer le modèle",
      body: G.field({ name: "subject", label: "Objet", value: t.subject, max: 150 }) +
        G.field({ name: "body", label: "Message", type: "textarea", rows: 11, value: t.body, max: 4000 }) +
        '<div><div class="g-label" style="margin-bottom:6px">Champs remplis automatiquement (touchez pour insérer)</div><div class="g-vars">' + GMsg.VARIABLES.map(function (v) { return '<button type="button" class="g-var" data-var="' + v + '">' + v + "</button>"; }).join("") + "</div></div>" +
        '<div><div class="g-label" style="margin-bottom:6px">Aperçu avec un vrai dossier</div><div class="g-mail" data-preview></div></div>' +
        (custom ? '<button type="button" class="g-link-btn g-small" data-reset>Rétablir le modèle d\'origine</button>' : ""),
      onMount: function (form) {
        var sub = form.elements.subject, body = form.elements.body, prev = form.querySelector("[data-preview]"), ctx = sampleCtx(), lastField = body;
        function draw() { var m = GMsg.fill(k, ctx, { subject: sub.value, body: body.value }); prev.textContent = "Objet : " + m.subject + "\n\n" + m.body; }
        [sub, body].forEach(function (el) { el.addEventListener("input", draw); el.addEventListener("focus", function () { lastField = el; }); });
        form.addEventListener("click", function (e) {
          var v = e.target.closest("[data-var]");
          if (v) { var el = lastField, a = el.selectionStart == null ? el.value.length : el.selectionStart, b = el.selectionEnd == null ? a : el.selectionEnd, ins = v.getAttribute("data-var"); el.value = el.value.slice(0, a) + ins + el.value.slice(b); el.focus(); try { el.setSelectionRange(a + ins.length, a + ins.length); } catch (x) { /* champ sans sélection */ } draw(); }
          if (e.target.closest("[data-reset]")) { sub.value = GMsg.TEMPLATES[k].subject; body.value = GMsg.TEMPLATES[k].body; draw(); }
        });
        draw();
      },
      submit: function (d) {
        if (String(d.subject).trim().length < 3) throw GDB.fail("Indiquez l'objet du message.", "subject");
        if (String(d.body).trim().length < 20) throw GDB.fail("Le message est trop court.", "body");
        var patch = {}; patch[k] = { subject: d.subject, body: d.body };
        return GDB.saveSettings({ emailTemplates: patch });
      },
      done: function () { UI.toast("Modèle enregistré.", "success"); G.refresh(); }
    });
  }
  function infoSheet() {
    var me = GDB.me, keys = Object.keys(GMsg.SEGMENTS);
    G.formModal({
      title: "Message d'information", wide: true, ok: "Envoyer le message", icon: "send",
      body: '<p class="g-small g-soft">Informez vos clients d\'une nouveauté, d\'un changement d\'horaires ou d\'un rappel utile. Chaque client reçoit le message à son nom.</p>' +
        G.field({ name: "segment", label: "Destinataires", type: "select", options: keys.map(function (k) { return [k, GMsg.SEGMENTS[k] + " (" + GMsg.segment(me, k).length + ")"]; }), value: "assures" }) +
        G.field({ name: "subject", label: "Objet", max: 150, ph: "Ex. : Nos horaires pendant les fêtes" }) +
        G.field({ name: "body", label: "Message", type: "textarea", rows: 8, max: 4000, value: "Bonjour {nom},\n\n", hint: "<code>{nom}</code> est remplacé par le nom de chaque client. La signature et les coordonnées sont ajoutées en bas." }) +
        G.alert("warn", "N'envoyez que des informations utiles au client. Ceux qui ont refusé les messages d'information ne le recevront pas.", "info"),
      submit: function (d, form) {
        var n = GMsg.segment(me, d.segment).length;
        if (String(d.subject).trim().length < 3) throw GDB.fail("Indiquez l'objet du message.", "subject");
        if (String(d.body).trim().length < 20) throw GDB.fail("Écrivez le message (au moins une phrase).", "body");
        return UI.confirm({ title: "Envoyer à " + G.plural(n, "client") + " ?", body: "« " + String(d.subject).trim() + " » sera envoyé à " + G.plural(n, "client") + " (" + GMsg.SEGMENTS[d.segment].toLowerCase() + ").", okLabel: "Envoyer" })
          .then(function (yes) { return yes ? GDB.sendInfo(d) : false; });
      },
      done: function (r) { UI.toast(G.plural(r.sent, "e-mail") + (GDB.mode === "demo" ? " tracés (démonstration)." : " envoyés."), "success"); G.refresh(); }
    });
  }
  function render(host, args, query) {
    var me = GDB.me, admin = G.can("emails.admin"), tab = TABS.some(function (t) { return t[0] === (query && query.t); }) ? query.t : "journal";
    if (tab === "modeles" && !admin) tab = "journal";
    var all = GMsg.emails(me), m = GSel.monthRange(new Date()), month = all.filter(function (e) { var d = new Date(e.createdAt); return d >= m.from && d <= m.to; });
    var auto = month.filter(function (e) { return e.auto; }).length;
    host.innerHTML = G.head({ title: "E-mails aux clients",
        sub: "<b>" + month.length + "</b> envoyé" + (month.length > 1 ? "s" : "") + " ce mois, dont <b>" + auto + "</b> automatique" + (auto > 1 ? "s" : ""),
        actions: admin ? '<button type="button" class="btn btn-primary" data-act="info">' + icon("send", 18) + "Message d'information</button>" : "" }) +
      demoNote() + '<div class="g-tabs" role="tablist" style="margin-top:14px">' + TABS.filter(function (t) { return t[0] !== "modeles" || admin; }).map(function (t) {
        return '<a class="g-tab' + (t[0] === tab ? " is-active" : "") + '" role="tab" aria-selected="' + (t[0] === tab) + '" href="' + G.href("emails", [], { t: t[0] }) + '">' + esc(t[1]) + "</a>";
      }).join("") + "</div>" + '<div id="em-body">' + (tab === "auto" ? automatic(me) : tab === "modeles" ? models() : journal(me)) + "</div>";
    var q = host.querySelector("#em-q"), kind = host.querySelector("#em-kind"), body = host.querySelector("#em-body");
    function redraw() { body.innerHTML = journal(me); bind(); var i = body.querySelector("#em-q"); if (i) { i.focus(); try { i.setSelectionRange(i.value.length, i.value.length); } catch (x) { /* rien */ } } }
    function bind() {
      q = body.querySelector("#em-q"); kind = body.querySelector("#em-kind");
      if (q) q.addEventListener("input", function () { view.q = q.value; view.limit = 60; clearTimeout(bind.t); bind.t = setTimeout(redraw, 220); });
      if (kind) kind.addEventListener("change", function () { view.kind = kind.value; view.limit = 60; redraw(); });
    }
    bind();
  }
  function saveEmail(patch, msg) { return GDB.saveSettings({ email: patch }).then(function () { UI.toast(msg, "success"); G.refresh(); }); }
  var actions = {
    open: function (el) { showEmail(el.getAttribute("data-id")); },
    more: function () { view.limit += 60; G.refresh(); },
    info: function () { infoSheet(); },
    model: function (el) { editModel(el.getAttribute("data-id")); },
    run: function (el) { G.busy(el, null, function () { return GDB.runEmailJob(true).then(function (r) { UI.toast(G.plural(r.sent, "rappel") + (GDB.mode === "demo" ? " tracés (démonstration)." : " envoyés."), "success"); G.refresh(); }); }); },
    "toggle-auto": function (el) {
      var on = GSel.settings().email.auto;
      (on ? UI.confirm({ title: "Suspendre les envois automatiques ?", body: "Plus aucun rappel d'échéance ni confirmation ne partira par e-mail tant que vous ne les réactivez pas.", okLabel: "Suspendre", danger: true }) : Promise.resolve(true))
        .then(function (yes) { if (yes) G.busy(el, null, function () { return saveEmail({ auto: !on }, on ? "Envois automatiques suspendus." : "Envois automatiques réactivés."); }); });
    },
    "toggle-event": function (el) {
      var k = el.getAttribute("data-id"), ev = {}; ev[k] = !(GSel.settings().email.events[k] !== false);
      G.busy(el, null, function () { return saveEmail({ events: ev }, ev[k] ? "Message activé." : "Message désactivé."); });
    },
    schedule: function () {
      var em = GSel.settings().email;
      G.formModal({ title: "Calendrier des rappels", ok: "Enregistrer",
        body: '<p class="g-small g-soft">Nombre de jours, séparés par des virgules. Un rappel est toujours envoyé le jour de l\'échéance.</p>' +
          G.field({ name: "before", label: "Avant l'échéance (jours)", value: em.beforeDays.join(", "), mode: "numeric", hint: "Ex. : 30, 15, 7, 1" }) +
          G.field({ name: "after", label: "Après l'expiration (jours)", opt: true, value: em.afterDays.join(", "), mode: "numeric", hint: "Ex. : 3, 15, 30. Laissez vide pour ne pas relancer après l'expiration." }),
        submit: function (d) {
          function list(v) { return String(v || "").split(/[^0-9]+/).filter(Boolean).map(Number); }
          return GDB.saveSettings({ email: { beforeDays: list(d.before), afterDays: list(d.after) } });
        },
        done: function () { UI.toast("Calendrier enregistré.", "success"); G.refresh(); } });
    },
    sender: function () {
      var s = GSel.settings(), em = s.email;
      G.formModal({ title: "Expéditeur des e-mails", ok: "Enregistrer",
        body: G.field({ name: "senderName", label: "Nom affiché au client", value: em.senderName, max: 60 }) +
          G.field({ name: "replyTo", label: "Adresse qui reçoit les réponses", type: "email", opt: true, value: em.replyTo, ph: s.agency.email || "contact@votre-domaine.ci", mode: "email" }) +
          G.field({ name: "signature", label: "Signature", value: em.signature, max: 120 }),
        submit: function (d) { return GDB.saveSettings({ email: { senderName: d.senderName, replyTo: d.replyTo, signature: d.signature } }); },
        done: function () { UI.toast("Expéditeur enregistré.", "success"); G.refresh(); } });
    }
  };

  /* --------------------------------------------------- Demandes des clients */
  var rview = { tab: "ouvertes" };
  function requestPill(r) { var s = GMsg.REQUEST_STATUS[r.status] || { label: r.status, tone: "" }; return G.pill(s.label, s.tone); }
  function openRequest(id) {
    var r = (GDB.data.requests || []).filter(function (x) { return x.id === id; })[0];
    if (!r) return;
    var cl = GSel.client(r.clientId); if (!cl) return;
    var ct = r.contractId ? GSel.contract(r.contractId) : null, phone = r.phone || cl.phone, closed = r.status === "traitee", canMail = !GMsg.block(cl, "demande");
    var quick = '<div class="g-quick">' + (CI.phone.tel(phone) ? '<button type="button" class="g-qbtn call" data-act="ext" data-url="' + esc(CI.phone.tel(phone)) + '" data-title="Appeler ' + esc(cl.name) + '" data-display="' + esc(CI.phone.format(phone)) + '">' + icon("phone", 18) + "Appeler</button>" : "") +
      (CI.phone.wa(cl.whatsapp || phone) ? '<button type="button" class="g-qbtn wa" data-act="ext" data-url="' + esc(CI.phone.wa(cl.whatsapp || phone, "Bonjour " + CI.greetName(cl) + ", c'est " + (GSel.settings().agency.name || "Amas Assurances") + ". Nous revenons vers vous au sujet de votre demande.")) + '" data-title="WhatsApp — ' + esc(cl.name) + '" data-display="' + esc(CI.phone.format(cl.whatsapp || phone)) + '">' + icon("whatsapp", 18) + "WhatsApp</button>" : "") + "</div>";
    G.formModal({
      title: r.type, wide: true, ok: closed ? "Fermer" : "Marquer traitée", icon: closed ? "" : "check", cancel: closed ? "Retour" : "Annuler", noFocus: true,
      body: '<div class="g-sheet-h">' + G.avatar(cl.name) + '<div style="flex:1;min-width:0"><a class="g-strong" href="' + G.href("clients", [cl.id]) + '" data-close>' + esc(cl.name) + '</a><div class="g-small g-soft">' + esc(CI.phone.format(phone)) + (ct ? " · contrat " + esc(ct.number) : "") + '</div></div><div style="text-align:right">' + requestPill(r) + '<div class="g-tiny muted" style="margin-top:5px">' + esc(CI.fstamp(r.createdAt)) + "</div></div></div>" +
        '<div><div class="g-label" style="margin-bottom:6px">Message du client</div><div class="g-quote">' + esc(r.message) + "</div></div>" + quick +
        (closed ? '<div><div class="g-label" style="margin-bottom:6px">Réponse apportée' + (r.handledBy ? " par " + esc(GSel.staffName(r.handledBy)) + " le " + esc(CI.fdate(r.handledAt)) : "") + '</div><div class="g-quote is-reply">' + esc(r.reply || "") + "</div></div>"
          : G.field({ name: "reply", label: "Réponse apportée au client", type: "textarea", rows: 4, max: 1500, value: r.reply || "", ph: "Ex. : client rappelé ce matin, attestation renvoyée par WhatsApp." }) +
            '<label class="row" style="gap:10px;cursor:pointer;align-items:flex-start"><input type="checkbox" name="email"' + (canMail ? " checked" : " disabled") + ' style="width:20px;height:20px;margin-top:2px;accent-color:var(--brand)" /><span class="g-small">' + (canMail ? "Envoyer aussi cette réponse par e-mail à " + esc(GMsg.emailOf(cl)) : "Pas d'e-mail possible pour ce client : la réponse s'affichera dans son espace.") + "</span></label>"),
      onMount: function (form, close, bd) {
        var foot = bd.querySelector(".modal-foot");
        if (!closed && r.status === "nouvelle" && foot) {
          foot.insertAdjacentHTML("afterbegin", '<button type="button" class="btn btn-soft" data-take style="margin-right:auto">' + icon("user", 17) + "Je m'en occupe</button>");
          foot.querySelector("[data-take]").addEventListener("click", function (e) {
            G.busy(e.currentTarget, form, function () { return GDB.updateRequest(r.id, { status: "encours", reply: form.elements.reply.value }).then(function () { close(); UI.toast("Demande prise en charge : le client est prévenu.", "success"); G.refresh(); }); });
          });
        }
      },
      submit: function (d) { return closed ? true : GDB.updateRequest(r.id, { status: "traitee", reply: d.reply, email: !!d.email }); },
      done: function (res) { if (res !== true) { UI.toast("Demande traitée : le client est prévenu.", "success"); G.refresh(); } }
    });
  }
  function renderRequests(host) {
    var me = GDB.me, all = GMsg.requests(me), n = GMsg.requestCounts(me), open = rview.tab !== "traitees";
    var list = all.filter(function (r) { return open ? r.status !== "traitee" : r.status === "traitee"; });
    host.innerHTML = G.head({ photo: "poignee", pos: "50% 40%", title: "Demandes des clients",
        sub: "Ce que vos clients vous demandent depuis leur espace : être rappelé, question, réclamation. <b>" + n.open + "</b> à traiter." }) +
      '<div class="g-tabs" role="tablist"><button type="button" class="g-tab' + (open ? " is-active" : "") + '" role="tab" data-act="tab" data-id="ouvertes">À traiter<span class="n' + (n.nouvelle ? " is-late" : "") + '">' + n.open + '</span></button>' +
      '<button type="button" class="g-tab' + (open ? "" : " is-active") + '" role="tab" data-act="tab" data-id="traitees">Traitées<span class="n">' + n.traitee + "</span></button></div>" +
      '<div class="g-card"><div class="g-card-b flush">' + (list.length ? '<div class="g-list">' + list.map(function (r) {
        var cl = GSel.client(r.clientId);
        return '<button type="button" class="g-row is-btn" data-act="open" data-id="' + esc(r.id) + '">' + G.avatar(cl.name) + '<span class="t"><span class="n">' + esc(cl.name) + ' <span class="muted" style="font-weight:500">· ' + esc(r.type) + '</span></span><span class="d">' + esc(r.message) + "</span></span>" +
          '<span class="e"><span class="g-tiny muted g-nowrap">' + esc(CI.fdateShort(r.createdAt)) + "</span>" + requestPill(r) + "</span></button>";
      }).join("") + "</div>" : (open ? G.empty("checkCircle", "Aucune demande en attente", "Les demandes envoyées par vos clients depuis leur espace arrivent ici.") : G.empty("history", "Aucune demande traitée", ""))) + "</div></div>";
  }
  var ractions = {
    tab: function (el) { rview.tab = el.getAttribute("data-id"); G.refresh(); },
    open: function (el) { openRequest(el.getAttribute("data-id")); }
  };

  // Rappels d'échéance du jour : préparés à l'ouverture de l'application (démonstration)
  G.autoMail = function () {
    if (!GDB.emailJobNeeded || !GDB.emailJobNeeded()) return;
    GDB.runEmailJob().then(function (r) {
      if (r && r.sent) { UI.toast(G.plural(r.sent, "rappel") + " d'échéance " + (r.sent > 1 ? "préparés" : "préparé") + " par e-mail.", "info"); G.refresh(); }
    }, function () { /* sans gravité : la tâche repassera */ });
  };
  // Disponible depuis tous les écrans : data-act="email" data-id="<client>" [data-ct="<contrat>"]
  G.actions.email = function (el) { compose(el.getAttribute("data-id"), { contractId: el.getAttribute("data-ct") || null, kind: el.getAttribute("data-kind") || "" }); };
  G.emailSheet = compose; G.showEmail = showEmail; G.openRequest = openRequest;

  G.views.emails = { title: "E-mails", perm: "emails", render: render, actions: actions };
  G.views.demandes = { title: "Demandes clients", perm: "requests", render: renderRequests, actions: ractions };
})(window);
