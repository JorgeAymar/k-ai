import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { getUser } from "@/lib/session";
import { getDictFor, INTL, LOCALE_COOKIE, fromAcceptLanguage, isLocale, type Locale } from "./index";

/** Idioma de la petición: el del usuario si hay sesión; si no, cookie kai_lang; si no, Accept-Language. */
export const getLocale = cache(async (): Promise<Locale> => {
  const user = await getUser();
  if (user && isLocale(user.locale)) return user.locale;
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  if (isLocale(c)) return c;
  return fromAcceptLanguage((await headers()).get("accept-language"));
});

/** Diccionario + helpers de formato para Server Components y Server Actions. */
export async function getI18n() {
  const locale = await getLocale();
  const tag = INTL[locale];
  return {
    locale, t: getDictFor(locale),
    num: (n: number, digits = 0) => new Intl.NumberFormat(tag, { maximumFractionDigits: digits, minimumFractionDigits: digits, useGrouping: "always" }).format(n),
    date: (d: Date | string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(tag, o).format(typeof d === "string" ? new Date(d) : d),
  };
}
