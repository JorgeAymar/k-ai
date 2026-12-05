import type { MetadataRoute } from "next";
import { THEME_BG } from "@/lib/theme";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "K-AI — Calorías con IA",
    short_name: "K-AI",
    description: "Saca una foto. Conoce lo que comes.",
    lang: "es",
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
