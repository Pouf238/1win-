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

export async function isAdmin(userId: string): Promise<boolean> {
  const { data } = await adminClient().from("users").select("role").eq("id", userId).single();
  return data?.role === "admin";
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);
