// ==========================================================================
// Amas Assurances — Backend local (repli démo, localStorage)
// Implémente l'interface Backend en enveloppant le store local.
// Utilisé uniquement quand Supabase n'est pas configuré.
// ==========================================================================
import { getStore } from "@/lib/store";
import { daysUntil } from "@/lib/format";
import type { AdminData, AgentStats, AuthResult, Backend, CardPhotos, ChatMessage, ChatReply, MfaEnroll, NewClaim, NewVehicle, NotificationPrefs, OAuthProvider, StorageBucket, VehicleOcr } from "./types";
import { quote } from "@/lib/pricing";
import type { User, VerifyResult } from "@/lib/types";

export const localBackend: Backend = {
  mode: "local",

  async getCurrentUser() {
    getStore().reload();
    return getStore().currentUser();
  },

  async login(identifier, password): Promise<AuthResult> {
    const r = getStore().login(identifier, password);
    return r.error ? { error: r.error } : { user: r.user };
  },

  async register(d): Promise<AuthResult> {
    const r = getStore().register(d);
    return r.error ? { error: r.error } : { user: r.user };
  },

  async loginDemo(): Promise<AuthResult> {
    const u = getStore().loginAs("u_demo");
    return u ? { user: u } : { error: "Compte démo indisponible." };
  },

  async logout() {
    getStore().logout();
  },

  async updateProfile(d) {
    return getStore().updateProfile(d);
  },

  // OAuth & 2FA indisponibles en mode démo (nécessitent Supabase)
  async signInWithOAuth(_provider: OAuthProvider): Promise<{ error?: string }> {
    return { error: "Connexion sociale disponible une fois Supabase configuré." };
  },
  async mfaStatus(): Promise<boolean> {
    return false;
  },
  async mfaEnroll(): Promise<MfaEnroll> {
    throw new Error("La double authentification nécessite Supabase.");
  },
  async mfaVerify(): Promise<{ error?: string }> {
    return { error: "Indisponible en mode démo." };
  },
  async mfaDisable(): Promise<void> {
    /* no-op */
  },

  async getVehicles() {
    return getStore().vehicles();
  },

  async addVehicle(d: NewVehicle) {
    return getStore().addVehicle(d);
  },

  async removeVehicle(id) {
    getStore().removeVehicle(id);
  },

  async getContracts() {
    return getStore().contracts();
  },

  async createContract(vehicleId, months, method) {
    return getStore().createContract(vehicleId, months, method);
  },

  async renewContract(id) {
    return getStore().renewContract(id);
  },

  async getContractPdf(): Promise<string | null> {
    // Mode démo : pas de génération réelle de PDF
    return null;
  },

  async getPayments() {
    return getStore().payments();
  },

  async getClaims() {
    return getStore().claims();
  },

  async addClaim(d: NewClaim) {
    const { mediaUrls, ...rest } = d;
    return getStore().addClaim({ ...rest, photos: mediaUrls.length });
  },

  async getNotifications() {
    return getStore().notifications();
  },

  async markAllRead() {
    getStore().markAllRead();
  },

  async getNotificationPrefs(): Promise<NotificationPrefs> {
    try {
      const raw = window.localStorage.getItem("ac_notify_prefs");
      if (raw) return JSON.parse(raw) as NotificationPrefs;
    } catch {
      /* ignore */
    }
    return { whatsapp: true, email: true, sms: false };
  },

  async setNotificationPrefs(prefs: NotificationPrefs): Promise<void> {
    try {
      window.localStorage.setItem("ac_notify_prefs", JSON.stringify(prefs));
    } catch {
      /* ignore */
    }
  },

  // Storage simulé (mode démo) : renvoie un chemin factice
  async uploadFile(bucket: StorageBucket, file: File) {
    return `${bucket}/demo/${Date.now()}-${file.name}`;
  },

  // OCR simulé (mode démo) : échantillon plausible ; le recto donne l'identité du véhicule, le verso les caractéristiques
  async ocrVehicleDoc(photos: CardPhotos): Promise<VehicleOcr> {
    await new Promise((r) => setTimeout(r, 800));
    const front = { brand: "Toyota", model: "Corolla", year: 2019, plate: "AB-4521-CI", genre: "VP", vehicleKind: "voiture" };
    const back = { vin: "JTDBR32E720123456", power: 8, fuel: "essence", usage: "privé" };
    return { ...(photos.recto ? front : {}), ...(photos.verso ? back : {}), isRegistrationCard: true, notCardImages: [], simulated: true };
  },

  // Assistant simulé (mode démo) : règles simples par mots-clés
  async chat(messages: ChatMessage[], lang: string): Promise<ChatReply> {
    await new Promise((r) => setTimeout(r, 600));
    const last = [...messages].reverse().find((m) => m.role === "user")?.content.toLowerCase() ?? "";
    const en = lang === "en";
    const fmt = (n: number) => Math.round(n).toLocaleString(en ? "en-GB" : "fr-FR");
    const car = quote({ category: "vp", power: 8, fuel: "Essence" }, 12);
    const moto = quote({ category: "cyclo", engineCc: 125 }, 12);
    const carPrice = car.ok ? fmt(car.price) : "";
    const motoPrice = moto.ok ? fmt(moto.price) : "";
    let reply: string;
    if (/(bonjour|salut|hello|hi|hey)/.test(last))
      reply = en
        ? "Hi! I'm the Amas Assurances assistant. I can explain your cover, how your price is calculated, or help you report a claim."
        : "Bonjour ! Je suis l'assistant Amas Assurances. Je peux vous expliquer votre garantie, le calcul de votre prix ou vous aider à déclarer un sinistre.";
    else if (/(sinistre|accident|claim)/.test(last))
      reply = en
        ? "To report a claim: Claims → New claim, describe the accident, add photos and your location, then submit and follow it live."
        : "Pour déclarer un sinistre : Sinistres → Déclarer, décrivez l'accident, ajoutez photos et position GPS, puis envoyez et suivez le traitement en direct.";
    else if (/(moto|scooter|deux-roues|cyclo|motorbike)/.test(last))
      reply = en
        ? `A 125 cc motorbike costs ${motoPrice} FCFA for 12 months with Amas, taxes included (6 or 12 months). Add it with its registration card to get your exact price.`
        : `Pour une moto de 125 cm³, c'est ${motoPrice} FCFA pour 12 mois chez Amas, taxes comprises (6 ou 12 mois). Ajoutez-la avec sa carte grise pour votre prix exact.`;
    else if (/(prix|tarif|combien|calcul|price|cost|how much)/.test(last))
      reply = en
        ? `Your price comes from the official Amas rate grid: vehicle category, then fiscal power and fuel, payload or engine size, and the duration (1 to 12 months). Example: an 8 CV petrol car costs ${carPrice} FCFA for 12 months, taxes included.`
        : `Votre prix vient de la grille officielle Amas : catégorie du véhicule, puis puissance fiscale et énergie, charge utile ou cylindrée, et la durée (1 à 12 mois). Exemple : une voiture 8 CV essence coûte ${carPrice} FCFA pour 12 mois, taxes comprises.`;
    else if (/(garantie|couvert|couvre|cover|tiers|risques|formule|plan)/.test(last))
      reply = en
        ? "Amas covers third-party liability with legal defence, plus passenger cover for private cars. It is the compulsory cover to drive."
        : "Amas vous couvre en responsabilité civile, avec la défense et recours, et l'individuelle personnes transportées pour les voitures particulières. C'est l'assurance obligatoire pour circuler.";
    else if (/(durée|duree|mois|month|duration)/.test(last))
      reply = en
        ? "You choose the duration: 1 to 12 months for cars and vans, 6 or 12 months for two-wheelers. The longer the cover, the lower the monthly cost."
        : "Vous choisissez la durée : de 1 à 12 mois pour les voitures et utilitaires, 6 ou 12 mois pour les deux-roues. Plus la durée est longue, plus le coût mensuel baisse.";
    else
      reply = en
        ? "I can help with your cover, your price, renewals and claims. (Demo mode — configure OpenAI for full answers.)"
        : "Je peux vous aider sur votre garantie, votre prix, le renouvellement et les sinistres. (Mode démo — configurez OpenAI pour des réponses complètes.)";
    return { reply, simulated: true };
  },

  // Pas de realtime en mode local
  onChanges() {
    return () => {};
  },

  async adminStats() {
    return getStore().adminStats();
  },

  async adminData(): Promise<AdminData> {
    const s = getStore();
    return {
      contracts: [...s.db.contracts].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
      users: s.db.users,
      claims: s.db.claims,
      vehicles: s.db.vehicles,
    };
  },

  async agentStats(): Promise<AgentStats> {
    return getStore().agentStats();
  },

  async verifyContract(contractNumber, token): Promise<VerifyResult | null> {
    const s = getStore();
    s.reload();
    const c = s.db.contracts.find((x) => x.number === contractNumber.trim());
    if (!c || c.verifyToken.toUpperCase() !== token.trim().toUpperCase()) return null;
    const v = s.vehicle(c.vehicleId);
    const u = s.db.users.find((x) => x.id === c.userId);
    return {
      valid: daysUntil(c.endDate) >= 0 && c.status === "active",
      contract_number: c.number,
      insurer: c.insurer,
      coverage_name: c.coverageName,
      insured_name: (u as User | undefined)?.name ?? "",
      vehicle: v ? `${v.brand} ${v.model} (${v.year})` : "",
      plate: v?.plate ?? "",
      start_date: c.startDate,
      end_date: c.endDate,
      status: c.status,
    };
  },
};
