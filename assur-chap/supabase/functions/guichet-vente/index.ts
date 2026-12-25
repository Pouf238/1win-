// ============================================================================
// Edge Function : guichet-vente
// Vente d'un contrat au guichet de l'agence (ou reprise d'un contrat existant),
// par un membre actif de l'équipe. C'est le SEUL chemin d'écriture de l'équipe
// vers contracts et payments : un agent n'a aucun droit d'écriture directe.
//
// Entrée (POST, JSON) :
//   { clientId, vehicleId, months, mode?: "vente" | "reprise",
//     method, reference?, startDate?,            // mode "vente"
//     startDate, premium?,                       // mode "reprise" (gérant)
//     policyNumber?, attestationNumber? }
// Sortie : { ok: true, contract: {…ligne}, payment: {…ligne} | null }
// Erreurs : { error, code } (code stable pour l'application, message à afficher).
//
// Sécurité :
//   - le prix est lu ICI dans la grille officielle Amas à partir du véhicule
//     enregistré : aucun montant venant du navigateur n'est repris en vente ;
//   - le rôle, l'activation du compte et la portée (agent_scope) sont relus en
//     base à chaque appel ; le véhicule doit appartenir au client ;
//   - la date de fin n'est jamais calculée ici : la base la calcule (dernier
//     jour inclus, borné à la fin du mois) ;
//   - un véhicule ne porte jamais deux contrats sur la même période : contrôle
//     ici pour un message clair, et de nouveau par la base (migration 0014) ;
//   - si le contrat ne peut pas être créé, le paiement est supprimé : pas
//     d'encaissement sans contrat ;
//   - tout est journalisé par la base (audit_log), au nom du vendeur.
// Abidjan est à l'heure UTC toute l'année : « aujourd'hui » = date UTC.
// ============================================================================
import { json, withCors } from "../_shared/cors.ts";
import { fetchT, readJson } from "../_shared/http.ts";
import { inScope, internalHeaders, isUuid, staffOf } from "../_shared/auth.ts";
import { RENEW_WINDOW, addDays, addMonths, frDate, isOverlap, lastDay, parseDay, today as todayYmd } from "../_shared/dates.ts";
import { rateLimit } from "../_shared/ratelimit.ts";
import { adminClient, getUser } from "../_shared/supabase.ts";
import { COVERAGE, INSURER, quote as tariffQuote, snapshot } from "../_shared/pricing.ts";

/** Moyens de paiement du guichet (identiques à CI.PAY_METHODS de l'application). */
const METHODS: Record<string, { label: string; ref: boolean }> = {
  especes: { label: "Espèces", ref: false },
  wave: { label: "Wave", ref: true },
  orange: { label: "Orange Money", ref: true },
  mtn: { label: "MTN MoMo", ref: true },
  moov: { label: "Moov Money", ref: true },
  cheque: { label: "Chèque", ref: true },
  virement: { label: "Virement", ref: true },
};
const MAX_PREMIUM = 5_000_000;

const fail = (status: number, code: string, error: string) => json({ error, code }, status);

/** Texte sur une ligne ; null si absent ; false si ce n'est pas du texte. */
function line(v: unknown): string | null | false {
  if (v == null) return null;
  if (typeof v !== "string") return false;
  // deno-lint-ignore no-control-regex
  return v.replace(/[\s\u0000-\u001f\u007f]+/g, " ").trim() || null;
}

// Tâche de fond qui doit survivre à la réponse (sinon l'isolat peut l'interrompre)
function background(p: Promise<unknown>) {
  const rt = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  if (rt?.waitUntil) rt.waitUntil(p);
}

function callFunction(name: string, body: unknown): Promise<unknown> {
  return fetchT(`${Deno.env.get("SUPABASE_URL")}/functions/v1/${name}`, {
    method: "POST", headers: internalHeaders(), body: JSON.stringify(body),
  }).catch((e) => console.error(`guichet-vente: ${name}`, e));
}

type ContractRef = { id: string; start_date: string; end_date: string; status: string };

Deno.serve(withCors("guichet-vente", async (req) => {
  if (req.method !== "POST") return fail(405, "methode", "Méthode non autorisée");

  const user = await getUser(req.headers.get("Authorization"));
  if (!user) return fail(401, "non_authentifie", "Non authentifié");
  const staff = await staffOf(user.id);
  if (!staff) return fail(403, "reserve_equipe", "Accès réservé à l'équipe");

  const body = await readJson(req, 10_000);
  if (body instanceof Response) return body;

  // ---------------------------------------------------------------- entrées
  const { clientId, vehicleId } = body;
  const months = Number(body.months);
  const mode = body.mode == null ? "vente" : body.mode;
  if (!isUuid(clientId)) return fail(400, "client_invalide", "Client invalide");
  if (!isUuid(vehicleId)) return fail(400, "vehicule_invalide", "Véhicule invalide");
  if (!Number.isInteger(months) || months < 1 || months > 12) return fail(400, "duree_invalide", "Durée invalide (de 1 à 12 mois)");
  if (mode !== "vente" && mode !== "reprise") return fail(400, "mode_invalide", "Mode invalide");
  if (mode === "reprise" && !staff.admin) return fail(403, "reserve_gerant", "Seul le gérant peut reprendre un contrat existant");

  const policyNumber = line(body.policyNumber);
  const attestationNumber = line(body.attestationNumber);
  if (policyNumber === false || (policyNumber && policyNumber.length > 60)) {
    return fail(400, "police_invalide", "Numéro de police incorrect (60 caractères au plus)");
  }
  if (attestationNumber === false || (attestationNumber && attestationNumber.length > 60)) {
    return fail(400, "attestation_invalide", "Numéro d'attestation incorrect (60 caractères au plus)");
  }

  let startInput: string | null = null;
  if (body.startDate != null && body.startDate !== "") {
    startInput = parseDay(body.startDate);
    if (!startInput) return fail(400, "date_invalide", "Date d'effet incorrecte.");
  }

  const method = typeof body.method === "string" ? body.method : "";
  const reference = line(body.reference);
  let premiumInput: number | null = null;
  if (mode === "vente") {
    if (!Object.hasOwn(METHODS, method)) return fail(400, "moyen_invalide", "Choisissez le moyen de paiement.");
    if (reference === false || (reference && reference.length > 80)) {
      return fail(400, "reference_invalide", "Référence du paiement incorrecte (80 caractères au plus)");
    }
    if (METHODS[method].ref && !reference) {
      return fail(400, "reference_requise", `Indiquez la référence du paiement (${METHODS[method].label}).`);
    }
  } else {
    if (!startInput) return fail(400, "date_requise", "Indiquez la date d'effet du contrat en cours.");
    if (body.premium != null && body.premium !== "") {
      premiumInput = typeof body.premium === "number" ? body.premium : Number(String(body.premium).replace(/[\s\u00a0\u202f]/g, ""));
      if (!Number.isInteger(premiumInput) || premiumInput < 1 || premiumInput > MAX_PREMIUM) {
        return fail(400, "prime_invalide", "Prime incorrecte.");
      }
    }
  }

  // Ventes : 120 par heure et par personne. Reprises (gérant) : compteur à part et plus large,
  // pour que l'import d'un portefeuille existant ne bloque pas le guichet.
  const limited = mode === "reprise"
    ? await rateLimit(`guichet-reprise:${staff.id}`, 3000, 3600, "Trop de contrats repris en une heure. Reprenez l'import un peu plus tard.")
    : await rateLimit(`guichet:${staff.id}`, 120, 3600, "Trop de ventes enregistrées en une heure. Réessayez plus tard.");
  if (limited) return limited;

  // ------------------------------------------------- client, portée, véhicule
  const sb = adminClient();
  const { data: client } = await sb.from("clients").select("id, user_id, agent_id, full_name").eq("id", clientId).maybeSingle();
  // 404 dans les deux cas : on ne confirme pas l'existence d'un client hors portée
  if (!client || !inScope(staff, client)) return fail(404, "client_introuvable", "Client introuvable");

  const { data: vehicle } = await sb
    .from("vehicles")
    .select("id, plate, tariff_category, fiscal_power, fuel, payload_kg, engine_cc")
    .eq("id", vehicleId)
    .eq("client_id", clientId)
    .maybeSingle();
  if (!vehicle) return fail(404, "vehicule_introuvable", "Véhicule introuvable.");

  // Tarif autoritaire : tranche et durée lues dans la grille officielle Amas
  const q = tariffQuote(vehicle, months);
  if (!q.ok) return fail(400, "tarif_indisponible", q.error);
  const tariff = snapshot(q);

  const { data: company } = await sb.from("insurance_companies").select("id, is_active").eq("slug", INSURER.id).maybeSingle();
  if (!company?.is_active) {
    console.error("guichet-vente: compagnie Amas absente ou inactive (migration 0012 appliquée ?)");
    return fail(503, "indisponible", "La vente est momentanément indisponible. Réessayez plus tard.");
  }
  const { data: plan } = await sb
    .from("insurance_plans").select("id, name").eq("company_id", company.id).eq("code", COVERAGE.code).maybeSingle();

  // ------------------------------------------------ dates et renouvellement
  const today = todayYmd();
  const { data: history, error: historyErr } = await sb
    .from("contracts")
    .select("id, start_date, end_date, status")
    .eq("vehicle_id", vehicleId)
    .in("status", ["active", "expired"])
    .order("end_date", { ascending: false })
    .limit(50);
  if (historyErr) {
    console.error("guichet-vente: contrats du véhicule", historyErr.message);
    return fail(500, "lecture_echec", "Lecture des contrats du véhicule impossible. Réessayez.");
  }
  const contracts = (history ?? []) as ContractRef[];
  const last = contracts[0] ?? null; // contrat non annulé dont l'échéance est la plus lointaine

  let startDate: string;
  let premium: number;
  let renewedFrom: string | null = null;

  if (mode === "vente") {
    const running = last && last.end_date >= today ? last : null;
    if (running && running.end_date > addDays(today, RENEW_WINDOW)) {
      return fail(409, "deja_assure",
        `Ce véhicule est déjà assuré jusqu'au ${frDate(running.end_date)}. Le renouvellement s'ouvre ${RENEW_WINDOW} jours avant l'échéance.`);
    }
    // Renouvellement : effet le lendemain de l'échéance, jamais de chevauchement
    const min = running ? addDays(running.end_date, 1) : today;
    startDate = min;
    if (startInput) {
      if (startInput < min) {
        return fail(400, "date_trop_tot", running
          ? `Le véhicule est couvert jusqu'au ${frDate(running.end_date)} : la date d'effet ne peut pas être antérieure au ${frDate(min)}.`
          : "La date d'effet ne peut pas être dans le passé.");
      }
      if (startInput > addDays(today, RENEW_WINDOW + 1)) {
        return fail(400, "date_trop_tard", `La date d'effet ne peut pas dépasser ${RENEW_WINDOW} jours.`);
      }
      startDate = startInput;
    }
    // Chaînage : le contrat en cours, sinon le dernier s'il a expiré depuis moins de 12 mois
    renewedFrom = running ? running.id : last && last.end_date >= addDays(today, -365) ? last.id : null;
    premium = q.price;
  } else {
    // Reprise d'un contrat souscrit ailleurs : sert à suivre son échéance. Aucun encaissement.
    if (contracts.some((c) => c.start_date <= today && c.end_date >= today)) {
      return fail(409, "contrat_en_cours", "Ce véhicule a déjà un contrat en cours dans l'application.");
    }
    startDate = startInput as string;
    if (startDate > today) {
      return fail(400, "date_future", "Un contrat repris a déjà commencé : la date d'effet ne peut pas être future.");
    }
    if (startDate < addMonths(today, -13)) return fail(400, "date_trop_ancienne", "Date d'effet trop ancienne (plus de 13 mois).");
    premium = premiumInput ?? q.price;
  }

  // Jamais deux contrats sur la même période pour un véhicule (la base refait ce contrôle)
  const endDate = lastDay(startDate, months);
  const clash = contracts.find((c) => c.start_date <= endDate && c.end_date >= startDate);
  if (clash) {
    return fail(409, "chevauchement",
      `Ce véhicule a déjà un contrat du ${frDate(clash.start_date)} au ${frDate(clash.end_date)} : `
      + `la période du ${frDate(startDate)} au ${frDate(endDate)} le chevauche.`);
  }

  // Anti double-clic (et deux guichets en même temps) : une seule écriture par
  // véhicule toutes les 15 secondes. Le verrou est rendu si rien n'est enregistré.
  const lockKey = `guichet-veh:${vehicleId}`;
  const { data: wait, error: lockErr } = await sb.rpc("hit_rate_limit", { p_key: lockKey, p_max: 1, p_window: 15 });
  if (lockErr) console.error("guichet-vente: verrou", lockErr.message);
  else if (Number(wait) > 0) {
    return fail(409, "doublon", "Une opération vient d'être enregistrée pour ce véhicule. Vérifiez ses contrats avant de recommencer.");
  }
  const unlock = async () => {
    const { error } = await sb.from("rate_limits").delete().eq("key", lockKey);
    if (error) console.error("guichet-vente: verrou non rendu", error.message);
  };

  // ------------------------------------------------------------- paiement
  let payment: Record<string, unknown> | null = null;
  if (mode === "vente") {
    const txId = `GUI-${Date.now()}-${crypto.randomUUID().replace(/-/g, "").slice(0, 10).toUpperCase()}`;
    const { data: pay, error: payErr } = await sb
      .from("payments")
      .insert({
        client_id: client.id, user_id: client.user_id ?? null, provider: method, method: METHODS[method].label,
        amount: premium, currency: "XOF", transaction_id: txId, status: "success", paid_at: new Date().toISOString(),
        received_by: staff.id, reference: reference || null, channel: "guichet",
        raw_payload: { mode, vehicleId, months, startDate, tariff },
      })
      .select("*")
      .single();
    if (payErr || !pay) {
      console.error("guichet-vente: paiement", payErr?.message);
      await unlock();
      return fail(500, "paiement_echec", "Enregistrement du paiement impossible. Rien n'a été enregistré : recommencez.");
    }
    payment = pay as Record<string, unknown>;
  }

  // -------------------------------------------------------------- contrat
  // end_date n'est pas envoyée : la base la calcule (dernier jour inclus).
  const row = {
    client_id: client.id, user_id: client.user_id ?? null, vehicle_id: vehicleId, company_id: company.id,
    plan_id: plan?.id ?? null, coverage: COVERAGE.code, coverage_name: plan?.name ?? COVERAGE.name,
    premium, franchise: 0, tariff_detail: tariff, duration_months: months, start_date: startDate, status: "active",
    channel: mode === "vente" ? "guichet" : "reprise", sold_by: staff.id, renewed_from: renewedFrom,
    policy_number: policyNumber || null, attestation_number: attestationNumber || null,
  };
  let contract: Record<string, unknown> | null = null;
  let contractErr: { code?: string; message?: string } | null = null;
  for (let attempt = 0; attempt < 3 && !contract; attempt++) {
    const res = await sb.from("contracts").insert(row).select("*").single();
    contract = (res.data as Record<string, unknown> | null) ?? null;
    contractErr = res.error;
    // Numéro de contrat tiré au hasard déjà pris : on retente (la base en tire un autre)
    if (!(contractErr?.code === "23505" && /contract_number/.test(contractErr.message ?? ""))) break;
  }
  if (!contract) {
    console.error("guichet-vente: contrat", contractErr?.message);
    if (payment) {
      const { error: undoErr } = await sb.from("payments").delete().eq("id", payment.id);
      if (undoErr) {
        // Paiement sans contrat : à régulariser à la main, visible dans le journal d'audit
        console.error("guichet-vente: paiement orphelin", payment.id, undoErr.message);
        return fail(500, "paiement_orphelin", "Enregistrement du contrat impossible. Un paiement sans contrat est resté en caisse : prévenez le gérant.");
      }
    }
    await unlock();
    // Refus de la base : un autre contrat vient d'être enregistré sur la même période
    if (isOverlap(contractErr)) return fail(409, "chevauchement", `${contractErr?.message} Rien n'a été enregistré.`);
    return fail(500, "contrat_echec", "Enregistrement du contrat impossible. Rien n'a été enregistré : recommencez.");
  }

  if (payment) {
    const { data: linked, error: linkErr } = await sb
      .from("payments").update({ contract_id: contract.id }).eq("id", payment.id).select("*").single();
    if (linkErr || !linked) console.error("guichet-vente: liaison paiement-contrat", payment.id, linkErr?.message);
    payment = (linked as Record<string, unknown> | null) ?? { ...payment, contract_id: contract.id };
  }

  // Attestation PDF ; notification dans l'espace du client s'il a un compte en
  // ligne ; e-mail de confirmation s'il a une adresse sur sa fiche (mis en file
  // par la base à l'émission du contrat, migration 0015 ; send-email le fait partir).
  if (mode === "vente") {
    background(Promise.all([
      callFunction("generate-contract-pdf", { contractId: contract.id }),
      client.user_id
        ? callFunction("send-notification", {
          userId: client.user_id, type: "contract_registered", contractId: contract.id,
          ctx: { title: "Contrat enregistré", body: `Votre contrat ${contract.contract_number} est disponible dans votre espace.` },
        })
        : Promise.resolve(),
      callFunction("send-email", { limit: 20, maxMs: 10_000 }),
    ]));
  }

  return json({ ok: true, contract, payment });
}));
