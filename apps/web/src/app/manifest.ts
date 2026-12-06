import type { MetadataRoute } from "next";
import { cookies, headers } from "next/headers";
import { THEME_BG } from "@/lib/theme";
import { fromAcceptLanguage, getDictFor, isLocale, LOCALE_COOKIE } from "@/i18n";

/**
 * Un solo manifiesto por origen: el idioma sale de la cookie kai_lang si llega (los navegadores suelen
 * pedir el manifiesto sin cookies), si no de Accept-Language, y si no del idioma por defecto.
 */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  const locale = isLocale(c) ? c : fromAcceptLanguage((await headers()).get("accept-language"));
  const t = getDictFor(locale);
  return {
    name: t.auth.meta.name,
    short_name: t.common.appName,
    description: t.auth.meta.description,
    lang: locale,
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: THEME_BG,
    theme_color: THEME_BG,
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
