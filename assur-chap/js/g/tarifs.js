/* ==========================================================================
   Amas Assurances — Gestion : tarifs
   Simulateur de prime (même calcul que la vente et l'espace client) et grilles
   complètes par catégorie de véhicule.
   ========================================================================== */
(function (global) {
  "use strict";
  var G = global.G, UI = global.UI, CI = global.CI, P = global.PRICING, GDB = global.GDB;
  var esc = G.esc, icon = G.icon;
  var sim = { category: "vp", months: 12, power: 8, fuel: "Essence", payloadKg: 2500, engineCc: 125 }, shown = "vp";

  function lines(rows, price) {
    var out = P.ROWS.filter(function (k) { return k !== "ttc" && ((k !== "ipt" && k !== "cedeao") || rows[k] > 0); }).map(function (k) {
      return "<div" + (k === "nette" ? ' class="sub"' : "") + "><span>" + esc(P.ROW_LABELS[k]) + '</span><span class="g-num">' + esc(CI.num(rows[k])) + "</span></div>";
    }).join("");
    return '<div class="g-lines">' + out + '<div class="tot"><span>Prime TTC</span><span class="g-num">' + esc(CI.num(price)) + " FCFA</span></div></div>";
  }
  function quote() { return P.quote({ category: sim.category, power: sim.power, fuel: sim.fuel, payloadKg: sim.payloadKg, engineCc: sim.engineCc }, +sim.months); }
  function result() {
    var q = quote();
    if (!q.ok) return '<div class="g-empty" style="padding:28px 12px">' + icon("tag", 30) + "<b>Complétez le véhicule</b><span>" + esc(q.message || "Indiquez les caractéristiques du véhicule.") + "</span></div>";
    var all = P.quotes({ category: sim.category, power: sim.power, fuel: sim.fuel, payloadKg: sim.payloadKg, engineCc: sim.engineCc }).filter(function (x) { return x.ok; });
    return '<div class="g-total"><div><div class="l">Prime TTC</div><div class="g-small" style="color:var(--ink-soft);margin-top:4px">' + esc(q.categoryShort + " · " + q.bandLabel) + " · " + esc(q.durationLabel) + '</div></div><div class="p">' + esc(CI.num(q.price)) +
      ' <small style="font-size:.8rem;font-weight:600">FCFA</small></div></div>' +
      '<div style="margin-top:14px">' + lines(q.rows, q.price) + "</div>" +
      '<div class="g-over" style="margin:18px 0 8px">Toutes les durées</div><div class="g-opts">' + all.map(function (x) {
        return '<button type="button" class="g-opt' + (x.months === q.months ? " is-active" : "") + '" data-act="months" data-id="' + x.months + '"><span class="a">' + esc(x.durationLabel) + '</span><span class="b">' + esc(CI.num(x.price)) + " FCFA</span></button>";
      }).join("") + "</div>" +
      '<p class="g-tiny muted" style="margin-top:12px">Garanties : ' + esc(q.guarantees.join(", ")) + ". Grille " + esc(P.VERSION || "") + ".</p>";
  }
  function fields() {
    var cat = P.category(sim.category);
    if (cat.months.indexOf(+sim.months) < 0) sim.months = P.defaultMonths({ category: cat.id });
    var f = "";
    if (cat.basis === "fiscalPower") f = G.field({ name: "power", label: "Puissance fiscale (CV)", type: "number", value: sim.power, mode: "numeric", attrs: ' min="1" max="60"' }) +
      G.field({ name: "fuel", label: "Énergie", type: "select", options: GDB.FUELS, value: sim.fuel });
    else if (cat.basis === "payloadKg") f = G.field({ name: "payloadKg", label: "Charge utile (kg)", type: "number", value: sim.payloadKg, mode: "numeric", attrs: ' min="50" max="80000"', hint: "Case F.2 − G de la carte grise si la charge utile n'est pas indiquée." });
    else f = G.field({ name: "engineCc", label: "Cylindrée (cm³)", type: "number", value: sim.engineCc, mode: "numeric", attrs: ' min="20" max="3000"' });
    return f + G.field({ name: "months", label: "Durée", type: "select", value: sim.months, options: cat.months.map(function (m) { return [m, P.durationLabel(m)]; }) });
  }
  function cats(sel, act) {
    return '<div class="g-cats">' + P.CATEGORIES.map(function (c) {
      return '<button type="button" class="g-catcard' + (c.id === sel ? " is-active" : "") + '" data-act="' + act + '" data-id="' + c.id + '" aria-pressed="' + (c.id === sel) + '"><img src="' + G.photo(G.catPhoto(c.id), true) + '" alt="" loading="lazy" width="320" height="240" />' +
        '<span class="a">' + esc(c.short) + '</span><span class="b">' + esc(c.label) + '</span><span class="ck">' + icon("check", 14) + "</span></button>";
    }).join("") + "</div>";
  }
  function grid(cat) {
    return '<div class="g-card"><div class="g-card-h"><h3>' + esc(cat.label) + '</h3><span class="g-small g-soft">' + esc(P.BASIS_HINT[cat.basis] || "") + '</span></div><div class="g-card-b"><p class="g-small g-soft" style="margin-bottom:12px">' + esc(cat.description) +
      ". Primes TTC en FCFA. Touchez une tranche pour voir le détail ligne par ligne.</p></div>" +
      '<div class="g-table-wrap"><table class="g-table g-tarif"><thead><tr><th>Tranche</th>' + cat.months.map(function (m) { return '<th class="g-right">' + m + " mois</th>"; }).join("") + "</tr></thead><tbody>" +
      cat.bands.map(function (b) {
        return '<tr class="is-link" data-act="band" data-id="' + esc(cat.id + ":" + b.id) + '" tabindex="0"><th scope="row">' + esc(b.label) + "</th>" + b.rows.ttc.map(function (v) { return '<td class="g-right g-num">' + esc(CI.num(v)) + "</td>"; }).join("") + "</tr>";
      }).join("") + "</tbody></table></div></div>";
  }
  function bandSheet(key) {
    var p = String(key).split(":"), cat = P.category(p[0]), b = cat && cat.bands.filter(function (x) { return x.id === p[1]; })[0];
    if (!b) return;
    var keys = P.ROWS.filter(function (k) { return b.rows[k].some(function (v) { return v > 0; }); });
    UI.modal({ wide: true, title: esc(cat.short + " · " + b.label),
      body: '<p class="g-small g-soft" style="margin-bottom:12px">' + esc(cat.label) + ". Montants en FCFA selon la durée du contrat.</p>" +
        '<div class="g-table-wrap"><table class="g-table g-tarif"><thead><tr><th>Ligne</th>' + cat.months.map(function (m) { return '<th class="g-right">' + m + " mois</th>"; }).join("") + "</tr></thead><tbody>" +
        keys.map(function (k) { return "<tr" + (k === "ttc" ? ' class="is-total"' : "") + '><th scope="row">' + esc(P.ROW_LABELS[k]) + "</th>" + b.rows[k].map(function (v) { return '<td class="g-right g-num">' + esc(CI.num(v)) + "</td>"; }).join("") + "</tr>"; }).join("") +
        "</tbody></table></div>",
      foot: '<button type="button" class="btn btn-primary" data-close>Fermer</button>' });
  }
  function render(host) {
    host.innerHTML = G.head({ photo: "parc-auto", pos: "50% 60%", title: "Tarifs", sub: "Grilles officielles Amas Assurances. Le prix d'une vente est toujours calculé à partir de ces grilles, jamais saisi à la main." }) +
      '<div class="g-grid c2" style="align-items:start"><div class="g-card"><div class="g-card-h"><h3>Simulateur de prime</h3></div><div class="g-card-b"><div class="g-label" style="margin-bottom:8px">Catégorie du véhicule</div>' + cats(sim.category, "sim-cat") +
        '<form class="g-form" id="tf-form" style="margin-top:14px" novalidate>' + fields() + "</form></div></div>" +
      '<div class="g-card"><div class="g-card-b" id="tf-out" aria-live="polite">' + result() + "</div></div></div>" +
      '<div class="g-over" style="margin:26px 0 10px">Grilles complètes</div><div class="g-tabs" role="tablist">' + P.CATEGORIES.map(function (c) {
        return '<button type="button" class="g-tab' + (c.id === shown ? " is-active" : "") + '" role="tab" aria-selected="' + (c.id === shown) + '" data-act="grid" data-id="' + c.id + '">' + esc(c.short) + "</button>";
      }).join("") + "</div>" + grid(P.category(shown));
    var form = host.querySelector("#tf-form"), out = host.querySelector("#tf-out");
    form.addEventListener("submit", function (e) { e.preventDefault(); });
    function read() {
      ["power", "fuel", "payloadKg", "engineCc", "months"].forEach(function (k) { if (form.elements[k]) sim[k] = form.elements[k].value; });
      out.innerHTML = result();
    }
    form.addEventListener("input", read); form.addEventListener("change", read);
  }
  var actions = {
    "sim-cat": function (el) { sim.category = el.getAttribute("data-id"); G.refresh(); },
    months: function (el) { sim.months = +el.getAttribute("data-id"); G.refresh(); },
    grid: function (el) { shown = el.getAttribute("data-id"); G.refresh(); },
    band: function (el) { bandSheet(el.getAttribute("data-id")); }
  };
  G.views.tarifs = { title: "Tarifs", perm: "tarifs", render: render, actions: actions };
})(window);
