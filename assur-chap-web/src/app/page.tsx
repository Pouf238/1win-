"use client";
// ==========================================================================
// Amas Assurances — Page d'accueil (même structure que le prototype)
// ==========================================================================
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Icon, type IconName } from "@/components/Icons";
import { Logo, ThemeToggle, LangToggle, Modal } from "@/components/ui";
import { useI18n } from "@/i18n/LanguageProvider";
import { CATEGORIES, category, categoryIcon, fromPrice, quote } from "@/lib/pricing";
import type { TariffCategoryId, TariffRowKey } from "@/lib/tarifs-data";
import { qrDataUrl } from "@/lib/qr";

/** Numéro fictif des illustrations (aucune donnée réelle). */
const DEMO_NUMBER = "AMAS-2026-412718";
/** Exemples chiffrés de la page : toujours lus dans la grille Amas (aucun montant saisi à la main). */
const SAMPLES = {
  vp8: { category: "vp", power: 8, fuel: "Essence" },
  moto125: { category: "cyclo", engineCc: 125 },
};
function sampleAmount(id: keyof typeof SAMPLES, months: number, parts?: TariffRowKey[]): number | null {
  const q = quote(SAMPLES[id], months);
  if (!q.ok) return null;
  return parts ? parts.reduce((a, k) => a + (q.rows[k] || 0), 0) : q.price;
}
/** Durées mises en avant (« à partir de » = tranche la moins chère de la catégorie) */
const SHOW_MONTHS = [1, 3, 6, 12];
/** Décomposition de la prime d'une voiture 8 CV essence sur 12 mois */
const BREAKDOWN: { k: string; parts: TariffRowKey[] }[] = [
  { k: "viz.rc", parts: ["rc"] },
  { k: "viz.dr", parts: ["dr", "ipt"] },
  { k: "viz.tax", parts: ["acc", "taxe", "cedeao", "fga"] },
];

const MINI_FEATURES: { icon: IconName; t: string; d: string }[] = [
  { icon: "whatsapp", t: "f5.t", d: "f5.d" },
  { icon: "refresh", t: "f7.t", d: "f7.d" },
  { icon: "gift", t: "f8.t", d: "f8.d" },
  { icon: "lock", t: "f9.t", d: "f9.d" },
];
const STEPS: IconName[] = ["camera", "grid", "wallet", "file"];
const PAYMENTS: [string, string][] = [
  ["#FF7900", "Orange Money"], ["#FFCB05", "MTN MoMo"], ["#0066B3", "Moov Money"],
  ["#1DC8FF", "Wave"], ["#1A1F71", "Visa"], ["#EB001B", "Mastercard"],
];

/** QR code des illustrations, calculé une seule fois côté navigateur. */
function useDemoQr() {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let alive = true;
    qrDataUrl(DEMO_NUMBER).then((u) => alive && setSrc(u));
    return () => { alive = false; };
  }, []);
  return src;
}
function QrImg({ src, className }: { src: string; className: string }) {
  return (
    <span className={className} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {src ? <img src={src} alt="" width={220} height={220} /> : null}
    </span>
  );
}

export default function LandingPage() {
  const { t, locale } = useI18n();
  const qr = useDemoQr();
  const [menu, setMenu] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const [cat, setCat] = useState<TariffCategoryId>("vp");
  const nf = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const amount = (id: keyof typeof SAMPLES, months: number, parts?: TariffRowKey[]) => {
    const v = sampleAmount(id, months, parts);
    return v == null ? "" : nf.format(v);
  };

  // Tarif Amas par durée pour la catégorie choisie
  const prices = useMemo(() => {
    const c = category(cat) ?? CATEGORIES[0];
    return SHOW_MONTHS.filter((m) => c.months.includes(m)).map((m) => {
      const price = fromPrice(c, m) ?? 0;
      return { months: m, price: nf.format(price), perMonth: m > 1 ? nf.format(Math.round(price / m)) : "" };
    });
  }, [cat, nf]);

  // Barres de la décomposition de la prime (part de chaque ligne dans la prime TTC)
  const bars = useMemo(() => {
    const total = sampleAmount("vp8", 12) || 0;
    return BREAKDOWN.map((b) => {
      const v = sampleAmount("vp8", 12, b.parts) ?? 0;
      return { k: b.k, w: total ? Math.max(4, Math.round((v / total) * 100)) : 0, v: nf.format(v) };
    });
  }, [nf]);

  return (
    <div className="landing">
      <a className="skip-link" href="#main">Aller au contenu</a>

      <header className={scrolled ? "nav is-scrolled" : "nav"}>
        <div className="container nav-inner">
          <Logo />
          <nav className="nav-links" aria-label="Navigation principale">
            <a href="#features">{t("nav.features")}</a>
            <a href="#how">{t("nav.how")}</a>
            <a href="#pricing">{t("nav.pricing")}</a>
            <a href="#faq">{t("nav.faq")}</a>
          </nav>
          <div className="nav-actions">
            <LangToggle />
            <ThemeToggle />
            <Link href="/login" className="btn btn-ghost btn-sm hide-sm">{t("nav.login")}</Link>
            <Link href="/register" className="btn btn-primary btn-sm">{t("nav.cta")}</Link>
            <button type="button" className="btn btn-ghost btn-icon btn-sm nav-toggle" aria-label={t("ui.menu")} title={t("ui.menu")} onClick={() => setMenu(true)}>
              <Icon.menu size={20} />
            </button>
          </div>
        </div>
      </header>

      {menu && (
        <Modal title={t("ui.menu")} onClose={() => setMenu(false)}>
          <div className="stack" style={{ ["--gap" as string]: "6px" }}>
            {[["#features", "nav.features"], ["#how", "nav.how"], ["#pricing", "nav.pricing"], ["#faq", "nav.faq"]].map(([href, k]) => (
              <a key={k} className="btn btn-ghost btn-block" href={href} onClick={() => setMenu(false)}>{t(k)}</a>
            ))}
            <Link className="btn btn-ghost btn-block" href="/verify" onClick={() => setMenu(false)}>{t("footer.verify")}</Link>
            <Link className="btn btn-ghost btn-block" href="/login" onClick={() => setMenu(false)}>{t("nav.login")}</Link>
            <Link className="btn btn-primary btn-block" href="/register" onClick={() => setMenu(false)}>{t("nav.cta")}</Link>
          </div>
        </Modal>
      )}

      <main id="main">
        {/* Héros */}
        <section className="hero">
          <div className="hero-bg" aria-hidden="true"><span className="glow g1" /><span className="glow g2" /><span className="hero-lines" /></div>
          <div className="container hero-grid">
            <div className="hero-copy">
              <span className="hero-chip"><span className="pulse" aria-hidden="true" /><span>{t("hero.badge")}</span></span>
              <h1>
                <span>{t("hero.title1")}</span>
                <em>{t("hero.title2")}</em>
              </h1>
              <p className="lead">{t("hero.sub")}</p>
              <div className="hero-cta">
                <Link href="/register" className="btn btn-white btn-lg">
                  <span>{t("hero.cta")}</span><span className="ic-wrap"><Icon.arrowRight size={16} /></span>
                </Link>
                <Link href="/login" className="btn btn-glass btn-lg">{t("hero.secondary")}</Link>
              </div>
              <ul className="hero-points">
                {["hero.point1", "hero.point2", "hero.point3"].map((k) => (
                  <li key={k}><span className="tick"><Icon.check size={14} /></span><span>{t(k)}</span></li>
                ))}
              </ul>
            </div>

            {/* Téléphone : aperçu de l'application */}
            <div className="mockup">
              <div className="phone">
                <span className="phone-notch" aria-hidden="true" />
                <div className="phone-screen">
                  <div className="ps-status" aria-hidden="true"><span>9:41</span><span className="ps-signal"><i /><i /><i /></span></div>
                  <div className="ps-head">
                    <div><div className="ps-hello">{t("mock.hello")}</div><div className="ps-sub">{t("mock.sub")}</div></div>
                    <span className="ps-avatar" aria-hidden="true">AT</span>
                  </div>
                  <div className="policy-card">
                    <div className="pc-row"><span className="pc-pill">{t("mock.cover")}</span><span className="pc-status"><span className="pc-dot" /><span>{t("mock.active")}</span></span></div>
                    <div className="pc-car">Toyota Corolla · 2019</div>
                    <div className="pc-plate">AB-4521-CI</div>
                    <div className="pc-row pc-foot"><div><div className="pc-k">{t("mock.insurer")}</div><div className="pc-v">Amas Assurances</div></div><QrImg src={qr} className="pc-qr" /></div>
                  </div>
                  <div className="ps-section">{t("mock.tariff")}</div>
                  <div className="ps-offers">
                    <div className="ps-offer best"><span className="po-logo">12</span><span className="po-name">{t("dur.12")}</span><span className="po-tag">{t("mock.best")}</span><span className="po-price">{amount("vp8", 12)}</span></div>
                    <div className="ps-offer"><span className="po-logo s">6</span><span className="po-name">{t("dur.6")}</span><span className="po-price">{amount("vp8", 6)}</span></div>
                    <div className="ps-offer"><span className="po-logo h">3</span><span className="po-name">{t("dur.3")}</span><span className="po-price">{amount("vp8", 3)}</span></div>
                  </div>
                  <Link href="/login" className="btn btn-primary btn-block ps-cta">{t("mock.pay")}</Link>
                </div>
              </div>
              <div className="float-card fc-scan" aria-hidden="true"><span className="fc-ic"><Icon.camera size={18} /></span><div><b>{t("mock.scan")}</b><small>{t("mock.scanSub")}</small></div></div>
              <div className="float-card fc-pay" aria-hidden="true"><span className="fc-ic fc-ok"><Icon.checkCircle size={18} /></span><div><b>{t("mock.paid")}</b><small>Orange Money</small></div></div>
              <div className="float-card fc-time" aria-hidden="true"><span className="fc-ic fc-sky"><Icon.bolt size={18} /></span><div><b>{t("mock.issued")}</b><small>{t("mock.time")}</small></div></div>
            </div>
          </div>
        </section>

        {/* Véhicules couverts par Amas Assurances */}
        <section className="partners" id="covered" aria-labelledby="coveredLbl">
          <div className="container partners-inner">
            <span className="partners-lbl" id="coveredLbl">{t("covered.label")}</span>
            <ul className="partners-list">
              {["covered.vp", "covered.tpc", "covered.tpm", "covered.moto"].map((k) => <li key={k}>{t(k)}</li>)}
            </ul>
          </div>
        </section>

        {/* Chiffres (faits produit, aucun chiffre d'activité inventé) */}
        <section className="stats" aria-label="Amas en chiffres">
          <div className="container stats-grid">
            <div className="stat"><div className="num">3<small> min</small></div><div className="lbl">{t("stats.minutes")}</div></div>
            <div className="stat"><div className="num">12</div><div className="lbl">{t("stats.durations")}</div></div>
            <div className="stat"><div className="num">4</div><div className="lbl">{t("stats.payments")}</div></div>
            <div className="stat"><div className="num">24<small>/7</small></div><div className="lbl">{t("stats.support")}</div></div>
          </div>
        </section>

        {/* Fonctionnalités */}
        <section className="section" id="features">
          <div className="container">
            <div className="sec-head">
              <span className="eyebrow">{t("feat.eyebrow")}</span>
              <h2>{t("feat.title")}</h2>
              <p>{t("feat.sub")}</p>
            </div>

            <div className="bento">
              <article className="tile t-scan">
                <div className="tile-text">
                  <span className="tile-ic"><Icon.camera size={22} /></span>
                  <h3>{t("f1.t")}</h3>
                  <p>{t("f1.d")}</p>
                </div>
                <div className="viz scan-viz" aria-hidden="true">
                  <div className="cg-pair">
                    <div className="cg-doc"><span className="cg-tag">{t("viz.front")}</span><i className="lp-line w70" /><i className="lp-line w45" /><span className="cg-plate">AB-4521-CI</span><i className="lp-line w60" /><span className="scanline" /></div>
                    <div className="cg-doc"><span className="cg-tag">{t("viz.back")}</span><i className="lp-line w55" /><i className="lp-line w80" /><i className="lp-line w40" /><i className="lp-line w65" /></div>
                  </div>
                  <ul className="fields">
                    <li><span>{t("viz.brand")}</span><b>Toyota</b></li>
                    <li><span>{t("viz.model")}</span><b>Corolla</b></li>
                    <li><span>{t("viz.plate")}</span><b>AB-4521-CI</b></li>
                    <li><span>{t("viz.power")}</span><b>8 CV</b></li>
                  </ul>
                </div>
              </article>

              <article className="tile t-compare">
                <div className="tile-text">
                  <span className="tile-ic"><Icon.grid size={22} /></span>
                  <h3>{t("f2.t")}</h3>
                  <p>{t("f2.d")}</p>
                </div>
                <div className="viz compare-viz tariff-viz" aria-hidden="true">
                  {bars.map((b) => (
                    <div className="cmp" key={b.k}><span className="cmp-n">{t(b.k)}</span><span className="cmp-bar"><i style={{ width: `${b.w}%` }} /></span><span className="cmp-p">{b.v}</span></div>
                  ))}
                  <div className="cmp best"><span className="cmp-n">{t("viz.ttc")}</span><span className="cmp-bar"><i style={{ width: "100%" }} /></span><span className="cmp-p">{amount("vp8", 12)}</span></div>
                </div>
              </article>

              <article className="tile t-pay">
                <div className="tile-text">
                  <span className="tile-ic"><Icon.wallet size={22} /></span>
                  <h3>{t("f3.t")}</h3>
                  <p>{t("f3.d")}</p>
                </div>
                <ul className="viz pay-viz" aria-hidden="true">
                  {PAYMENTS.map(([c, n]) => <li key={n}><i style={{ background: c }} />{n}</li>)}
                </ul>
              </article>

              <article className="tile t-cert">
                <div className="tile-text">
                  <span className="tile-ic"><Icon.file size={22} /></span>
                  <h3>{t("f4.t")}</h3>
                  <p>{t("f4.d")}</p>
                </div>
                <div className="viz cert-viz" aria-hidden="true">
                  <div className="mini-cert">
                    <div className="mc-head"><span>{t("viz.cert")}</span><span className="mc-ok"><Icon.check size={14} /><span>{t("viz.verified")}</span></span></div>
                    <div className="mc-body"><div><i className="lp-line w80" /><i className="lp-line w55" /><i className="lp-line w65" /></div><QrImg src={qr} className="mc-qr" /></div>
                  </div>
                </div>
              </article>

              <article className="tile t-ai">
                <div className="tile-text">
                  <span className="tile-ic"><Icon.robot size={22} /></span>
                  <h3>{t("f6.t")}</h3>
                  <p>{t("f6.d")}</p>
                </div>
                <div className="viz chat-viz" aria-hidden="true">
                  <p className="bubble b-me">{t("viz.q")}</p>
                  <p className="bubble b-bot">{t("viz.a").replace("{x}", amount("moto125", 12))}</p>
                </div>
              </article>

              {MINI_FEATURES.map((f) => {
                const I = Icon[f.icon];
                return (
                  <article className="tile t-mini" key={f.t}>
                    <span className="tile-ic"><I size={22} /></span>
                    <h3>{t(f.t)}</h3>
                    <p>{t(f.d)}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Comment ça marche */}
        <section className="section how" id="how">
          <div className="container">
            <div className="sec-head">
              <span className="eyebrow">{t("how.eyebrow")}</span>
              <h2>{t("how.title")}</h2>
            </div>
            <ol className="lp-steps">
              {STEPS.map((ic, i) => {
                const I = Icon[ic];
                return (
                  <li className="lp-step" key={ic}>
                    <span className="lp-step-n">{String(i + 1).padStart(2, "0")}</span>
                    <span className="lp-step-ic"><I size={22} /></span>
                    <h3>{t(`step${i + 1}.t`)}</h3>
                    <p>{t(`step${i + 1}.d`)}</p>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        {/* Tarifs */}
        <section className="section" id="pricing">
          <div className="container">
            <div className="sec-head">
              <span className="eyebrow">{t("pricing.eyebrow")}</span>
              <h2>{t("pricing.title")}</h2>
              <p>{t("pricing.sub")}</p>
            </div>
            <div className="cat-switch" role="group" aria-label={t("pricing.catLabel")}>
              {CATEGORIES.map((c) => {
                const I = Icon[categoryIcon(c.id)];
                return (
                  <button type="button" key={c.id} className="cat-chip" aria-pressed={c.id === cat} onClick={() => setCat(c.id)}>
                    <I size={16} />
                    <span>{t(`cat.${c.id}`)}</span>
                  </button>
                );
              })}
            </div>
            <div className={prices.length === 2 ? "price-grid is-2" : "price-grid"}>
              {prices.map((p) => {
                const best = p.months === 12;
                return (
                  <div className={best ? "price-card best" : "price-card"} key={p.months}>
                    {best && <span className="pc-badge">{t("pricing.best")}</span>}
                    <div className="pc-dur">{t(`dur.${p.months}`)}</div>
                    <div className="pc-from">{t("pricing.from")}</div>
                    <div className="pc-price">{p.price}</div>
                    <div className="pc-unit">{t("pricing.unit")}</div>
                    <div className="pc-month">{p.perMonth ? t("pricing.perMonth").replace("{x}", p.perMonth) : "\u00a0"}</div>
                    <Link href="/register" className={`btn ${best ? "btn-white" : "btn-soft"} btn-block btn-sm`}>{t("pricing.choose")}</Link>
                  </div>
                );
              })}
            </div>
            <p className="price-note">{t("pricing.note")}</p>
          </div>
        </section>

        {/* Attestation vérifiable */}
        <section className="section verify-sec" id="verify">
          <div className="container verify-grid">
            <div className="verify-copy">
              <span className="eyebrow">{t("ver.eyebrow")}</span>
              <h2>{t("ver.title")}</h2>
              <p className="soft">{t("ver.sub")}</p>
              <ul className="check-list">
                {["ver.p1", "ver.p2", "ver.p3"].map((k) => (
                  <li key={k}><span className="tick"><Icon.check size={14} /></span><span>{t(k)}</span></li>
                ))}
              </ul>
              <Link href="/verify" className="btn btn-ghost btn-lg"><Icon.qr size={16} /><span>{t("ver.cta")}</span></Link>
            </div>
            <div className="verify-visual" aria-hidden="true">
              <div className="cert">
                <div className="cert-top">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="logo-img on-light" src="/logo.png" alt="" width={1214} height={476} />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="logo-img on-dark" src="/logo-white.png" alt="" width={1214} height={476} />
                  <span className="cert-no">{DEMO_NUMBER}</span>
                </div>
                <div className="cert-title">{t("viz.cert")}</div>
                <dl className="cert-grid">
                  <div><dt>{t("viz.holder")}</dt><dd>Awa Traoré</dd></div>
                  <div><dt>{t("viz.plate")}</dt><dd>AB-4521-CI</dd></div>
                  <div><dt>{t("viz.cover")}</dt><dd>{t("mock.cover")}</dd></div>
                  <div><dt>{t("viz.until")}</dt><dd>12/09/2027</dd></div>
                </dl>
                <div className="cert-foot">
                  <QrImg src={qr} className="cert-qr" />
                  <div><span className="cert-valid"><Icon.checkCircle size={16} /><span>{t("ver.valid")}</span></span><p>{t("ver.scan")}</p></div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Questions fréquentes */}
        <section className="section faq-sec" id="faq">
          <div className="container faq-wrap">
            <div className="sec-head">
              <span className="eyebrow">{t("faq.eyebrow")}</span>
              <h2>{t("faq.title")}</h2>
            </div>
            <div className="faq">
              {[1, 6, 2, 3, 4, 5].map((n) => (
                <details key={n}><summary>{t(`faq.q${n}`)}</summary><p>{t(`faq.a${n}`)}</p></details>
              ))}
            </div>
          </div>
        </section>

        {/* Appel à l'action */}
        <section className="section cta-sec">
          <div className="container">
            <div className="cta-band">
              <div className="brand-bars" aria-hidden="true" />
              <h2>{t("cta.title")}</h2>
              <p>{t("cta.sub")}</p>
              <div className="cta-actions">
                <Link href="/register" className="btn btn-white btn-lg"><span>{t("hero.cta")}</span><Icon.arrowRight size={16} /></Link>
                <Link href="/login" className="btn btn-glass btn-lg">{t("hero.secondary")}</Link>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Pied de page */}
      <footer className="footer">
        <div className="container">
          <div className="footer-grid">
            <div>
              <Link href="/" className="logo" aria-label="Amas Assurances — accueil">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img className="logo-img" src="/logo-white.png" alt="Amas Assurances" width={1214} height={476} />
              </Link>
              <p className="footer-tag">{t("footer.tag")}</p>
            </div>
            <div>
              <h4>{t("footer.product")}</h4>
              <a href="#features">{t("nav.features")}</a>
              <a href="#how">{t("nav.how")}</a>
              <a href="#pricing">{t("nav.pricing")}</a>
              <Link href="/verify">{t("footer.verify")}</Link>
            </div>
            <div>
              <h4>{t("footer.space")}</h4>
              <Link href="/login">{t("footer.clientLogin")}</Link>
              <Link href="/register">{t("footer.signup")}</Link>
              <Link href="/admin">{t("footer.admin")}</Link>
              <Link href="/app/agent">{t("footer.agent")}</Link>
            </div>
            <div>
              <h4>{t("footer.contact")}</h4>
              <a href="mailto:support@amas-assurances.com">support@amas-assurances.com</a>
              <a href="https://wa.me/2250700000000" target="_blank" rel="noopener noreferrer">WhatsApp</a>
              <a href="tel:+2250700000000">+225 07 00 00 00</a>
            </div>
          </div>
          <div className="footer-bottom">
            <span>© {new Date().getFullYear()} Amas Assurances. {t("footer.rights")}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
