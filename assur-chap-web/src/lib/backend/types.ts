// ==========================================================================
// Amas Assurances — Interface Backend (source unique de vérité)
// Deux implémentations : SupabaseBackend (production) & LocalBackend (repli démo).
// Toutes les méthodes sont asynchrones.
// ==========================================================================
import type {
  AdminStats,
  Claim,
  Contract,
  Notification,
  Payment,
  User,
  VehicleCategory,
  VerifyResult,
  Vehicle,
} from "@/lib/types";

export interface NewVehicle {
  brand: string;
  model: string;
  year: number;
  plate: string;
  vin: string;
  /** Catégorie de la grille Amas, puis la donnée qui fixe la tranche */
  category: VehicleCategory;
  power?: number | null;
  fuel?: string | null;
  payloadKg?: number | null;
  engineCc?: number | null;
  /** Photo du recto de la carte grise (chemin Storage) */
  registrationDocUrl?: string;
  /** Photo du verso de la carte grise (chemin Storage) */
  registrationDocBackUrl?: string;
}

/** Faces de la carte grise : les informations sont réparties sur le recto et le verso. */
export type CardSide = "recto" | "verso";
export type CardPhotos = Partial<Record<CardSide, File>>;

export interface NewClaim {
  contractId: string;
  vehicleId: string;
  type: string;
  description: string;
  location: string;
  mediaUrls: string[];
  latitude?: number;
  longitude?: number;
}

export type StorageBucket = "documents" | "claims";

export type OAuthProvider = "google" | "apple";

export interface MfaEnroll {
  factorId: string;
  qr: string; // data URL (SVG) du QR à scanner
  secret: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatReply {
  reply: string;
  simulated?: boolean;
}

export interface NotificationPrefs {
  whatsapp: boolean;
  email: boolean;
  sms: boolean;
}

export interface AgentClient {
  name: string;
  email: string;
  joinedAt: string;
}

export interface AgentStats {
  referralCode: string;
  clients: number;
  sales: number;
  revenue: number;
  commission: number;
  clientsList: AgentClient[];
}

/** Champs extraits d'une carte grise par l'OCR (tous optionnels). */
export interface VehicleOcr {
  brand?: string;
  model?: string;
  year?: number;
  plate?: string;
  vin?: string;
  power?: number;
  fuel?: string;
  /** Genre national inscrit sur la carte (VP, CTTE, CAM, MTL, TCP…) */
  genre?: string;
  /** voiture | utilitaire | deux-roues */
  vehicleKind?: string;
  /** privé, propre compte, transport public de marchandises, transport de personnes, taxi */
  usage?: string;
  /** Charge utile (CU), PTAC et poids à vide, en kg */
  payloadKg?: number;
  grossWeightKg?: number;
  emptyWeightKg?: number;
  /** Cylindrée en cm³ (deux-roues) */
  engineCc?: number;
  ownerName?: string;
  /** false si aucune photo ne montre une carte grise */
  isRegistrationCard?: boolean;
  /** numéros des photos envoyées (1 = 1re…) qui ne montrent pas une carte grise */
  notCardImages?: number[];
  notes?: string;
  simulated?: boolean;
}

export interface AuthResult {
  user?: User;
  error?: string;
  /** message d'info non bloquant (ex : confirmation email requise) */
  info?: string;
}

export interface AdminData {
  contracts: Contract[];
  users: User[];
  claims: Claim[];
  vehicles: Vehicle[];
}

export interface Backend {
  readonly mode: "supabase" | "local";

  // --- Auth ---
  getCurrentUser(): Promise<User | null>;
  login(identifier: string, password: string): Promise<AuthResult>;
  register(d: { name: string; email: string; phone?: string; password?: string; referredBy?: string | null }): Promise<AuthResult>;
  loginDemo(): Promise<AuthResult>;
  logout(): Promise<void>;
  /** emailPending : nouvel e-mail en attente de confirmation (lien envoyé). */
  updateProfile(d: { name: string; email: string; phone: string }): Promise<(User & { emailPending?: string }) | null>;

  // --- OAuth & 2FA ---
  signInWithOAuth(provider: OAuthProvider): Promise<{ error?: string }>;
  mfaStatus(): Promise<boolean>;
  mfaEnroll(): Promise<MfaEnroll>;
  mfaVerify(factorId: string, code: string): Promise<{ error?: string }>;
  mfaDisable(): Promise<void>;

  // --- Données (périmètre utilisateur courant, sécurisé par RLS) ---
  getVehicles(): Promise<Vehicle[]>;
  addVehicle(d: NewVehicle): Promise<Vehicle>;
  removeVehicle(id: string): Promise<void>;

  getContracts(): Promise<Contract[]>;
  /** Souscription Amas : le montant est fixé par la grille officielle (côté serveur en production).
   *  Retourne le contrat, ou null si redirection vers une page de paiement externe. */
  createContract(vehicleId: string, months: number, method: string): Promise<Contract | null>;
  renewContract(id: string): Promise<Contract | null>;
  /** Renvoie une URL téléchargeable du PDF du contrat (génère si absent), ou null. */
  getContractPdf(contractId: string): Promise<string | null>;

  getPayments(): Promise<Payment[]>;
  getClaims(): Promise<Claim[]>;
  addClaim(d: NewClaim): Promise<Claim>;

  getNotifications(): Promise<Notification[]>;
  markAllRead(): Promise<void>;

  // --- Préférences de notification (canaux) ---
  getNotificationPrefs(): Promise<NotificationPrefs>;
  setNotificationPrefs(prefs: NotificationPrefs): Promise<void>;

  // --- Storage ---
  /** Téléverse un fichier (bucket privé, scope utilisateur) et renvoie son chemin. */
  uploadFile(bucket: StorageBucket, file: File): Promise<string>;

  // --- OCR / IA ---
  /** Extrait les champs d'une carte grise depuis les photos du recto et/ou du verso, lues ensemble (OpenAI Vision). */
  ocrVehicleDoc(photos: CardPhotos): Promise<VehicleOcr>;
  /** Assistant conversationnel (OpenAI) — répond dans la langue donnée. */
  chat(messages: ChatMessage[], lang: string): Promise<ChatReply>;

  // --- Realtime ---
  /** S'abonne aux changements de tables (re-fetch côté page). Renvoie une fonction de désabonnement. */
  onChanges(tables: string[], cb: () => void): () => void;

  // --- Admin ---
  adminStats(): Promise<AdminStats>;
  adminData(): Promise<AdminData>;

  // --- Agent / Courtier ---
  agentStats(): Promise<AgentStats>;

  // --- Public ---
  verifyContract(contractNumber: string, token: string): Promise<VerifyResult | null>;
}
