"use client";
// ==========================================================================
// Amas Assurances — Gestion des véhicules
// Carte grise : photos du recto et du verso, lues ensemble par l'IA.
// ==========================================================================
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/Icons";
import { Modal } from "@/components/ui";
import { VehicleCard } from "@/components/cards";
import { Loading, ErrorState } from "@/components/Loading";
import { useToast } from "@/components/Toast";
import { getBackend } from "@/lib/backend";
import type { CardPhotos, CardSide } from "@/lib/backend/types";
import { shrinkPhoto, UNREADABLE_IMAGE } from "@/lib/image";
import type { Usage, Vehicle } from "@/lib/types";

const FUEL_LABEL: Record<string, string> = {
  essence: "Essence",
  diesel: "Diesel",
  hybride: "Hybride",
  electrique: "Électrique",
};

const EMPTY = {
  brand: "",
  model: "",
  year: new Date().getFullYear(),
  plate: "",
  vin: "",
  power: 7,
  fuel: "Essence",
  value: 5000000,
  usage: "personnel" as Usage,
};
type FormState = typeof EMPTY;

const SIDES: { side: CardSide; label: string }[] = [
  { side: "recto", label: "Recto" },
  { side: "verso", label: "Verso" },
];
const OTHER: Record<CardSide, CardSide> = { recto: "verso", verso: "recto" };

// action : libellé d'un bouton qui (re)lance la lecture des photos présentes
type ScanStatus = { kind: "pending" | "ok" | "warn" | "info"; text: string; action?: string } | null;

export default function VehiclesPage() {
  const { toast } = useToast();
  const router = useRouter();
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [docs, setDocs] = useState<CardPhotos>({});
  const [previews, setPreviews] = useState<Partial<Record<CardSide, string>>>({});
  const [warn, setWarn] = useState<CardSide[]>([]);
  const [scan, setScan] = useState<ScanStatus>(null);
  const [touch, setTouch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [retryAt, setRetryAt] = useState(0); // après « trop de demandes » : relecture possible à partir de…
  const [now, setNow] = useState(() => Date.now());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const seqRef = useRef(0); // ignore les lectures dépassées
  const touchedRef = useRef<Set<string>>(new Set()); // champs saisis à la main : l'IA ne les écrase pas
  // Dernier état connu (les photos sont préparées en asynchrone : évite d'écraser une face ajoutée entre-temps)
  const docsRef = useRef(docs);
  docsRef.current = docs;
  const previewsRef = useRef(previews);
  previewsRef.current = previews;

  function setPhotos(d: CardPhotos, p: Partial<Record<CardSide, string>>) {
    docsRef.current = d;
    previewsRef.current = p;
    setDocs(d);
    setPreviews(p);
  }

  // Compte à rebours du bouton « Relire » après un refus « trop de demandes »
  useEffect(() => {
    if (retryAt <= Date.now()) return;
    const t = setInterval(() => {
      setNow(Date.now());
      if (Date.now() >= retryAt) clearInterval(t);
    }, 1000);
    return () => clearInterval(t);
  }, [retryAt]);
  const waitLeft = Math.max(0, Math.ceil((retryAt - now) / 1000));

  useEffect(() => {
    setTouch(typeof window !== "undefined" && !!window.matchMedia?.("(pointer: coarse)").matches);
    return () => {
      Object.values(previewsRef.current).forEach((u) => u && URL.revokeObjectURL(u));
    };
  }, []);

  // Lit les faces présentes, ensemble, et remplit les champs que l'utilisateur n'a pas modifiés
  async function analyze(photos: CardPhotos) {
    const sides = SIDES.map((s) => s.side).filter((s) => photos[s]);
    if (!sides.length) return;
    const seq = ++seqRef.current;
    const both = sides.length > 1;
    setAnalyzing(true);
    setScan({ kind: "pending", text: both ? "Lecture du recto et du verso par l'IA…" : `Lecture du ${sides[0]} par l'IA…` });
    try {
      const r = await getBackend().ocrVehicleDoc(photos);
      if (seq !== seqRef.current) return;
      const bad = (r.notCardImages ?? []).map((n) => sides[n - 1]).filter(Boolean) as CardSide[];
      if (r.isRegistrationCard === false) {
        setWarn(sides);
        setScan({ kind: "warn", text: `${both ? "Ces photos ne ressemblent" : "Cette photo ne ressemble"} pas à une carte grise. Reprenez la photo ${both ? "du recto et du verso" : "du " + sides[0]}.` });
        return;
      }
      setWarn(bad);
      const t = touchedRef.current;
      const keep = <K extends keyof FormState>(k: K, v: FormState[K] | undefined, cur: FormState[K]): FormState[K] =>
        v !== undefined && v !== null && (v as unknown) !== "" && !t.has(k) ? v : cur;
      setForm((f) => ({
        ...f,
        brand: keep("brand", r.brand, f.brand),
        model: keep("model", r.model, f.model),
        year: keep("year", r.year, f.year),
        plate: keep("plate", r.plate, f.plate),
        vin: keep("vin", r.vin, f.vin),
        power: keep("power", r.power, f.power),
        fuel: keep("fuel", r.fuel ? FUEL_LABEL[r.fuel] : undefined, f.fuel),
        usage: keep("usage", r.usage, f.usage),
      }));
      const missing = !photos.recto ? "recto" : !photos.verso ? "verso" : null;
      const parts = [
        r.simulated ? "Champs pré-remplis (lecture simulée : configurez OpenAI sur le serveur)." : `Champs pré-remplis à partir ${both ? "du recto et du verso" : "du " + sides[0]} : vérifiez-les.`,
      ];
      if (bad.length) parts.push(`La photo du ${bad[0]} ne ressemble pas à une carte grise : reprenez-la.`);
      else if (missing) parts.push(`Ajoutez maintenant le ${missing} : l'IA complétera et vérifiera les informations.`);
      if (r.notes) parts.push(r.notes);
      setScan({ kind: bad.length ? "warn" : "ok", text: parts.join(" ") });
      toast(both ? "Recto et verso analysés ✅" : "Carte grise analysée ✅", "ok");
    } catch (e) {
      if (seq !== seqRef.current) return;
      const wait = e && typeof e === "object" && "retryAfter" in e ? Number((e as { retryAfter?: unknown }).retryAfter) || 0 : 0;
      if (wait > 0) {
        setRetryAt(Date.now() + wait * 1000);
        setNow(Date.now());
      }
      setScan({
        kind: "warn",
        text: (e instanceof Error ? e.message : "Analyse impossible.") + " Vous pouvez remplir le formulaire à la main : vos photos sont gardées.",
        action: "Relire la carte grise",
      });
    } finally {
      if (seq === seqRef.current) setAnalyzing(false);
    }
  }

  // Ajoute une ou deux photos : 2 photos d'un coup = la 1re sur la face choisie, la 2e sur l'autre
  async function addPhotos(side: CardSide, files: File[]) {
    const picked = files.filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic|heif)$/i.test(f.name));
    if (!picked.length) {
      if (files.length) toast("Ce fichier n'est pas une image. Choisissez une photo (JPEG, PNG…).", "err");
      return;
    }
    if (picked.length > 2) toast("Seules 2 photos sont utilisées : le recto et le verso.", "info");
    let imgs: File[];
    try {
      // 1600 px en JPEG : envoi rapide sur réseau mobile, lecture IA identique
      imgs = await Promise.all(picked.slice(0, 2).map((f) => shrinkPhoto(f)));
    } catch (e) {
      setScan({ kind: "warn", text: e instanceof Error ? e.message : UNREADABLE_IMAGE });
      return;
    }
    const cur = docsRef.current;
    const next: CardPhotos = { ...cur, [side]: imgs[0] };
    if (imgs[1]) next[OTHER[side]] = imgs[1];
    const nextPrev = { ...previewsRef.current };
    for (const { side: s } of SIDES) {
      if (next[s] !== cur[s]) {
        if (nextPrev[s]) URL.revokeObjectURL(nextPrev[s] as string);
        nextPrev[s] = next[s] ? URL.createObjectURL(next[s] as File) : undefined;
      }
    }
    setPhotos(next, nextPrev);
    setWarn((w) => w.filter((s) => next[s] === cur[s]));
    if (next.recto && next.verso) {
      void analyze(next); // une seule lecture pour les deux faces
    } else {
      const has: CardSide = next.recto ? "recto" : "verso";
      seqRef.current++;
      setAnalyzing(false);
      setScan({
        kind: "info",
        text: `Photo du ${has} ajoutée. Ajoutez maintenant le ${OTHER[has]} : l'IA lira les deux faces en une seule fois.`,
        action: `Lire seulement le ${has}`,
      });
    }
  }

  function removePhoto(side: CardSide) {
    seqRef.current++;
    setAnalyzing(false);
    const url = previewsRef.current[side];
    if (url) URL.revokeObjectURL(url);
    const d = { ...docsRef.current };
    delete d[side];
    setPhotos(d, { ...previewsRef.current, [side]: undefined });
    setWarn((w) => w.filter((s) => s !== side));
    setScan({ kind: "info", text: `Photo du ${side} retirée. Les champs déjà remplis restent modifiables.` });
  }

  function resetDraft() {
    seqRef.current++;
    Object.values(previewsRef.current).forEach((u) => u && URL.revokeObjectURL(u));
    setPhotos({}, {});
    setWarn([]);
    setScan(null);
    setAnalyzing(false);
    setForm(EMPTY);
    touchedRef.current = new Set();
  }

  async function refresh() {
    setError("");
    try {
      setVehicles(await getBackend().getVehicles());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chargement impossible");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    refresh();
  }, []);

  function set<K extends keyof FormState>(k: K, v: FormState[K]) {
    touchedRef.current.add(k);
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form.brand || !form.model || !form.plate) {
      toast("Marque, modèle et immatriculation requis.", "err");
      return;
    }
    // Même borne que la base (migration 0011) : message clair plutôt qu'un refus brut
    if (!(Number(form.value) >= 100000)) {
      toast("Indiquez la valeur du véhicule (100 000 FCFA minimum).", "err");
      return;
    }
    setBusy(true);
    try {
      const b = getBackend();
      const registrationDocUrl = docs.recto ? await b.uploadFile("documents", docs.recto) : undefined;
      const registrationDocBackUrl = docs.verso ? await b.uploadFile("documents", docs.verso) : undefined;
      await b.addVehicle({ ...form, registrationDocUrl, registrationDocBackUrl });
      toast("Véhicule ajouté 🚗", "ok");
      setOpen(false);
      resetDraft();
      await refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Erreur lors de l'ajout", "err");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await getBackend().removeVehicle(id);
      toast("Véhicule retiré.", "info");
      await refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Erreur lors de la suppression", "err");
    }
  }

  const pickInput = (side: CardSide, camera: boolean) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    void addPhotos(side, camera ? files.slice(0, 1) : files);
  };

  return (
    <div className="stack">
      <div className="hello">
        <div>
          <h2>Mes véhicules</h2>
          <p className="soft">Enregistrez vos véhicules pour obtenir un devis en quelques secondes.</p>
        </div>
        <button className="btn btn-accent" onClick={() => setOpen(true)}>
          <Icon.plus size={18} /> Ajouter un véhicule
        </button>
      </div>

      <div className="card card-2" style={{ borderStyle: "dashed" }}>
        <div className="row gap-sm">
          <span className="icon-tile accent">
            <Icon.sparkle size={20} />
          </span>
          <div>
            <strong>Carte grise lue par l&apos;IA</strong>
            <div className="soft" style={{ fontSize: ".88rem" }}>
              Cliquez sur « Ajouter », photographiez le recto et le verso de votre carte grise : l&apos;IA lit les deux faces et pré-remplit les champs.
            </div>
          </div>
        </div>
      </div>

      {loading ? (
        <Loading label="Chargement de vos véhicules…" />
      ) : error ? (
        <ErrorState message={error} onRetry={refresh} />
      ) : (
        <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))" }}>
          {vehicles.map((v) => (
            <VehicleCard key={v.id} vehicle={v} onQuote={() => router.push("/app/quote?vehicle=" + v.id)} onRemove={() => remove(v.id)} />
          ))}
          {vehicles.length === 0 && (
            <div className="card empty">
              <span className="icon-tile">
                <Icon.car size={24} />
              </span>
              <p>Aucun véhicule enregistré.</p>
            </div>
          )}
        </div>
      )}

      {open && (
        <Modal title="Ajouter un véhicule" onClose={() => setOpen(false)}>
          <form onSubmit={save}>
            <div className="modal-body">
              <div className="field full" style={{ marginBottom: 16 }}>
                <span className="label">
                  Carte grise — <span className="brand-orange">analyse IA</span> : recto et verso
                </span>
                <div className="face-grid" style={{ marginTop: 8 }}>
                  {SIDES.map(({ side, label }) => {
                    const has = !!docs[side];
                    const next = !has && !!docs[OTHER[side]];
                    const bad = has && warn.includes(side);
                    return (
                      <div key={side} className={`face-slot${next ? " is-next" : ""}${bad ? " has-warn" : ""}`}>
                        <div className="face-head">
                          <span className="face-tag">{label}</span>
                          <span className={`face-state${bad ? " warn" : has ? " ok" : ""}`}>
                            {bad ? <Icon.warning size={14} /> : has ? <Icon.checkCircle size={14} /> : null}
                            {bad ? "À reprendre" : has ? "Ajoutée" : "À ajouter"}
                          </span>
                        </div>
                        <div className={`face-view${has ? " has-img" : ""}`}>
                          {has && previews[side] ? (
                            <>
                              <a className="face-zoom" href={previews[side]} target="_blank" rel="noopener noreferrer" aria-label={`Agrandir la photo du ${side}`}>
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={previews[side]} alt={`${label} de la carte grise`} />
                              </a>
                              <button type="button" className="mt-del" aria-label={`Retirer la photo du ${side}`} title="Retirer la photo" onClick={() => removePhoto(side)}>
                                <Icon.x size={14} />
                              </button>
                            </>
                          ) : (
                            <label className="face-ph" htmlFor={`${touch ? "cam" : "file"}-${side}`}>
                              {touch ? <Icon.camera size={22} className="ic" /> : <Icon.upload size={22} className="ic" />}
                              <span>{touch ? `Photographier le ${side}` : `Ajouter le ${side}`}</span>
                            </label>
                          )}
                        </div>
                        <div className="face-actions">
                          {touch && (
                            <>
                              <input id={`cam-${side}`} type="file" accept="image/*" capture="environment" className="sr-only" onChange={pickInput(side, true)} />
                              <label htmlFor={`cam-${side}`} className={`btn btn-sm ${has ? "btn-ghost" : "btn-primary"}`}>
                                <Icon.camera size={16} /> <span>{has ? "Reprendre" : "Photographier"}</span>
                              </label>
                            </>
                          )}
                          <input id={`file-${side}`} type="file" accept="image/*" multiple className="sr-only" onChange={pickInput(side, false)} />
                          <label htmlFor={`file-${side}`} className={`btn btn-sm ${touch || has ? "btn-ghost" : "btn-primary"}`}>
                            {touch ? <Icon.image size={16} /> : <Icon.upload size={16} />}{" "}
                            <span>{touch ? "Galerie" : has ? "Changer la photo" : "Choisir une photo"}</span>
                          </label>
                        </div>
                      </div>
                    );
                  })}
                </div>
                {scan && (
                  <div className={`scan-status ${scan.kind}`} style={{ marginTop: 12 }} aria-live="polite">
                    {scan.kind === "pending" ? (
                      <span className="spinner" aria-hidden="true" />
                    ) : scan.kind === "ok" ? (
                      <Icon.checkCircle size={16} className="ic" />
                    ) : scan.kind === "warn" ? (
                      <Icon.warning size={16} className="ic" />
                    ) : (
                      <Icon.camera size={16} className="ic" />
                    )}
                    <div className="scan-msg">
                      <div>{scan.text}</div>
                      {scan.action && (
                        <div className="scan-do">
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={analyzing || waitLeft > 0}
                            onClick={() => void analyze(docsRef.current)}
                          >
                            <Icon.refresh size={15} /> <span>{waitLeft > 0 ? `${scan.action} (${waitLeft} s)` : scan.action}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
              <div className="form-grid">
                <div className="field">
                  <label className="label">Marque</label>
                  <input className="input" value={form.brand} onChange={(e) => set("brand", e.target.value)} placeholder="Toyota" />
                </div>
                <div className="field">
                  <label className="label">Modèle</label>
                  <input className="input" value={form.model} onChange={(e) => set("model", e.target.value)} placeholder="Corolla" />
                </div>
                <div className="field">
                  <label className="label">Année</label>
                  <input className="input" type="number" value={form.year} onChange={(e) => set("year", +e.target.value)} />
                </div>
                <div className="field">
                  <label className="label">Immatriculation</label>
                  <input className="input" value={form.plate} onChange={(e) => set("plate", e.target.value)} placeholder="AB-1234-CI" />
                </div>
                <div className="field full">
                  <label className="label">Numéro de châssis (VIN)</label>
                  <input className="input" value={form.vin} onChange={(e) => set("vin", e.target.value)} placeholder="JTDBR32E720123456" />
                </div>
                <div className="field">
                  <label className="label">Puissance fiscale (CV)</label>
                  <input className="input" type="number" value={form.power} onChange={(e) => set("power", +e.target.value)} />
                </div>
                <div className="field">
                  <label className="label">Carburant</label>
                  <select className="select" value={form.fuel} onChange={(e) => set("fuel", e.target.value)}>
                    <option>Essence</option>
                    <option>Diesel</option>
                    <option>Hybride</option>
                    <option>Électrique</option>
                  </select>
                </div>
                <div className="field">
                  <label className="label">Valeur (FCFA)</label>
                  <input className="input" type="number" inputMode="numeric" min={100000} step={50000} value={form.value} onChange={(e) => set("value", +e.target.value)} />
                </div>
                <div className="field">
                  <label className="label">Usage</label>
                  <select className="select" value={form.usage} onChange={(e) => set("usage", e.target.value as Usage)}>
                    <option value="personnel">Personnel</option>
                    <option value="professionnel">Professionnel</option>
                  </select>
                </div>
              </div>
            </div>
            <div className="modal-foot">
              <button type="button" className="btn btn-ghost btn-block" onClick={() => setOpen(false)} disabled={busy}>
                Annuler
              </button>
              <button type="submit" className={`btn btn-primary btn-block ${busy ? "is-loading" : ""}`} disabled={busy}>
                {busy ? "Enregistrement…" : analyzing ? "Enregistrer (lecture en cours…)" : "Enregistrer"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
