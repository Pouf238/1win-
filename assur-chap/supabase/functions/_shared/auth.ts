// Contrôles d'accès communs aux Edge Functions.
//
// Rappel : avec verify_jwt = true, Supabase accepte aussi la clé anon PUBLIQUE
// (elle est dans le navigateur). Ce réglage ne protège donc pas une fonction
// interne : il faut vérifier l'appelant dans le code, avec les outils ci-dessous.
import { adminClient } from "./supabase.ts";

function bearer(req: Request): string {
  const h = req.headers.get("Authorization") ?? "";
  return /^bearer\s+/i.test(h) ? h.replace(/^bearer\s+/i, "").trim() : "";
}

/** Comparaison à temps constant (on ne devine pas un secret caractère par caractère). */
export function safeEqual(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/**
 * Appel interne : autre Edge Function ou tâche planifiée. Authentifié par la clé
 * service_role (Authorization: Bearer …) ou par le secret dédié
 * INTERNAL_FUNCTION_SECRET (en-tête x-internal-secret), au choix.
 */
export function isInternal(req: Request): boolean {
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const token = bearer(req);
  if (service && token && safeEqual(token, service)) return true;
  const secret = Deno.env.get("INTERNAL_FUNCTION_SECRET") ?? "";
  const given = req.headers.get("x-internal-secret") ?? "";
  return Boolean(secret && given && safeEqual(given, secret));
}

/** En-têtes pour appeler une autre Edge Function en interne. */
export function internalHeaders(): Record<string, string> {
  return { "Content-Type": "application/json", Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""}` };
}

/** Gérant : rôle admin ET compte actif (migration 0013). */
export async function isAdmin(userId: string): Promise<boolean> {
  const { data } = await adminClient().from("users").select("role, is_active").eq("id", userId).maybeSingle();
  return data?.role === "admin" && data?.is_active === true;
}

/** Membre actif de l'équipe du cabinet et sa portée sur le portefeuille. */
export type Staff = {
  id: string;
  name: string;
  role: "agent" | "admin";
  admin: boolean;
  /** all : tout le portefeuille ; own : seulement les clients dont il est le gestionnaire */
  scope: "all" | "own";
};

/**
 * Agent ou gérant dont le compte est actif, sinon null. Le rôle et l'activation
 * sont relus en base à chaque appel : un compte désactivé perd ses droits
 * immédiatement, même si son jeton de connexion est encore valable.
 */
export async function staffOf(userId: string): Promise<Staff | null> {
  const sb = adminClient();
  const { data: u } = await sb.from("users").select("id, full_name, role, is_active").eq("id", userId).maybeSingle();
  if (!u || u.is_active !== true || (u.role !== "agent" && u.role !== "admin")) return null;
  const name = String(u.full_name ?? "");
  if (u.role === "admin") return { id: u.id, name, role: "admin", admin: true, scope: "all" };
  const { data: s } = await sb.from("app_settings").select("agent_scope").eq("id", true).maybeSingle();
  return { id: u.id, name, role: "agent", admin: false, scope: s?.agent_scope === "all" ? "all" : "own" };
}

/** Ce membre de l'équipe a-t-il accès à cette fiche client ? (même règle que can_access_client en base) */
export function inScope(staff: Staff, client: { agent_id?: string | null } | null | undefined): boolean {
  return Boolean(client) && (staff.scope === "all" || client?.agent_id === staff.id);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);
