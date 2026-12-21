"use client";
// ==========================================================================
// Amas Assurances — Souscription (wizard)
// Véhicule -> durée et prix (grille officielle Amas) -> paiement -> contrat.
// Le prix affiché vient de la fiche ; en production le serveur le relit
// lui-même dans la grille avant d'encaisser.
// ==========================================================================
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/Icons";
import { ContractDoc } from "@/components/ContractDoc";
import { PrimeTable } from "@/components/PrimeTable";
import { useToast } from "@/components/Toast";
import { getBackend } from "@/lib/backend";
import { INSURER, categoryIcon, defaultMonths, durations, quote, quotes, vehicleCriterion } from "@/lib/pricing";
import { fcfa } from "@/lib/format";
import type { Contract, Vehicle } from "@/lib/types";

const PAY_METHODS = [
  { id: "orange", label: "Orange Money", color: "#ff7900" },
  { id: "mtn", label: "MTN Money", color: "#ffcc00" },
  { id: "moov", label: "Moov Money", color: "#0066b3" },
  { id: "wave", label: "Wave", color: "#1dc4ff" },
  { id: "visa", label: "Visa", color: "#1a1f71" },
  { id: "mastercard", label: "Mastercard", color: "#eb001b" },
];

const STEPS = ["Véhicule", "Durée et prix", "Paiement", "Contrat"];
const nf = (n: number) => Math.round(n).toLocaleString("fr-FR");

function QuoteWizard() {
  const router = useRouter();
  const params = useSearchParams();
  const { toast } = useToast();

  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [step, setStep] = useState(0);
  const [vehicleId, setVehicleId] = useState<string>("");
  const [months, setMonths] = useState(12);
  const [method, setMethod] = useState("orange");
  const [signed, setSigned] = useState(false);
  const [paying, setPaying] = useState(false);
  const [contract, setContract] = useState<Contract | null>(null);

  useEffect(() => {
    let active = true;
    getBackend()
      .getVehicles()
      .then((vs) => {
        if (!active) return;
        setVehicles(vs);
        const pre = params.get("vehicle");
        const v = (pre && vs.find((x) => x.id === pre)) || vs[0];
        if (v) {
          setVehicleId(v.id);
          setMonths(defaultMonths(v));
          if (pre && v.id === pre) setStep(1);
        }
      })
      .finally(() => active && setLoaded(true));
    return () => {
      active = false;
    };
  }, [params]);

  const vehicle = vehicles.find((v) => v.id === vehicleId);
  const offer = useMemo(() => (vehicle ? quote(vehicle, months) : null), [vehicle, months]);
  const choices = useMemo(() => (vehicle ? quotes(vehicle) : []), [vehicle]);

  function pickVehicle(v: Vehicle) {
    setVehicleId(v.id);
    if (!durations(v).includes(months)) setMonths(defaultMonths(v));
  }

  async function pay() {
    if (!vehicle || !offer?.ok) return;
    setPaying(true);
    try {
      const c = await getBackend().createContract(vehicle.id, offer.months, method);
      if (!c) return; // redirection vers la page de paiement du prestataire (paiement réel)
      setContract(c);
      setStep(3);
      toast("Paiement confirmé : contrat généré", "ok");
    } catch (e) {
      toast(e instanceof Error ? e.message : "Échec du paiement", "err");
    } finally {
      setPaying(false);
    }
  }

  if (!loaded) return <div className="soft">Chargement…</div>;

  if (vehicles.length === 0) {
    return (
      <div className="card empty">
        <span className="icon-tile">
          <Icon.car size={24} />
        </span>
        <p>Ajoutez d&apos;abord un véhicule : photographiez sa carte grise, votre tarif Amas s&apos;affiche aussitôt.</p>
        <Link href="/app/vehicles" className="btn btn-primary btn-sm" style={{ marginTop: 12 }}>
          Ajouter un véhicule
        </Link>
      </div>
    );
  }

  return (
    <div className="stack" style={{ "--gap": "22px", maxWidth: 780 } as React.CSSProperties}>
      <div className="wizard-head">
        <h2>Souscrire une assurance</h2>
        <p className="soft">
          Tarif officiel Amas Assurances calculé à partir de votre carte grise : choisissez la durée, payez, recevez votre attestation.
        </p>
        <div className="steps" style={{ marginTop: 16 }}>
          {STEPS.map((s, i) => (
            <div key={s} className={`step ${i < step ? "done" : ""} ${i === step ? "active" : ""}`}>
              <span className="dot">{i < step ? <Icon.check size={14} /> : i + 1}</span>
              <span className="st-label" style={{ color: i <= step ? "var(--text)" : "var(--text-muted)" }}>
                {s}
              </span>
              {i < STEPS.length - 1 && <span className="line" />}
            </div>
          ))}
        </div>
      </div>

      {/* Étape 1 — véhicule */}
      {step === 0 && (
        <div className="card">
          <h3 style={{ marginBottom: 14 }}>Quel véhicule assurer ?</h3>
          <div className="stack" style={{ "--gap": "10px" } as React.CSSProperties}>
            {vehicles.map((v) => {
              const on = v.id === vehicleId;
              const q = quote(v, defaultMonths(v));
              const I = Icon[categoryIcon(v.category)];
              return (
                <button key={v.id} type="button" className={`cover-opt veh-opt ${on ? "is-active" : ""}`} onClick={() => pickVehicle(v)} aria-pressed={on}>
                  <span className="veh-ic">
                    <I size={24} />
                  </span>
                  <div style={{ flex: 1, minWidth: 0, textAlign: "left" }}>
                    <div style={{ fontWeight: 700 }}>
                      {v.brand} {v.model}
                    </div>
                    <div className="soft" style={{ fontSize: ".85rem" }}>
                      {[v.plate, v.year, vehicleCriterion(v)].filter(Boolean).join(" · ")}
                    </div>
                  </div>
                  <span className="veh-price">
                    {q.ok ? (
                      <>
                        <b>{fcfa(q.price)}</b>
                        <span>{q.durationLabel}</span>
                      </>
                    ) : (
                      <span>À compléter</span>
                    )}
                  </span>
                  {on && <Icon.checkCircle size={22} className="brand-blue" />}
                </button>
              );
            })}
          </div>
          <Link href="/app/vehicles" className="btn btn-ghost btn-sm" style={{ marginTop: 14 }}>
            <Icon.plus size={16} /> Ajouter un autre véhicule
          </Link>
          <div className="row" style={{ justifyContent: "flex-end", marginTop: 18 }}>
            <button className="btn btn-primary" disabled={!vehicleId} onClick={() => setStep(1)}>
              Voir mon tarif <Icon.arrowRight size={18} />
            </button>
          </div>
        </div>
      )}

      {/* Étape 2 — durée et prix */}
      {step === 1 && vehicle && offer && (
        <div>
          <div className="card card-2 quote-recap">
            {(() => {
              const I = Icon[categoryIcon(vehicle.category)];
              return <I size={18} />;
            })()}
            <span>
              <b>
                {vehicle.brand} {vehicle.model}
              </b>{" "}
              · {vehicle.plate}
            </span>
            <button type="button" className="link-btn" onClick={() => setStep(0)}>
              Changer
            </button>
          </div>

          {!offer.ok ? (
            <div className="card">
              <div className="note-card">
                <Icon.warning size={18} className="ic" />
                <div>
                  <b>Tarif impossible à calculer pour ce véhicule.</b>
                  <div style={{ marginTop: 4 }}>{offer.message}</div>
                </div>
              </div>
              <div className="row" style={{ justifyContent: "space-between", marginTop: 18, flexWrap: "wrap", gap: 8 }}>
                <button className="btn btn-ghost" onClick={() => setStep(0)}>
                  Autre véhicule
                </button>
                <Link href="/app/vehicles" className="btn btn-primary">
                  <Icon.camera size={16} /> Compléter mon véhicule
                </Link>
              </div>
            </div>
          ) : (
            <div className="card">
              <div className="tariff-head">
                <div style={{ minWidth: 0 }}>
                  <div className="soft" style={{ fontSize: ".84rem" }}>
                    {offer.categoryLabel}
                  </div>
                  <div className="tariff-band">{offer.bandLabel}</div>
                </div>
                <span className="badge badge-brand">
                  <Icon.shield size={13} /> {INSURER.name}
                </span>
              </div>

              <h3 style={{ margin: "18px 0 10px", fontSize: "1.05rem" }}>Durée de couverture</h3>
              <div className="dur-grid" role="group" aria-label="Durée de couverture">
                {choices.map((x) => (
                  <button
                    key={x.months}
                    type="button"
                    className={`dur-opt${x.months === offer.months ? " is-active" : ""}`}
                    aria-pressed={x.months === offer.months}
                    onClick={() => setMonths(x.months)}
                  >
                    <b>{x.durationLabel}</b>
                    <span>{nf(x.price)} F</span>
                  </button>
                ))}
              </div>

              <div className="price-hero">
                <div>
                  <div className="ph-k">Prime TTC · {offer.durationLabel}</div>
                  <div className="ph-p">
                    {nf(offer.price)} <span>FCFA</span>
                  </div>
                </div>
                <div className="ph-guar">
                  {offer.guarantees.map((g) => (
                    <span key={g}>
                      <Icon.check size={14} className="ic" />
                      {g}
                    </span>
                  ))}
                </div>
              </div>

              <details className="prime-detail">
                <summary>Détail de la prime (fiche officielle Amas)</summary>
                <PrimeTable rows={offer.rows} />
              </details>

              <div className="row" style={{ justifyContent: "space-between", marginTop: 20, gap: 8, flexWrap: "wrap" }}>
                <button className="btn btn-ghost" onClick={() => setStep(0)}>
                  Retour
                </button>
                <button className="btn btn-primary" onClick={() => setStep(2)}>
                  Payer {fcfa(offer.price)} <Icon.arrowRight size={18} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Étape 3 — paiement */}
      {step === 2 && vehicle && offer?.ok && (
        <div className="stack" style={{ maxWidth: 560 }}>
          <h3>Paiement</h3>
          <div className="card card-2">
            <div className="row-between">
              <span>
                {INSURER.name} · {offer.coverageName}
              </span>
              <strong className="mono">{fcfa(offer.price)}</strong>
            </div>
            <div className="soft" style={{ fontSize: ".86rem", marginTop: 4 }}>
              {vehicle.brand} {vehicle.model} · {offer.bandLabel} · {offer.durationLabel}
            </div>
          </div>

          <h4>Moyen de paiement</h4>
          <div className="pay-grid">
            {PAY_METHODS.map((p) => (
              <button key={p.id} className={`pay-opt ${method === p.id ? "is-active" : ""}`} onClick={() => setMethod(p.id)}>
                <div className="pay-logo" style={{ background: p.color }}>
                  {p.label}
                </div>
                {method === p.id && <Icon.checkCircle size={16} />}
              </button>
            ))}
          </div>
          <p className="input-hint">
            <Icon.shield size={13} style={{ display: "inline", verticalAlign: "-2px" }} /> Sans clés CinetPay, le paiement est simulé.
          </p>

          <label className="row gap-sm" style={{ cursor: "pointer", alignItems: "flex-start" }}>
            <span className="switch" style={{ marginTop: 2 }}>
              <input type="checkbox" checked={signed} onChange={(e) => setSigned(e.target.checked)} />
              <span className="track" />
            </span>
            <span style={{ flex: 1, fontSize: ".9rem" }}>
              Je certifie l&apos;exactitude des informations de ma carte grise et <strong>signe électroniquement</strong> ce contrat (
              {offer.coverageName} · {INSURER.name}, {offer.durationLabel}). Horodatage à la validation.
            </span>
          </label>

          <div className="row gap-sm">
            <button className="btn btn-ghost" onClick={() => setStep(1)} disabled={paying}>
              Retour
            </button>
            <button className={`btn btn-accent ${paying ? "is-loading" : ""}`} onClick={pay} disabled={paying || !signed}>
              {paying ? "Paiement en cours…" : signed ? `Signer & payer ${fcfa(offer.price)}` : "Cochez la signature"}
            </button>
          </div>
        </div>
      )}

      {/* Étape 4 — contrat */}
      {step === 3 && contract && (
        <div className="stack" style={{ maxWidth: 640 }}>
          <div className="card" style={{ background: "var(--success-bg)", borderColor: "var(--success)" }}>
            <div className="row gap-sm">
              <span className="icon-tile" style={{ background: "var(--success)", color: "#fff" }}>
                <Icon.checkCircle size={22} />
              </span>
              <div>
                <strong>Félicitations ! Votre véhicule est assuré.</strong>
                <div className="soft" style={{ fontSize: ".88rem" }}>
                  Contrat envoyé sur WhatsApp et email (simulé). Disponible ci-dessous.
                </div>
              </div>
            </div>
          </div>

          <ContractDoc contract={contract} vehicle={vehicle} />

          <div className="row gap-sm wrap">
            <button className="btn btn-primary" onClick={() => router.push("/app/contracts")}>
              Voir mes contrats
            </button>
            <button
              className="btn btn-ghost"
              onClick={() => {
                setStep(0);
                setContract(null);
                setSigned(false);
              }}
            >
              Nouveau devis
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function QuotePage() {
  return (
    <Suspense fallback={<div className="soft">Chargement…</div>}>
      <QuoteWizard />
    </Suspense>
  );
}
