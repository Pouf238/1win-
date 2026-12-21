// ==========================================================================
// Amas Assurances — Moteur de tarification
// Les montants viennent des grilles officielles Amas (tarifs-data.ts, généré
// depuis assur-chap/data/tarifs-amas.json) : la fiche imprimée fait foi, aucun
// montant n'est recalculé. Le moteur choisit seulement la tranche à partir de
// la carte grise (catégorie, puissance fiscale et énergie, charge utile ou
// cylindrée) puis lit la colonne de la durée demandée.
// Même logique que assur-chap/js/pricing.js et le serveur
// (assur-chap/supabase/functions/_shared/pricing.ts), qui fixe le montant payé.
// ==========================================================================
import { TARIFS, type TariffBand, type TariffCategory, type TariffCategoryId, type TariffRowKey } from "./tarifs-data";
import type { QuoteResult, TariffQuote, TariffSnapshot, Vehicle } from "./types";

export const INSURER = { id: "amas", name: "Amas Assurances", accent: "#1B42A1" } as const;
export const COVERAGE = { id: "tiers", name: "Responsabilité civile", short: "RC" } as const;
export const TARIFF_VERSION = TARIFS.version;
export const CATEGORIES: TariffCategory[] = TARIFS.categories;
export const ROWS: TariffRowKey[] = ["rc", "dr", "ipt", "nette", "acc", "taxe", "cedeao", "fga", "ttc"];
export const ROW_LABELS: Record<TariffRowKey, string> = {
  rc: "Prime responsabilité civile",
  dr: "Défense et recours",
  ipt: "Individuelle personnes transportées",
  nette: "Prime nette",
  acc: "Accessoires",
  taxe: "Taxe (14,5 %)",
  cedeao: "CEDEAO",
  fga: "FGA (2 %)",
  ttc: "Prime TTC",
};

/** Choix du formulaire véhicule (libellés courts, lisibles sur mobile) */
export const CAT_OPTIONS: { id: TariffCategoryId; label: string }[] = [
  { id: "vp", label: "Voiture particulière" },
  { id: "tpc", label: "Utilitaire ou camion (TPC)" },
  { id: "tpm", label: "Transport de marchandises (TPM)" },
  { id: "cyclo", label: "Deux-roues (moto, scooter)" },
];

/** Données de la carte grise utiles au tarif */
export interface TariffInput {
  category?: string | null;
  power?: number | string | null;
  fuel?: string | null;
  payloadKg?: number | string | null;
  grossWeightKg?: number | string | null;
  emptyWeightKg?: number | string | null;
  engineCc?: number | string | null;
}

const CATS = new Map<string, TariffCategory>(CATEGORIES.map((c) => [c.id, c]));
const VP = CATS.get("vp") as TariffCategory;

export function category(id: string | null | undefined): TariffCategory | null {
  return CATS.get(String(id ?? "")) ?? null;
}

export function categoryOf(v: TariffInput | null | undefined): TariffCategory | null {
  return category(v?.category || "vp");
}

/** Entier positif lu dans un champ (« 2 500 », « 1.500 », 8) ou null */
export function toInt(v: unknown): number | null {
  if (v == null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) && v > 0 ? Math.round(v) : null;
  const s = String(v).replace(/[\s\u00a0\u202f]/g, "").replace(/,\d*$/, "").replace(/\.(?=\d{3}(\D|$))/g, "");
  const n = parseInt(s, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Diesel (gasoil, gazole, « GO ») -> grille diesel ; essence, hybride, électrique -> grille essence */
export function fuelKey(fuel: unknown): "essence" | "diesel" {
  const f = String(fuel ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  return /diesel|gasoil|gazole|^go$/.test(f) ? "diesel" : "essence";
}

/** Charge utile : CU de la carte grise, sinon PTAC − poids à vide */
export function payloadOf(v: TariffInput | null | undefined): number | null {
  const cu = toInt(v?.payloadKg);
  if (cu) return cu;
  const ptac = toInt(v?.grossWeightKg);
  const pv = toInt(v?.emptyWeightKg);
  return ptac && pv && ptac > pv ? ptac - pv : null;
}

type BandResult =
  | { ok: true; category: TariffCategory; band: TariffBand; value: number }
  | { ok: false; category?: TariffCategory; missing: string[]; message: string };

/** Tranche de la fiche correspondant au véhicule */
export function band(v: TariffInput): BandResult {
  const cat = categoryOf(v);
  if (!cat) return { ok: false, missing: ["category"], message: "Choisissez la catégorie du véhicule." };
  let b: TariffBand | undefined;
  let value: number | null;
  if (cat.basis === "fiscalPower") {
    value = toInt(v.power);
    if (!value) return { ok: false, category: cat, missing: ["power"], message: "Indiquez la puissance fiscale (CV) inscrite sur la carte grise." };
    const key = fuelKey(v.fuel);
    const cv = value;
    b = cat.bands.find((x) => {
      const r = x[key];
      return !!r && cv >= r[0] && (r[1] == null || cv <= r[1]);
    });
  } else if (cat.basis === "payloadKg") {
    value = payloadOf(v);
    if (!value) return { ok: false, category: cat, missing: ["payloadKg"], message: "Indiquez la charge utile en kg (PTAC moins poids à vide, sur la carte grise)." };
    const kg = value;
    b = cat.bands.find((x) => x.maxKg == null || kg <= x.maxKg);
  } else {
    value = toInt(v.engineCc);
    if (!value) return { ok: false, category: cat, missing: ["engineCc"], message: "Indiquez la cylindrée (cm³) inscrite sur la carte grise." };
    const cc = value;
    b = cat.bands.find((x) => x.maxCc == null || cc <= x.maxCc);
  }
  if (!b) return { ok: false, category: cat, missing: [], message: "Aucune tranche de la grille ne correspond à ce véhicule." };
  return { ok: true, category: cat, band: b, value };
}

export function durationLabel(m: number): string {
  return m + " mois";
}

/** Durées proposées (en mois) pour la catégorie du véhicule */
export function durations(v: TariffInput | null | undefined): number[] {
  return (categoryOf(v) ?? VP).months.slice();
}

/** Durée proposée par défaut : 12 mois, ou la plus longue de la fiche */
export function defaultMonths(v: TariffInput | null | undefined): number {
  const m = (categoryOf(v) ?? VP).months;
  return m.includes(12) ? 12 : m[m.length - 1];
}

/** Garanties incluses (l'IPT ne figure que sur la fiche des voitures particulières) */
export function guarantees(rows?: Partial<Record<TariffRowKey, number>> | null): string[] {
  const g = ["Responsabilité civile", "Défense et recours"];
  if (rows && Number(rows.ipt) > 0) g.push("Individuelle personnes transportées");
  return g;
}

/** Devis Amas pour un véhicule et une durée : montants lus dans la fiche */
export function quote(v: TariffInput, months?: number): QuoteResult {
  const sel = band(v);
  if (!sel.ok) return { ok: false, missing: sel.missing, message: sel.message };
  const { category: cat, band: b } = sel;
  const m = months || defaultMonths(v);
  const i = cat.months.indexOf(m);
  if (i < 0) return { ok: false, missing: ["months"], message: `Durées proposées pour cette catégorie : ${cat.months.join(", ")} mois.` };
  const rows = {} as Record<TariffRowKey, number>;
  for (const k of ROWS) rows[k] = Number(b.rows[k][i]);
  return {
    ok: true,
    insurerId: INSURER.id,
    insurer: INSURER.name,
    accent: INSURER.accent,
    category: cat.id,
    categoryLabel: cat.label,
    categoryShort: cat.short,
    bandId: b.id,
    bandLabel: b.label,
    months: m,
    durationLabel: durationLabel(m),
    rows,
    price: rows.ttc,
    coverageId: COVERAGE.id,
    coverageName: COVERAGE.name,
    coverageShort: COVERAGE.short,
    guarantees: guarantees(rows),
    tariffVersion: TARIFS.version,
  };
}

/** Toutes les durées de la tranche du véhicule (choix de la durée) */
export function quotes(v: TariffInput): TariffQuote[] {
  const sel = band(v);
  if (!sel.ok) return [];
  return sel.category.months.map((m) => quote(v, m)).filter((q): q is TariffQuote => q.ok);
}

/** Résumé conservé avec le contrat */
export function snapshot(q: QuoteResult): TariffSnapshot | null {
  if (!q.ok) return null;
  return { category: q.category, categoryLabel: q.categoryLabel, bandId: q.bandId, bandLabel: q.bandLabel, months: q.months, rows: q.rows, version: q.tariffVersion };
}

/** Prime TTC de la tranche la moins chère d'une catégorie (« à partir de ») */
export function fromPrice(cat: TariffCategory, months: number): number | null {
  const i = cat.months.indexOf(months);
  return i < 0 ? null : Math.min(...cat.bands.map((b) => b.rows.ttc[i]));
}

/* ---- Lecture de la carte grise -> catégorie tarifaire ----
   Genre national (VP, CTTE, CAM, TRR, MTL, MTT, CL…), type de véhicule et
   usage lus par l'IA. Renvoie "vp" | "tpc" | "tpm" | "cyclo", "tpv" (taxi,
   transport de personnes : pas encore tarifé en ligne) ou null. */
export function categoryFromCard(c: { genre?: string | null; vehicleKind?: string | null; usage?: string | null }): TariffCategoryId | "tpv" | null {
  const g = String(c.genre ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const kind = String(c.vehicleKind ?? "").toLowerCase();
  const usage = String(c.usage ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (/taxi|voyageur|transport de personnes|transport en commun|\btpv\b/.test(usage) || /^(TCP|TCM|BUS|CAR)$/.test(g)) return "tpv";
  if (/^(MTL|MTT|MTT1|MTT2|MOTO|CL|CYCL|CYCLO|CYCLOMOTEUR|SCOOT|TRI|QM)/.test(g) || /deux|moto|cyclo|scooter/.test(kind)) return "cyclo";
  if (/^(CTTE|CAM|CAMION|TRR|TRACT|VASP|VTSU|PLATEAU|BENNE|FOURGON)/.test(g) || /utilitaire|camion|camionnette|pick|fourgon|tracteur/.test(kind))
    return /public|marchandises? (pour|de) (tiers|autrui)|location|fret|tpm/.test(usage) ? "tpm" : "tpc";
  if (g === "VP" || /voiture|tourisme|particulier|berline|4x4|suv/.test(kind)) return "vp";
  return null;
}

function nfmt(n: number): string {
  return Math.round(n).toLocaleString("fr-FR");
}

/** Ce qui fixe le tarif du véhicule : « 8 CV · Essence », « 2 500 kg de charge utile », « 125 cm³ » */
export function vehicleCriterion(v: Pick<Vehicle, "category" | "power" | "fuel" | "payloadKg" | "engineCc">): string {
  const cat = categoryOf(v);
  if (!cat || cat.basis === "fiscalPower") return [v.power ? v.power + " CV" : null, v.fuel || null].filter(Boolean).join(" · ");
  if (cat.basis === "payloadKg") {
    const kg = payloadOf(v);
    return kg ? nfmt(kg) + " kg de charge utile" : "";
  }
  return v.engineCc ? nfmt(v.engineCc) + " cm³" : "";
}

/** Icône de la catégorie */
export function categoryIcon(id: string | null | undefined): "car" | "truck" | "moto" {
  return id === "cyclo" ? "moto" : id === "tpc" || id === "tpm" ? "truck" : "car";
}
