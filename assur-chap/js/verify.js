/* ==========================================================================
   Amas Assurances — Vérification publique de contrat
   Démo : données locales du navigateur. Production : fonction Supabase
   verify_contract (accessible sans compte, ne révèle que l'essentiel).
   ========================================================================== */
(function () {
  "use strict";
  UI.Theme.init();
  var I = UI.icon, esc = UI.escapeHtml;

  var params = new URLSearchParams(location.search);
  var preNum = params.get("n"), preTok = params.get("t");
  var form = document.getElementById("vForm");
  var result = document.getElementById("result");
  if (preNum) form.num.value = preNum;
  if (preTok) form.token.value = preTok;

  // Site en production mais serveur injoignable : on le dit (jamais de réponse tirée de données locales)
  var ready = (window.SB && SB.configured ? SB.ready : Promise.resolve(true)).then(function (ok) {
    if (window.SB && SB.configured && !ok) { var e = new Error("Service injoignable"); e.offline = true; throw e; }
  });

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    var num = form.num.value.trim().toUpperCase(), tok = form.token.value.trim().toUpperCase();
    if (!num || !tok) { UI.toast("Saisissez le numéro de contrat et le code de vérification.", "error"); return; }
    verify(num, tok);
  });
  if (preNum && preTok) verify(preNum.trim().toUpperCase(), preTok.trim().toUpperCase());

  function verify(num, token) {
    var btn = form.querySelector("button");
    btn.disabled = true; btn.classList.add("is-loading");
    result.innerHTML = '<div class="card"><div class="ocr-pending"><span class="spinner" aria-hidden="true"></span> Vérification en cours…</div></div>';
    ready.then(function () { return DB.verifyContract(num, token); }).then(function (r) {
      btn.disabled = false; btn.classList.remove("is-loading");
      result.innerHTML = r ? found(r) : invalid();
      result.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }, function (er) {
      btn.disabled = false; btn.classList.remove("is-loading");
      var msg = er && er.throttled ? "Vérification momentanément bloquée : trop de tentatives pour ce contrat. Réessayez dans une heure."
        : "Service de vérification injoignable. Réessayez dans un instant.";
      result.innerHTML = '<div class="card">' + I("warning", 18) + " " + UI.escapeHtml(msg) + "</div>";
    });
  }
  // État du contrat à la date du jour (le serveur donne « valid » ; le reste se déduit des dates et du statut)
  function stateOf(r) {
    if (r.state) return r.state;
    if (r.valid) return "valid";
    if (/cancel|annul|r[ée]sili/i.test(String(r.status || ""))) return "cancelled";
    var now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (r.start_date && new Date(r.start_date) > now) return "upcoming";
    if (r.end_date && new Date(r.end_date) < today) return "expired";
    return "invalid";
  }
  var STATES = {
    valid: ["Contrat valide", "Ce véhicule est assuré à la date d'aujourd'hui.", "success", "checkCircle"],
    upcoming: ["Contrat pas encore en vigueur", "La garantie de ce contrat ne commence qu'à la date de prise d'effet indiquée ci-dessous.", "warning", "clock"],
    expired: ["Contrat expiré", "La période de garantie de ce contrat est terminée.", "warning", "clock"],
    cancelled: ["Contrat annulé", "Ce contrat a été annulé : son attestation n'est plus valable.", "danger", "x"],
    invalid: ["Contrat non valide", "Ce contrat n'est pas en vigueur à la date d'aujourd'hui.", "warning", "clock"]
  };
  function found(r) {
    var s = STATES[stateOf(r)] || STATES.invalid;
    var color = "var(--" + s[2] + ")", bg = "var(--" + s[2] + "-bg)";
    return '<div class="card card-pad-lg" style="border-color:' + color + '">' +
      '<div class="row" style="gap:13px;margin-bottom:16px"><span class="icon-tile lg" style="background:' + bg + ';color:' + color + '">' + I(s[3], 26) + '</span>' +
      '<div><h2 style="font-size:1.3rem">' + s[0] + '</h2><div class="muted">N° ' + esc(r.contract_number) + ' · ' + s[1] + '</div></div></div>' +
      '<div class="doc-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px">' +
      row("Assureur", esc(r.insurer || "Amas Assurances")) + row("Garantie", esc(r.coverage_name || "Responsabilité civile")) +
      row("Assuré", esc(r.insured_name || "—")) + row("Véhicule", esc(r.vehicle || "—")) +
      row("Immatriculation", esc(r.plate || "—")) +
      row("Période", fd(r.start_date) + " → " + fd(r.end_date)) +
      '</div><p class="muted" style="font-size:.8rem;margin-top:16px">Vérifié le ' + new Date().toLocaleString("fr-FR") + '.</p></div>';
  }
  function fd(d) { return d ? new Date(d).toLocaleDateString("fr-FR") : "—"; }
  function row(k, v) { return '<div class="di"><div class="k" style="font-size:.74rem;color:var(--text-muted);text-transform:uppercase">' + k + '</div><div class="v" style="font-weight:700">' + v + '</div></div>'; }
  function invalid() {
    return '<div class="card card-pad-lg" style="border-color:var(--danger)"><div class="row" style="gap:13px">' +
      '<span class="icon-tile lg" style="background:var(--danger-bg);color:var(--danger)">' + I("x", 26) + '</span>' +
      '<div><h2 style="font-size:1.3rem">Contrat introuvable</h2><p class="muted" style="margin-top:4px">Le numéro de contrat ou le code de vérification est invalide. Vérifiez les informations saisies.</p></div></div></div>';
  }
})();
