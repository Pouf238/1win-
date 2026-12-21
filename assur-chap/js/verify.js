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

  // Supabase configuré mais injoignable : DB.bootstrap() bascule sur les données locales
  var ready = (window.SB && SB.enabled ? SB.ready : Promise.resolve(false)).then(function (ok) {
    if (DB.mode === "supabase" && !ok) return DB.bootstrap();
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
  function found(r) {
    var valid = !!r.valid;
    var color = valid ? "var(--success)" : "var(--warning)", bg = valid ? "var(--success-bg)" : "var(--warning-bg)";
    return '<div class="card card-pad-lg" style="border-color:' + color + '">' +
      '<div class="row" style="gap:13px;margin-bottom:16px"><span class="icon-tile lg" style="background:' + bg + ';color:' + color + '">' + I(valid ? "checkCircle" : "clock", 26) + '</span>' +
      '<div><h2 style="font-size:1.3rem">' + (valid ? "Contrat valide" : "Contrat non valide (expiré ou résilié)") + '</h2><div class="muted">N° ' + esc(r.contract_number) + '</div></div></div>' +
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
