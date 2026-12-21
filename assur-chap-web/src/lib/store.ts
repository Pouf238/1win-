// ==========================================================================
// Amas Assurances — Store : backend simulé (localStorage)
// Remplaçable par Supabase / PostgreSQL en production via la même interface.
// Amas Assurances est le seul assureur : chaque contrat est tarifé avec la
// grille officielle (lib/pricing.ts), jamais avec un montant venu de l'écran.
// ==========================================================================
import type {
  AdminStats,
  Claim,
  Contract,
  Database,
  Notification,
  Payment,
  QuoteResult,
  User,
  Vehicle,
} from "./types";
import { addMonths, iso, uid } from "./format";
import { COVERAGE, INSURER, defaultMonths, quote as tariffQuote, snapshot } from "./pricing";

const KEY = "amas_db_v1";
const VERSION = 2;
/** Commission des agents : part de la prime nette (les taxes ne sont pas commissionnées) */
export const AGENT_COMMISSION_RATE = 0.1;

function contractNumber(): string {
  const y = new Date().getFullYear();
  return "AMAS-" + y + "-" + Math.floor(100000 + Math.random() * 899999);
}

function refCode(name: string): string {
  return (
    (name || "AC").replace(/[^A-Za-z]/g, "").slice(0, 4).toUpperCase().padEnd(2, "X") +
    Math.floor(1000 + Math.random() * 8999)
  );
}

function token(): string {
  return Math.random().toString(36).slice(2, 10).toUpperCase();
}

// Champs d'un contrat Amas : assureur, garantie RC, prime TTC de la fiche
function contractTerms(q: QuoteResult, months: number): Pick<Contract, "insurerId" | "insurer" | "coverageId" | "coverageName" | "price" | "months" | "tariff"> {
  return {
    insurerId: INSURER.id,
    insurer: INSURER.name,
    coverageId: COVERAGE.id,
    coverageName: COVERAGE.name,
    price: q.ok ? q.price : 0,
    months: q.ok ? q.months : months,
    tariff: snapshot(q),
  };
}

function mkContract(o: { userId: string; vehicle: Vehicle; months: number; start: Date; status?: Contract["status"] }): Contract {
  const start = o.start instanceof Date ? o.start : new Date(o.start);
  const terms = contractTerms(tariffQuote(o.vehicle, o.months), o.months);
  return {
    id: uid("ct"),
    number: contractNumber(),
    userId: o.userId,
    vehicleId: o.vehicle.id,
    ...terms,
    startDate: iso(start),
    endDate: iso(addMonths(start, terms.months)),
    status: o.status || "active",
    verifyToken: token(),
    createdAt: iso(start),
  };
}

function mkPayment(userId: string, contractId: string, method: string, amount: number, date: Date): Payment {
  return { id: uid("pay"), userId, contractId, method, amount, status: "réussi", createdAt: iso(date) };
}

export function seed(): Database {
  const now = new Date();
  const demoId = "u_demo";
  const days = (n: number) => new Date(now.getTime() + n * 86400000);

  const db: Database = {
    version: VERSION,
    users: [
      { id: demoId, name: "Awa Traoré", email: "demo@amas-assurances.com", phone: "+225 07 00 00 00", password: "demo", role: "client", referralCode: "AWA2048", createdAt: iso(addMonths(now, -8)) },
      { id: "u_admin", name: "Admin Amas", email: "admin@amas-assurances.com", phone: "+225 05 11 22 33", password: "admin", role: "admin", referralCode: "ADMIN", createdAt: iso(addMonths(now, -14)) },
      { id: "u_agent", name: "Koffi Mensah", email: "agent@amas-assurances.com", phone: "+225 01 44 55 66", password: "agent", role: "agent", referralCode: "KOFFI777", createdAt: iso(addMonths(now, -6)) },
      // Clients de démonstration parrainés par l'agent (portefeuille de l'espace agent)
      { id: "u_ref1", name: "Kouamé Yao", email: "kouame@exemple.ci", phone: "", password: token(), role: "client", referralCode: "KOUA4821", referredBy: "KOFFI777", createdAt: iso(days(-60)) },
      { id: "u_ref2", name: "Fatou Diallo", email: "fatou@exemple.ci", phone: "", password: token(), role: "client", referralCode: "FATO3307", referredBy: "KOFFI777", createdAt: iso(days(-30)) },
    ],
    session: null,
    vehicles: [
      { id: "v_demo1", userId: demoId, category: "vp", brand: "Toyota", model: "Corolla", year: 2019, plate: "AB-4521-CI", vin: "JTDBR32E720123456", power: 8, fuel: "Essence", createdAt: iso(addMonths(now, -8)) },
      { id: "v_demo2", userId: demoId, category: "vp", brand: "Hyundai", model: "Tucson", year: 2021, plate: "CD-7788-CI", vin: "KMHJ381ABMU998877", power: 11, fuel: "Diesel", createdAt: iso(addMonths(now, -3)) },
      { id: "v_ref1", userId: "u_ref1", category: "cyclo", brand: "Haojue", model: "HJ125", year: 2022, plate: "EF-3150-CI", vin: "", engineCc: 125, createdAt: iso(days(-58)) },
      { id: "v_ref2", userId: "u_ref2", category: "tpc", brand: "Isuzu", model: "D-Max", year: 2020, plate: "GH-9042-CI", vin: "", payloadKg: 2500, createdAt: iso(days(-28)) },
    ],
    contracts: [],
    payments: [],
    claims: [],
    notifications: [],
    counters: { contracts: 0 },
  };

  // Contrats de démonstration au tarif officiel Amas
  const [v1, v2, v3, v4] = db.vehicles;
  db.contracts.push(mkContract({ userId: demoId, vehicle: v1, months: 12, start: addMonths(now, -2) }));
  // le 2e contrat (3 mois) arrive à échéance dans ~20 jours
  db.contracts.push(mkContract({ userId: demoId, vehicle: v2, months: 3, start: addMonths(days(20), -3) }));
  db.contracts.push(mkContract({ userId: "u_ref1", vehicle: v3, months: 12, start: days(-57) }));
  db.contracts.push(mkContract({ userId: "u_ref2", vehicle: v4, months: 6, start: days(-27) }));
  db.contracts[1].endDate = iso(days(20));
  db.counters.contracts = db.contracts.length;

  const methods = ["orange", "wave", "mtn", "moov"];
  db.contracts.forEach((c, i) => db.payments.push(mkPayment(c.userId, c.id, methods[i % methods.length], c.price, new Date(c.startDate))));

  db.claims.push({
    id: uid("cl"),
    userId: demoId,
    contractId: db.contracts[0].id,
    vehicleId: v1.id,
    type: "Collision",
    description: "Léger accrochage à l'arrière au feu rouge, pare-chocs endommagé.",
    location: "Boulevard VGE, Abidjan",
    status: "En cours d'expertise",
    createdAt: iso(days(-9)),
    photos: 3,
    updates: [
      { date: iso(days(-9)), label: "Déclaration reçue" },
      { date: iso(days(-7)), label: "Dossier vérifié" },
      { date: iso(days(-4)), label: "Expert mandaté" },
    ],
  });

  db.notifications = [
    { id: uid("n"), userId: demoId, title: "Contrat bientôt expiré", body: "Votre contrat " + db.contracts[1].number + " expire dans 20 jours.", icon: "clock", read: false, createdAt: iso(days(-1)) },
    { id: uid("n"), userId: demoId, title: "Sinistre mis à jour", body: "Un expert a été mandaté pour votre sinistre.", icon: "warning", read: false, createdAt: iso(days(-4)) },
    { id: uid("n"), userId: demoId, title: "Paiement réussi", body: "Paiement de votre contrat " + db.contracts[0].number + " confirmé.", icon: "checkCircle", read: true, createdAt: iso(addMonths(now, -2)) },
  ];

  return db;
}

/* Met à niveau une base locale existante sans perdre les données :
   Amas devient le seul assureur, les contrats passent à la responsabilité
   civile au prix de la fiche officielle. */
type LegacyVehicle = Vehicle & { value?: unknown; usage?: unknown };
type LegacyContract = Contract & { franchise?: unknown };
function migrate(db: Database): Database {
  if ((db.version ?? 1) >= VERSION) return db;
  db.vehicles.forEach((v: LegacyVehicle) => {
    if (!v.category) v.category = "vp";
    delete v.value;
    delete v.usage;
  });
  db.contracts.forEach((c: LegacyContract) => {
    const v = db.vehicles.find((x) => x.id === c.vehicleId);
    let q: QuoteResult = v ? tariffQuote(v, c.months) : { ok: false, message: "", missing: [] };
    if (!q.ok && v) q = tariffQuote(v, defaultMonths(v));
    const t = contractTerms(q, c.months);
    if (!q.ok) t.price = c.price;
    if (t.months !== c.months) c.endDate = iso(addMonths(new Date(c.startDate), t.months));
    Object.assign(c, t);
    delete c.franchise;
    db.payments.forEach((p) => {
      if (p.contractId === c.id) p.amount = c.price;
    });
  });
  db.notifications.forEach((n) => {
    n.body = String(n.body || "").replace("contrat tous risques", "contrat");
  });
  db.counters = { contracts: db.contracts.length };
  db.version = VERSION;
  save(db);
  return db;
}

function load(): Database {
  if (typeof window === "undefined") return seed();
  const raw = window.localStorage.getItem(KEY);
  if (!raw) {
    const db = seed();
    save(db);
    return db;
  }
  try {
    return migrate(JSON.parse(raw) as Database);
  } catch {
    const d = seed();
    save(d);
    return d;
  }
}

function save(db: Database): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(KEY, JSON.stringify(db));
}

class StoreImpl {
  db: Database;

  constructor() {
    this.db = load();
  }

  reload(): void {
    this.db = load();
  }

  reset(): Database {
    const d = seed();
    save(d);
    this.db = d;
    return d;
  }

  private _save(): void {
    save(this.db);
  }

  /* ---- Auth ---- */
  currentUser(): User | null {
    if (!this.db.session) return null;
    return this.db.users.find((u) => u.id === this.db.session) || null;
  }

  login(identifier: string, password: string): { user?: User; error?: string } {
    const u = this.db.users.find((x) => (x.email === identifier || x.phone === identifier) && x.password === password);
    if (!u) return { error: "Identifiants incorrects." };
    this.db.session = u.id;
    this._save();
    return { user: u };
  }

  loginAs(id: string): User | null {
    this.db.session = id;
    this._save();
    return this.currentUser();
  }

  register(data: { name: string; email: string; phone?: string; password?: string; referredBy?: string | null }): { user?: User; error?: string } {
    if (this.db.users.some((u) => u.email === data.email)) return { error: "Un compte existe déjà avec cet email." };
    const u: User = {
      id: uid("u"),
      name: data.name,
      email: data.email,
      phone: data.phone || "",
      password: data.password || "",
      role: "client",
      referralCode: refCode(data.name),
      referredBy: data.referredBy || null,
      createdAt: iso(new Date()),
    };
    this.db.users.push(u);
    this.db.session = u.id;
    this._save();
    this.notify(u.id, "Bienvenue sur Amas Assurances 👋", "Votre compte est prêt. Ajoutez un véhicule pour commencer.", "shield");
    return { user: u };
  }

  logout(): void {
    this.db.session = null;
    this._save();
  }

  updateProfile(d: { name: string; email: string; phone: string }): User | null {
    const u = this.currentUser();
    if (!u) return null;
    u.name = d.name;
    u.email = d.email;
    u.phone = d.phone;
    this._save();
    return u;
  }

  /* ---- Véhicules ---- */
  vehicles(userId?: string): Vehicle[] {
    const id = userId || this.db.session;
    return this.db.vehicles.filter((v) => v.userId === id);
  }

  vehicle(id: string): Vehicle | undefined {
    return this.db.vehicles.find((v) => v.id === id);
  }

  addVehicle(data: Omit<Vehicle, "id" | "userId" | "createdAt">): Vehicle {
    const v: Vehicle = { ...data, id: uid("v"), userId: this.db.session as string, createdAt: iso(new Date()) };
    this.db.vehicles.push(v);
    this._save();
    return v;
  }

  removeVehicle(id: string): void {
    this.db.vehicles = this.db.vehicles.filter((v) => v.id !== id);
    this._save();
  }

  /* ---- Contrats ---- */
  contracts(userId?: string): Contract[] {
    const id = userId || this.db.session;
    this._refreshStatuses();
    return this.db.contracts
      .filter((c) => c.userId === id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  contractByToken(tok: string): Contract | undefined {
    return this.db.contracts.find((c) => c.verifyToken === tok || c.number === tok);
  }

  contractById(id: string): Contract | undefined {
    return this.db.contracts.find((c) => c.id === id);
  }

  private _refreshStatuses(): void {
    const now = new Date();
    let changed = false;
    this.db.contracts.forEach((c) => {
      const ns: Contract["status"] = new Date(c.endDate) < now ? "expired" : "active";
      if (c.status !== "cancelled" && c.status !== ns) {
        c.status = ns;
        changed = true;
      }
    });
    if (changed) this._save();
  }

  /** Souscription : le prix est relu dans la grille Amas pour ce véhicule et cette durée. */
  createContract(vehicleId: string, months: number, paymentMethod: string): Contract {
    const v = this.vehicle(vehicleId);
    if (!v || v.userId !== this.db.session) throw new Error("Véhicule introuvable.");
    const q = tariffQuote(v, months);
    if (!q.ok) throw new Error(q.message || "Tarif indisponible pour ce véhicule.");
    const start = new Date();
    const c: Contract = {
      id: uid("ct"),
      number: contractNumber(),
      userId: this.db.session as string,
      vehicleId,
      ...contractTerms(q, q.months),
      startDate: iso(start),
      endDate: iso(addMonths(start, q.months)),
      status: "active",
      verifyToken: token(),
      createdAt: iso(start),
    };
    this.db.contracts.push(c);
    this.db.payments.push(mkPayment(c.userId, c.id, paymentMethod, c.price, start));
    this.db.counters.contracts += 1;
    this._save();
    this.notify(c.userId, "Paiement réussi ✅", "Paiement de " + Math.round(c.price).toLocaleString("fr-FR") + " FCFA confirmé.", "wallet");
    this.notify(c.userId, "Contrat généré 📄", "Votre contrat " + c.number + " est disponible.", "file");
    return c;
  }

  /** Renouvellement : même véhicule et même durée, au tarif actuel de la grille. */
  renewContract(contractId: string): Contract | null {
    const c = this.db.contracts.find((x) => x.id === contractId);
    if (!c) return null;
    const v = this.vehicle(c.vehicleId);
    const q = v ? tariffQuote(v, c.months) : null;
    if (q?.ok) Object.assign(c, contractTerms(q, c.months));
    // Un contrat encore actif repart de son échéance : aucun jour de couverture perdu
    const start = new Date(c.status === "active" ? Math.max(Date.now(), new Date(c.endDate).getTime()) : Date.now());
    c.startDate = iso(start);
    c.endDate = iso(addMonths(start, c.months));
    c.status = "active";
    c.number = contractNumber();
    c.verifyToken = token();
    this.db.payments.push(mkPayment(c.userId, c.id, "orange", c.price, new Date()));
    this._save();
    this.notify(c.userId, "Contrat renouvelé 🔁", "Votre contrat est renouvelé jusqu'au " + new Date(c.endDate).toLocaleDateString("fr-FR") + ".", "refresh");
    return c;
  }

  /* ---- Paiements ---- */
  payments(userId?: string): Payment[] {
    const id = userId || this.db.session;
    return this.db.payments
      .filter((p) => p.userId === id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  /* ---- Sinistres ---- */
  claims(userId?: string): Claim[] {
    const id = userId || this.db.session;
    return this.db.claims
      .filter((c) => c.userId === id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  addClaim(data: Omit<Claim, "id" | "userId" | "status" | "createdAt" | "updates">): Claim {
    const c: Claim = {
      ...data,
      id: uid("cl"),
      userId: this.db.session as string,
      status: "Déclaration reçue",
      createdAt: iso(new Date()),
      updates: [{ date: iso(new Date()), label: "Déclaration reçue" }],
    };
    this.db.claims.push(c);
    this._save();
    this.notify(this.db.session as string, "Sinistre déclaré", "Votre dossier de sinistre a bien été enregistré.", "warning");
    return c;
  }

  /* ---- Notifications ---- */
  notifications(userId?: string): Notification[] {
    const id = userId || this.db.session;
    return this.db.notifications
      .filter((n) => n.userId === id)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }

  notify(userId: string, title: string, body: string, icon = "bell"): void {
    this.db.notifications.push({ id: uid("n"), userId, title, body, icon, read: false, createdAt: iso(new Date()) });
    this._save();
  }

  markAllRead(): void {
    const s = this.db.session;
    this.db.notifications.forEach((n) => {
      if (n.userId === s) n.read = true;
    });
    this._save();
  }

  /* ---- Stats admin ---- */
  adminStats(): AdminStats {
    this._refreshStatuses();
    const c = this.db.contracts;
    const now = new Date();
    const revenueAll = this.db.payments.reduce((s, p) => s + p.amount, 0);
    const monthRevenue = this.db.payments
      .filter((p) => {
        const d = new Date(p.createdAt);
        return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
      })
      .reduce((s, p) => s + p.amount, 0);
    const expiring = c.filter((x) => {
      const dd = (new Date(x.endDate).getTime() - now.getTime()) / 86400000;
      return x.status === "active" && dd <= 30 && dd > 0;
    }).length;
    const today = now.toDateString();
    const revenueDay = this.db.payments
      .filter((p) => new Date(p.createdAt).toDateString() === today)
      .reduce((s, p) => s + p.amount, 0);
    const clients = this.db.users.filter((u) => u.role === "client");
    const insured = clients.filter((u) => c.some((x) => x.userId === u.id && x.status !== "cancelled")).length;
    return {
      clients: clients.length,
      contracts: c.length,
      active: c.filter((x) => x.status === "active").length,
      expiring,
      revenueAll,
      revenueMonth: monthRevenue,
      revenueDay,
      // part des clients inscrits qui ont souscrit au moins un contrat
      conversion: clients.length ? Math.round((insured / clients.length) * 100) : 0,
      claims: this.db.claims.length,
    };
  }

  /* ---- Espace agent : clients parrainés, ventes et commissions ---- */
  agentStats(): { referralCode: string; clients: number; sales: number; revenue: number; commission: number; clientsList: { name: string; email: string; joinedAt: string }[] } {
    this._refreshStatuses();
    const me = this.currentUser();
    const code = me?.referralCode ?? "";
    const referred = code ? this.db.users.filter((u) => u.referredBy === code) : [];
    const ids = new Set(referred.map((u) => u.id));
    const sales = this.db.contracts.filter((x) => ids.has(x.userId) && (x.status === "active" || x.status === "expired"));
    return {
      referralCode: code,
      clients: referred.length,
      sales: sales.length,
      revenue: sales.reduce((s, x) => s + x.price, 0),
      commission: Math.round(sales.reduce((s, x) => s + (x.tariff?.rows.nette ?? x.price), 0) * AGENT_COMMISSION_RATE),
      clientsList: [...referred]
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .map((u) => ({ name: u.name, email: u.email, joinedAt: u.createdAt })),
    };
  }
}

// Singleton — instancié paresseusement côté client
let _store: StoreImpl | null = null;

export function getStore(): StoreImpl {
  if (!_store) _store = new StoreImpl();
  return _store;
}

export type Store = StoreImpl;
