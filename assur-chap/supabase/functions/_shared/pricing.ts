// ============================================================================
// Moteur de tarification côté serveur : source de vérité du montant à payer.
// Les montants viennent des grilles officielles Amas (tarifs-data.ts, généré
// depuis assur-chap/data/tarifs-amas.json) : la fiche imprimée fait foi, aucun
// montant n'est recalculé. On choisit seulement la tranche à partir de la carte
// grise (catégorie, puissance fiscale et énergie, charge utile ou cylindrée),
// puis on lit la colonne de la durée demandée.
// Même logique que assur-chap/js/pricing.js et assur-chap-web/src/lib/pricing.ts.
// ============================================================================
import { TARIFS, type TariffBand, type TariffCategory, type TariffCategoryId, type TariffRowKey } from "./tarifs-data.ts";

export const INSURER = TARIFS.insurer; // { id: "amas", name: "Amas Assurances" }
export const COVERAGE = { code: "tiers", name: "Responsabilité civile" } as const;
export const TARIFF_VERSION = TARIFS.version;
export const ROWS: TariffRowKey[] = ["rc", "dr", "ipt", "nette", "acc", "taxe", "cedeao", "fga", "ttc"];

/** Colonnes utiles d'une ligne public.vehicles */
export interface VehicleRow {
  tariff_category?: string | null;
  fiscal_power?: number | string | null;
  fuel?: string | null;
  payload_kg?: number | string | null;
  engine_cc?: number | string | null;
}

export interface TariffSnapshot {
  category: TariffCategoryId;
  categoryLabel: string;
  bandId: string;
  bandLabel: string;
  months: number;
  rows: Record<TariffRowKey, number>;
  version: string;
}

export type Quote =
  | ({ ok: true; price: number } & TariffSnapshot)
  | { ok: false; error: string };

const CATS = new Map<string, TariffCategory>(TARIFS.categories.map((c) => [c.id, c]));

export function category(id: string | null | undefined): TariffCategory | null {
  return CATS.get(String(id ?? "vp")) ?? null;
}

function toInt(v: unknown): number | null {
  const n = typeof v === "number" ? Math.round(v) : parseInt(String(v ?? "").replace(/[\s\u00a0\u202f]/g, ""), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Diesel (gasoil, gazole, « GO ») -> grille diesel ; essence, hybride, électrique -> grille essence */
export function fuelKey(fuel: unknown): "essence" | "diesel" {
  const f = String(fuel ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  return /diesel|gasoil|gazole|^go$/.test(f) ? "diesel" : "essence";
}

/** Tranche de la fiche correspondant au véhicule */
export function band(v: VehicleRow): { ok: true; category: TariffCategory; band: TariffBand } | { ok: false; error: string } {
  const cat = category(v.tariff_category);
  if (!cat) return { ok: false, error: "Catégorie de véhicule inconnue" };
  let b: TariffBand | undefined;
  if (cat.basis === "fiscalPower") {
    const cv = toInt(v.fiscal_power);
    if (!cv) return { ok: false, error: "Puissance fiscale du véhicule manquante" };
    const key = fuelKey(v.fuel);
    b = cat.bands.find((x) => {
      const r = x[key];
      return !!r && cv >= r[0] && (r[1] == null || cv <= r[1]);
    });
  } else if (cat.basis === "payloadKg") {
    const kg = toInt(v.payload_kg);
    if (!kg) return { ok: false, error: "Charge utile du véhicule manquante" };
    b = cat.bands.find((x) => x.maxKg == null || kg <= x.maxKg);
  } else {
    const cc = toInt(v.engine_cc);
    if (!cc) return { ok: false, error: "Cylindrée du véhicule manquante" };
    b = cat.bands.find((x) => x.maxCc == null || cc <= x.maxCc);
  }
  if (!b) return { ok: false, error: "Aucune tranche de la grille ne correspond à ce véhicule" };
  return { ok: true, category: cat, band: b };
}

/** Durées proposées pour le véhicule (en mois) */
export function durations(v: VehicleRow): number[] {
  return (category(v.tariff_category) ?? CATS.get("vp")!).months.slice();
}

/** Devis Amas pour un véhicule et une durée : montants lus dans la fiche */
export function quote(v: VehicleRow, months: number): Quote {
  const sel = band(v);
  if (!sel.ok) return sel;
  const { category: cat, band: b } = sel;
  const i = cat.months.indexOf(months);
  if (i < 0) return { ok: false, error: `Durées proposées pour cette catégorie : ${cat.months.join(", ")} mois` };
  const rows = {} as Record<TariffRowKey, number>;
  for (const k of ROWS) rows[k] = Number(b.rows[k][i]);
  if (!Number.isInteger(rows.ttc) || rows.ttc < 100) return { ok: false, error: "Tarif indisponible pour ce véhicule" };
  return {
    ok: true,
    price: rows.ttc,
    category: cat.id,
    categoryLabel: cat.label,
    bandId: b.id,
    bandLabel: b.label,
    months,
    rows,
    version: TARIFS.version,
  };
}

/** Résumé conservé avec le devis, le paiement et le contrat */
export function snapshot(q: Quote): TariffSnapshot | null {
  if (!q.ok) return null;
  const { category, categoryLabel, bandId, bandLabel, months, rows, version } = q;
  return { category, categoryLabel, bandId, bandLabel, months, rows, version };
}

/** Garanties incluses (l'IPT ne figure que sur la fiche des voitures particulières) */
export function guarantees(rows?: Partial<Record<TariffRowKey, number>> | null): string[] {
  const g = ["Responsabilité civile", "Défense et recours"];
  if (rows && Number(rows.ipt) > 0) g.push("Individuelle personnes transportées");
  return g;
}
