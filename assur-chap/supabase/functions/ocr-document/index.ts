// ============================================================================
// Edge Function : ocr-document
// Extrait les informations d'une carte grise à partir de ses photos (recto et
// verso), via l'API OpenAI Vision. Sans OPENAI_API_KEY -> mode simulation.
// Entrée  : { images: [{ imageBase64, mimeType?, side?: "recto"|"verso" }] (2 max), docType? }
//           (ancien format accepté : { imageBase64, mimeType } = une seule face)
// Sortie  : { simulated, fields: { brand, model, year, plate, vin, power, fuel, genre,
//             vehicleKind, usage, payloadKg, grossWeightKg, emptyWeightKg, engineCc,
//             ownerName, isRegistrationCard, notCardImages, notes } }
// Le genre, l'usage, la charge utile (ou PTAC et poids à vide) et la cylindrée
// servent à choisir la fiche tarifaire Amas (VP, TPC, TPM, deux-roues).
// ============================================================================
import { json, withCors } from "../_shared/cors.ts";
import { fetchT, readJson } from "../_shared/http.ts";
import { rateLimit } from "../_shared/ratelimit.ts";
import { getUser } from "../_shared/supabase.ts";

const OPENAI_API = "https://api.openai.com/v1/chat/completions";

const FUELS = ["essence", "diesel", "hybride", "electrique"];
const KINDS = ["voiture", "utilitaire", "deux-roues"];
const MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BASE64 = 8_000_000; // ~6 Mo par photo
const SIDE_LABEL: Record<string, string> = { recto: "le recto (face avant)", verso: "le verso (face arrière)" };

function normalizeFuel(v: unknown): string | undefined {
  if (typeof v !== "string") return undefined;
  const s = v.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  if (s.includes("diesel") || s.includes("gasoil") || s.includes("gazole") || s === "go") return "diesel";
  if (s.includes("hybri") || s === "eh" || s === "ee") return "hybride";
  if (s.includes("electr") || s === "el") return "electrique";
  if (s.includes("essence") || s.includes("petrol") || s.includes("super") || s === "es") return "essence";
  return FUELS.includes(s) ? s : undefined;
}

// Usage inscrit sur la carte -> mots utilisés pour choisir la fiche Amas
function normalizeUsage(v: unknown): string | undefined {
  const s = String(v ?? "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
  if (!s || s === "null") return undefined;
  if (/taxi/.test(s)) return "taxi";
  if (/personne|voyageur|commun/.test(s)) return "transport de personnes";
  if (/public|tiers|autrui/.test(s)) return "transport public de marchandises";
  if (/propre|commerc|profession|marchandise/.test(s)) return "propre compte";
  if (/priv|perso|tourisme/.test(s)) return "privé";
  return undefined;
}

interface OcrFields {
  brand?: string;
  model?: string;
  year?: number;
  plate?: string;
  vin?: string;
  power?: number;
  fuel?: string;
  genre?: string;
  vehicleKind?: string;
  usage?: string;
  payloadKg?: number;
  grossWeightKg?: number;
  emptyWeightKg?: number;
  engineCc?: number;
  ownerName?: string;
  isRegistrationCard: boolean;
  notCardImages: number[];
  notes?: string;
}

interface InImage {
  imageBase64?: unknown;
  mimeType?: unknown;
  side?: unknown;
}

function clean(raw: Record<string, unknown>, count: number): OcrFields {
  const num = (v: unknown) => {
    const n = Number(String(v ?? "").replace(/[^0-9]/g, ""));
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const str = (v: unknown) => {
    const s = String(v ?? "").trim();
    return s && s.toLowerCase() !== "null" ? s.slice(0, 80) : undefined;
  };
  // Premier nombre lu (« 1 500 kg » -> 1500, « 125 cm3 » -> 125)
  const first = (v: unknown) => {
    const n = typeof v === "number" ? Math.round(v) : parseInt(String(v ?? "").replace(/[\s\u00a0\u202f.]/g, ""), 10);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const kg = (v: unknown) => {
    const n = first(v);
    return n && n >= 50 && n <= 80_000 ? n : undefined;
  };
  const year = num(raw.year);
  const power = num(raw.fiscalPower ?? raw.power);
  const cc = first(raw.engineCc);
  const genre = str(raw.genre)?.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  const kind = String(raw.vehicleKind ?? "").toLowerCase();
  const notCard = Array.isArray(raw.notCardImages)
    ? [...new Set(raw.notCardImages.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n >= 1 && n <= count))]
    : [];
  return {
    brand: str(raw.brand),
    model: str(raw.model),
    year: year && year >= 1950 && year <= new Date().getFullYear() + 1 ? year : undefined,
    plate: str(raw.plate)?.toUpperCase(),
    vin: str(raw.vin)?.replace(/[\s-]/g, "").toUpperCase(),
    power: power && power <= 60 ? power : undefined,
    fuel: normalizeFuel(raw.fuel),
    genre: genre || undefined,
    vehicleKind: KINDS.includes(kind) ? kind : undefined,
    usage: normalizeUsage(raw.usage),
    payloadKg: kg(raw.payloadKg),
    grossWeightKg: kg(raw.grossWeightKg),
    emptyWeightKg: kg(raw.emptyWeightKg),
    engineCc: cc && cc >= 20 && cc <= 3000 ? cc : undefined,
    ownerName: str(raw.ownerName),
    isRegistrationCard: raw.isRegistrationCard !== false,
    notCardImages: notCard,
    notes: str(raw.notes),
  };
}

const SYSTEM_PROMPT =
  "Tu es un moteur OCR spécialisé dans les cartes grises (certificats d'immatriculation) d'Afrique francophone et de France. " +
  "On te donne une ou deux photos de la même carte grise : le recto et le verso. Les informations sont réparties sur les deux faces : " +
  "combine-les en un seul résultat ; les faces ont pu être inversées, prends chaque information là où elle se trouve. " +
  "Réponds UNIQUEMENT en JSON avec les clés exactes : isRegistrationCard (booléen : au moins une photo montre une carte grise), " +
  "notCardImages (numéros des photos 1, 2… qui ne montrent PAS une carte grise, [] sinon), brand (marque), model (modèle ou type), " +
  "year (année de première mise en circulation, entier), plate (immatriculation), vin (numéro de châssis), " +
  "fiscalPower (puissance fiscale en CV, champ P.6, entier), fuel (un de : essence, diesel, hybride, electrique ; " +
  "ES = essence, GO/gazole/gasoil = diesel, EH/EE = hybride, EL = electrique), " +
  "genre (genre du véhicule tel qu'il est écrit, champ J.1 : VP, CTTE, CAM, TRR, MTL, MTT, CL, TCP…), " +
  "vehicleKind (un de : voiture, utilitaire, deux-roues), " +
  "usage (un de : privé, propre compte, transport public de marchandises, transport de personnes, taxi ; null s'il n'est pas indiqué), " +
  "payloadKg (charge utile « CU » en kg, entier), grossWeightKg (PTAC, champ F.2, en kg, entier), " +
  "emptyWeightKg (poids à vide « PV », champ G.1, en kg, entier), engineCc (cylindrée, champ P.1, en cm³, entier), " +
  "ownerName (titulaire), notes (courte remarque en français, ex. « verso flou »). " +
  "Mets null si une information est absente ou illisible. N'invente jamais une valeur.";

Deno.serve(withCors("ocr-document", async (req) => {
    const user = await getUser(req.headers.get("Authorization"));
    if (!user) return json({ error: "Non authentifié" }, 401);

    // 2 photos de 6 Mo maximum (en base64) : au-delà, la requête est refusée d'emblée
    const raw = await readJson(req, 18_000_000);
    if (raw instanceof Response) return raw;
    const body = raw as { images?: InImage[]; imageBase64?: unknown; mimeType?: unknown };

    // Coût OpenAI : 12 lectures par 10 minutes et par compte
    const limited = await rateLimit(`ocr:${user.id}`, 12, 600,
      "Vous avez lancé beaucoup de lectures. Réessayez dans quelques minutes ou remplissez les champs à la main.");
    if (limited) return limited;
    // Nouveau format (recto + verso) ou ancien format (une seule image)
    const list: InImage[] = Array.isArray(body?.images) && body.images.length
      ? body.images
      : body?.imageBase64 ? [{ imageBase64: body.imageBase64, mimeType: body.mimeType, side: "recto" }] : [];
    const images = list
      .filter((i) => i && typeof i.imageBase64 === "string" && i.imageBase64.length > 0)
      .slice(0, 2)
      .map((i) => ({
        imageBase64: i.imageBase64 as string,
        mimeType: typeof i.mimeType === "string" ? i.mimeType : "image/jpeg",
        side: i.side === "verso" ? "verso" : "recto",
      }));
    if (!images.length) return json({ error: "Image manquante" }, 400);
    for (const img of images) {
      if (img.imageBase64.length > MAX_BASE64) return json({ error: "Photo trop lourde (6 Mo maximum par face)" }, 413);
      if (!MIME_TYPES.includes(img.mimeType)) return json({ error: "Format de photo non pris en charge (JPEG, PNG ou WebP)" }, 415);
    }

    const apiKey = Deno.env.get("OPENAI_API_KEY");

    // Mode simulation (clé absente) : échantillon plausible.
    if (!apiKey) {
      return json({
        simulated: true,
        fields: {
          brand: "Toyota", model: "Corolla", year: 2019, plate: "AB-4521-CI", vin: "JTDBR32E720123456", power: 8, fuel: "essence",
          genre: "VP", vehicleKind: "voiture", usage: "privé",
          isRegistrationCard: true, notCardImages: [],
        },
        message: "OPENAI_API_KEY non configurée — extraction simulée.",
      });
    }

    const intro = images.length > 1
      ? `Voici ${images.length} photos de la même carte grise : ` +
        images.map((img, k) => `photo ${k + 1} = ${SIDE_LABEL[img.side]}`).join(", ") +
        ". Combine les informations des deux faces."
      : `Voici une seule face de la carte grise : ${SIDE_LABEL[images[0].side]}. Ne remplis que ce qui est lisible sur cette photo.`;

    const res = await fetchT(OPENAI_API, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        max_tokens: 800,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          {
            role: "user",
            content: [
              { type: "text", text: intro },
              ...images.map((img) => ({ type: "image_url", image_url: { url: `data:${img.mimeType};base64,${img.imageBase64}` } })),
            ],
          },
        ],
      }),
    }, 45_000);

    if (!res.ok) {
      // Le détail reste dans les journaux du serveur : il n'est jamais renvoyé au navigateur
      const detail = await res.text().catch(() => "");
      console.error("ocr-document: OpenAI", res.status, detail.slice(0, 500));
      if (res.status === 429) {
        const wait = Math.min(Math.max(Number(res.headers.get("retry-after")) || 20, 5), 120);
        return json({ error: "Le service de lecture reçoit trop de demandes. Réessayez dans quelques secondes.", retryAfter: wait }, 429);
      }
      return json({ error: "La lecture automatique est momentanément indisponible. Remplissez les champs à la main." }, 502);
    }
    const out = await res.json();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = JSON.parse(out.choices?.[0]?.message?.content ?? "{}");
    } catch {
      parsed = {};
    }
    return json({ simulated: false, fields: clean(parsed, images.length) });
}));
