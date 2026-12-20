// ============================================================================
// Edge Function : send-notification (INTERNE)
// Envoie une notification multicanal : WhatsApp Business API + Email (Resend),
// et enregistre la trace dans la table notifications.
//
// Seuls les autres Edge Functions et les tâches planifiées peuvent l'appeler.
// Avant ce contrôle, la clé publique suffisait : n'importe qui pouvait envoyer,
// depuis les canaux officiels d'Amas, un WhatsApp ou un e-mail au texte libre à
// n'importe quel client (hameçonnage).
// ============================================================================
import { json, withCors } from "../_shared/cors.ts";
import { fetchT, readJson } from "../_shared/http.ts";
import { isInternal, isUuid } from "../_shared/auth.ts";
import { adminClient } from "../_shared/supabase.ts";

const fmt = (n: number) => new Intl.NumberFormat("fr-FR").format(Math.round(n)) + " FCFA";

// Échappement HTML (anti-injection dans les emails)
const esc = (s: string) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

type Tpl = { title: string; body: string; icon: string };
function template(type: string, ctx: Record<string, unknown>): Tpl {
  switch (type) {
    case "contract_issued":
      return { title: "Contrat généré 📄", body: `Votre contrat ${ctx.number} est actif. Téléchargez-le dans l'app.`, icon: "file" };
    case "payment_success":
      return { title: "Paiement réussi ✅", body: `Paiement de ${fmt(Number(ctx.amount))} confirmé.`, icon: "wallet" };
    case "contract_expiring":
      return { title: "Contrat bientôt expiré", body: `Votre contrat ${ctx.number} expire dans ${ctx.days} jours.`, icon: "clock" };
    case "claim_update":
      return { title: "Sinistre mis à jour", body: `Statut : ${ctx.status}.`, icon: "warning" };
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

async function sendEmail(to: string, subject: string, html: string): Promise<Sent> {
  const key = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("RESEND_FROM") ?? "Amas Assurances <contrats@amas-assurances.com>";
  if (!key || !to) return "skipped";
  try {
    const res = await fetchT("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject, html }),
    });
    if (res.ok) return "sent";
    console.error("send-notification: e-mail", res.status, (await res.text()).slice(0, 300));
  } catch (e) {
    console.error("send-notification: e-mail", e);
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
    .select("email, phone, notify_whatsapp, notify_email")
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

  // Préférences par canal (migration 0006 ; défaut = activé)
  const waOn = user.notify_whatsapp !== false;
  const emailOn = user.notify_email !== false;
  const emailHtml = `<div style="font-family:Inter,Arial,sans-serif"><h2 style="color:#1B42A1">${esc(tpl.title)}</h2><p>${esc(tpl.body)}</p><p style="color:#888;font-size:12px">Amas Assurances — L'assurance auto digitale</p></div>`;
  const [whatsapp, email] = await Promise.all([
    waOn ? sendWhatsApp(user.phone ?? "", `${tpl.title}\n${tpl.body}`) : Promise.resolve<Sent>("skipped"),
    emailOn ? sendEmail(user.email ?? "", tpl.title, emailHtml) : Promise.resolve<Sent>("skipped"),
  ]);

  // Statuts seulement : jamais la réponse brute des prestataires
  return json({ ok: true, category: cat, whatsapp, email });
}));
