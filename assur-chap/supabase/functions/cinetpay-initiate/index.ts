// ============================================================================
// Edge Function : cinetpay-initiate
// Initialise un paiement CinetPay pour un devis, crée la ligne payment (pending)
// et renvoie l'URL de paiement. Le montant est (re)calculé côté serveur.
// Entrées vérifiées une à une ; 10 paiements lancés max. par 10 min et par compte.
// ============================================================================
import { json, withCors } from "../_shared/cors.ts";
import { fetchT, readJson } from "../_shared/http.ts";
import { isUuid } from "../_shared/auth.ts";
import { rateLimit } from "../_shared/ratelimit.ts";
import { adminClient, getUser } from "../_shared/supabase.ts";
import { franchise, premium } from "../_shared/pricing.ts";

const CINETPAY_API = "https://api-checkout.cinetpay.com/v2/payment";
const COVERAGES = ["tiers", "tiers_plus", "tous_risques"];
const MONTHS = [1, 3, 6, 12];
const PROVIDERS = ["cinetpay", "paydunya", "orange", "mtn", "moov", "wave", "visa", "mastercard"];

Deno.serve(withCors("cinetpay-initiate", async (req) => {
  const user = await getUser(req.headers.get("Authorization"));
  if (!user) return json({ error: "Non authentifié" }, 401);

  const body = await readJson(req, 10_000);
  if (body instanceof Response) return body;
  const { vehicleId, companyId, coverage } = body;
  const months = Number(body.months);
  const provider = body.provider == null ? "cinetpay" : String(body.provider);
  const phone = typeof body.phone === "string" ? body.phone.replace(/[\s().-]/g, "") : "";

  if (!isUuid(vehicleId) || !isUuid(companyId)) return json({ error: "Véhicule ou assureur invalide" }, 400);
  if (typeof coverage !== "string" || !COVERAGES.includes(coverage)) return json({ error: "Formule invalide" }, 400);
  if (!MONTHS.includes(months)) return json({ error: "Durée invalide (1, 3, 6 ou 12 mois)" }, 400);
  if (!PROVIDERS.includes(provider)) return json({ error: "Moyen de paiement invalide" }, 400);
  const customerPhone = /^\+?[0-9]{8,15}$/.test(phone) ? phone : "";

  // Stoppe les rafales de devis et de paiements fictifs
  const limited = await rateLimit(`pay:${user.id}`, 10, 600, "Trop de paiements lancés. Réessayez dans quelques minutes.");
  if (limited) return limited;

  const sb = adminClient();
  const { data: vehicle } = await sb.from("vehicles").select("*").eq("id", vehicleId).eq("user_id", user.id).maybeSingle();
  if (!vehicle) return json({ error: "Véhicule introuvable" }, 404);
  const { data: company } = await sb.from("insurance_companies").select("is_active").eq("id", companyId).maybeSingle();
  if (!company?.is_active) return json({ error: "Assureur indisponible" }, 404);
  const { data: plan } = await sb
    .from("insurance_plans")
    .select("price_multiplier, name, is_active")
    .eq("company_id", companyId)
    .eq("code", coverage)
    .maybeSingle();
  if (!plan || plan.is_active === false) return json({ error: "Formule introuvable" }, 404);

  // Tarif autoritaire : calculé ici, jamais repris du navigateur
  const amount = premium(vehicle, coverage, months, Number(plan.price_multiplier));
  if (!Number.isFinite(amount) || amount < 100) return json({ error: "Montant invalide" }, 400);
  const fr = franchise(coverage, Number(vehicle.value));

  // Devis (snapshot) + paiement pending
  const { data: quote, error: quoteErr } = await sb
    .from("quotes")
    .insert({
      user_id: user.id, vehicle_id: vehicleId, coverage, duration_months: months,
      selected_company_id: companyId, premium: amount, status: "selected",
    })
    .select("id")
    .single();
  if (quoteErr || !quote) {
    console.error("cinetpay-initiate: devis", quoteErr?.message);
    return json({ error: "Création du devis impossible. Réessayez." }, 500);
  }

  const txId = `AMAS-${Date.now()}-${crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`;
  const meta = { coverage, months, companyId, vehicleId, franchise: fr };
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
      simulated: true, payment_id: payment.id, transaction_id: txId, amount,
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
        description: `Assurance auto ${plan.name}`, notify_url: notifyUrl, return_url: returnUrl,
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
  return json({ payment_id: payment.id, transaction_id: txId, amount, payment_url: url });
}));
