"use client";
// ==========================================================================
// Amas Assurances — Vérification publique d'un contrat (numéro + code)
// Lit ?n=<numéro>&t=<token> (QR) ou via le formulaire. RPC verify_contract.
// ==========================================================================
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/Icons";
import { Logo, ThemeToggle } from "@/components/ui";
import { getBackend } from "@/lib/backend";
import { formatDate } from "@/lib/format";
import type { VerifyResult } from "@/lib/types";

export default function VerifyPage() {
  const [number, setNumber] = useState("");
  const [code, setCode] = useState("");
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");

  async function run(n: string, t: string) {
    if (!n.trim() || !t.trim()) return;
    setLoading(true);
    setNotice("");
    try {
      const r = await getBackend().verifyContract(n.trim(), t.trim());
      setResult(r);
    } catch (e) {
      setResult(null);
      setNotice(e instanceof Error ? e.message : "");
    } finally {
      setSearched(true);
      setLoading(false);
    }
  }

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const n = p.get("n") || "";
    const t = p.get("t") || "";
    if (n) setNumber(n);
    if (t) setCode(t);
    if (n && t) run(n, t);
  }, []);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    run(number, code);
  }

  const ok = result?.valid;

  return (
    <div className="landing">
      <a className="skip-link" href="#main">Aller au contenu</a>
      <header className="nav">
        <div className="container nav-inner">
          <Logo />
          <div className="nav-actions">
            <ThemeToggle />
            <Link href="/login" className="btn btn-ghost btn-sm">Espace client</Link>
          </div>
        </div>
      </header>

      <main id="main">
        <section className="hero vhero">
          <div className="hero-bg" aria-hidden="true"><span className="glow g1" /><span className="glow g2" /><span className="hero-lines" /></div>
          <div className="container vhero-in">
            <span className="hero-chip"><span className="pulse" aria-hidden="true" />Vérification publique de contrat</span>
            <h1><span>Vérifiez la validité</span><em>d&apos;un contrat</em></h1>
            <p className="lead">Entrez le numéro de contrat et le code de vérification, ou scannez le QR code du document.</p>
          </div>
        </section>

        <div className="container vbody stack">
          <div className="card card-pad-lg vcard">
            <form onSubmit={submit} className="stack">
              <div className="field">
                <label className="label" htmlFor="vNum">Numéro de contrat</label>
                <input id="vNum" className="input" value={number} onChange={(e) => setNumber(e.target.value)} placeholder="AMAS-2026-123456" autoComplete="off" />
              </div>
              <div className="field">
                <label className="label" htmlFor="vCode">Code de vérification</label>
                <input id="vCode" className="input mono" value={code} onChange={(e) => setCode(e.target.value)} placeholder="ABCD1234" autoComplete="off" />
              </div>
              <button className={`btn btn-primary btn-block btn-lg ${loading ? "is-loading" : ""}`} type="submit" disabled={loading}>
                <Icon.search size={18} /> Vérifier le contrat
              </button>
            </form>
            <p className="vnote">La vérification est publique et gratuite : aucune donnée personnelle sensible n&apos;est affichée.</p>
          </div>

          {searched && ok && result && (
            <div className="card">
              <div className="verify-status ok">
                <span className="big-ic">
                  <Icon.checkCircle size={38} />
                </span>
                <h2>Contrat valide</h2>
                <p className="soft">Ce contrat est authentique et en cours de validité.</p>
              </div>
              <div className="doc-grid" style={{ marginTop: 8 }}>
                <div className="di">
                  <div className="k">N° contrat</div>
                  <div className="v mono">{result.contract_number}</div>
                </div>
                <div className="di">
                  <div className="k">Assureur</div>
                  <div className="v">{result.insurer || "Amas Assurances"}</div>
                </div>
                <div className="di">
                  <div className="k">Garantie</div>
                  <div className="v">{result.coverage_name || "Responsabilité civile"}</div>
                </div>
                <div className="di">
                  <div className="k">Assuré</div>
                  <div className="v">{result.insured_name}</div>
                </div>
                <div className="di">
                  <div className="k">Véhicule</div>
                  <div className="v">{result.vehicle}</div>
                </div>
                <div className="di">
                  <div className="k">Immatriculation</div>
                  <div className="v">{result.plate}</div>
                </div>
                <div className="di">
                  <div className="k">Valide jusqu&apos;au</div>
                  <div className="v">{formatDate(result.end_date)}</div>
                </div>
                <div className="di">
                  <div className="k">Statut</div>
                  <div className="v">
                    <span className="badge badge-success">
                      <span className="dot" /> Actif
                    </span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {searched && !ok && (
            <div className="card">
              <div className="verify-status bad">
                <span className="big-ic">
                  <Icon.warning size={38} />
                </span>
                <h2>{notice ? "Vérification momentanément bloquée" : "Contrat introuvable ou expiré"}</h2>
                <p className="soft">{notice || "Aucun contrat valide ne correspond à ce numéro et ce code de vérification."}</p>
              </div>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
