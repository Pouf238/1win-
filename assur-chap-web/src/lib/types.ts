// ==========================================================================
// Amas Assurances — Types du domaine
// ==========================================================================
import type { TariffCategoryId, TariffRowKey } from "./tarifs-data";

export type Role = "client" | "admin" | "agent";

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string;
  password?: string; // mode local uniquement (jamais renseigné en Supabase)
  role: Role;
  referralCode: string;
  referredBy?: string | null;
  createdAt: string;
}

/** Catégorie de la grille Amas : voiture particulière, transport pour propre
 *  compte (TPC), transport public de marchandises (TPM), deux-roues. */
export type VehicleCategory = TariffCategoryId;

export interface Vehicle {
  id: string;
  userId: string;
  brand: string;
  model: string;
  year: number;
  plate: string;
  vin: string;
  category: VehicleCategory;
  /** Puissance fiscale (CV) — voitures particulières */
  power?: number | null;
  /** Énergie (essence, diesel, hybride, électrique) — voitures particulières */
  fuel?: string | null;
  /** Charge utile en kg (PTAC − poids à vide) — utilitaires et camions */
  payloadKg?: number | null;
  /** Cylindrée en cm³ — deux-roues */
  engineCc?: number | null;
  registrationDocUrl?: string; // carte grise, recto (Storage)
  registrationDocBackUrl?: string; // carte grise, verso (Storage)
  createdAt: string;
}

/** Garantie : Amas propose la responsabilité civile ; les autres codes ne
 *  concernent que d'anciens contrats. */
export type CoverageId = "tiers" | "tiers_plus" | "tous_risques";

/** Lignes de la fiche tarifaire retenues pour un contrat */
export interface TariffSnapshot {
  category: VehicleCategory;
  categoryLabel: string;
  bandId: string;
  bandLabel: string;
  months: number;
  rows: Record<TariffRowKey, number>;
  version: string;
}

/** Devis Amas : montants lus dans la grille officielle */
export interface TariffQuote {
  ok: true;
  insurerId: string;
  insurer: string;
  accent: string;
  category: VehicleCategory;
  categoryLabel: string;
  categoryShort: string;
  bandId: string;
  bandLabel: string;
  months: number;
  durationLabel: string;
  rows: Record<TariffRowKey, number>;
  /** Prime TTC à payer */
  price: number;
  coverageId: "tiers";
  coverageName: string;
  coverageShort: string;
  guarantees: string[];
  tariffVersion: string;
}

/** Tarif impossible : donnée manquante ou durée non proposée */
export interface TariffRefusal {
  ok: false;
  message: string;
  missing: string[];
}

export type QuoteResult = TariffQuote | TariffRefusal;

export type ContractStatus = "pending" | "active" | "expired" | "cancelled";

export interface VerifyResult {
  valid: boolean;
  contract_number: string;
  insurer: string;
  coverage_name: string;
  insured_name: string;
  vehicle: string;
  plate: string;
  start_date: string;
  end_date: string;
  status: string;
}

export interface Contract {
  id: string;
  number: string;
  userId: string;
  vehicleId: string;
  insurerId: string;
  insurer: string;
  coverageId: CoverageId;
  coverageName: string;
  /** Prime TTC payée */
  price: number;
  months: number;
  /** Fiche tarifaire appliquée (catégorie, tranche, détail de la prime) */
  tariff?: TariffSnapshot | null;
  startDate: string;
  endDate: string;
  status: ContractStatus;
  verifyToken: string;
  pdfUrl?: string;
  createdAt: string;
}

export interface Payment {
  id: string;
  userId: string;
  contractId: string;
  method: string;
  amount: number;
  status: string;
  createdAt: string;
}

export interface ClaimUpdate {
  date: string;
  label: string;
}

export interface Claim {
  id: string;
  userId: string;
  contractId: string;
  vehicleId: string;
  type: string;
  description: string;
  location: string;
  status: string;
  createdAt: string;
  photos: number;
  updates: ClaimUpdate[];
  latitude?: number;
  longitude?: number;
  aiFraudScore?: number;
}

export interface Notification {
  id: string;
  userId: string;
  title: string;
  body: string;
  icon: string;
  read: boolean;
  createdAt: string;
}

export interface Database {
  users: User[];
  session: string | null;
  vehicles: Vehicle[];
  contracts: Contract[];
  payments: Payment[];
  claims: Claim[];
  notifications: Notification[];
  counters: { contracts: number };
  /** Version du format local (migration des anciennes données de démo) */
  version?: number;
}

export interface AdminStats {
  clients: number;
  contracts: number;
  active: number;
  expiring: number;
  revenueAll: number;
  revenueMonth: number;
  revenueDay: number;
  conversion: number;
  claims: number;
}
