"use client";
// ==========================================================================
// Amas Assurances — Tarifs (administration)
// Simulateur de prime (même calcul que l'espace client) et grilles officielles
// par catégorie, avec la fiche complète de chaque tranche.
// ==========================================================================
import { useState } from "react";
import { Icon } from "./Icons";
import { Modal } from "./ui";
import { PrimeTable } from "./PrimeTable";
import { CATEGORIES, ROWS, ROW_LABELS, TARIFF_VERSION, category, defaultMonths, durationLabel, quote } from "@/lib/pricing";
import type { TariffBand, TariffBasis, TariffCategory } from "@/lib/tarifs-data";

const BASIS_HINT: Record<TariffBasis, string> = {
  fiscalPower: "puissance fiscale (CV) et énergie",
  payloadKg: "charge utile en kg (PTAC − poids à vide)",
  engineCc: "cylindrée en cm³",
};
const nf = (n: number) => Math.round(n).toLocaleString("fr-FR");

/** Résumé : nombre de catégories et de tranches de la grille en vigueur */
export function tariffSummary() {
  return {
    version: TARIFF_VERSION,
    categories: CATEGORIES.length,
    bands: CATEGORIES.reduce((a, c) => a + c.bands.length, 0),
  };
}

export function TariffSimulator() {
  const [f, setF] = useState({ category: "vp", months: 12, power: "8", fuel: "Essence", payloadKg: "2500", engineCc: "125" });
  const cat = category(f.category) ?? CATEGORIES[0];
  const months = cat.months.includes(f.months) ? f.months : defaultMonths({ category: cat.id });
  const q = quote({ category: cat.id, power: f.power, fuel: f.fuel, payloadKg: f.payloadKg, engineCc: f.engineCc }, months);
  const set = (k: keyof typeof f, v: string | number) => setF((x) => ({ ...x, [k]: v }));

  return (
    <div className="card card-pad-lg">
      <div className="section-title">
        <h3>Simulateur de prime</h3>
        <span className="soft" style={{ fontSize: ".85rem" }}>
          Même calcul que l&apos;espace client
        </span>
      </div>
      <form className="form-grid sim-form" noValidate onSubmit={(e) => e.preventDefault()}>
        <label className="field">
          <span className="label">Catégorie</span>
          <select className="select" value={cat.id} onChange={(e) => set("category", e.target.value)}>
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="label">Durée</span>
          <select className="select" value={months} onChange={(e) => set("months", Number(e.target.value))}>
            {cat.months.map((m) => (
              <option key={m} value={m}>
                {durationLabel(m)}
              </option>
            ))}
          </select>
        </label>
        {cat.basis === "fiscalPower" && (
          <>
            <label className="field">
              <span className="label">Puissance fiscale (CV)</span>
              <input className="input" type="number" inputMode="numeric" min={1} max={60} value={f.power} onChange={(e) => set("power", e.target.value)} />
            </label>
            <label className="field">
              <span className="label">Énergie</span>
              <select className="select" value={f.fuel} onChange={(e) => set("fuel", e.target.value)}>
                <option>Essence</option>
                <option>Diesel</option>
              </select>
            </label>
          </>
        )}
        {cat.basis === "payloadKg" && (
          <label className="field">
            <span className="label">Charge utile (kg)</span>
            <input className="input" type="number" inputMode="numeric" min={50} max={80000} value={f.payloadKg} onChange={(e) => set("payloadKg", e.target.value)} />
          </label>
        )}
        {cat.basis === "engineCc" && (
          <label className="field">
            <span className="label">Cylindrée (cm³)</span>
            <input className="input" type="number" inputMode="numeric" min={20} max={3000} value={f.engineCc} onChange={(e) => set("engineCc", e.target.value)} />
          </label>
        )}
      </form>
      <div aria-live="polite">
        {q.ok ? (
          <>
            <div className="price-hero">
              <div>
                <div className="ph-k">Prime TTC · {q.durationLabel}</div>
                <div className="ph-p">
                  {nf(q.price)} <span>FCFA</span>
                </div>
              </div>
              <div className="ph-guar">
                <span>
                  <Icon.check size={15} className="ic" />
                  {q.categoryShort} · {q.bandLabel}
                </span>
                <span>
                  <Icon.shield size={15} className="ic" />
                  {q.guarantees.join(", ")}
                </span>
              </div>
            </div>
            <details className="prime-detail">
              <summary>Détail de la prime</summary>
              <PrimeTable rows={q.rows} />
            </details>
          </>
        ) : (
          <p className="soft" style={{ marginTop: 14 }}>
            {q.message || "Complétez les informations du véhicule."}
          </p>
        )}
      </div>
    </div>
  );
}

function MonthHeads({ cat }: { cat: TariffCategory }) {
  return (
    <>
      {cat.months.map((m) => (
        <th key={m} scope="col" className="num">
          {m} mois
        </th>
      ))}
    </>
  );
}

export function TariffGrids() {
  const [sheet, setSheet] = useState<{ cat: TariffCategory; band: TariffBand } | null>(null);
  return (
    <>
      {CATEGORIES.map((cat) => (
        <div className="card card-pad-lg" key={cat.id} style={{ marginTop: 18 }}>
          <div className="section-title">
            <h3>
              {cat.label} <span className="badge badge-brand">{cat.short}</span>
            </h3>
          </div>
          <p className="soft" style={{ fontSize: ".88rem", margin: "-4px 0 12px" }}>
            {cat.description}. Critère : {BASIS_HINT[cat.basis]}. Primes TTC en FCFA.
          </p>
          <div className="table-wrap">
            <table className="tbl tbl-tarif">
              <thead>
                <tr>
                  <th scope="col">
                    Tranche{" "}
                    <span className="soft" style={{ textTransform: "none", letterSpacing: 0, fontWeight: 500 }}>
                      (touchez pour la fiche)
                    </span>
                  </th>
                  <MonthHeads cat={cat} />
                </tr>
              </thead>
              <tbody>
                {cat.bands.map((b) => (
                  <tr key={b.id}>
                    <th scope="row">
                      <button type="button" className="band-link" title="Voir la fiche complète" onClick={() => setSheet({ cat, band: b })}>
                        {b.label}
                        <Icon.file size={14} className="ic" />
                      </button>
                    </th>
                    {b.rows.ttc.map((v, i) => (
                      <td key={i} className="num">
                        {nf(v)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
      {sheet && (
        <Modal wide title={`${sheet.cat.short} · ${sheet.band.label}`} onClose={() => setSheet(null)}>
          <div className="modal-body">
            <p className="soft" style={{ fontSize: ".86rem", marginBottom: 12 }}>
              {sheet.cat.label}. Montants en FCFA selon la durée du contrat.
            </p>
            <div className="table-wrap">
              <table className="tbl tbl-tarif">
                <thead>
                  <tr>
                    <th scope="col">Ligne</th>
                    <MonthHeads cat={sheet.cat} />
                  </tr>
                </thead>
                <tbody>
                  {ROWS.filter((k) => sheet.band.rows[k].some((v) => v > 0)).map((k) => (
                    <tr key={k} className={k === "ttc" ? "is-total" : undefined}>
                      <th scope="row">{ROW_LABELS[k]}</th>
                      {sheet.band.rows[k].map((v, i) => (
                        <td key={i} className="num">
                          {nf(v)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
