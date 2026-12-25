// ============================================================================
// Edge Function : generate-contract-pdf
// Génère l'attestation d'assurance PDF (QR de vérification dessiné localement)
// et la range dans le bucket privé "contracts". Met à jour contracts.pdf_url.
//
// Appelants autorisés :
//   - le webhook de paiement, la vente au guichet et les tâches serveur (appel interne) ;
//   - le titulaire du contrat, seulement si le PDF manque encore ;
//   - l'équipe active, pour les clients de sa portée (régénération).
// L'assuré est le nom de la fiche client (un client du guichet n'a pas de
// compte en ligne). Un contrat « repris » (souscrit ailleurs, suivi ici pour
// son échéance) n'a pas d'attestation Amas.
// Assureur imprimé : Amas Assurances (nom de l'agence). Le nom de la compagnie
// partenaire n'apparaît que si l'agence l'a activé dans ses paramètres.
// Avant : n'importe qui muni de la clé publique pouvait viser n'importe quel
// contrat, et le lien de vérification partait chez un service tiers de QR code.
// ============================================================================
import { json, withCors } from "../_shared/cors.ts";
import { readJson } from "../_shared/http.ts";
import { inScope, isInternal, isUuid, staffOf } from "../_shared/auth.ts";
import { rateLimit } from "../_shared/ratelimit.ts";
import { qrMatrix } from "../_shared/qr.ts";
import { adminClient, getUser } from "../_shared/supabase.ts";
import { COVERAGE, INSURER, category, guarantees } from "../_shared/pricing.ts";
import { PDFDocument, type PDFFont, type PDFPage, StandardFonts, rgb } from "https://esm.sh/pdf-lib@1.17.1";

const BRAND = rgb(0.106, 0.259, 0.631); // #1B42A1 bleu royal (logo)
const ACCENT = rgb(0, 0.506, 0.831); // #0081D4 bleu ciel (logo)
const INK = rgb(0.043, 0.102, 0.239); // #0B1A3D
const MUTED = rgb(0.5, 0.55, 0.58);
const nfmt = (n: number) => new Intl.NumberFormat("fr-FR").format(Math.round(n));
const fmt = (n: number) => nfmt(n) + " FCFA";
const FUEL_LABEL: Record<string, string> = { essence: "Essence", diesel: "Diesel", hybride: "Hybride", electrique: "Électrique" };

type Tariff = { category?: string; categoryLabel?: string; bandLabel?: string; months?: number; rows?: Record<string, number> };
type VehicleInfo = { fiscal_power?: number | null; fuel?: string | null; payload_kg?: number | null; engine_cc?: number | null } | null;

// Critère de la fiche qui a choisi la tranche : puissance, charge utile ou cylindrée
function criterion(t: Tariff | null, v: VehicleInfo): [string, string] | null {
  const cat = category(t?.category);
  if (!cat || !v) return null;
  if (cat.basis === "fiscalPower" && v.fiscal_power) {
    return ["Puissance fiscale", `${v.fiscal_power} CV · ${FUEL_LABEL[String(v.fuel ?? "")] ?? "Essence"}`];
  }
  if (cat.basis === "payloadKg" && v.payload_kg) return ["Charge utile", `${nfmt(v.payload_kg)} kg`];
  if (cat.basis === "engineCc" && v.engine_cc) return ["Cylindrée", `${nfmt(v.engine_cc)} cm³`];
  return null;
}

// Les polices standard du PDF (WinAnsi) ne savent pas écrire tous les caractères :
// l'espace fine insécable des montants français (« 60 000 ») faisait échouer
// toute la génération. On remplace ou on simplifie ce qui n'est pas écrivable.
const SPACES = new Set([0x202f, 0x00a0, 0x2007, 0x2009]);
function writable(font: PDFFont, s: unknown): string {
  const ok = new Set(font.getCharacterSet());
  const isMark = (c: string) => {
    const cp = c.codePointAt(0) ?? 0;
    return cp >= 0x300 && cp <= 0x36f;
  };
  return [...String(s ?? "")]
    .map((ch) => {
      const cp = ch.codePointAt(0) ?? 0;
      if (SPACES.has(cp)) return " ";
      if (ok.has(cp)) return ch;
      const base = [...ch.normalize("NFD")].filter((c) => !isMark(c)).join("");
      return base && [...base].every((c) => ok.has(c.codePointAt(0) ?? 0)) ? base : "?";
    })
    .join("");
}

function drawQr(page: PDFPage, text: string, x: number, y: number, size: number) {
  const q = qrMatrix(text, "M");
  const margin = 2;
  const cell = size / (q.size + margin * 2);
  page.drawRectangle({ x, y, width: size, height: size, color: rgb(1, 1, 1) });
  for (let r = 0; r < q.size; r++) {
    let c = 0;
    while (c < q.size) {
      if (!q.modules[r][c]) {
        c++;
        continue;
      }
      const start = c;
      while (c < q.size && q.modules[r][c]) c++;
      page.drawRectangle({
        x: x + (start + margin) * cell,
        y: y + size - (r + margin + 1) * cell,
        width: (c - start) * cell,
        height: cell + 0.05, // évite les fines lignes blanches entre rangées
        color: INK,
      });
    }
  }
}

Deno.serve(withCors("generate-contract-pdf", async (req) => {
  const body = await readJson(req, 10_000);
  if (body instanceof Response) return body;
  const contractId = body.contractId;
  if (!isUuid(contractId)) return json({ error: "Contrat invalide" }, 400);

  // Qui appelle ?
  let callerId: string | null = null;
  if (!isInternal(req)) {
    const user = await getUser(req.headers.get("Authorization"));
    if (!user) return json({ error: "Non authentifié" }, 401);
    callerId = user.id;
  }

  const sb = adminClient();
  const { data: c } = await sb.from("contracts").select("*").eq("id", contractId).maybeSingle();
  if (!c) return json({ error: "Contrat introuvable" }, 404);

  // Fiche client du contrat (assuré, gestionnaire) ; à défaut, le compte en ligne
  const [{ data: cl }, { data: u }] = await Promise.all([
    c.client_id
      ? sb.from("clients").select("id, full_name, phone, agent_id").eq("id", c.client_id).maybeSingle()
      : Promise.resolve({ data: null }),
    c.user_id
      ? sb.from("users").select("full_name, phone").eq("id", c.user_id).maybeSingle()
      : Promise.resolve({ data: null }),
  ]);
  // Dossier du PDF : celui du compte en ligne, sinon celui de la fiche client
  const folder = String(c.user_id ?? c.client_id ?? "");
  const filed = typeof c.pdf_url === "string"
    && [c.user_id, c.client_id].some((id) => id && c.pdf_url.startsWith(`${id}/`));

  if (callerId) {
    const owner = c.user_id === callerId;
    const staff = owner ? null : await staffOf(callerId);
    // 404 plutôt que 403 : on ne confirme pas l'existence du contrat d'un autre
    if (!owner && !(staff && (staff.scope === "all" || inScope(staff, cl)))) return json({ error: "Contrat introuvable" }, 404);
    // Le titulaire ne régénère pas : il reçoit le PDF déjà rangé dans son dossier
    if (owner && filed) return json({ ok: true, path: c.pdf_url });
    if (!["active", "expired"].includes(c.status)) return json({ error: "Ce contrat n'est pas encore émis" }, 409);
    const limited = await rateLimit(`pdf:${callerId}`, staff ? 60 : 10, 600);
    if (limited) return limited;
  }
  if (c.channel === "reprise") {
    return json({ error: "Ce contrat a été souscrit ailleurs : son attestation est celle remise à la souscription." }, 409);
  }
  if (!folder) return json({ error: "Contrat sans titulaire" }, 409);

  const [{ data: v }, { data: ic }, { data: settings }] = await Promise.all([
    sb.from("vehicles").select("brand, model, year, plate, vin, fiscal_power, fuel, payload_kg, engine_cc").eq("id", c.vehicle_id).maybeSingle(),
    sb.from("insurance_companies").select("name").eq("id", c.company_id).maybeSingle(),
    sb.from("app_settings").select("agency, company_name, company_on_docs").eq("id", true).maybeSingle(),
  ]);
  // Même règle que la vérification publique (verify_contract, migration 0014)
  const agencyName = String((settings?.agency as { name?: unknown } | null)?.name ?? "").trim();
  const partner = settings?.company_on_docs === true ? String(settings?.company_name ?? "").trim() : "";
  const insurer = partner || agencyName || ic?.name || INSURER.name;
  const insured = { name: cl?.full_name ?? u?.full_name ?? "", phone: cl?.phone ?? u?.phone ?? "-" };

  // Page de vérification : /verify sur le site Next.js (VERIFY_URL pour la changer)
  const verifyBase = Deno.env.get("VERIFY_URL") ?? `${(Deno.env.get("APP_URL") ?? "").replace(/\/+$/, "")}/verify`;
  const verifyUrl = `${verifyBase}?n=${encodeURIComponent(c.contract_number)}&t=${encodeURIComponent(c.verify_token)}`;
  const signedAt = c.signed_at ? new Date(c.signed_at) : new Date();

  const pdf = await PDFDocument.create();
  pdf.setTitle(`Attestation ${c.contract_number}`);
  pdf.setAuthor("Amas Assurances");
  const page = pdf.addPage([595, 842]); // A4
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const text = (s: unknown, opts: { x: number; y: number; size: number; font: PDFFont; color: ReturnType<typeof rgb> }) =>
    page.drawText(writable(opts.font, s), opts);

  // En-tête
  page.drawRectangle({ x: 0, y: 762, width: 595, height: 80, color: BRAND });
  text("AMAS ASSURANCES", { x: 40, y: 805, size: 22, font: bold, color: rgb(1, 1, 1) });
  text("Attestation d'assurance automobile", { x: 40, y: 783, size: 11, font, color: rgb(0.86, 0.9, 0.98) });
  page.drawRectangle({ x: 40, y: 740, width: 120, height: 4, color: ACCENT });

  // Fiche Amas appliquée au moment du paiement (contrats émis depuis la migration 0012)
  const tariff = (c.tariff_detail ?? null) as Tariff | null;
  const crit = criterion(tariff, v);
  // Les 5 premières lignes sont à côté du QR code : valeurs courtes uniquement
  const rows: ([string, string] | null)[] = [
    ["N° de contrat", c.contract_number],
    ["Assureur", insurer],
    ["Garantie", c.coverage_name ?? COVERAGE.name],
    ["Assuré", insured.name],
    ["Téléphone", insured.phone],
    ["Véhicule", [v?.brand, v?.model].filter(Boolean).join(" ") + (v?.year ? ` (${v.year})` : "")],
    ["Immatriculation", v?.plate ?? ""],
    ["N° de châssis", v?.vin ?? "-"],
    tariff?.categoryLabel ? ["Catégorie", tariff.categoryLabel] : null,
    crit,
    tariff?.bandLabel ? ["Tranche tarifaire", tariff.bandLabel] : null,
    ["Garanties incluses", guarantees(tariff?.rows).join(" · ")],
    ["Prime payée (TTC)", `${fmt(Number(c.premium))} · ${c.duration_months} mois`],
    ["Prise d'effet", String(c.start_date)],
    ["Échéance", String(c.end_date)],
  ];
  let y = 700;
  for (const row of rows) {
    if (!row) continue;
    const [k, val] = row;
    text(k.toUpperCase(), { x: 40, y, size: 8, font, color: MUTED });
    // Valeur longue (liste des garanties) : police réduite pour tenir dans la page
    const width = bold.widthOfTextAtSize(writable(bold, val), 12);
    const size = width > 515 ? Math.max(8, Math.floor((12 * 515) / width)) : 12;
    text(val, { x: 40, y: y - 14, size, font: bold, color: rgb(0.07, 0.1, 0.11) });
    y -= 38;
  }

  // QR de vérification, dessiné ici même (aucun service tiers)
  drawQr(page, verifyUrl, 410, 540, 140);
  text("Vérification du contrat", { x: 410, y: 528, size: 8, font, color: MUTED });
  text(`Code : ${c.verify_token}`, { x: 410, y: 514, size: 9, font: bold, color: BRAND });

  // Pied de page
  text("Signé électroniquement et horodaté le " + signedAt.toLocaleString("fr-FR"), { x: 40, y: 70, size: 8, font, color: MUTED });
  text("Amas Assurances — L'assurance auto digitale de l'Afrique francophone", { x: 40, y: 56, size: 8, font, color: MUTED });

  const bytes = await pdf.save();
  const path = `${folder}/${c.contract_number}.pdf`;
  const up = await sb.storage.from("contracts").upload(path, bytes, { contentType: "application/pdf", upsert: true });
  if (up.error) {
    console.error("generate-contract-pdf: upload", up.error.message);
    return json({ error: "Enregistrement du PDF impossible. Réessayez dans un instant." }, 500);
  }
  await sb.from("contracts").update({ pdf_url: path, signed_at: signedAt.toISOString() }).eq("id", contractId);

  // Lien court (1 h) : le site recrée un lien à chaque téléchargement
  const { data: signed } = await sb.storage.from("contracts").createSignedUrl(path, 3600);
  return json({ ok: true, path, signed_url: signed?.signedUrl });
}));
