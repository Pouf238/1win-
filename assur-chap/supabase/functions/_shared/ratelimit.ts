// Limitation de débit des Edge Functions (table rate_limits, migration 0011).
// Protège les coûts (OpenAI) et la base (paiements fictifs en rafale).
import { adminClient } from "./supabase.ts";
import { json } from "./cors.ts";

/**
 * Compte un appel pour `key` (ex. « ocr:<uid> »). Renvoie null s'il est autorisé,
 * sinon une réponse 429 avec retryAfter (secondes).
 * Migration absente ou base injoignable : l'appel passe et l'incident est journalisé
 * (on ne bloque pas le site entier pour un compteur).
 */
export async function rateLimit(key: string, max: number, windowSec: number, message?: string): Promise<Response | null> {
  const { data, error } = await adminClient().rpc("hit_rate_limit", { p_key: key, p_max: max, p_window: windowSec });
  if (error) {
    console.error("rate-limit", key, error.message);
    return null;
  }
  const wait = Number(data) || 0;
  if (wait <= 0) return null;
  return json(
    { error: message ?? "Trop de demandes. Réessayez dans quelques instants.", retryAfter: wait },
    429,
    { "Retry-After": String(wait) },
  );
}
