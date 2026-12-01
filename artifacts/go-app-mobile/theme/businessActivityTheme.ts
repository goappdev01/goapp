import { createContext, useContext } from "react";
export type BusinessActivityTheme = { accent: string; foreground: string };
const themes = new Map<string, BusinessActivityTheme>();
export function businessActivityTheme(activityId?: string | null, configuredColor?: string): BusinessActivityTheme {
  const accent = configuredColor ?? (["viaje", "viajes"].includes(activityId ?? "") ? "#0d9488" : "#4A80BD");
  let theme = themes.get(accent);
  if (!theme) {
    const channels = accent.match(/^#([0-9a-f]{6})$/i)?.[1] ?? "4A80BD";
    const [r,g,b] = [0,2,4].map(i => { const v = parseInt(channels.slice(i,i+2),16)/255; return v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4; });
    const luminance = .2126*r + .7152*g + .0722*b;
    theme = { accent, foreground: (luminance+.05)/.05 >= 1.05/(luminance+.05) ? "#000000" : "#ffffff" };
    themes.set(accent, theme);
  }
  return theme;
}
// Null preserves the existing presentation when shared widgets are used outside this wizard.
export const BusinessActivityThemeContext = createContext<BusinessActivityTheme | null>(null);
const cache = new WeakMap<object, Map<string, { styles: object; color: (fallback: string, opacity?: string) => string; foreground: string }>>();
const decorative = /^#(?:4a80bd|7c69be|8b5cf6|3b82f6|2563eb|087deb|1d4ed8|a78bfa)([0-9a-f]{2})?$/i;
export function businessActivityPresentation<T extends object>(base: T, theme: BusinessActivityTheme | null) {
  const key = theme?.accent ?? "";
  let variants = cache.get(base); if (!variants) { variants = new Map(); cache.set(base, variants); }
  let result = variants.get(key);
  if (!result) {
    const color = (fallback: string, opacity?: string) => theme ? theme.accent + (opacity ?? (/^#[0-9a-f]{8}$/i.test(fallback) ? fallback.slice(7) : /^rgba\(/.test(fallback) ? Math.round(Number(fallback.match(/,\s*([.\d]+)\)$/)?.[1] ?? 1)*255).toString(16).padStart(2,"0") : "")) : fallback;
    const map = (value: unknown, path: string[] = []): unknown => {
      if (theme && typeof value === "string" && /^#(?:fff|ffffff)$/i.test(value) && path.at(-1) === "color"
        && /^(modeTxtActive|addTxtFull|addTxtCompact|nextStepTxt|confirmTxt|saveTxt)$/.test(path[0] ?? "")) return theme.foreground;
      if (typeof value === "string" && decorative.test(value)) return color(value);
      if (Array.isArray(value)) return value.map(item => map(item, path));
      if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,map(v,[...path,k])]));
      return value;
    };
    result = { styles: theme ? map(base) as T : base, color, foreground: theme?.foreground ?? "#ffffff" };
    variants.set(key, result);
  }
  return result as { styles: T; color: (fallback: string, opacity?: string) => string; foreground: string };
}
export function useBusinessActivityPresentation<T extends object>(base: T) {
  return businessActivityPresentation(base, useContext(BusinessActivityThemeContext));
}
