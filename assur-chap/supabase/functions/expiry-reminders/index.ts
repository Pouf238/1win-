// ============================================================================
// Edge Function : expiry-reminders (INTERNE, tâche planifiée)
// Rappels de renouvellement multicanal (in-app + WhatsApp + email) aux seuils
// 30 / 15 / 7 / 1 jours avant expiration. Idempotent (1 rappel par seuil/contrat).
// À planifier quotidiennement (Supabase Scheduled Functions / pg_cron + pg_net),
// avec l'en-tête Authorization: Bearer <service_role> ou x-internal-secret.
// Ne concerne que les clients qui ont un compte en ligne : un client du
// guichet (sans compte) est relancé par l'équipe depuis l'application. Sont
// aussi écartés les renouvellements déclarés perdus et les clients qui ont
// demandé à ne pas être relancés. end_date est le dernier jour de garantie.
// ============================================================================
import { json, withCors } from "../_shared/cors.ts";
import { fetchT } from "../_shared/http.ts";
import { internalHeaders, isInternal } from "../_shared/auth.ts";
import { adminClient } from "../_shared/supabase.ts";

function threshold(days: number): number {
  if (days <= 1) return 1;
  if (days <= 7) return 7;
  if (days <= 15) return 15;
  return 30;
}

Deno.serve(withCors("expiry-reminders", async (req) => {
  if (!isInternal(req)) return json({ error: "Accès refusé" }, 403);

  const sb = adminClient();
  const today = new Date();
  const in30 = new Date(today);
  in30.setDate(in30.getDate() + 30);
  const iso = (d: Date) => d.toISOString().slice(0, 10);

  const { data: contracts, error } = await sb
    .from("contracts")
    .select("id, user_id, client_id, contract_number, end_date")
    .eq("status", "active")
    .not("user_id", "is", null)
    .is("lost_at", null)
    .gte("end_date", iso(today))
    .lte("end_date", iso(in30));
  if (error) {
    console.error("expiry-reminders", error.message);
    return json({ error: "Lecture des contrats impossible" }, 500);
  }

  type Row = { id: string; user_id: string | null; client_id: string | null; contract_number: string; end_date: string };
  const list = (contracts ?? []) as Row[];

  // Clients qui ne veulent pas être relancés
  const clientIds = [...new Set(list.map((c) => c.client_id).filter((id): id is string => Boolean(id)))];
  const muted = new Set<string>();
  if (clientIds.length) {
    const { data: quiet } = await sb.from("clients").select("id").in("id", clientIds).eq("no_reminder", true);
    for (const q of (quiet ?? []) as { id: string }[]) muted.add(q.id);
  }

  let sent = 0;
  for (const c of list) {
    if (!c.user_id || (c.client_id && muted.has(c.client_id))) continue;
    const days = Math.ceil((new Date(c.end_date).getTime() - today.getTime()) / 86400000);
    if (days < 0) continue;
    const cat = "expiring_" + threshold(days);

    // Déjà rappelé à ce seuil pour ce contrat ?
    const { data: existing } = await sb
      .from("notifications")
      .select("id")
      .eq("user_id", c.user_id)
      .eq("category", cat)
      .eq("data->>contractId", c.id)
      .limit(1);
    if (existing && existing.length > 0) continue;

    // send-notification : in-app + canaux (respecte les préférences utilisateur)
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

  return json({ ok: true, scanned: list.length, sent });
}));
