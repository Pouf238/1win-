"use client";
// ==========================================================================
// Amas Assurances — Cartes & éléments métier réutilisables
// ==========================================================================
import { Icon } from "./Icons";
import { fcfa, formatDate, daysUntil } from "@/lib/format";
import { categoryIcon, categoryOf, defaultMonths, quote, vehicleCriterion } from "@/lib/pricing";
import type { Contract, Vehicle } from "@/lib/types";

export function StatusBadge({ status, endDate }: { status: Contract["status"]; endDate?: string }) {
  if (status === "expired") return <span className="badge badge-danger"><span className="dot" /> Expiré</span>;
  if (status === "cancelled") return <span className="badge"><span className="dot" /> Résilié</span>;
  const d = endDate ? daysUntil(endDate) : 999;
  if (d <= 30) return <span className="badge badge-warning"><span className="dot" /> Expire dans {d} j</span>;
  return <span className="badge badge-success"><span className="dot" /> Actif</span>;
}

export function ContractCard({
  contract,
  vehicle,
  onView,
  onRenew,
}: {
  contract: Contract;
  vehicle?: Vehicle;
  onView?: () => void;
  onRenew?: () => void;
}) {
  const I = Icon[categoryIcon(vehicle?.category ?? contract.tariff?.category)];
  const canRenew = contract.status !== "active" || daysUntil(contract.endDate) <= 30;
  return (
    <article className="card contract-card">
      <div className="cc-head">
        <span className="icon-tile">
          <I size={22} />
        </span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="row-between">
            <strong>
              {contract.coverageName} · {contract.months} mois
            </strong>
            <StatusBadge status={contract.status} endDate={contract.endDate} />
          </div>
          <div className="soft" style={{ fontSize: ".88rem" }}>
            {vehicle ? `${vehicle.brand} ${vehicle.model} · ${vehicle.plate}` : contract.insurer} · N° {contract.number}
          </div>
        </div>
      </div>
      <div className="cc-meta">
        <div className="m">
          <div className="k">Catégorie</div>
          <div className="val">{contract.tariff?.categoryLabel ?? "—"}</div>
        </div>
        <div className="m">
          <div className="k">Échéance</div>
          <div className="val">{formatDate(contract.endDate)}</div>
        </div>
        <div className="m">
          <div className="k">Prime TTC</div>
          <div className="val mono">{fcfa(contract.price)}</div>
        </div>
      </div>
      <div className="row gap-sm wrap">
        {onView && (
          <button className="btn btn-soft btn-sm" onClick={onView}>
            <Icon.file size={16} /> Voir le contrat
          </button>
        )}
        {onRenew && canRenew && (
          <button className="btn btn-accent btn-sm" onClick={onRenew}>
            <Icon.refresh size={16} /> Renouveler
          </button>
        )}
      </div>
    </article>
  );
}

export function VehicleCard({ vehicle, onQuote, onRemove }: { vehicle: Vehicle; onQuote?: () => void; onRemove?: () => void }) {
  const cat = categoryOf(vehicle);
  const q = quote(vehicle, defaultMonths(vehicle));
  const I = Icon[categoryIcon(vehicle.category)];
  return (
    <article className="card vehicle-card">
      <span className="veh-ic">
        <I size={26} />
      </span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="row-between">
          <strong>
            {vehicle.brand} {vehicle.model}
          </strong>
          <span className="badge badge-brand" title={cat?.label}>
            {cat?.short ?? "—"}
          </span>
        </div>
        <div className="soft" style={{ fontSize: ".88rem" }}>
          {[vehicle.plate, vehicle.year, vehicleCriterion(vehicle)].filter(Boolean).join(" · ")}
        </div>
        <div className="soft" style={{ fontSize: ".86rem", marginTop: 4 }}>
          {q.ok ? (
            <>
              Tarif Amas · {q.durationLabel} : <strong className="mono brand-blue">{fcfa(q.price)}</strong>
            </>
          ) : (
            "Tarif à compléter : " + q.message.charAt(0).toLowerCase() + q.message.slice(1)
          )}
        </div>
        <div className="row gap-sm wrap" style={{ marginTop: 10 }}>
          {onQuote && (
            <button className="btn btn-soft btn-sm" onClick={onQuote}>
              <Icon.shield size={15} /> Assurer
            </button>
          )}
          {onRemove && (
            <button className="btn btn-danger btn-sm" onClick={onRemove}>
              <Icon.x size={15} /> Retirer
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
