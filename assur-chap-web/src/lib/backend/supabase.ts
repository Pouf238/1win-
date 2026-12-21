// ==========================================================================
// Amas Assurances — Backend Supabase (production)
// Auth + PostgreSQL (RLS) + Edge Functions (CinetPay, PDF, notifications).
// Porté depuis assur-chap/js/api.js (couche supaLayer).
// ==========================================================================
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabase, functionsUrl, SUPABASE_ANON_KEY } from "@/lib/supabase/client";
import {
  nUser,
  nVehicle,
  nContract,
  nPayment,
  nClaim,
  nNotif,
  type CompanyRow,
  type ContractRow,
  type ClaimRow,
  type NotificationRow,
  type PaymentRow,
  type UserRow,
  type VehicleRow,
} from "@/lib/supabase/rows";
import type { AdminData, AgentStats, AuthResult, Backend, CardPhotos, CardSide, ChatMessage, ChatReply, MfaEnroll, NewClaim, NewVehicle, NotificationPrefs, OAuthProvider, StorageBucket, VehicleOcr } from "./types";
import type { AdminStats, Contract, User, VerifyResult } from "@/lib/types";

let companiesCache: CompanyRow[] = [];

function sb(): SupabaseClient {
  const client = getSupabase();
  if (!client) throw new Error("Supabase non configuré");
  return client;
}

// Nom de l'assureur des contrats (Amas Assurances ; colonnes publiques seulement)
async function loadCompanies(): Promise<CompanyRow[]> {
  if (companiesCache.length) return companiesCache;
  const { data } = await sb().from("insurance_companies").select("id, name, slug, brand_color");
  companiesCache = (data as CompanyRow[]) || [];
  return companiesCache;
}

// Énergie au format de la base (enum fuel_type)
function fuelCode(fuel: string | null | undefined): "essence" | "diesel" | "hybride" | "electrique" {
  const f = String(fuel ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (/diesel|gasoil|gazole/.test(f)) return "diesel";
  if (/hybride/.test(f)) return "hybride";
  if (/electrique/.test(f)) return "electrique";
  return "essence";
}

function fileToBase64(file: File): Promise<{ base64: string; mimeType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const base64 = result.includes(",") ? result.split(",")[1] : result;
      resolve({ base64, mimeType: file.type || "image/jpeg" });
    };
    reader.onerror = () => reject(new Error("Lecture du fichier impossible"));
    reader.readAsDataURL(file);
  });
}

async function accessToken(): Promise<string | null> {
  const { data } = await sb().auth.getSession();
  return data.session?.access_token ?? null;
}

async function callFn<T = Record<string, unknown>>(name: string, body: unknown, useAuth = true): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY };
  if (useAuth) {
    const t = await accessToken();
    if (t) headers.Authorization = "Bearer " + t;
  }
  let res: Response;
  try {
    res = await fetch(functionsUrl() + "/" + name, {
      method: "POST",
      headers,
      body: JSON.stringify(body ?? {}),
    });
  } catch {
    return { error: "Connexion impossible. Vérifiez votre réseau puis réessayez." } as T;
  }
  // Toujours un objet : { error } quand le serveur refuse ou répond autre chose que du JSON
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    if (!res.ok && typeof obj.error !== "string") obj.error = httpError(res.status);
    return obj as T;
  }
  return { error: res.ok ? "Réponse inattendue du serveur." : httpError(res.status) } as T;
}

function httpError(status: number): string {
  if (status === 429) return "Trop de demandes : patientez quelques secondes puis réessayez.";
  if (status === 401 || status === 403) return "Session expirée : reconnectez-vous.";
  if (status === 413) return "Fichier trop lourd.";
  if (status >= 500) return "Service momentanément indisponible. Réessayez dans un instant.";
  return "La demande n'a pas abouti. Réessayez.";
}

async function loadProfile(): Promise<User | null> {
  const { data: au } = await sb().auth.getUser();
  if (!au.user) return null;
  const { data } = await sb().from("users").select("*").eq("id", au.user.id).single();
  return nUser(data as UserRow) ?? { id: au.user.id, name: au.user.email ?? "", email: au.user.email ?? "", phone: "", role: "client", referralCode: "", createdAt: new Date().toISOString() };
}

// Pipeline d'achat : initiation paiement -> (redirection | webhook simulé) -> contrat.
// Seuls le véhicule et la durée sont envoyés : le serveur relit la grille Amas
// et fixe lui-même le montant à payer.
async function purchase(params: { vehicleId: string; months: number; payMethod: string; phone?: string }): Promise<Contract | null> {
  const init = await callFn<{
    error?: string;
    simulated?: boolean;
    payment_url?: string;
    transaction_id?: string;
  }>("cinetpay-initiate", {
    vehicleId: params.vehicleId,
    months: params.months,
    provider: params.payMethod || "cinetpay",
    phone: params.phone,
  });
  if (init.error) throw new Error(init.error);

  // Paiement réel : redirection vers la page du prestataire
  if (init.payment_url && !init.simulated) {
    if (!/^https:\/\//i.test(init.payment_url)) throw new Error("Lien de paiement invalide.");
    window.location.href = init.payment_url;
    return null;
  }

  // Mode simulation (clés CinetPay non configurées) : finalisation via webhook
  const hook = await callFn<{ error?: string; contract_number?: string }>(
    "cinetpay-webhook",
    { transaction_id: init.transaction_id, simulated: true }
  );
  if (hook.error) throw new Error(hook.error);

  const contracts = await supabaseBackend.getContracts();
  return contracts.find((c) => c.number === hook.contract_number) ?? contracts[0] ?? null;
}

export const supabaseBackend: Backend = {
  mode: "supabase",

  // --- Auth ---
  async getCurrentUser() {
    return loadProfile();
  },

  async login(identifier, password): Promise<AuthResult> {
    const isEmail = identifier.includes("@");
    const { error } = await sb().auth.signInWithPassword(
      isEmail ? { email: identifier, password } : { phone: identifier, password }
    );
    if (error) return { error: error.message };
    const user = await loadProfile();
    return user ? { user } : { error: "Profil introuvable." };
  },

  async register(d): Promise<AuthResult> {
    const { data, error } = await sb().auth.signUp({
      email: d.email,
      password: d.password ?? "",
      options: { data: { full_name: d.name, phone: d.phone, referral_code: d.referredBy ?? null } },
    });
    if (error) return { error: error.message };
    if (!data.session) return { info: "Vérifiez votre email pour confirmer votre compte." };
    const user = await loadProfile();
    return user ? { user } : { info: "Compte créé." };
  },

  async loginDemo(): Promise<AuthResult> {
    return this.login("demo@amas-assurances.com", "demo");
  },

  async logout() {
    await sb().auth.signOut();
  },

  // --- OAuth & 2FA ---
  async signInWithOAuth(provider: OAuthProvider): Promise<{ error?: string }> {
    const redirectTo = (typeof window !== "undefined" ? window.location.origin : "") + "/app";
    const { error } = await sb().auth.signInWithOAuth({ provider, options: { redirectTo } });
    return { error: error?.message };
  },

  async mfaStatus(): Promise<boolean> {
    const { data } = await sb().auth.mfa.listFactors();
    const totp = (data?.totp ?? []) as { status: string }[];
    return totp.some((f) => f.status === "verified");
  },

  async mfaEnroll(): Promise<MfaEnroll> {
    const { data, error } = await sb().auth.mfa.enroll({ factorType: "totp" });
    if (error) throw new Error(error.message);
    return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
  },

  async mfaVerify(factorId: string, code: string): Promise<{ error?: string }> {
    const { data: challenge, error: cErr } = await sb().auth.mfa.challenge({ factorId });
    if (cErr) return { error: cErr.message };
    const { error } = await sb().auth.mfa.verify({ factorId, challengeId: challenge.id, code });
    return { error: error?.message };
  },

  async mfaDisable(): Promise<void> {
    const { data } = await sb().auth.mfa.listFactors();
    const factors = (data?.totp ?? []) as { id: string }[];
    for (const f of factors) await sb().auth.mfa.unenroll({ factorId: f.id });
  },

  async updateProfile(d) {
    const { data: au } = await sb().auth.getUser();
    if (!au.user) return null;
    const { data, error } = await sb()
      .from("users")
      .update({ full_name: d.name, phone: d.phone })
      .eq("id", au.user.id)
      .select()
      .single();
    if (error) return null;
    const user = nUser(data as UserRow);
    if (!user) return null;
    // Nouvel e-mail : Supabase envoie un lien de confirmation ; la table users
    // est mise à jour par trigger une fois l'adresse confirmée (migration 0011).
    const email = d.email.trim();
    if (email && email.toLowerCase() !== (au.user.email ?? "").toLowerCase()) {
      const { error: mailErr } = await sb().auth.updateUser({ email });
      if (mailErr) throw new Error(mailErr.message);
      return { ...user, emailPending: email };
    }
    return user;
  },

  // --- Véhicules ---
  async getVehicles() {
    const { data } = await sb().from("vehicles").select("*").order("created_at", { ascending: false });
    return ((data as VehicleRow[]) || []).map(nVehicle);
  },

  async addVehicle(d: NewVehicle) {
    const { data: au } = await sb().auth.getUser();
    const row = {
      user_id: au.user?.id,
      brand: d.brand,
      model: d.model,
      year: d.year,
      plate: d.plate,
      vin: d.vin || null,
      // Catégorie de la grille Amas et donnée qui fixe la tranche (migration 0012)
      tariff_category: d.category,
      fiscal_power: d.category === "vp" ? d.power ?? null : null,
      fuel: fuelCode(d.fuel), // colonne obligatoire (essence par défaut) ; seule la fiche VP l'utilise
      payload_kg: d.category === "tpc" || d.category === "tpm" ? d.payloadKg ?? null : null,
      engine_cc: d.category === "cyclo" ? d.engineCc ?? null : null,
      registration_doc_url: d.registrationDocUrl ?? null,
      // colonne ajoutée par la migration 0010 : envoyée seulement quand il y a un verso
      ...(d.registrationDocBackUrl ? { registration_doc_back_url: d.registrationDocBackUrl } : {}),
    };
    const { data, error } = await sb().from("vehicles").insert(row).select().single();
    if (error) throw new Error(error.message);
    return nVehicle(data as VehicleRow);
  },

  async removeVehicle(id) {
    const { error } = await sb().from("vehicles").delete().eq("id", id);
    if (error) throw new Error(error.message);
  },

  // --- Contrats ---
  async getContracts() {
    const companies = await loadCompanies();
    const { data } = await sb().from("contracts").select("*").order("created_at", { ascending: false });
    return ((data as ContractRow[]) || []).map((r) => nContract(r, companies));
  },

  async createContract(vehicleId, months, method) {
    const user = await loadProfile();
    return purchase({ vehicleId, months, payMethod: method, phone: user?.phone });
  },

  async renewContract(id) {
    const contracts = await this.getContracts();
    const c = contracts.find((x) => x.id === id);
    if (!c) return null;
    return purchase({ vehicleId: c.vehicleId, months: c.months, payMethod: "cinetpay" });
  },

  async getContractPdf(contractId): Promise<string | null> {
    const read = async () => {
      const { data } = await sb().from("contracts").select("pdf_url").eq("id", contractId).single();
      return (data as { pdf_url?: string } | null)?.pdf_url ?? null;
    };
    let path = await read();
    if (!path) {
      await callFn("generate-contract-pdf", { contractId }); // génère le PDF (best-effort)
      path = await read();
    }
    if (!path) return null;
    if (/^https?:\/\//.test(path)) return path;
    const { data: signed } = await sb().storage.from("contracts").createSignedUrl(path, 3600);
    return signed?.signedUrl ?? null;
  },

  // --- Paiements ---
  async getPayments() {
    const { data } = await sb().from("payments").select("*").order("created_at", { ascending: false });
    return ((data as PaymentRow[]) || []).map(nPayment);
  },

  // --- Sinistres ---
  async getClaims() {
    const { data } = await sb().from("claims").select("*").order("created_at", { ascending: false });
    return ((data as ClaimRow[]) || []).map(nClaim);
  },

  async addClaim(d: NewClaim) {
    const { data: au } = await sb().auth.getUser();
    const row = {
      user_id: au.user?.id,
      contract_id: d.contractId,
      vehicle_id: d.vehicleId || null,
      type: d.type,
      description: d.description,
      location: d.location,
      latitude: d.latitude ?? null,
      longitude: d.longitude ?? null,
      media_urls: d.mediaUrls,
    };
    const { data, error } = await sb().from("claims").insert(row).select().single();
    if (error) throw new Error(error.message);
    const claim = nClaim(data as ClaimRow);
    // Analyse anti-fraude (best-effort, asynchrone)
    callFn("fraud-check", { claimId: claim.id }).catch(() => {});
    return claim;
  },

  // --- Notifications ---
  async getNotifications() {
    const { data } = await sb().from("notifications").select("*").order("created_at", { ascending: false });
    return ((data as NotificationRow[]) || []).map(nNotif);
  },

  async markAllRead() {
    const { data: au } = await sb().auth.getUser();
    if (!au.user) return;
    await sb().from("notifications").update({ read: true }).eq("user_id", au.user.id).eq("read", false);
  },

  // --- Préférences de notification ---
  async getNotificationPrefs(): Promise<NotificationPrefs> {
    const { data: au } = await sb().auth.getUser();
    if (!au.user) return { whatsapp: true, email: true, sms: false };
    const { data } = await sb().from("users").select("notify_whatsapp, notify_email, notify_sms").eq("id", au.user.id).single();
    const r = (data as { notify_whatsapp?: boolean; notify_email?: boolean; notify_sms?: boolean } | null) ?? {};
    return { whatsapp: r.notify_whatsapp !== false, email: r.notify_email !== false, sms: r.notify_sms === true };
  },

  async setNotificationPrefs(prefs: NotificationPrefs): Promise<void> {
    const { data: au } = await sb().auth.getUser();
    if (!au.user) return;
    const { error } = await sb()
      .from("users")
      .update({ notify_whatsapp: prefs.whatsapp, notify_email: prefs.email, notify_sms: prefs.sms })
      .eq("id", au.user.id);
    if (error) throw new Error(error.message);
  },

  // --- Storage ---
  async uploadFile(bucket: StorageBucket, file: File): Promise<string> {
    const { data: au } = await sb().auth.getUser();
    if (!au.user) throw new Error("Non authentifié");
    const safe = file.name.replace(/[^A-Za-z0-9._-]/g, "_");
    const path = `${au.user.id}/${Date.now()}-${safe}`;
    const { error } = await sb().storage.from(bucket).upload(path, file, { upsert: false });
    if (error) throw new Error(error.message);
    return path;
  },

  // --- OCR / IA ---
  async ocrVehicleDoc(photos: CardPhotos): Promise<VehicleOcr> {
    const sides = (["recto", "verso"] as CardSide[]).filter((s) => photos[s]);
    if (!sides.length) throw new Error("Ajoutez une photo de la carte grise.");
    const images = await Promise.all(
      sides.map(async (side) => {
        const { base64, mimeType } = await fileToBase64(photos[side] as File);
        return { side, imageBase64: base64, mimeType };
      }),
    );
    const res = await callFn<{ error?: string; retryAfter?: number; simulated?: boolean; fields?: VehicleOcr }>("ocr-document", {
      images,
      docType: "carte_grise",
    });
    if (res.error) {
      // retryAfter (secondes) : l'écran attend avant de proposer une relecture
      throw Object.assign(new Error(res.error), { retryAfter: Number(res.retryAfter) || 0 });
    }
    return { ...(res.fields ?? {}), simulated: res.simulated };
  },

  async chat(messages: ChatMessage[], lang: string): Promise<ChatReply> {
    const res = await callFn<{ error?: string; reply?: string; simulated?: boolean }>("ai-assistant", { messages, lang });
    if (res.error && !res.reply) throw new Error(res.error);
    return { reply: res.reply ?? "", simulated: res.simulated };
  },

  // --- Realtime ---
  onChanges(tables: string[], cb: () => void): () => void {
    const client = getSupabase();
    if (!client) return () => {};
    const channel = client.channel("rt-" + tables.join("-") + "-" + Math.random().toString(36).slice(2, 6));
    tables.forEach((table) => {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, () => cb());
    });
    channel.subscribe();
    return () => {
      client.removeChannel(channel);
    };
  },

  // --- Admin ---
  async adminStats(): Promise<AdminStats> {
    const { data } = await sb().rpc("admin_dashboard_stats");
    const s = (data as Record<string, number>) || {};
    return {
      clients: s.clients || 0,
      contracts: s.contracts || 0,
      active: s.active || 0,
      expiring: s.expiring || 0,
      claims: s.claims || 0,
      revenueAll: Number(s.revenue_all || 0),
      revenueMonth: Number(s.revenue_month || 0),
      revenueDay: Number(s.revenue_day || 0),
      // part des clients ayant souscrit au moins un contrat (migration 0012)
      conversion: Number(s.conversion || 0),
    };
  },

  async adminData(): Promise<AdminData> {
    const companies = await loadCompanies();
    const [c, u, cl, v] = await Promise.all([
      sb().from("contracts").select("*").order("created_at", { ascending: false }),
      sb().from("users").select("*"),
      sb().from("claims").select("*").order("created_at", { ascending: false }),
      sb().from("vehicles").select("*"),
    ]);
    return {
      contracts: ((c.data as ContractRow[]) || []).map((r) => nContract(r, companies)),
      users: ((u.data as UserRow[]) || []).map((r) => nUser(r)).filter((x): x is User => x !== null),
      claims: ((cl.data as ClaimRow[]) || []).map(nClaim),
      vehicles: ((v.data as VehicleRow[]) || []).map(nVehicle),
    };
  },

  // --- Agent / Courtier ---
  async agentStats(): Promise<AgentStats> {
    const { data } = await sb().rpc("agent_stats");
    const s = (data as Record<string, unknown>) || {};
    const list = Array.isArray(s.clients_list) ? (s.clients_list as Record<string, string>[]) : [];
    return {
      referralCode: String(s.referral_code ?? ""),
      clients: Number(s.clients ?? 0),
      sales: Number(s.sales ?? 0),
      revenue: Number(s.revenue ?? 0),
      commission: Number(s.commission ?? 0),
      clientsList: list.map((c) => ({ name: c.name ?? "", email: c.email ?? "", joinedAt: c.joined_at ?? "" })),
    };
  },

  // --- Public ---
  async verifyContract(contractNumber, token): Promise<VerifyResult | null> {
    const { data, error } = await sb().rpc("verify_contract", { p_number: contractNumber, p_token: token });
    if (error && /tentatives/i.test(error.message)) throw new Error(error.message);
    if (error || !Array.isArray(data) || data.length === 0) return null;
    return data[0] as VerifyResult;
  },
};
