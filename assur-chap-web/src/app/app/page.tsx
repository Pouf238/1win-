"use client";
// ==========================================================================
// Amas Assurances — Tableau de bord client
// ==========================================================================
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/Icons";
import { ContractCard, VehicleCard } from "@/components/cards";
import { Loading, ErrorState } from "@/components/Loading";
import { useAuth } from "@/providers/AuthProvider";
import { useToast } from "@/components/Toast";
import { getBackend } from "@/lib/backend";
import { INSURERS } from "@/lib/pricing";
import { fcfa, daysUntil } from "@/lib/format";
import type { Contract, Notification, Payment, Vehicle } from "@/lib/types";

function accentFor(insurerId: string) {
  return INSURERS.find((i) => i.id === insurerId)?.accent || "#1B42A1";
}

export default function Dashboard() {
  const { user } = useAuth();
  const { toast } = useToast();
  const router = useRouter();
  const [, setTick] = useState(0);
  const [data, setData] = useState<{
    contracts: Contract[];
    vehicles: Vehicle[];
    payments: Payment[];
    notifs: Notification[];
  }>({ contracts: [], vehicles: [], payments: [], notifs: [] });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function refresh() {
    setError("");
    try {
      const b = getBackend();
      const [contracts, vehicles, payments, notifs] = await Promise.all([
        b.getContracts(),
        b.getVehicles(),
        b.getPayments(),
        b.getNotifications(),
      ]);
      setData({ contracts, vehicles, payments, notifs });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chargement impossible");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
    // Mises à jour en direct (notifications, contrats, paiements)
    const off = getBackend().onChanges(["notifications", "contracts", "payments"], refresh);
    return off;
  }, []);

  const active = data.contracts.filter((c) => c.status === "active");
  const expiring = active.filter((c) => daysUntil(c.endDate) <= 30);
  const totalPaid = data.payments.reduce((s, p) => s + p.amount, 0);

  // Bandeau d'accueil : date (calculée côté navigateur), résumé et contrat principal
  const [today, setToday] = useState("");
  useEffect(() => {
    setToday(new Date().toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }));
  }, []);
  const summary = loading
    ? "Voici un aperçu de vos assurances."
    : active.length
      ? `${active.length} contrat${active.length > 1 ? "s" : ""} actif${active.length > 1 ? "s" : ""} · ${data.vehicles.length} véhicule${data.vehicles.length > 1 ? "s" : ""}`
      : "Assurez votre véhicule en quelques minutes.";
  const main = [...active].sort((a, b) => new Date(b.endDate).getTime() - new Date(a.endDate).getTime())[0];
  const mainVehicle = main ? data.vehicles.find((v) => v.id === main.vehicleId) : undefined;
  const elapsed = main
    ? Math.round(
        Math.min(1, Math.max(0, (Date.now() - new Date(main.startDate).getTime()) /
          Math.max(1, new Date(main.endDate).getTime() - new Date(main.startDate).getTime()))) * 100
      )
    : 0;

  const kpis: { v: string; l: string; icon: IconName; accent?: boolean; small?: boolean }[] = [
    { v: String(active.length), l: "Contrats actifs", icon: "file" },
    { v: String(data.vehicles.length), l: "Véhicules", icon: "car" },
    { v: fcfa(totalPaid), l: "Total payé", icon: "wallet", accent: true, small: true },
    { v: String(expiring.length), l: "À renouveler", icon: "clock" },
  ];

  async function renew(id: string) {
    try {
      await getBackend().renewContract(id);
      toast("Contrat renouvelé", "ok");
      await refresh();
      setTick((t) => t + 1);
    } catch (e) {
      toast(e instanceof Error ? e.message : "Erreur lors du renouvellement", "err");
    }
  }

  return (
    <div className="stack" style={{ "--gap": "20px" } as React.CSSProperties}>
      <section className="hello dash-hero">
        <div className="dh-copy">
          <span className="dh-date">{today}</span>
          <h2>Bonjour {user?.name?.split(" ")[0]}</h2>
          <p>{summary}</p>
          <div className="dh-actions">
            <Link href="/app/quote" className="btn btn-white">
              <Icon.plus size={18} /> Nouveau devis
            </Link>
            <Link href="/app/vehicles" className="btn btn-glass">
              <Icon.camera size={18} /> Scanner une carte grise
            </Link>
          </div>
        </div>
        {!loading && !error && (main ? (
          <Link href="/app/contracts" className="dh-policy" aria-label={`Voir le contrat ${main.number}`}>
            <span className="dp-top">
              <span className="dp-chip">{main.coverageName}</span>
              <span className="dp-status"><span className="dp-dot" />Actif</span>
            </span>
            <span className="dp-car">{mainVehicle ? `${mainVehicle.brand} ${mainVehicle.model}` : "Véhicule"}</span>
            <span className="dp-plate">{mainVehicle?.plate || main.number}</span>
            <span className="dp-foot">
              <span><span className="dp-k">Assureur</span><span className="dp-v">{main.insurer}</span></span>
              <span className="dp-days"><b>{Math.max(0, daysUntil(main.endDate))}</b> j restants</span>
            </span>
            <span className="dp-bar" aria-hidden="true"><span style={{ width: `${elapsed}%` }} /></span>
          </Link>
        ) : (
          <Link href="/app/quote" className="dh-policy dh-empty">
            <span className="dh-empty-ic"><Icon.shield size={26} /></span>
            <b>Aucun contrat actif</b>
            <span>Comparez les assureurs et recevez votre attestation tout de suite.</span>
          </Link>
        ))}
      </section>

      {loading ? (
        <Loading label="Chargement de votre tableau de bord…" />
      ) : error ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : (
      <>
      <div className="kpi-grid">
        {kpis.map((k, i) => {
          const I = Icon[k.icon];
          return (
            <div className="card kpi" key={i}>
              <div className="top">
                <span className={`icon-tile ${k.accent ? "accent" : ""}`} style={{ width: 38, height: 38 }}>
                  <I size={20} />
                </span>
              </div>
              <div className={k.small ? "v v-sm" : "v"}>{k.v}</div>
              <div className="l">{k.l}</div>
            </div>
          );
        })}
      </div>

      {expiring.length > 0 && (
        <div className="card" style={{ borderColor: "var(--warning)", background: "var(--warning-bg)" }}>
          <div className="row gap-sm">
            <Icon.warning size={20} />
            <strong>{expiring.length} contrat(s) arrivent à échéance.</strong>
            <span className="soft">Renouvelez en un clic pour rester couvert.</span>
          </div>
        </div>
      )}

      <div className="dash-grid">
        <div className="stack">
          <div className="section-title">
            <h3>Contrats actifs</h3>
            <Link href="/app/contracts" className="btn btn-ghost btn-sm">
              Tout voir
            </Link>
          </div>
          {active.length === 0 ? (
            <div className="card empty">
              <span className="icon-tile">
                <Icon.file size={24} />
              </span>
              <p>Aucun contrat actif pour le moment.</p>
              <Link href="/app/quote" className="btn btn-primary btn-sm" style={{ marginTop: 12 }}>
                Obtenir un devis
              </Link>
            </div>
          ) : (
            active.slice(0, 3).map((c) => (
              <ContractCard
                key={c.id}
                contract={c}
                vehicle={data.vehicles.find((v) => v.id === c.vehicleId)}
                accent={accentFor(c.insurerId)}
                onView={() => router.push("/app/contracts")}
                onRenew={() => renew(c.id)}
              />
            ))
          )}
        </div>

        <div className="stack">
          <div className="section-title">
            <h3>Notifications</h3>
          </div>
          <div className="card">
            {data.notifs.slice(0, 4).map((n) => {
              const I = (Icon as Record<string, (typeof Icon)["bell"]>)[n.icon] || Icon.bell;
              return (
                <div className={`notif-item ${n.read ? "" : "unread"}`} key={n.id}>
                  <span className="icon-tile">
                    <I size={18} />
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <strong style={{ fontSize: ".92rem" }}>{n.title}</strong>
                    <div className="soft" style={{ fontSize: ".84rem" }}>
                      {n.body}
                    </div>
                  </div>
                </div>
              );
            })}
            {data.notifs.length === 0 && <p className="soft center">Aucune notification.</p>}
          </div>

          <div className="section-title">
            <h3>Mes véhicules</h3>
            <Link href="/app/vehicles" className="btn btn-ghost btn-sm">
              Gérer
            </Link>
          </div>
          {data.vehicles.slice(0, 2).map((v) => (
            <VehicleCard key={v.id} vehicle={v} onQuote={() => router.push("/app/quote?vehicle=" + v.id)} />
          ))}
        </div>
      </div>
      </>
      )}
    </div>
  );
}
