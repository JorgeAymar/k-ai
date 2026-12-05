/** Idiomas de la app. El de cada usuario se guarda en auth.users.locale; antes del login, en la cookie kai_lang. */
export const LOCALES = ["es", "en", "pt"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "es";
export const LOCALE_COOKIE = "kai_lang";
export const LOCALE_LABEL: Record<Locale, string> = { es: "Español", en: "English", pt: "Português" };
/** Etiqueta BCP 47 para Intl (números, fechas) y para el dictado por voz. */
export const INTL: Record<Locale, string> = { es: "es-MX", en: "en-US", pt: "pt-BR" };
export const isLocale = (v: unknown): v is Locale => typeof v === "string" && (LOCALES as readonly string[]).includes(v);

/** Elige idioma desde Accept-Language (ej. "pt-BR,pt;q=0.9,en;q=0.8"). */
export function fromAcceptLanguage(h: string | null | undefined): Locale {
  for (const part of (h ?? "").split(",")) {
    const tag = part.split(";")[0]!.trim().slice(0, 2).toLowerCase();
    if (isLocale(tag)) return tag;
  }
  return DEFAULT_LOCALE;
}

/** Reemplaza {var} en un texto del diccionario. */
export function fmt(s: string, vars: Record<string, string | number> = {}) {
  return s.replace(/\{(\w+)\}/g, (_, k) => (Object.prototype.hasOwnProperty.call(vars, k) ? String(vars[k]) : `{${k}}`));
}
