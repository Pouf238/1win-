// ==========================================================================
// Amas Assurances Mobile — Thème (couleurs du logo, clair/sombre)
// Bleu royal #1B42A1 + bleu ciel #0081D4 sur blanc — identiques au web.
// ==========================================================================
import { Platform, useColorScheme } from "react-native";

export interface Palette {
  brand: string;      // remplissages (boutons, puces actives) — texte blanc
  brandText: string;  // texte / icônes de marque sur fond de page
  brand700: string;
  brand50: string;
  accent: string;     // bleu ciel (remplissages) — texte blanc
  accent600: string;  // bleu ciel lisible en texte
  accent50: string;
  success: string;
  successBg: string;
  danger: string;
  dangerBg: string;
  warning: string;
  warningBg: string;
  bg: string;
  bgAlt: string;
  surface: string;
  surface2: string;
  border: string;
  borderStrong: string;
  text: string;
  textSoft: string;
  textMuted: string;
}

const light: Palette = {
  brand: "#1B42A1",
  brandText: "#1B42A1",
  brand700: "#14327D",
  brand50: "#EFF3FC",
  accent: "#0078C8",
  accent600: "#006BB0",
  accent50: "#EBF6FD",
  success: "#138a57",
  successBg: "#e6f5ee",
  danger: "#c93a3a",
  dangerBg: "#fbeaea",
  warning: "#96660e",
  warningBg: "#f9f0d9",
  bg: "#FFFFFF",
  bgAlt: "#F3F6FC",
  surface: "#FFFFFF",
  surface2: "#F7F9FE",
  border: "#E2E8F4",
  borderStrong: "#C9D3E8",
  text: "#0B1A3D",
  textSoft: "#3A4A6E",
  textMuted: "#5F6D8F",
};

const dark: Palette = {
  brand: "#3F67CF",
  brandText: "#7FA2F5",
  brand700: "#2C51B0",
  brand50: "#14234B",
  accent: "#0078C8",
  accent600: "#6CC0F5",
  accent50: "#0B2440",
  success: "#3ecf8e",
  successBg: "#0f2a22",
  danger: "#f06d6d",
  dangerBg: "#2c1418",
  warning: "#e8b54a",
  warningBg: "#2a2210",
  bg: "#071230",
  bgAlt: "#0A1738",
  surface: "#0E1C44",
  surface2: "#132350",
  border: "#1F3366",
  borderStrong: "#2C437C",
  text: "#EEF3FF",
  textSoft: "#B7C4E4",
  textMuted: "#8495BE",
};

export const radius = { sm: 10, md: 16, lg: 22, pill: 999 };
export const spacing = { xs: 6, sm: 10, md: 16, lg: 22, xl: 28 };

/** Titres en serif (écho du « Amas » du logo) — polices système, aucune dépendance. */
export const fonts = {
  display: Platform.select({ ios: "Georgia", android: "serif", default: "Georgia" }) as string,
};

export function useColors(): Palette {
  const scheme = useColorScheme();
  return scheme === "dark" ? dark : light;
}

export function useIsDark(): boolean {
  return useColorScheme() === "dark";
}
