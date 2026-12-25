// ============================================================================
// Edge Function : cinetpay-initiate
// Initialise un paiement CinetPay pour l'assurance d'un véhicule, crée le devis
// et la ligne payment (pending), puis renvoie l'URL de paiement.
// Amas Assurances est le seul assureur : le navigateur n'envoie que le véhicule
// et la durée ; le montant est lu ici dans la grille officielle Amas (tranche
// choisie d'après la carte grise enregistrée), jamais repris du navigateur.
// Entrées vérifiées une à une ; 10 paiements lancés max. par 10 min et par compte.
// Un véhicule ne porte jamais deux contrats sur la même période : le paiement
// d'un renouvellement n'est proposé que dans les 60 jours qui précèdent
// l'échéance, et le nouveau contrat prend effet le lendemain de celle-ci.
// ============================================================================
import { json, withCors } from "../_shared/cors.ts";
import { fetchT, readJson } from "../_shared/http.ts";
import { isUuid } from "../_shared/auth.ts";
import { RENEW_WINDOW, addDays, frDate, lastDay, today as todayYmd } from "../_shared/dates.ts";
import { rateLimit } from "../_shared/ratelimit.ts";
import { adminClient, getUser } from "../_shared/supabase.ts";
import { COVERAGE, INSURER, quote as tariffQuote, snapshot } from "../_shared/pricing.ts";

const CINETPAY_API = "https://api-checkout.cinetpay.com/v2/payment";
const PROVIDERS = ["cinetpay", "paydunya", "orange", "mtn", "moov", "wave", "visa", "mastercard"];

Deno.serve(withCors("cinetpay-initiate", async (req) => {
  const user = await getUser(req.headers.get("Authorization"));
  if (!user) return json({ error: "Non authentifié" }, 401);

  const body = await readJson(req, 10_000);
  if (body instanceof Response) return body;
  // companyId / coverage d'anciens clients sont ignorés : Amas, responsabilité civile
  const { vehicleId } = body;
  const months = Number(body.months);
  const provider = body.provider == null ? "cinetpay" : String(body.provider);
  const phone = typeof body.phone === "string" ? body.phone.replace(/[\s().-]/g, "") : "";

  if (!isUuid(vehicleId)) return json({ error: "Véhicule invalide" }, 400);
  if (!Number.isInteger(months) || months < 1 || months > 12) return json({ error: "Durée invalide (de 1 à 12 mois)" }, 400);
  if (!PROVIDERS.includes(provider)) return json({ error: "Moyen de paiement invalide" }, 400);
  const customerPhone = /^\+?[0-9]{8,15}$/.test(phone) ? phone : "";

  // Stoppe les rafales de devis et de paiements fictifs
  const limited = await rateLimit(`pay:${user.id}`, 10, 600, "Trop de paiements lancés. Réessayez dans quelques minutes.");
  if (limited) return limited;

  const sb = adminClient();
  const { data: vehicle } = await sb
    .from("vehicles")
    .select("id, tariff_category, fiscal_power, fuel, payload_kg, engine_cc")
    .eq("id", vehicleId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!vehicle) return json({ error: "Véhicule introuvable" }, 404);

  // Garantie en cours : la base donne l'échéance la plus lointaine et la date
  // d'effet du prochain contrat (migration 0014).
  const { data: coverRows, error: coverErr } = await sb.rpc("next_contract_start", { p_vehicle: vehicleId });
  if (coverErr) {
    console.error("cinetpay-initiate: date d'effet (migration 0014 appliquée ?)", coverErr.message);
    return json({ error: "La souscription est momentanément indisponible. Réessayez plus tard." }, 503);
  }
  const cover = (Array.isArray(coverRows) ? coverRows[0] : coverRows) as
    | { start_date?: string | null; covered_until?: string | null }
    | null;
  const today = todayYmd();
  const startDate = typeof cover?.start_date === "string" ? cover.start_date : today;
  const coveredUntil = typeof cover?.covered_until === "string" ? cover.covered_until : null;
  if (coveredUntil && coveredUntil > addDays(today, RENEW_WINDOW)) {
    return json({
      error: `Ce véhicule est déjà assuré jusqu'au ${frDate(coveredUntil)}. Le renouvellement s'ouvre ${RENEW_WINDOW} jours avant l'échéance.`,
      code: "deja_assure", covered_until: coveredUntil,
    }, 409);
  }

  // Même immatriculation déjà assurée sur une autre fiche (migration 0017) : on
  // n'encaisse pas deux fois le même véhicule. Contrôle complémentaire : s'il
  // est indisponible, la souscription continue.
  const { data: twinEnd, error: twinErr } = await sb.rpc("plate_cover_conflict", {
    p_vehicle: vehicleId, p_start: startDate, p_end: lastDay(startDate, months),
  });
  if (twinErr) console.error("cinetpay-initiate: contrôle d'immatriculation (migration 0017 appliquée ?)", twinErr.message);
  else if (twinEnd) {
    return json({
      error: "Ce véhicule est déjà assuré chez Amas Assurances sur un autre dossier. Contactez-nous avant de payer : nous mettrons votre contrat à jour.",
      code: "immatriculation_assuree",
    }, 409);
  }

  // Tarif autoritaire : tranche et durée lues dans la grille officielle Amas
  const q = tariffQuote(vehicle, months);
  if (!q.ok) return json({ error: q.error }, 400);
  const amount = q.price;
  const tariff = snapshot(q);

  const { data: company } = await sb
    .from("insurance_companies")
    .select("id, is_active")
    .eq("slug", INSURER.id)
    .maybeSingle();
  if (!company?.is_active) {
    console.error("cinetpay-initiate: compagnie Amas absente ou inactive (migration 0012 appliquée ?)");
    return json({ error: "La souscription est momentanément indisponible. Réessayez plus tard." }, 503);
  }
  const { data: plan } = await sb
    .from("insurance_plans")
    .select("id, name")
    .eq("company_id", company.id)
    .eq("code", COVERAGE.code)
    .maybeSingle();

  // Devis (snapshot) + paiement pending
  const { data: quote, error: quoteErr } = await sb
    .from("quotes")
    .insert({
      user_id: user.id, vehicle_id: vehicleId, coverage: COVERAGE.code, duration_months: months,
      selected_company_id: company.id, premium: amount, status: "selected", tariff_detail: tariff,
    })
    .select("id")
    .single();
  if (quoteErr || !quote) {
    console.error("cinetpay-initiate: devis", quoteErr?.message);
    return json({ error: "Création du devis impossible. Réessayez." }, 500);
  }

  const txId = `AMAS-${Date.now()}-${crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`;
  const meta = {
    coverage: COVERAGE.code, coverageName: plan?.name ?? COVERAGE.name, months,
    companyId: company.id, planId: plan?.id ?? null, vehicleId, franchise: 0, tariff,
  };
  const { data: payment, error: payErr } = await sb
    .from("payments")
    .insert({
      user_id: user.id, quote_id: quote.id, provider, amount, currency: "XOF",
      transaction_id: txId, status: "pending", raw_payload: meta,
    })
    .select("id")
    .single();
  if (payErr || !payment) {
    console.error("cinetpay-initiate: paiement", payErr?.message);
    return json({ error: "Création du paiement impossible. Réessayez." }, 500);
  }

  const apiKey = Deno.env.get("CINETPAY_API_KEY");
  const siteId = Deno.env.get("CINETPAY_SITE_ID");
  const appUrl = (Deno.env.get("APP_URL") ?? "").replace(/\/+$/, "");
  const notifyUrl = `${Deno.env.get("SUPABASE_URL")}/functions/v1/cinetpay-webhook`;
  // Retour après paiement : page Contrats du site Next.js (PAYMENT_RETURN_URL pour la changer)
  const returnUrl = Deno.env.get("PAYMENT_RETURN_URL") ?? `${appUrl}/app/contracts`;

  if (!apiKey || !siteId) {
    return json({
      simulated: true, payment_id: payment.id, transaction_id: txId, amount, tariff, start_date: startDate,
      message: "Paiement en mode simulation (clés CinetPay non configurées).",
    });
  }

  let out: { code?: string; data?: { payment_url?: string } } | null = null;
  try {
    const res = await fetchT(CINETPAY_API, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apikey: apiKey, site_id: siteId, transaction_id: txId, amount, currency: "XOF",
        // Texte sans accents ni caractères spéciaux (exigence CinetPay)
        description: `Assurance auto Amas RC ${months} mois`, notify_url: notifyUrl, return_url: returnUrl,
        channels: "ALL", customer_phone_number: customerPhone,
        metadata: JSON.stringify({ payment_id: payment.id }),
      }),
    });
    out = await res.json();
  } catch (e) {
    console.error("cinetpay-initiate: CinetPay", e);
  }
  const url = out?.data?.payment_url ?? "";
  if (out?.code !== "201" || !/^https:\/\//i.test(url)) {
    // Le détail de CinetPay reste dans les journaux
    console.error("cinetpay-initiate: réponse CinetPay", JSON.stringify(out)?.slice(0, 500));
    await sb.from("payments").update({ status: "failed" }).eq("id", payment.id);
    return json({ error: "Le service de paiement est indisponible. Réessayez dans un instant." }, 502);
  }

  await sb.from("payments").update({ raw_payload: { ...meta, init: out } }).eq("id", payment.id);
  return json({ payment_id: payment.id, transaction_id: txId, amount, tariff, start_date: startDate, payment_url: url });
}));
