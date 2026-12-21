// ============================================================================
// Edge Function : insurer-sync (INTERNE)
// Transmet les contrats émis au système de gestion d'Amas Assurances, seul
// assureur de la plateforme, s'il expose une API (api_endpoint, api_config de
// la ligne « amas » d'insurance_companies) :
//   - create_policy : enregistre la police, renvoie policy_ref
//   - check_status  : interroge le statut d'une police
// Sans API configurée, une référence locale est créée (le contrat est émis
// quand même et pourra être synchronisé plus tard).
//
// Seul le serveur (webhook de paiement, tâches) peut l'appeler : avant, la clé
// publique suffisait pour créer de fausses polices chez un assureur avec SA clé.
// ============================================================================
import { json, withCors } from "../_shared/cors.ts";
import { fetchT, readJson } from "../_shared/http.ts";
import { isInternal, isUuid } from "../_shared/auth.ts";
import { adminClient } from "../_shared/supabase.ts";

interface Adapter {
  createPolicy(payload: Record<string, unknown>): Promise<{ policy_ref: string | null }>;
  checkStatus(ref: string): Promise<{ status: string }>;
}

// Adaptateur HTTP générique piloté par api_endpoint / api_config (HTTPS uniquement).
function httpAdapter(company: { api_endpoint: string; api_config?: Record<string, unknown> | null }): Adapter {
  const base = company.api_endpoint.replace(/\/+$/, "");
  const cfg = (company.api_config ?? {}) as Record<string, unknown>;
  let extra: Record<string, string> = {};
  try {
    extra = typeof cfg.headers === "string" ? JSON.parse(cfg.headers) : ((cfg.headers as Record<string, string>) ?? {});
  } catch {
    extra = {};
  }
  const headers: Record<string, string> = { "Content-Type": "application/json", ...extra };
  if (typeof cfg.api_key === "string") headers["Authorization"] = `Bearer ${cfg.api_key}`;
  return {
    async createPolicy(payload) {
      const res = await fetchT(`${base}/policies`, { method: "POST", headers, body: JSON.stringify(payload) });
      if (!res.ok) throw new Error(`assureur ${res.status}`);
      const raw = await res.json();
      return { policy_ref: String(raw.policy_id ?? raw.reference ?? raw.id ?? "") || null };
    },
    async checkStatus(ref) {
      const res = await fetchT(`${base}/policies/${encodeURIComponent(ref)}`, { headers });
      if (!res.ok) throw new Error(`assureur ${res.status}`);
      const raw = await res.json();
      return { status: String(raw.status ?? "unknown") };
    },
  };
}

// Adaptateur de simulation (compagnie sans API branchée).
function mockAdapter(company: { slug: string }): Adapter {
  return {
    async createPolicy() {
      return { policy_ref: `${String(company.slug).toUpperCase()}-${Date.now().toString(36).toUpperCase()}` };
    },
    async checkStatus() {
      return { status: "active" };
    },
  };
}

Deno.serve(withCors("insurer-sync", async (req) => {
  if (!isInternal(req)) return json({ error: "Accès refusé" }, 403);

  // Le corps n'est lu qu'UNE fois (avant : check_status relisait un corps déjà consommé)
  const body = await readJson(req, 20_000);
  if (body instanceof Response) return body;
  const { action, companyId } = body;
  if (!isUuid(companyId)) return json({ error: "Compagnie invalide" }, 400);

  const sb = adminClient();
  const { data: company } = await sb
    .from("insurance_companies")
    .select("slug, api_endpoint, api_config")
    .eq("id", companyId)
    .maybeSingle();
  if (!company) return json({ error: "Compagnie introuvable" }, 404);

  const live = typeof company.api_endpoint === "string" && /^https:\/\//i.test(company.api_endpoint);
  if (company.api_endpoint && !live) console.error("insurer-sync: api_endpoint non HTTPS ignoré pour", company.slug);
  const adapter = live ? httpAdapter(company) : mockAdapter(company);

  try {
    if (action === "create_policy") {
      const payload = {
        companyId,
        vehicleId: isUuid(body.vehicleId) ? body.vehicleId : null,
        coverage: typeof body.coverage === "string" ? body.coverage.slice(0, 20) : null,
        months: Number(body.months) || null,
      };
      const out = await adapter.createPolicy(payload);
      return json({ ok: true, policy_ref: out.policy_ref, provider: company.slug, simulated: !live });
    }
    if (action === "check_status") {
      const ref = typeof body.ref === "string" ? body.ref : "";
      if (!/^[A-Za-z0-9._-]{1,80}$/.test(ref)) return json({ error: "Référence invalide" }, 400);
      const out = await adapter.checkStatus(ref);
      return json({ ok: true, status: out.status });
    }
  } catch (e) {
    console.error("insurer-sync", company.slug, e);
    return json({ error: "Assureur injoignable pour le moment" }, 502);
  }
  return json({ error: "Action inconnue" }, 400);
}));
