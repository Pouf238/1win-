// ============================================================================
// Edge Function : send-email
// Envoie les e-mails en attente dans la file (email_outbox, migration 0015).
//
//   · Tâche planifiée ou autre fonction (clé service_role ou en-tête
//     x-internal-secret) : passage complet, en tâche de fond. La réponse part
//     tout de suite ; le compte rendu est écrit dans les journaux.
//     Corps facultatif : { "limit": 200, "maxMs": 100000, "wait": true }
//     (wait : attendre la fin du passage et renvoyer le compte rendu).
//   · Membre actif de l'équipe (son jeton de connexion) : passage court, pour
//     que le message qu'il vient d'écrire parte sans attendre. La réponse
//     donne le compte rendu.
//
// Aucun paramètre ne désigne un destinataire ou un texte : tout vient de la
// file, que seule la base remplit, sous les droits de celui qui écrit.
//
// À planifier toutes les 5 minutes (pg_cron + pg_net), par exemple :
//   select cron.schedule('amas-send-email', '*/5 * * * *', $$
//     select net.http_post(
//       url := 'https://<projet>.supabase.co/functions/v1/send-email',
//       headers := jsonb_build_object('Content-Type', 'application/json',
//         'Authorization', 'Bearer <clé anon>', 'x-internal-secret', '<INTERNAL_FUNCTION_SECRET>'),
//       body := '{}'::jsonb)
//   $$);
// ============================================================================
import { json, withCors } from "../_shared/cors.ts";
import { readJson } from "../_shared/http.ts";
import { isInternal, staffOf } from "../_shared/auth.ts";
import { rateLimit } from "../_shared/ratelimit.ts";
import { adminClient, getUser } from "../_shared/supabase.ts";
import { drainOutbox } from "../_shared/mail.ts";

const clamp = (v: unknown, def: number, min: number, max: number): number => {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(Math.max(n, min), max) : def;
};

Deno.serve(withCors("send-email", async (req) => {
  if (req.method !== "POST") return json({ error: "Méthode non autorisée" }, 405);
  const sb = adminClient();

  if (isInternal(req)) {
    const body = await readJson(req, 2_000);
    if (body instanceof Response) return body;
    const run = drainOutbox(sb, { limit: clamp(body.limit, 200, 1, 500), maxMs: clamp(body.maxMs, 100_000, 1_000, 110_000) })
      .then((r) => {
        console.log("send-email", JSON.stringify(r));
        return r;
      });
    // Tâche de fond : l'appelant (tâche planifiée, vente) n'attend pas la fin des envois
    const rt = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
    if (body.wait !== true && rt?.waitUntil) {
      rt.waitUntil(run.catch((e) => console.error("send-email", e)));
      return json({ ok: true, started: true }, 202);
    }
    return json({ ok: true, ...(await run) });
  }

  const user = await getUser(req.headers.get("Authorization"));
  if (!user) return json({ error: "Non authentifié" }, 401);
  const staff = await staffOf(user.id);
  if (!staff) return json({ error: "Accès réservé à l'équipe" }, 403);
  const limited = await rateLimit(`mail-drain:${staff.id}`, 30, 300, "Trop d'envois rapprochés. Réessayez dans un instant.");
  if (limited) return limited;

  const r = await drainOutbox(sb, { limit: 25, maxMs: 20_000 });
  return json({ ok: true, ...r });
}));
