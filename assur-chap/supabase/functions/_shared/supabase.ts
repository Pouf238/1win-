// Clients Supabase pour les Edge Functions.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;

// Client à privilèges service_role (bypass RLS) — usage serveur uniquement.
export function adminClient() {
  return createClient(SUPABASE_URL, SERVICE_ROLE, { auth: { persistSession: false } });
}

// Client agissant au nom de l'utilisateur (respecte la RLS) à partir de son JWT.
export function userClient(authHeader: string | null) {
  return createClient(SUPABASE_URL, ANON, {
    global: { headers: { Authorization: authHeader ?? "" } },
    auth: { persistSession: false },
  });
}

function bearerToken(authHeader: string | null): string {
  const h = authHeader ?? "";
  return /^bearer\s+/i.test(h) ? h.replace(/^bearer\s+/i, "").trim() : "";
}

/**
 * Niveau de la session porté par le jeton : aal1 = mot de passe seul,
 * aal2 = mot de passe + code de sécurité. À lire uniquement sur un jeton que
 * le service d'authentification vient de valider (signature, expiration).
 */
export function sessionLevel(token: string): string {
  try {
    const part = token.split(".")[1] ?? "";
    const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const bytes = Uint8Array.from(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0));
    const aal = JSON.parse(new TextDecoder().decode(bytes))?.aal;
    return typeof aal === "string" ? aal : "";
  } catch {
    return "";
  }
}

/**
 * Compte connecté, ou null. Le jeton est validé par le service
 * d'authentification. Connexion en deux étapes (migration 0016) : un compte
 * qui a activé le code de sécurité n'est reconnu que si sa session a été
 * confirmée par ce code ; avec le seul mot de passe, il est traité comme non
 * connecté par toutes les fonctions.
 */
export async function getUser(authHeader: string | null) {
  const token = bearerToken(authHeader);
  if (!token) return null;
  const sb = userClient(authHeader);
  const { data } = await sb.auth.getUser(token);
  const user = data?.user ?? null;
  if (!user) return null;
  const factors: Array<{ status?: string }> = Array.isArray(user.factors) ? user.factors : [];
  if (factors.some((f) => f?.status === "verified") && sessionLevel(token) !== "aal2") return null;
  return user;
}
