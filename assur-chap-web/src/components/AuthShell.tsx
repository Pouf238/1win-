"use client";
// ==========================================================================
// Amas Assurances — Coquille des écrans d'authentification
// ==========================================================================
import { useEffect, useState } from "react";
import { Icon } from "./Icons";
import { Logo, ThemeToggle, LangToggle } from "./ui";
import { useI18n } from "@/i18n/LanguageProvider";
import { qrDataUrl } from "@/lib/qr";

/** Attestation décorative du panneau (numéro fictif, visible sur grand écran seulement). */
function AuthViz() {
  const [qr, setQr] = useState("");
  useEffect(() => {
    let alive = true;
    qrDataUrl("AMAS-2026-412718").then((u) => alive && setQr(u));
    return () => { alive = false; };
  }, []);
  return (
    <div className="auth-viz" aria-hidden="true">
      <div className="av-head"><span className="av-title">Attestation d&apos;assurance</span><span className="av-num">AMAS-2026-412718</span></div>
      <div className="av-body">
        <div className="av-lines"><i /><i /><i /></div>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {qr ? <span className="av-qr"><img src={qr} alt="" width={220} height={220} /></span> : null}
      </div>
      <div className="av-ok"><Icon.checkCircle size={15} /> Contrat actif · vérifié</div>
    </div>
  );
}

export function AuthShell({ children }: { children: React.ReactNode }) {
  const { t } = useI18n();
  const feats = [
    { ic: <Icon.bolt size={18} />, label: "Souscription en moins de 3 minutes" },
    { ic: <Icon.wallet size={18} />, label: "Paiement Mobile Money & carte" },
    { ic: <Icon.shield size={18} />, label: "Contrat sécurisé avec QR code" },
  ];
  return (
    <div className="auth-wrap">
      <aside className="auth-aside">
        <div className="a-top">
          <Logo reversed />
        </div>
        <div className="a-mid">
          <h2>
            {t("auth.asideTitle")} <em>{t("auth.asideTitle2")}</em>
          </h2>
          <p>{t("auth.asideSub")}</p>
          <div style={{ marginTop: 28 }}>
            {feats.map((f, i) => (
              <div className="auth-feat" key={i}>
                <span className="ic-c">{f.ic}</span>
                {f.label}
              </div>
            ))}
          </div>
        </div>
        <AuthViz />
        <div className="a-bot soft" style={{ color: "rgba(255,255,255,.7)" }}>
          © {new Date().getFullYear()} Amas Assurances
        </div>
      </aside>
      <main className="auth-main">
        <div className="auth-card">
          <div className="row-between" style={{ marginBottom: 8 }}>
            <Logo />
            <div className="row gap-sm">
              <LangToggle />
              <ThemeToggle />
            </div>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
