// ============================================================================
// E-mails aux clients : rédaction et envoi (migration 0015).
//
// La base décide qui reçoit quoi et l'écrit dans la file (email_outbox). Ici :
//   · le message est rédigé à partir du modèle, avec les mêmes textes et les
//     mêmes variables que l'application de gestion (js/gmsg.js, js/gconf.js) ;
//   · il part par Resend, en texte et en HTML ;
//   · il est consigné dans le journal (mail_close) ou remis à plus tard
//     (mail_retry) si le prestataire est indisponible.
//
// L'adresse du destinataire vient toujours de la base (mail_take), jamais d'un
// appelant. Sans RESEND_API_KEY rien ne part : chaque message est consigné
// avec l'état « simule ».
// ============================================================================
import { fetchT } from "./http.ts";
import { daysBetween, frDate, today } from "./dates.ts";
import { quote, type VehicleRow } from "./pricing.ts";

// ------------------------------------------------------------------- types
export interface MailClient {
  id: string;
  kind?: string | null;
  civility?: string | null;
  last_name?: string | null;
  first_name?: string | null;
  company_name?: string | null;
  full_name?: string | null;
}
export interface MailContract {
  id: string;
  number?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  months?: number | string | null;
  premium?: number | string | null;
  verify_token?: string | null;
  status?: string | null;
}
export interface MailVehicle extends VehicleRow {
  brand?: string | null;
  model?: string | null;
  plate?: string | null;
}
/** Un message de la file, tel que le décrit la fonction mail_job de la base. */
export interface MailJob {
  id: string;
  kind: string;
  to: string | null;
  step?: number | null;
  auto?: boolean | null;
  batch?: string | null;
  attempts?: number | null;
  subject?: string | null;
  body?: string | null;
  extra?: Record<string, unknown> | null;
  client: MailClient;
  contract?: MailContract | null;
  vehicle?: MailVehicle | null;
  claim?: { id: string; type?: string | null; status?: string | null } | null;
  request?: { id: string; type?: string | null; reply?: string | null } | null;
}
export interface MailSettings {
  agency: { name: string; phone: string; whatsapp: string; email: string; address: string };
  email: { senderName: string; replyTo: string; signature: string };
  templates: Record<string, { subject: string; body: string }>;
}
export interface MailEnv {
  /** Adresse de l'espace client (SPACE_URL, sinon APP_URL/app). */
  spaceUrl: string;
  /** Page de vérification d'une attestation (VERIFY_URL, sinon APP_URL/verify). */
  verifyBase: string;
  /** Date du jour, « AAAA-MM-JJ ». */
  today: string;
}
export interface Rendered {
  /** Type du message réellement rédigé (un rappel peut changer de type s'il part en retard). */
  kind: string;
  subject: string;
  /** Texte du message, tel qu'il est consigné dans le journal. */
  text: string;
  html: string;
}

// ------------------------------------------------------------------ modèles
// Mêmes textes que js/gmsg.js (TEMPLATES) : toute modification se fait des deux côtés.
type Group = "echeance" | "contrat" | "sinistre" | "bienvenue" | "demande" | "information" | "libre";
const GROUPS: Record<string, Group> = {
  rappel_avant: "echeance", rappel_jour: "echeance", rappel_apres: "echeance",
  contrat: "contrat", sinistre: "sinistre", bienvenue: "bienvenue",
  demande: "demande", information: "information", libre: "libre",
};
export const mailGroup = (kind: string): Group => GROUPS[kind] ?? "libre";

export const TEMPLATES: Record<string, { subject: string; body: string }> = {
  rappel_avant: {
    subject: "Votre assurance {vehicule} arrive à échéance le {date}",
    body: "Bonjour {nom},\n\nL'assurance de votre {vehicule} ({immat}) arrive à échéance le {date} ({delai}).\n\nPour rester couvert sans interruption, renouvelez-la dès maintenant :\n- Renouvellement {duree} : {prime} TTC\n- En ligne, depuis votre espace client : {espace}\n- Ou auprès de nous, par Wave, Orange Money, MTN MoMo, Moov Money ou en espèces\n\nUne question ? Répondez simplement à cet e-mail.",
  },
  rappel_jour: {
    subject: "Votre assurance {vehicule} expire aujourd'hui",
    body: "Bonjour {nom},\n\nL'assurance de votre {vehicule} ({immat}) expire aujourd'hui. À partir de demain, votre véhicule ne sera plus couvert.\n\nRenouvelez-la dès maintenant : {duree} = {prime} TTC.\n{espace}\n\nNous restons à votre disposition : répondez simplement à cet e-mail.",
  },
  rappel_apres: {
    subject: "Votre assurance {vehicule} a expiré le {date}",
    body: "Bonjour {nom},\n\nL'assurance de votre {vehicule} ({immat}) a expiré le {date}. Votre véhicule n'est plus couvert : circuler sans assurance vous expose à des sanctions et, en cas d'accident, à devoir indemniser vous-même les victimes.\n\nVous pouvez reprendre votre couverture en quelques minutes : {duree} = {prime} TTC.\n{espace}\n\nBesoin d'aide ? Répondez simplement à cet e-mail.",
  },
  contrat: {
    subject: "Votre contrat {contrat} est actif",
    body: "Bonjour {nom},\n\nMerci de votre confiance. Votre {vehicule} ({immat}) est assuré jusqu'au {date} inclus.\n\n- Contrat n° {contrat}\n- Durée : {duree}\n- Prime réglée : {prime} TTC\n\nVotre attestation et votre reçu sont disponibles dans votre espace client : {espace}\nVérifier l'attestation : {lien}\n\nBonne route.",
  },
  sinistre: {
    subject: "Votre dossier de sinistre : {statut}",
    body: "Bonjour {nom},\n\nVotre dossier de sinistre « {dossier} » concernant votre {vehicule} ({immat}) est à l'étape : {statut}.\n\n{detail}\n\nVous pouvez suivre votre dossier dans votre espace client : {espace}\nPour toute précision, répondez simplement à cet e-mail.",
  },
  bienvenue: {
    subject: "Bienvenue chez {agence}",
    body: "Bonjour {nom},\n\nVotre espace client est prêt. Vous pouvez y assurer votre véhicule en quelques minutes, retrouver vos attestations, renouveler votre contrat et déclarer un sinistre.\n\nAccéder à mon espace : {espace}\n\nNotre équipe se tient à votre disposition.",
  },
  demande: {
    subject: "Votre demande : {objet}",
    body: "Bonjour {nom},\n\nNous avons traité votre demande « {objet} ».\n\n{detail}\n\nNous restons à votre disposition : répondez simplement à cet e-mail.",
  },
};

// États d'un dossier de sinistre : mêmes libellés et mêmes notes que la base
// (claim_status_label, claim_status_note) et que l'application (js/gconf.js).
const CLAIM_LABELS: Record<string, string> = {
  received: "Déclaration reçue", reviewing: "En cours d'expertise", expert_assigned: "Expert mandaté",
  approved: "Approuvé", rejected: "Rejeté", paid: "Indemnisé", closed: "Clôturé",
};
const CLAIM_NOTES: Record<string, string> = {
  reviewing: "Votre dossier est en cours d'étude par nos services.",
  expert_assigned: "Un expert a été mandaté : il vous contactera pour fixer un rendez-vous.",
  approved: "Votre dossier est accepté : la prise en charge est accordée.",
  paid: "Votre indemnisation a été versée. Le dossier est clôturé.",
  rejected: "Votre dossier n'a pas pu être pris en charge. Contactez-nous pour plus d'informations.",
  closed: "Votre dossier est clôturé.",
};

// ------------------------------------------------------------- mise en forme
const str = (v: unknown): string => (v == null ? "" : String(v));
// deno-lint-ignore no-control-regex
const line = (v: unknown, max = 200): string => str(v).replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const tidy = (body: string): string => body.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
const own = (o: Record<string, string>, k: string): boolean => Object.prototype.hasOwnProperty.call(o, k);

/** « kouassi » -> « Kouassi », « n'guessan-yao » -> « N'Guessan-Yao ». */
function cap(v: unknown): string {
  return str(v).trim().toLowerCase().replace(/(^|[\s'-])([a-zà-ÿ])/g, (_m, a: string, b: string) => a + b.toUpperCase());
}

/** Formule d'appel : « M. Kouassi », « Mme Koné », sinon le prénom. */
export function greetName(c: MailClient | null | undefined): string {
  if (!c) return "";
  let last = str(c.last_name).trim();
  let first = str(c.first_name).trim();
  if (!last && !first && c.kind !== "entreprise") {
    // Compte ouvert en ligne : seul le nom complet est connu
    const parts = line(c.full_name, 120).split(" ").filter(Boolean);
    if (parts.length === 1) last = parts[0];
    else if (parts.length > 1) { last = parts[parts.length - 1]; first = parts.slice(0, -1).join(" "); }
  }
  const ln = cap(last);
  const civ = c.civility === "Mlle" ? "Mme" : str(c.civility).trim();
  if (civ && ln) return `${civ} ${ln}`;
  return cap(first.split(" ")[0]) || ln || (c.kind === "entreprise" ? str(c.company_name).trim() : "");
}

/** « 115 096 FCFA » (espace insécable simple : lisible dans toutes les messageries). */
export function fcfa(n: unknown): string {
  const v = Math.round(Number(n) || 0);
  return new Intl.NumberFormat("fr-FR").format(v).replace(/[\u202f\u00a0\s]/g, "\u00a0") + " FCFA";
}

// Numéros de Côte d'Ivoire : 10 chiffres, préfixe d'opérateur (comme js/ci.js)
const PREFIXES = new Set(["07", "05", "01", "27", "25", "21"]);
export function phoneFormat(raw: unknown): string {
  const s = str(raw).trim();
  if (!s) return "";
  let d = s.replace(/\D/g, "");
  const intl = /^\s*(\+|00)/.test(s);
  if (intl && d.startsWith("00") && !s.startsWith("+")) d = d.slice(2);
  let n = d;
  if (d.startsWith("225") && (d.length === 13 || (intl && d.length === 11))) n = d.slice(3);
  else if (intl && !d.startsWith("225")) n = "+" + d;
  return /^\d{10}$/.test(n) && PREFIXES.has(n.slice(0, 2)) ? n.replace(/(\d{2})(?=\d)/g, "$1 ") : n;
}

function delay(days: number | null): string {
  if (days == null) return "";
  if (days === 0) return "aujourd'hui";
  if (days === 1) return "demain";
  if (days > 1) return `dans ${days} jours`;
  return `il y a ${-days} ${days === -1 ? "jour" : "jours"}`;
}

// ---------------------------------------------------------------- réglages
const DEFAULT_AGENCY = "Amas Assurances";
const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Réglages utiles à la rédaction, depuis la ligne app_settings (agency, email, email_templates). */
export function readSettings(row: unknown): MailSettings {
  const r = obj(row), a = obj(r.agency), e = obj(r.email), t = obj(r.email_templates);
  const templates: MailSettings["templates"] = {};
  for (const k of Object.keys(TEMPLATES)) {
    const c = obj(t[k]);
    if (typeof c.subject === "string" && typeof c.body === "string" && c.subject.trim() && c.body.trim()) {
      templates[k] = { subject: c.subject.slice(0, 200), body: c.body.slice(0, 5000) };
    }
  }
  return {
    agency: {
      name: line(a.name, 80) || DEFAULT_AGENCY, phone: line(a.phone, 30), whatsapp: line(a.whatsapp, 30),
      email: line(a.email, 120), address: line(a.address, 160),
    },
    email: { senderName: line(e.senderName, 80), replyTo: line(e.replyTo, 120).toLowerCase(), signature: line(e.signature, 300) },
    templates,
  };
}

const cleanUrl = (v: string | undefined): string => {
  const u = str(v).trim().replace(/\/+$/, "");
  return /^https?:\/\/[^\s<>"']+$/i.test(u) ? u : "";
};

/** Adresses du site, lues dans la configuration des fonctions. */
export function mailEnv(): MailEnv {
  const app = cleanUrl(Deno.env.get("APP_URL"));
  return {
    spaceUrl: cleanUrl(Deno.env.get("SPACE_URL")) || (app ? `${app}/app` : ""),
    verifyBase: cleanUrl(Deno.env.get("VERIFY_URL")) || (app ? `${app}/verify` : ""),
    today: today(),
  };
}

// -------------------------------------------------------------- rédaction
/** Pied de message : signature, coordonnées, puis la mention de désinscription. */
export function footer(s: MailSettings, kind: string): string {
  const a = s.agency, out = ["", "--"];
  if (s.email.signature) out.push(s.email.signature);
  out.push([a.name, a.address].filter(Boolean).join(" · "));
  const contact = [
    a.phone ? "Tél. " + phoneFormat(a.phone) : "",
    a.whatsapp && a.whatsapp !== a.phone ? "WhatsApp " + phoneFormat(a.whatsapp) : "",
    s.email.replyTo || a.email || "",
  ].filter(Boolean).join(" · ");
  if (contact) out.push(contact);
  const g = mailGroup(kind);
  if (g === "echeance") {
    out.push("", `Vous recevez ce rappel parce que vous avez un contrat chez ${a.name || DEFAULT_AGENCY}. Pour ne plus recevoir nos rappels par e-mail, répondez « STOP » ou modifiez vos préférences dans votre espace client.`);
  }
  if (g === "information") {
    out.push("", "Pour ne plus recevoir nos informations par e-mail, répondez « STOP » ou modifiez vos préférences dans votre espace client.");
  }
  return out.join("\n");
}

/** Valeurs des variables {nom}, {vehicule}, {date}… pour ce message. */
function variables(job: MailJob, kind: string, s: MailSettings, env: MailEnv): Record<string, string> {
  const v = job.vehicle ?? null, k = job.contract ?? null, x = obj(job.extra);
  const end = k?.end_date ? str(k.end_date).slice(0, 10) : "";
  const days = end ? daysBetween(env.today, end) : null;
  const months = Number(k?.months) || 0;

  // Rappel : prix du renouvellement au tarif en vigueur. Contrat émis : prime réellement réglée.
  let price: unknown = k?.premium;
  if (k && v && months && mailGroup(kind) === "echeance") {
    const q = quote(v, months);
    if (q.ok) price = q.price;
  }
  const link = k?.verify_token && k?.number && env.verifyBase
    ? `${env.verifyBase}?n=${encodeURIComponent(str(k.number))}&t=${encodeURIComponent(str(k.verify_token))}`
    : "";

  const map: Record<string, string> = {
    nom: greetName(job.client) || "cher client",
    vehicule: `${str(v?.brand)} ${str(v?.model)}`.trim() || "véhicule",
    immat: str(v?.plate),
    date: end ? frDate(end) : "",
    delai: delay(days),
    etat: days != null && days < 0 ? "a expiré" : "expire",
    duree: `${months || ""} mois`,
    prime: fcfa(price),
    contrat: str(k?.number),
    lien: link,
    agence: s.agency.name || DEFAULT_AGENCY,
    cabinet: s.agency.name || DEFAULT_AGENCY, // ancien nom de la variable {agence}, encore accepté
    telephone: phoneFormat(s.agency.phone || s.agency.whatsapp),
    agent: "",
    espace: env.spaceUrl,
    statut: "", dossier: "", detail: "", objet: "",
  };
  if (kind === "sinistre") {
    const status = str(x.status) || str(job.claim?.status);
    map.statut = CLAIM_LABELS[status] ?? status;
    map.dossier = line(job.claim?.type, 80) || "Sinistre";
    map.detail = str(x.note).trim() || CLAIM_NOTES[status] || "";
  }
  if (kind === "demande") {
    map.objet = line(x.objet ?? job.request?.type, 120);
    map.detail = str(x.detail ?? job.request?.reply).trim();
  }
  return map;
}

/**
 * Remplit un modèle. Une variable inconnue est laissée telle quelle ; une ligne
 * dont le lien ({espace}, {lien}) n'est pas disponible est retirée plutôt que
 * de se terminer dans le vide.
 */
export function fillTemplate(tpl: string, map: Record<string, string>): string {
  const kept = str(tpl).replace(/\r\n?/g, "\n").split("\n").filter((l) =>
    !(/\{espace\}/.test(l) && !map.espace) && !(/\{lien\}/.test(l) && !map.lien)
  ).join("\n");
  return kept
    .replace(/\{(\w+)\}/g, (m, k: string) => (own(map, k) ? map[k] : m))
    .replace(/\s+\(\)/g, "")
    .replace(/ {2,}/g, " ")
    .trim();
}

/** Type du rappel selon le nombre de jours restants au moment de l'envoi. */
function reminderKind(job: MailJob, env: MailEnv): string {
  const end = job.contract?.end_date ? str(job.contract.end_date).slice(0, 10) : "";
  if (!end) return job.kind;
  const days = daysBetween(env.today, end);
  return days < 0 ? "rappel_apres" : days === 0 ? "rappel_jour" : "rappel_avant";
}

const HAS_FOOTER = /(^|\n)--[ \t]*(\n|$)/;

/**
 * Objet et texte d'un message de la file.
 *   · message automatique (sans texte) : modèle du type, personnalisé ou par défaut ;
 *   · message d'information à un groupe : le texte du gérant, rempli pour chaque
 *     destinataire, suivi de la mention de désinscription (toujours ajoutée ici) ;
 *   · message écrit par l'équipe : envoyé tel quel ; le pied de message est
 *     ajouté s'il a été retiré.
 * Renvoie null si le message n'a ni texte ni modèle.
 */
export function compose(job: MailJob, s: MailSettings, env: MailEnv): { kind: string; subject: string; text: string } | null {
  const typed = typeof job.body === "string" && job.body.trim() !== "";
  if (typed && job.kind !== "information") {
    const body = tidy(str(job.body));
    return {
      kind: job.kind,
      subject: line(job.subject, 150) || "Message de " + (s.agency.name || DEFAULT_AGENCY),
      text: HAS_FOOTER.test(body) ? body : body + "\n" + footer(s, job.kind),
    };
  }
  const kind = !typed && job.auto !== false && mailGroup(job.kind) === "echeance" ? reminderKind(job, env) : job.kind;
  const tpl = typed ? { subject: str(job.subject), body: str(job.body) } : s.templates[kind] ?? TEMPLATES[kind] ?? null;
  if (!tpl) return null;
  const map = variables(job, kind, s, env);
  const subject = line(fillTemplate(tpl.subject, map), 150);
  const text = tidy(fillTemplate(tpl.body, map));
  if (!subject || !text) return null;
  return { kind, subject, text: text + "\n" + footer(s, kind) };
}

// --------------------------------------------------------------------- HTML
export const esc = (v: unknown): string =>
  str(v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const URL_RE = /https:\/\/[^\s<>"'()]+[^\s<>"'().,;:!?]/g;

/** Texte échappé ; seules les adresses https deviennent des liens (le texte du lien est l'adresse elle-même). */
function inline(text: string, color: string): string {
  let out = "", at = 0;
  for (const m of text.matchAll(URL_RE)) {
    const i = m.index ?? 0;
    out += esc(text.slice(at, i)) + `<a href="${esc(m[0])}" style="color:${color};word-break:break-all">${esc(m[0])}</a>`;
    at = i + m[0].length;
  }
  return out + esc(text.slice(at));
}

function block(text: string, color: string): string {
  const out: string[] = [];
  for (const para of text.split(/\n{2,}/)) {
    const lines = para.split("\n").filter((l) => l.trim() !== "");
    if (!lines.length) continue;
    const buf: string[] = [];
    let list: string[] = [];
    const flushText = () => { if (buf.length) { out.push(`<p style="margin:0 0 16px">${buf.join("<br>")}</p>`); buf.length = 0; } };
    const flushList = () => { if (list.length) { out.push(`<ul style="margin:0 0 16px;padding:0 0 0 22px">${list.join("")}</ul>`); list = []; } };
    for (const l of lines) {
      const item = /^\s*[-•]\s+(.*)$/.exec(l);
      if (item) { flushText(); list.push(`<li style="margin:0 0 6px">${inline(item[1], color)}</li>`); }
      else { flushList(); buf.push(inline(l, color)); }
    }
    flushText(); flushList();
  }
  return out.join("");
}

const BUTTONS: Record<Group, string> = {
  echeance: "Renouveler mon assurance", contrat: "Voir mon contrat", sinistre: "Suivre mon dossier",
  bienvenue: "Accéder à mon espace", demande: "", information: "", libre: "",
};

/** Version HTML du message : mêmes mots que le texte, mis en page aux couleurs de la maison. */
export function toHtml(subject: string, text: string, kind: string, s: MailSettings, env: MailEnv): string {
  const royal = "#1B42A1", ink = "#14213D", muted = "#5B6577";
  const cut = text.search(/(^|\n)--[ \t]*(\n|$)/);
  const main = cut >= 0 ? text.slice(0, cut) : text;
  const foot = cut >= 0 ? text.slice(cut).replace(/^\n?--[ \t]*\n?/, "") : "";
  const label = BUTTONS[mailGroup(kind)];
  const button = label && env.spaceUrl && main.includes(env.spaceUrl)
    ? `<p style="margin:8px 0 24px"><a href="${esc(env.spaceUrl)}" style="display:inline-block;background:${royal};color:#ffffff;font-weight:600;text-decoration:none;padding:12px 22px;border-radius:8px">${esc(label)}</a></p>`
    : "";
  const name = esc(s.agency.name || DEFAULT_AGENCY);
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>` +
    `<body style="margin:0;padding:0;background:#F3F5FA">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F5FA"><tr><td align="center" style="padding:24px 12px">` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;border:1px solid #E2E7F0">` +
    `<tr><td style="background:${royal};padding:20px 28px;font-family:Georgia,'Times New Roman',serif;font-size:20px;font-weight:700;color:#ffffff">${name}</td></tr>` +
    `<tr><td style="padding:28px;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.55;color:${ink}">${block(main, royal)}${button}</td></tr>` +
    (foot ? `<tr><td style="padding:18px 28px 24px;border-top:1px solid #E2E7F0;font-family:Arial,Helvetica,sans-serif;font-size:13px;line-height:1.5;color:${muted}">${block(foot, muted)}</td></tr>` : "") +
    `</table></td></tr></table></body></html>`;
}

/** Message prêt à partir, ou null s'il ne peut pas être rédigé. */
export function render(job: MailJob, s: MailSettings, env: MailEnv): Rendered | null {
  const m = compose(job, s, env);
  return m ? { ...m, html: toHtml(m.subject, m.text, m.kind, s, env) } : null;
}

// -------------------------------------------------------------------- envoi
const RESEND_URL = "https://api.resend.com/emails";
const DEFAULT_FROM = "Amas Assurances <contrats@amas-assurances.com>";
const ADDRESS_RE = /^[^\s@<>(),;:"\\[\]]+@[^\s@<>(),;:"\\[\]]+\.[^\s@<>(),;:"\\[\]]{2,}$/;

/** Expéditeur : le nom vient des réglages de l'agence, l'adresse de RESEND_FROM (domaine vérifié chez le prestataire). */
export function sender(s: MailSettings, from: string | undefined): { from: string; address: string } {
  const raw = str(from).trim() || DEFAULT_FROM;
  const m = /^(.*)<([^<>]+)>\s*$/.exec(raw);
  const address = (m ? m[2] : raw).trim().toLowerCase();
  const safe = (v: string) => v.replace(/[^\p{L}\p{N} .'&-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
  const name = safe(s.email.senderName) || safe(m ? m[1] : "") || safe(s.agency.name) || DEFAULT_AGENCY;
  return { from: `${name} <${address}>`, address };
}

export type SendOutcome =
  | { status: "envoye"; id: string }
  | { status: "simule" }
  /** refus : ce message ne partira jamais ; plus_tard : nouvel essai ; debit : trop de demandes ; config : clé ou domaine à corriger */
  | { status: "refus" | "plus_tard" | "debit" | "config"; error: string; wait?: number };

/** Envoie un message par Resend. Ne lève jamais d'exception. */
export async function sendMail(job: MailJob, m: Rendered, s: MailSettings): Promise<SendOutcome> {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key) return { status: "simule" };
  const to = str(job.to).trim().toLowerCase();
  if (!ADDRESS_RE.test(to) || to.length > 120) return { status: "refus", error: "Adresse du destinataire incorrecte" };
  const { from, address } = sender(s, Deno.env.get("RESEND_FROM"));
  if (!ADDRESS_RE.test(address)) return { status: "config", error: "Adresse d'expédition incorrecte (RESEND_FROM)" };

  const reply = ADDRESS_RE.test(s.email.replyTo) ? s.email.replyTo : ADDRESS_RE.test(s.agency.email.toLowerCase()) ? s.agency.email.toLowerCase() : "";
  const group = mailGroup(m.kind);
  const headers: Record<string, string> = {};
  if (group === "echeance" || group === "information") {
    headers["List-Unsubscribe"] = `<mailto:${reply || address}?subject=STOP>`;
  }
  const payload: Record<string, unknown> = { from, to: [to], subject: m.subject, text: m.text, html: m.html };
  if (reply) payload.reply_to = reply;
  if (Object.keys(headers).length) payload.headers = headers;

  let res: Response;
  try {
    res = await fetchT(RESEND_URL, {
      method: "POST",
      // Idempotency-Key : si un envoi a réussi mais n'a pas pu être consigné, le
      // nouvel essai ne produit pas un second message chez le client.
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `amas-mail-${job.id}` },
      body: JSON.stringify(payload),
    }, 12_000);
  } catch (_e) {
    return { status: "plus_tard", error: "Service d'envoi injoignable" };
  }
  let out: Record<string, unknown> = {};
  try { out = obj(await res.json()); } catch (_e) { /* réponse sans JSON */ }
  if (res.ok) return { status: "envoye", id: line(out.id, 100) };

  const detail = line(out.message ?? out.error ?? out.name, 200);
  const error = `Refus du service d'envoi (${res.status})${detail ? " : " + detail : ""}`;
  const about = `${str(out.name)} ${detail}`.toLowerCase();
  if (res.status === 429) {
    const after = Number(res.headers.get("retry-after"));
    const quota = /quota/.test(about);
    return { status: "debit", error, wait: quota ? 3600 : Number.isFinite(after) && after > 0 ? Math.min(Math.ceil(after), 3600) : 60 };
  }
  // Clé refusée, domaine non vérifié, adresse d'expédition incorrecte : c'est le
  // réglage qui est en cause, pas le message. Il reste dans la file.
  if (res.status === 401 || res.status === 403 || /api[ _]?key|invalid_from|from address|`from`|domain/.test(about)) {
    return { status: "config", error };
  }
  if (res.status >= 500 || res.status === 408 || res.status === 409) return { status: "plus_tard", error };
  return { status: "refus", error };
}

// ------------------------------------------------------------ vider la file
/** Client Supabase (clé service_role) : seules ces deux méthodes sont utilisées ici. */
// deno-lint-ignore no-explicit-any
export type Db = { rpc: (fn: string, args?: Record<string, unknown>) => PromiseLike<{ data: any; error: { message?: string } | null }>; from: (table: string) => any };

export interface DrainReport {
  /** Messages remis au prestataire. */
  sent: number;
  /** Messages consignés sans envoi (RESEND_API_KEY absente). */
  simulated: number;
  /** Messages refusés ou impossibles à rédiger (consignés en échec). */
  failed: number;
  /** Messages remis à plus tard. */
  retried: number;
  /** Messages encore dans la file à la fin du passage. */
  pending: number;
  /** Pourquoi le passage s'est arrêté avant la fin de la file (vide : file traitée ou limite atteinte). */
  stopped: "" | "debit" | "config" | "panne" | "base";
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Nouvel essai après une panne du prestataire : 2 min, 10 min, 30 min, 2 h, 6 h
const BACKOFF = [120, 600, 1800, 7200, 21600];

/**
 * Envoie les messages en attente, l'un après l'autre (le prestataire limite le
 * nombre d'envois par seconde). S'arrête à `limit` messages ou `maxMs`
 * millisecondes ; ce qui reste partira au passage suivant.
 */
export async function drainOutbox(sb: Db, opts: { limit?: number; maxMs?: number; gapMs?: number } = {}): Promise<DrainReport> {
  const limit = Math.min(Math.max(Math.floor(opts.limit ?? 40), 1), 500);
  const maxMs = Math.min(Math.max(Math.floor(opts.maxMs ?? 20_000), 1_000), 120_000);
  const gap = Math.min(Math.max(Math.floor(opts.gapMs ?? 600), 0), 5_000);
  const started = Date.now();
  const report: DrainReport = { sent: 0, simulated: 0, failed: 0, retried: 0, pending: 0, stopped: "" };
  const left = () => maxMs - (Date.now() - started);

  const { data: row, error: setErr } = await sb.from("app_settings").select("agency, email, email_templates").eq("id", true).maybeSingle();
  if (setErr) {
    console.error("mail: réglages illisibles (migrations 0014 et 0015 appliquées ?)", setErr.message);
    report.stopped = "base";
    return report;
  }
  const settings = readSettings(row);
  const env = mailEnv();
  const live = Boolean(Deno.env.get("RESEND_API_KEY"));
  if (!env.spaceUrl) console.error("mail: APP_URL (ou SPACE_URL) n'est pas défini : les e-mails partent sans lien vers l'espace client");

  const close = async (id: string, status: "envoye" | "echec" | "simule", m: Rendered | null, error: string | null, provider: string | null) => {
    const { error: e } = await sb.rpc("mail_close", {
      p_id: id, p_status: status, p_subject: m?.subject ?? null, p_body: m?.text ?? null, p_error: error, p_provider: provider,
    });
    if (e) console.error("mail: consignation impossible", id, e.message);
  };
  const retry = async (id: string, error: string | null, wait: number, count: boolean) => {
    const { error: e } = await sb.rpc("mail_retry", { p_id: id, p_error: error, p_delay: wait, p_count: count });
    if (e) console.error("mail: remise à plus tard impossible", id, e.message);
  };

  let done = 0, breakdowns = 0, sends = 0;
  while (!report.stopped && done < limit && left() > 3_000) {
    const { data, error } = await sb.rpc("mail_take", { p_limit: Math.min(5, limit - done) });
    if (error) {
      console.error("mail: prise en charge impossible (migration 0015 appliquée ?)", error.message);
      report.stopped = "base";
      break;
    }
    const jobs = (Array.isArray(data) ? data : []) as MailJob[];
    if (!jobs.length) break;

    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i];
      // Arrêt (panne, débit, temps écoulé) : les messages pris mais non traités
      // sont rendus à la file sans compter l'essai.
      if (report.stopped || left() <= 2_000) {
        await retry(job.id, null, 30, false);
        continue;
      }
      done++;
      let m: Rendered | null = null;
      try {
        m = render(job, settings, env);
      } catch (e) {
        console.error("mail: rédaction impossible", job.id, e);
      }
      if (!m) {
        await close(job.id, "echec", null, "Message impossible à rédiger", null);
        report.failed++;
        continue;
      }
      if (m.kind !== job.kind) {
        // Rappel parti un autre jour que prévu : le journal garde le type du texte réellement envoyé
        const { error: e } = await sb.from("email_outbox").update({ kind: m.kind }).eq("id", job.id);
        if (e) console.error("mail: type du rappel non mis à jour", job.id, e.message);
      }

      if (live && sends > 0 && gap) await sleep(gap);
      let r = await sendMail(job, m, settings);
      sends++;
      if (r.status === "debit" && (r.wait ?? 60) <= 5 && left() > 10_000) {
        // Dépassement bref du débit autorisé : on attend ce que le prestataire demande, une fois
        await sleep((r.wait ?? 1) * 1000 + 250);
        r = await sendMail(job, m, settings);
      }

      if (r.status === "envoye") { await close(job.id, "envoye", m, null, r.id || null); report.sent++; breakdowns = 0; }
      else if (r.status === "simule") { await close(job.id, "simule", m, null, null); report.simulated++; }
      else if (r.status === "refus") { await close(job.id, "echec", m, r.error, null); report.failed++; breakdowns = 0; }
      else if (r.status === "debit") { await retry(job.id, r.error, r.wait ?? 60, false); report.retried++; report.stopped = "debit"; }
      else if (r.status === "config") {
        console.error("mail: envoi refusé, configuration à corriger (RESEND_API_KEY, RESEND_FROM, domaine vérifié)", r.error);
        await retry(job.id, r.error, 900, false);
        report.retried++; report.stopped = "config";
      } else {
        const n = Math.max(Number(job.attempts) || 1, 1);
        await retry(job.id, r.error, BACKOFF[Math.min(n, BACKOFF.length) - 1], true);
        report.retried++;
        if (++breakdowns >= 2) report.stopped = "panne";
      }
    }
  }

  const { data: pending } = await sb.rpc("mail_pending");
  report.pending = Number(pending) || 0;
  return report;
}
