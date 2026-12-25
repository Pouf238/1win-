// ============================================================================
// Edge Function : cinetpay-webhook (public : appelé par CinetPay, sans JWT)
// Reçoit la notification CinetPay, vérifie le statut réel, et en cas de succès :
//   1) marque le paiement "success" (une seule fois, même si CinetPay rappelle)
//   2) crée le CONTRAT Amas (avec le détail de la prime lu dans la grille
//      au moment du paiement) et le transmet au système de gestion d'Amas
//      s'il est branché (insurer-sync)
//   3) déclenche la génération du PDF
//   4) envoie les notifications (WhatsApp / Email / Push)
//
// Sécurité :
//   - le corps reçu n'est jamais cru : le statut, le montant et la devise
//     viennent de l'API de vérification CinetPay ;
//   - passage en "success" atomique + index unique : pas de double contrat ;
//   - un statut « en cours » ne marque plus le paiement en échec ;
//   - renouvellement : le contrat payé prend effet le lendemain de l'échéance
//     du contrat en cours (jamais deux contrats sur la même période) ;
//   - mode simulation : ALLOW_SIMULATED_PAYMENTS=true ET clés CinetPay absentes
//     ET appel du titulaire du paiement (développement uniquement).
// ============================================================================
import { json, withCors } from "../_shared/cors.ts";
import { fetchT } from "../_shared/http.ts";
import { internalHeaders } from "../_shared/auth.ts";
import { isOverlap, today as todayYmd } from "../_shared/dates.ts";
import { adminClient, getUser } from "../_shared/supabase.ts";
import { COVERAGE } from "../_shared/pricing.ts";

const CINETPAY_CHECK = "https://api-checkout.cinetpay.com/v2/payment/check";
const TX_RE = /^(AC|AMAS)-\d{10,16}-[0-9A-Za-z]{6,12}$/;
const FINAL_FAILURES = new Set(["REFUSED", "CANCELED", "CANCELLED", "FAILED"]);

// CinetPay envoie un formulaire (application/x-www-form-urlencoded) ; nos sites
// envoient du JSON en mode simulation. Les deux sont acceptés.
async function readBody(req: Request): Promise<Record<string, unknown>> {
  const text = (await req.text().catch(() => "")).slice(0, 20_000);
  const type = req.headers.get("content-type") ?? "";
  if (!type.includes("application/json")) {
    const form = Object.fromEntries(new URLSearchParams(text));
    if (Object.keys(form).length && !text.trimStart().startsWith("{")) return form;
  }
  try {
    const v = JSON.parse(text || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

// Tâche de fond qui doit survivre à la réponse (sinon l'isolat peut l'interrompre)
function background(p: Promise<unknown>) {
  const rt = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(p);
}

function callFunction(name: string, body: unknown): Promise<unknown> {
  return fetchT(`${Deno.env.get("SUPABASE_URL")}/functions/v1/${name}`, {
    method: "POST", headers: internalHeaders(), body: JSON.stringify(body),
  }).catch((e) => console.error(`cinetpay-webhook: ${name}`, e));
}

Deno.serve(withCors("cinetpay-webhook", async (req) => {
  // CinetPay peut tester l'URL de notification en GET
  if (req.method === "GET") return json({ ok: true });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);

  const body = await readBody(req);
  const txId = String(body.cpm_trans_id ?? body.transaction_id ?? "");
  if (!TX_RE.test(txId)) return json({ error: "Transaction invalide" }, 400);

  const sb = adminClient();
  const { data: payment } = await sb.from("payments").select("*").eq("transaction_id", txId).maybeSingle();
  if (!payment) return json({ error: "Paiement introuvable" }, 404);
  if (payment.status === "success") return json({ ok: true, already: true, contract_id: payment.contract_id });

  const apiKey = Deno.env.get("CINETPAY_API_KEY");
  const siteId = Deno.env.get("CINETPAY_SITE_ID");
  if (apiKey && siteId) {
    // Statut réel auprès de CinetPay (fait autorité)
    let out: { data?: { status?: string; amount?: string | number; currency?: string } } | null = null;
    try {
      const res = await fetchT(CINETPAY_CHECK, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apikey: apiKey, site_id: siteId, transaction_id: txId }),
      });
      out = await res.json();
    } catch (e) {
      console.error("cinetpay-webhook: vérification", e);
      return json({ error: "Vérification du paiement impossible pour le moment" }, 502);
    }
    await sb.from("payments").update({ raw_payload: { ...(payment.raw_payload ?? {}), check: out } }).eq("id", payment.id);

    const status = String(out?.data?.status ?? "").toUpperCase();
    if (FINAL_FAILURES.has(status)) {
      await sb.from("payments").update({ status: "failed" }).eq("id", payment.id).eq("status", "pending");
      return json({ ok: false, status: "failed" });
    }
    if (status !== "ACCEPTED") return json({ ok: false, status: "pending" }); // paiement en cours
    const amountOk = Number(out?.data?.amount) === Number(payment.amount);
    const currencyOk = String(out?.data?.currency ?? "").toUpperCase() === String(payment.currency ?? "XOF").toUpperCase();
    if (!amountOk || !currencyOk) {
      console.error("cinetpay-webhook: montant ou devise différents", txId, out?.data?.amount, out?.data?.currency);
      return json({ ok: false, status: "review" });
    }
  } else {
    // Mode simulation (développement) : jamais en production
    if (body.simulated !== true && body.simulated !== "true") return json({ ok: false, status: "pending" });
    if (Deno.env.get("ALLOW_SIMULATED_PAYMENTS") !== "true") {
      return json({ error: "Paiement simulé désactivé. Configurez CINETPAY_API_KEY/SITE_ID (prod) ou ALLOW_SIMULATED_PAYMENTS=true (dev)." }, 403);
    }
    const user = await getUser(req.headers.get("Authorization"));
    if (!user || user.id !== payment.user_id) return json({ error: "Accès refusé" }, 403);
  }

  // 1) Passage atomique en "success" : une seule exécution concurrente gagne
  const { data: won } = await sb
    .from("payments")
    .update({ status: "success", paid_at: new Date().toISOString() })
    .eq("id", payment.id)
    .neq("status", "success")
    .select("id");
  if (!won || won.length === 0) return json({ ok: true, already: true });

  // Tout vient de ce que le serveur a enregistré à l'initiation du paiement
  const meta = (payment.raw_payload ?? {}) as Record<string, unknown>;
  const months = Number(meta.months);
  const coverage = typeof meta.coverage === "string" ? meta.coverage : COVERAGE.code;
  const tariff = meta.tariff && typeof meta.tariff === "object" ? meta.tariff : null;
  const plans = sb.from("insurance_plans").select("id, name");
  const { data: plan } = await (typeof meta.planId === "string"
    ? plans.eq("id", meta.planId)
    : plans.eq("company_id", meta.companyId).eq("code", coverage)).maybeSingle();

  // 2) Contrat (+ synchronisation API assureur, best-effort)
  let policyRef: string | null = null;
  try {
    const sync = await fetchT(`${Deno.env.get("SUPABASE_URL")}/functions/v1/insurer-sync`, {
      method: "POST",
      headers: internalHeaders(),
      body: JSON.stringify({ action: "create_policy", companyId: meta.companyId, vehicleId: meta.vehicleId, coverage, months }),
    }, 10_000);
    const sj = await sync.json().catch(() => ({}));
    policyRef = sj?.policy_ref ?? null;
  } catch (_) { /* système de gestion indisponible : le contrat est émis quand même */ }

  // Échéance : calculée par la base (trigger set_contract_dates, migration 0013).
  // Dernier jour de garantie inclus, borné à la fin du mois : effet le 05/01
  // pour 1 mois -> 04/02 ; effet le 31/01 pour 1 mois -> 27/02 (28/02 les années
  // bissextiles). Un calcul JS par setMonth débordait sur mars.
  //
  // Date d'effet : aujourd'hui, ou le lendemain de l'échéance si le véhicule est
  // encore couvert (renouvellement). Un contrat payé est toujours émis : si un
  // autre contrat vient d'être enregistré pour ce véhicule (guichet, second
  // paiement), la date est recalculée et le contrat prend la suite.
  let contract: { id: string; contract_number: string } | null = null;
  let contractErr: { code?: string; message?: string } | null = null;
  for (let attempt = 0; attempt < 3 && !contract; attempt++) {
    const { data: nextRows, error: nextErr } = await sb.rpc("next_contract_start", { p_vehicle: meta.vehicleId });
    if (nextErr) console.error("cinetpay-webhook: date d'effet (migration 0014 appliquée ?)", nextErr.message);
    const next = (Array.isArray(nextRows) ? nextRows[0] : nextRows) as
      | { start_date?: string | null; renewed_from?: string | null }
      | null;
    const res = await sb
      .from("contracts")
      .insert({
        user_id: payment.user_id, client_id: payment.client_id ?? null, vehicle_id: meta.vehicleId, company_id: meta.companyId,
        plan_id: plan?.id ?? null, quote_id: payment.quote_id, coverage,
        coverage_name: plan?.name ?? COVERAGE.name, premium: payment.amount,
        franchise: Number(meta.franchise) || 0, tariff_detail: tariff,
        duration_months: months, start_date: typeof next?.start_date === "string" ? next.start_date : todayYmd(),
        renewed_from: typeof next?.renewed_from === "string" ? next.renewed_from : null,
        status: "active", channel: "en_ligne", insurer_policy_ref: policyRef,
      })
      .select("id, contract_number")
      .single();
    contract = (res.data as { id: string; contract_number: string } | null) ?? null;
    contractErr = res.error;
    // On retente seulement pour un chevauchement ou un numéro de contrat déjà pris
    if (!(isOverlap(contractErr) || (contractErr?.code === "23505" && /contract_number/.test(contractErr.message ?? "")))) break;
  }

  if (contractErr || !contract) {
    // Contrat déjà émis pour ce devis (notification rejouée en parallèle)
    if (contractErr?.code === "23505" && payment.quote_id) {
      const { data: existing } = await sb.from("contracts").select("id, contract_number").eq("quote_id", payment.quote_id).maybeSingle();
      if (existing) {
        await sb.from("payments").update({ contract_id: existing.id }).eq("id", payment.id);
        return json({ ok: true, contract_id: existing.id, contract_number: existing.contract_number });
      }
    }
    console.error("cinetpay-webhook: contrat", contractErr?.message);
    // Paiement remis en attente : le prochain rappel de CinetPay relancera l'émission
    await sb.from("payments").update({ status: "pending", paid_at: null }).eq("id", payment.id);
    return json({ error: "Émission du contrat impossible pour le moment" }, 500);
  }

  await sb.from("payments").update({ contract_id: contract.id }).eq("id", payment.id);
  if (payment.quote_id) await sb.from("quotes").update({ status: "converted" }).eq("id", payment.quote_id);

  // 3) PDF, 4) notifications dans l'espace du client et 5) e-mail de
  // confirmation : en tâche de fond. L'e-mail a été mis en file par la base à
  // l'émission du contrat (migration 0015) ; send-email le fait partir.
  background(Promise.all([
    callFunction("generate-contract-pdf", { contractId: contract.id }),
    callFunction("send-notification", { userId: payment.user_id, type: "payment_success", contractId: contract.id, ctx: { amount: payment.amount } }),
    callFunction("send-notification", { userId: payment.user_id, type: "contract_issued", contractId: contract.id }),
    callFunction("send-email", { limit: 20, maxMs: 10_000 }),
  ]));

  return json({ ok: true, contract_id: contract.id, contract_number: contract.contract_number });
}));
