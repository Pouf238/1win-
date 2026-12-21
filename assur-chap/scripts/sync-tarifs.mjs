#!/usr/bin/env node
/* ==========================================================================
   Amas Assurances — génération des modules de tarifs
   --------------------------------------------------------------------------
   Lit la source unique « assur-chap/data/tarifs-amas.json » (grilles
   officielles), la contrôle ligne par ligne, puis écrit :
     - assur-chap/js/tarifs-data.js                       (prototype)
     - assur-chap/supabase/functions/_shared/tarifs-data.ts (fonctions Edge)
     - assur-chap-web/src/lib/tarifs-data.ts              (site Next.js)

   Usage :
     node assur-chap/scripts/sync-tarifs.mjs           # contrôle + écriture
     node assur-chap/scripts/sync-tarifs.mjs --check   # échoue si un module
                                                       # n'est pas à jour
   Contrôles bloquants : longueurs, entiers positifs, prime TTC = nette +
   accessoires + taxe + CEDEAO + FGA (à la tolérance près), tranches dans
   l'ordre. Écarts signalés (non bloquants) : taxe, FGA ou coefficient de
   courte durée différents de la règle — la fiche imprimée fait foi.
   ========================================================================== */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "..", "..");
const SOURCE = join(ROOT, "assur-chap", "data", "tarifs-amas.json");
const OUT = {
  proto: join(ROOT, "assur-chap", "js", "tarifs-data.js"),
  edge: join(ROOT, "assur-chap", "supabase", "functions", "_shared", "tarifs-data.ts"),
  next: join(ROOT, "assur-chap-web", "src", "lib", "tarifs-data.ts"),
};
const ROWS = ["rc", "dr", "ipt", "nette", "acc", "taxe", "cedeao", "fga", "ttc"];

const src = JSON.parse(readFileSync(SOURCE, "utf8"));
const rules = src.rules;
const tol = rules.tolerance;
const errors = [];
const warnings = [];

function arr(v, n, where) {
  if (Array.isArray(v)) {
    if (v.length !== n) errors.push(`${where} : ${v.length} valeurs au lieu de ${n}`);
    return v.slice();
  }
  if (typeof v === "number") return Array(n).fill(v);
  errors.push(`${where} : valeur manquante`);
  return Array(n).fill(0);
}

function expandCategory(cat, all) {
  const n = cat.months.length;
  const byId = {};
  for (const c of all) for (const b of c.bands) byId[b.id] = { cat: c, band: b };
  const bands = cat.bands.map((b0) => {
    let b = b0;
    if (b0.sameAs) {
      const ref = byId[b0.sameAs];
      if (!ref) { errors.push(`${b0.id} : référence inconnue ${b0.sameAs}`); return null; }
      b = { ...ref.band, ...b0 };
      const refCommon = ref.cat.common;
      // les lignes communes de la catégorie source s'appliquent aussi
      b = { dr: refCommon.dr, ipt: refCommon.ipt, acc: refCommon.acc, cedeao: refCommon.cedeao, ...b, ...pick(ref.band, ["rc", "dr", "taxe", "fga", "ttc"]) };
      delete b.sameAs;
    }
    const get = (k) => (b[k] !== undefined ? b[k] : cat.common[k]);
    const rows = {};
    for (const k of ["rc", "dr", "ipt", "acc", "taxe", "cedeao", "fga", "ttc"]) rows[k] = arr(get(k), n, `${b.id}.${k}`);
    rows.nette = rows.rc.map((x, i) => x + rows.dr[i] + rows.ipt[i]);
    const out = { id: b.id, label: b.label };
    for (const k of ["essence", "diesel", "maxKg", "maxCc"]) if (b[k] !== undefined) out[k] = b[k];
    out.rows = Object.fromEntries(ROWS.map((k) => [k, rows[k]]));
    if (b.net) out.rows.net = arr(b.net, n, `${b.id}.net`);
    return out;
  }).filter(Boolean);
  return { id: cat.id, label: cat.label, short: cat.short, description: cat.description, note: cat.note, basis: cat.basis, months: cat.months.slice(), bands };
}

function pick(o, keys) { const r = {}; for (const k of keys) if (o[k] !== undefined) r[k] = o[k]; return r; }

function validate(cat, { active }) {
  const coef = rules.shortTermCoefficients;
  const i12 = cat.months.indexOf(12);
  let prevMax = 0;
  cat.bands.forEach((b, bi) => {
    const r = b.rows;
    for (const k of Object.keys(r)) r[k].forEach((v, i) => {
      if (!Number.isInteger(v) || v < 0) errors.push(`${b.id}.${k}[${cat.months[i]} mois] : ${v} n'est pas un entier positif`);
    });
    cat.months.forEach((m, i) => {
      const where = `${b.id} · ${m} mois`;
      const sum = r.nette[i] + r.acc[i] + r.taxe[i] + r.cedeao[i] + r.fga[i];
      if (Math.abs(sum - r.ttc[i]) > tol) errors.push(`${where} : TTC ${r.ttc[i]} ≠ somme ${sum}`);
      const taxe = Math.round(rules.taxeRate * (r.nette[i] + r.acc[i]));
      if (Math.abs(taxe - r.taxe[i]) > tol) warnings.push(`${where} : taxe imprimée ${r.taxe[i]} (règle 14,5 % : ${taxe})`);
      const fga = Math.round(rules.fgaRate * r.rc[i]);
      if (Math.abs(fga - r.fga[i]) > tol) warnings.push(`${where} : FGA imprimé ${r.fga[i]} (règle 2 % : ${fga})`);
      if (i12 >= 0 && m !== 12) for (const k of ["rc", "dr", "ipt"]) {
        const exp = r[k][i12] * coef[String(m)];
        if (Math.abs(exp - r[k][i]) > tol) {
          const pct = r[k][i12] ? ((r[k][i] / exp - 1) * 100).toFixed(1) : "—";
          warnings.push(`${where} : ${k.toUpperCase()} ${r[k][i]} (coefficient ${coef[String(m)]} : ${Math.round(exp)}, écart ${pct} %)`);
        }
      }
      if (r.net) {
        const net = Math.round(r.ttc[i] * 1.05);
        if (Math.abs(net - r.net[i]) > tol) warnings.push(`${where} : net à payer ${r.net[i]} (TTC × 1,05 : ${net})`);
      }
      if (i > 0 && r.ttc[i] < r.ttc[i - 1]) errors.push(`${where} : TTC inférieur à la durée précédente`);
      if (bi > 0 && cat.bands[bi - 1].rows.ttc[i] > r.ttc[i]) warnings.push(`${where} : TTC inférieur à la tranche précédente`);
    });
    if (cat.basis === "payloadKg" || cat.basis === "engineCc") {
      const max = cat.basis === "payloadKg" ? b.maxKg : b.maxCc;
      const last = bi === cat.bands.length - 1;
      if (last ? max !== null : !(max > prevMax)) errors.push(`${b.id} : borne supérieure invalide (${max})`);
      prevMax = max;
    }
    if (cat.basis === "fiscalPower") {
      for (const f of ["essence", "diesel"]) {
        const rg = b[f];
        if (!Array.isArray(rg) || rg.length !== 2) { errors.push(`${b.id} : tranche ${f} manquante`); continue; }
        const prev = bi > 0 ? cat.bands[bi - 1][f] : [0, 0];
        if (rg[0] !== prev[1] + 1) errors.push(`${b.id} : la tranche ${f} doit commencer à ${prev[1] + 1} CV`);
        if (bi === cat.bands.length - 1 ? rg[1] !== null : !(rg[1] >= rg[0])) errors.push(`${b.id} : tranche ${f} invalide`);
      }
    }
  });
  if (active && !cat.months.length) errors.push(`${cat.id} : aucune durée`);
}

const active = src.categories.map((c) => expandCategory(c, src.categories));
const inactive = (src.inactive || []).map((c) => expandCategory(c, src.categories));
active.forEach((c) => validate(c, { active: true }));
inactive.forEach((c) => validate(c, { active: false }));

const ids = new Set();
for (const c of active) for (const b of c.bands) { if (ids.has(b.id)) errors.push(`identifiant en double : ${b.id}`); ids.add(b.id); }

if (warnings.length) {
  console.log(`Écarts signalés (${warnings.length}) — la fiche imprimée fait foi :`);
  for (const w of warnings) console.log("  · " + w);
}
if (errors.length) {
  console.error(`\n${errors.length} erreur(s) bloquante(s) :`);
  for (const e of errors) console.error("  ✗ " + e);
  process.exit(1);
}

/* ---------- sérialisation compacte (tableaux de nombres sur une ligne) ---------- */
function fmt(v, ind = "") {
  if (Array.isArray(v)) {
    if (v.every((x) => typeof x === "number" || x === null)) return "[" + v.map((x) => JSON.stringify(x)).join(", ") + "]";
    return "[\n" + v.map((x) => ind + "  " + fmt(x, ind + "  ")).join(",\n") + "\n" + ind + "]";
  }
  if (v && typeof v === "object") {
    const keys = Object.keys(v).filter((k) => v[k] !== undefined);
    return "{\n" + keys.map((k) => ind + "  " + (/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)) + ": " + fmt(v[k], ind + "  ")).join(",\n") + "\n" + ind + "}";
  }
  return JSON.stringify(v);
}

const book = {
  version: src.version,
  currency: src.currency,
  insurer: src.insurer,
  coefficients: rules.shortTermCoefficients,
  categories: active,
};
const banner = (from) => `Fichier GÉNÉRÉ par assur-chap/scripts/sync-tarifs.mjs à partir de
   assur-chap/data/tarifs-amas.json (grilles officielles Amas Assurances).
   Ne pas modifier à la main : modifier le JSON puis relancer le script.${from}`;

const protoJs = `/* ${banner("")} */
(function (global) {
  "use strict";
  global.AMAS_TARIFS = ${fmt(book, "  ")};
})(typeof window !== "undefined" ? window : globalThis);
`;

const tsTypes = `export type TariffCategoryId = "vp" | "tpc" | "tpm" | "cyclo";
export type TariffBasis = "fiscalPower" | "payloadKg" | "engineCc";
export type TariffRowKey = "rc" | "dr" | "ipt" | "nette" | "acc" | "taxe" | "cedeao" | "fga" | "ttc";
export interface TariffBand {
  id: string;
  label: string;
  /** Tranche de puissance fiscale [min, max] (max null = sans limite) */
  essence?: [number, number | null];
  diesel?: [number, number | null];
  /** Charge utile maximale en kg (null = au-delà) */
  maxKg?: number | null;
  /** Cylindrée maximale en cm³ (null = au-delà) */
  maxCc?: number | null;
  /** Lignes de la fiche, une valeur par durée (ordre de \`months\`) */
  rows: Record<TariffRowKey, number[]>;
}
export interface TariffCategory {
  id: TariffCategoryId;
  label: string;
  short: string;
  description?: string;
  basis: TariffBasis;
  months: number[];
  bands: TariffBand[];
}
export interface TariffBook {
  version: string;
  currency: string;
  insurer: { id: string; name: string };
  coefficients: Record<string, number>;
  categories: TariffCategory[];
}
`;
const ts = `/* ${banner("")} */
${tsTypes}
export const TARIFS: TariffBook = ${fmt(book)};
`;

const outputs = [[OUT.proto, protoJs], [OUT.edge, ts], [OUT.next, ts]];
const check = process.argv.includes("--check");
let stale = 0;
for (const [file, content] of outputs) {
  const rel = relative(ROOT, file);
  const cur = existsSync(file) ? readFileSync(file, "utf8") : null;
  if (check) {
    if (cur !== content) { console.error(`✗ ${rel} n'est pas à jour`); stale++; }
    else console.log(`✓ ${rel}`);
  } else if (cur !== content) {
    writeFileSync(file, content);
    console.log(`écrit  ${rel}`);
  } else console.log(`à jour ${rel}`);
}
const nb = active.reduce((a, c) => a + c.bands.length, 0);
console.log(`\n${active.length} catégories, ${nb} tranches, ${active.reduce((a, c) => a + c.bands.length * c.months.length, 0)} tarifs contrôlés.`);
if (stale) process.exit(1);
