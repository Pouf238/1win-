// ==========================================================================
// Amas Assurances — Préparation des photos avant envoi
// Une photo de téléphone (3 à 20 Mo) est ramenée à 1600 px de côté en JPEG
// (quelques centaines de Ko) : envoi rapide sur réseau mobile, format toujours
// accepté par le serveur, et une carte grise reste parfaitement lisible.
// ==========================================================================

export const UNREADABLE_IMAGE =
  "Image illisible. Choisissez une photo JPEG ou PNG (les photos HEIC de certains iPhone ne sont pas prises en charge par ce navigateur).";

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(UNREADABLE_IMAGE));
    };
    img.src = url;
  });
}

/**
 * Réduit une photo à `max` px sur son plus grand côté et la convertit en JPEG.
 * Une photo déjà petite et en JPEG est rendue telle quelle.
 * Rejette avec UNREADABLE_IMAGE si le navigateur ne sait pas lire l'image.
 */
export async function shrinkPhoto(file: File, max = 1600, quality = 0.85): Promise<File> {
  const img = await loadImage(file);
  const w0 = img.naturalWidth;
  const h0 = img.naturalHeight;
  if (!w0 || !h0) throw new Error(UNREADABLE_IMAGE);
  const scale = Math.min(1, max / Math.max(w0, h0));
  if (scale === 1 && file.type === "image/jpeg") return file;
  const w = Math.max(1, Math.round(w0 * scale));
  const h = Math.max(1, Math.round(h0 * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.fillStyle = "#fff"; // fond blanc pour les PNG transparents
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, 0, 0, w, h);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob) return file;
  const name = (file.name || "photo").replace(/\.[^./]+$/, "") + ".jpg";
  return new File([blob], name, { type: "image/jpeg", lastModified: Date.now() });
}
