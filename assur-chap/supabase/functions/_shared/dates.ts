// Dates au format « AAAA-MM-JJ ». Abidjan est à l'heure UTC toute l'année :
// « aujourd'hui » = date UTC du serveur.
const DAY = 86_400_000;

/** Le renouvellement s'ouvre N jours avant l'échéance du contrat en cours. */
export const RENEW_WINDOW = 60;

export const ymd = (d: Date): string => d.toISOString().slice(0, 10);
export const today = (): string => ymd(new Date());
export const addDays = (day: string, n: number): string => ymd(new Date(Date.parse(day + "T00:00:00Z") + n * DAY));
/** « 2026-03-05 » -> « 05/03/2026 ». */
export const frDate = (day: string): string => String(day).slice(0, 10).split("-").reverse().join("/");

/** « AAAA-MM-JJ » réel (refuse le 30 février), sinon null. */
export function parseDay(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(v + "T00:00:00Z");
  return Number.isNaN(d.getTime()) || ymd(d) !== v ? null : v;
}

/** Même jour N mois plus tard ou plus tôt, borné au dernier jour du mois (jamais de débordement). */
export function addMonths(day: string, n: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return ymd(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, last))));
}

/** Dernier jour de garantie, comme la base (set_contract_dates) : effet + N mois - 1 jour. */
export const lastDay = (start: string, months: number): string => addDays(addMonths(start, months), -1);

/** Nombre de jours de `from` à `to` (négatif si `to` est passé). */
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to + "T00:00:00Z") - Date.parse(from + "T00:00:00Z")) / DAY);

/** Message de la base « deux contrats sur la même période » (trigger contracts_no_overlap) :
 *  même véhicule (« déjà assuré du ») ou même immatriculation sur une autre fiche (« déjà assurée du »). */
export const isOverlap = (e: { code?: string; message?: string } | null | undefined): boolean =>
  e?.code === "P0001" && /déjà assurée? du/.test(e.message ?? "");
