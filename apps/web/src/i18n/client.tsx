"use client";
import { createContext, useContext, useMemo } from "react";
import { INTL, type Locale } from "./locales";
import type { Dict } from "./index";

const Ctx = createContext<{ locale: Locale; t: Dict } | null>(null);

/** El layout raíz pasa el diccionario del idioma actual a los Client Components. */
export function I18nProvider({ locale, t, children }: { locale: Locale; t: Dict; children: React.ReactNode }) {
  const v = useMemo(() => ({ locale, t }), [locale, t]);
  return <Ctx.Provider value={v}>{children}</Ctx.Provider>;
}

export function useI18n() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useI18n fuera de I18nProvider");
  const tag = INTL[v.locale];
  return {
    ...v, tag,
    num: (n: number, digits = 0) => new Intl.NumberFormat(tag, { maximumFractionDigits: digits, minimumFractionDigits: digits, useGrouping: "always" }).format(n),
    date: (d: Date | string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tag, o).format(typeof d === "string" ? new Date(d) : d),
  };
}
