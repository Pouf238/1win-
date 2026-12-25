// ============================================================================
// Edge Function : expiry-reminders (INTERNE, tâche planifiée quotidienne)
//
// 1) Rappels dans l'espace client et par WhatsApp, pour les clients qui ont un
//    compte en ligne : seuils 30 / 15 / 7 / 1 jours avant l'échéance, un seul
//    rappel par seuil et par contrat.
// 2) Rappels par e-mail, pour tous les clients qui ont une adresse sur leur
//    fiche, avec ou sans compte : la base prépare les messages selon le
//    calendrier des paramètres (queue_expiry_reminders, migration 0015), puis
//    ils sont envoyés et consignés dans le journal.
//
// Ne sont jamais relancés : un contrat déjà renouvelé ou déclaré perdu, un
// client qui a demandé à ne plus être relancé ou qui a coupé les rappels dans
// son espace. end_date est le dernier jour de garantie.
//
// Appel : en-tête Authorization: Bearer <service_role>, ou x-internal-secret.
// La réponse part tout de suite et le travail continue en tâche de fond ; avec
// le corps { "wait": true }, la réponse attend la fin et donne le compte rendu.
//
// À planifier une fois par jour (pg_cron + pg_net), par exemple à 7 h :
//   select cron.schedule('amas-expiry-reminders', '0 7 * * *', $$
//     select net.http_post(
//       url := 'https://<projet>.supabase.co/functions/v1/expiry-reminders',
//       headers := jsonb_build_object('Content-Type', 'application/json',
//         'Authorization', 'Bearer <clé anon>', 'x-internal-secret', '<INTERNAL_FUNCTION_SECRET>'),
//       body := '{}'::jsonb)
//   $$);
// ============================================================================
import { json, withCors } from "../_shared/cors.ts";
import { fetchT, readJson } from "../_shared/http.ts";
import { internalHeaders, isInternal } from "../_shared/auth.ts";
import { adminClient } from "../_shared/supabase.ts";
import { addDays, daysBetween, today } from "../_shared/dates.ts";
import { drainOutbox, type DrainReport } from "../_shared/mail.ts";

function threshold(days: number): number {
  if (days <= 1) return 1;
  if (days <= 7) return 7;
  if (days <= 15) return 15;
  return 30;
}

type Row = { id: string; user_id: string | null; client_id: string | null; vehicle_id: string | null; contract_number: string; end_date: string };
type Sb = ReturnType<typeof adminClient>;

/** Lit une liste par paquets d'identifiants (une adresse de requête ne peut pas en porter des centaines). */
async function byChunks<T>(ids: string[], read: (part: string[]) => PromiseLike<{ data: unknown; error: { message?: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 100) {
    const { data, error } = await read(ids.slice(i, i + 100));
    if (error) throw new Error(error.message ?? "lecture impossible");
    out.push(...((data ?? []) as T[]));
  }
  return out;
}
const uniq = (list: (string | null)[]): string[] => [...new Set(list.filter((v): v is string => Boolean(v)))];

/** Rappels dans l'espace client et par WhatsApp. */
async function spaceReminders(sb: Sb): Promise<{ scanned: number; sent: number }> {
  const day = today();
  const { data, error } = await sb
    .from("contracts")
    .select("id, user_id, client_id, vehicle_id, contract_number, end_date")
    .eq("status", "active")
    .not("user_id", "is", null)
    .is("lost_at", null)
    .gte("end_date", day)
    .lte("end_date", addDays(day, 30));
  if (error) throw new Error(error.message ?? "lecture des contrats impossible");
  const list = (data ?? []) as Row[];
  if (!list.length) return { scanned: 0, sent: 0 };

  // Clients qui ne veulent pas être relancés (fiche) ou qui ont coupé les rappels (espace client)
  const muted = new Set(
    (await byChunks<{ id: string }>(uniq(list.map((c) => c.client_id)), (ids) =>
      sb.from("clients").select("id").in("id", ids).eq("no_reminder", true))).map((r) => r.id),
  );
  const off = new Set(
    (await byChunks<{ id: string }>(uniq(list.map((c) => c.user_id)), (ids) =>
      sb.from("users").select("id").in("id", ids).eq("notify_renewal", false))).map((r) => r.id),
  );
  // Contrats déjà renouvelés : un autre contrat du même véhicule court au-delà
  const later = await byChunks<{ id: string; vehicle_id: string; end_date: string }>(uniq(list.map((c) => c.vehicle_id)), (ids) =>
    sb.from("contracts").select("id, vehicle_id, end_date").in("vehicle_id", ids).in("status", ["active", "expired"]).gt("end_date", day));
  const renewed = (c: Row) => later.some((x) => x.vehicle_id === c.vehicle_id && x.id !== c.id && x.end_date > c.end_date);
  // Rappels déjà déposés (un par seuil et par contrat)
  const cats = ["expiring_30", "expiring_15", "expiring_7", "expiring_1"];
  const seen = new Set(
    (await byChunks<{ category: string; data: { contractId?: string } | null }>(uniq(list.map((c) => c.user_id)), (ids) =>
      sb.from("notifications").select("category, data").in("user_id", ids).in("category", cats)))
      .map((n) => `${n.data?.contractId ?? ""}:${n.category}`),
  );

  let sent = 0;
  for (const c of list) {
    if (!c.user_id || off.has(c.user_id) || (c.client_id && muted.has(c.client_id)) || renewed(c)) continue;
    const days = daysBetween(day, c.end_date);
    if (days < 0) continue;
    const cat = "expiring_" + threshold(days);
    if (seen.has(`${c.id}:${cat}`)) continue;
    // send-notification : espace client et WhatsApp (selon les préférences du client)
    try {
      const res = await fetchT(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-notification`, {
        method: "POST",
        headers: internalHeaders(),
        body: JSON.stringify({ userId: c.user_id, type: "contract_expiring", contractId: c.id, category: cat, ctx: { days } }),
      });
      if (res.ok) sent++;
      else console.error("expiry-reminders: send-notification", res.status);
    } catch (e) {
      console.error("expiry-reminders: send-notification", e);
    }
  }
  return { scanned: list.length, sent };
}

type Report = { scanned: number; sent: number; emails: ({ queued: number } & DrainReport) | { error: string } };

async function run(sb: Sb): Promise<Report> {
  let space = { scanned: 0, sent: 0 };
  try {
    space = await spaceReminders(sb);
  } catch (e) {
    // Les e-mails partent quand même : les deux parties sont indépendantes
    console.error("expiry-reminders: rappels de l'espace client", e);
  }
  const { data: queued, error } = await sb.rpc("queue_expiry_reminders");
  if (error) {
    console.error("expiry-reminders: rappels par e-mail (migration 0015 appliquée ?)", error.message);
    return { ...space, emails: { error: "Rappels par e-mail non préparés" } };
  }
  const drained = await drainOutbox(sb, { limit: 300, maxMs: 90_000 });
  return { ...space, emails: { queued: Number(queued) || 0, ...drained } };
}

Deno.serve(withCors("expiry-reminders", async (req) => {
  if (!isInternal(req)) return json({ error: "Accès refusé" }, 403);
  let wait = false;
  if (req.method === "POST") {
    const body = await readJson(req, 2_000);
    if (body instanceof Response) return body;
    wait = body.wait === true;
  }
  const job = run(adminClient()).then((r) => {
    console.log("expiry-reminders", JSON.stringify(r));
    return r;
  });
  const rt = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
  if (!wait && rt?.waitUntil) {
    rt.waitUntil(job.catch((e) => console.error("expiry-reminders", e)));
    return json({ ok: true, started: true }, 202);
  }
  return json({ ok: true, ...(await job) });
}));
