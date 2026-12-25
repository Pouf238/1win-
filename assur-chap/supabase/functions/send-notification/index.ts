// ============================================================================
// Edge Function : send-notification (INTERNE)
// Dépose une notification dans l'espace du client (table notifications) et
// l'envoie par WhatsApp (WhatsApp Business API) s'il l'accepte.
//
// Les e-mails ne partent pas d'ici : ils passent tous par la file d'envoi
// (migration 0015, fonction send-email), qui applique les préférences du
// client, évite les doublons et consigne chaque message dans le journal.
//
// Seuls les autres Edge Functions et les tâches planifiées peuvent l'appeler.
// Avant ce contrôle, la clé publique suffisait : n'importe qui pouvait envoyer,
// depuis les canaux officiels d'Amas, un message au texte libre à n'importe
// quel client (hameçonnage).
// ============================================================================
import { json, withCors } from "../_shared/cors.ts";
import { fetchT, readJson } from "../_shared/http.ts";
import { isInternal, isUuid } from "../_shared/auth.ts";
import { adminClient } from "../_shared/supabase.ts";

const fmt = (n: number) => new Intl.NumberFormat("fr-FR").format(Math.round(n)) + " FCFA";

// « expire dans 12 jours », « expire demain », « expire aujourd'hui »
function expiry(days: unknown): string {
  const d = Math.round(Number(days));
  if (!Number.isFinite(d)) return "arrive à échéance";
  if (d <= 0) return "expire aujourd'hui";
  return d === 1 ? "expire demain" : `expire dans ${d} jours`;
}

type Tpl = { title: string; body: string; icon: string };
function template(type: string, ctx: Record<string, unknown>): Tpl {
  // Numéro du contrat : seulement s'il appartient bien au destinataire
  const contract = ctx.number ? `Votre contrat ${ctx.number}` : "Votre contrat";
  switch (type) {
    case "contract_issued":
      return { title: "Contrat émis", body: `${contract} est actif. Votre attestation est disponible dans votre espace.`, icon: "file" };
    case "payment_success":
      return { title: "Paiement reçu", body: Number(ctx.amount) > 0 ? `Votre paiement de ${fmt(Number(ctx.amount))} est confirmé.` : "Votre paiement est confirmé.", icon: "wallet" };
    case "contract_expiring":
      return { title: "Votre assurance arrive à échéance", body: `${contract} ${expiry(ctx.days)}. Renouvelez-le depuis votre espace pour rester couvert.`, icon: "clock" };
    case "claim_update":
      return { title: "Sinistre mis à jour", body: "Votre dossier de sinistre a été mis à jour.", icon: "warning" };
    default:
      return { title: String(ctx.title ?? "Amas Assurances").slice(0, 120), body: String(ctx.body ?? "").slice(0, 1000), icon: "bell" };
  }
}

type Sent = "sent" | "skipped" | "failed";

async function sendWhatsApp(to: string, text: string): Promise<Sent> {
  const token = Deno.env.get("WHATSAPP_TOKEN");
  const phoneId = Deno.env.get("WHATSAPP_PHONE_ID");
  const digits = to.replace(/[^0-9]/g, "");
  if (!token || !phoneId || digits.length < 8) return "skipped";
  try {
    const res = await fetchT(`https://graph.facebook.com/v19.0/${phoneId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", to: digits, type: "text", text: { body: text } }),
    });
    if (res.ok) return "sent";
    console.error("send-notification: WhatsApp", res.status, (await res.text()).slice(0, 300));
  } catch (e) {
    console.error("send-notification: WhatsApp", e);
  }
  return "failed";
}

Deno.serve(withCors("send-notification", async (req) => {
  if (!isInternal(req)) return json({ error: "Accès refusé" }, 403);

  const body = await readJson(req, 20_000);
  if (body instanceof Response) return body;
  const { userId, type, contractId, category } = body;
  const ctx = body.ctx && typeof body.ctx === "object" ? (body.ctx as Record<string, unknown>) : {};
  if (!isUuid(userId)) return json({ error: "Utilisateur invalide" }, 400);
  if (contractId != null && !isUuid(contractId)) return json({ error: "Contrat invalide" }, 400);
  if (typeof type !== "string" || !/^[a-z_]{1,40}$/.test(type)) return json({ error: "Type invalide" }, 400);

  const sb = adminClient();
  const { data: user } = await sb
    .from("users")
    .select("phone, notify_whatsapp")
    .eq("id", userId)
    .maybeSingle();
  if (!user) return json({ error: "Utilisateur introuvable" }, 404);

  let context: Record<string, unknown> = { ...ctx };
  if (contractId) {
    // Le contrat doit appartenir au destinataire
    const { data: c } = await sb
      .from("contracts")
      .select("contract_number, premium, end_date")
      .eq("id", contractId)
      .eq("user_id", userId)
      .maybeSingle();
    if (c) context = { ...context, number: c.contract_number, amount: c.premium, end_date: c.end_date };
  }
  const tpl = template(type, context);
  const cat = typeof category === "string" && /^[a-z0-9_]{1,40}$/.test(category) ? category : type;

  // Trace in-app
  await sb.from("notifications").insert({
    user_id: userId, title: tpl.title, body: tpl.body, icon: tpl.icon, channel: "push", category: cat,
    data: { ...ctx, contractId: contractId ?? null },
  });

  // Préférence du client (migration 0006 ; défaut = activé)
  const whatsapp: Sent = user.notify_whatsapp !== false
    ? await sendWhatsApp(user.phone ?? "", `${tpl.title}\n${tpl.body}`)
    : "skipped";

  // Statut seulement : jamais la réponse brute du prestataire
  return json({ ok: true, category: cat, whatsapp });
}));
