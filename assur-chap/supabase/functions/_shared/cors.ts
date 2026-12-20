// En-têtes CORS et réponses JSON partagés par les Edge Functions Amas Assurances.
//
// ALLOWED_ORIGIN : origine(s) du site autorisée(s), séparées par des virgules,
//   ex. "https://amas-assurances.com,https://www.amas-assurances.com".
// Non défini : toutes les origines (pratique en développement ; à définir en production).
const ALLOWED = (Deno.env.get("ALLOWED_ORIGIN") ?? "")
  .split(",")
  .map((s) => s.trim().replace(/\/+$/, ""))
  .filter(Boolean);

const BASE: Record<string, string> = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Max-Age": "86400",
  Vary: "Origin",
};

/** En-têtes CORS pour cette requête : l'origine n'est renvoyée que si elle est autorisée. */
export function corsFor(req: Request): Record<string, string> {
  if (!ALLOWED.length || ALLOWED.includes("*")) return { ...BASE, "Access-Control-Allow-Origin": "*" };
  const origin = (req.headers.get("Origin") ?? "").replace(/\/+$/, "");
  return ALLOWED.includes(origin) ? { ...BASE, "Access-Control-Allow-Origin": origin } : { ...BASE };
}

/** @deprecated conservé pour compatibilité : préférer withCors(). */
export const corsHeaders = { ...BASE, "Access-Control-Allow-Origin": ALLOWED[0] ?? "*" };

export function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      ...headers,
    },
  });
}

/** Erreur générique : le détail reste dans les journaux du serveur, jamais dans la réponse. */
export function internalError(where: string, e: unknown): Response {
  console.error(where, e);
  return json({ error: "Erreur interne. Réessayez dans un instant." }, 500);
}

/** @deprecated conservé pour compatibilité : préférer withCors(). */
export function handleOptions(req: Request): Response | null {
  return req.method === "OPTIONS" ? new Response("ok", { headers: corsFor(req) }) : null;
}

/**
 * Enveloppe un gestionnaire : répond au pré-vol CORS, ajoute les en-têtes CORS
 * adaptés à l'origine et transforme toute exception en erreur générique.
 */
export function withCors(name: string, handler: (req: Request) => Response | Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    const cors = corsFor(req);
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    let res: Response;
    try {
      res = await handler(req);
    } catch (e) {
      res = internalError(name, e);
    }
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
    return out;
  };
}
