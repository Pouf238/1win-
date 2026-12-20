// Outils HTTP communs : lecture JSON bornée et appels sortants avec délai maximal.
import { json } from "./cors.ts";

/**
 * Lit un corps JSON (objet) d'au plus maxBytes. Renvoie l'objet, ou une réponse
 * d'erreur prête à renvoyer (400 / 413).
 */
export async function readJson(req: Request, maxBytes = 100_000): Promise<Record<string, unknown> | Response> {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) {
    return json({ error: "Requête trop volumineuse" }, 413);
  }
  let text = "";
  try {
    text = await req.text();
  } catch {
    return json({ error: "Requête invalide" }, 400);
  }
  if (text.length > maxBytes) return json({ error: "Requête trop volumineuse" }, 413);
  try {
    const v = JSON.parse(text || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : json({ error: "Requête invalide" }, 400);
  } catch {
    return json({ error: "Requête invalide" }, 400);
  }
}

/** fetch avec délai maximal (un service tiers lent ne bloque pas la fonction). */
export function fetchT(url: string, init: RequestInit = {}, ms = 15_000): Promise<Response> {
  return fetch(url, { ...init, signal: AbortSignal.timeout(ms) });
}
