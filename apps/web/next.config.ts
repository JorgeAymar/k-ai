import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async redirects() {
    // El menú Diario se quitó (Hoy ya lo cubre): marcadores y PWA instaladas siguen funcionando. Query (?antes=) se ignora.
    return [{ source: "/diario", destination: "/", permanent: true }];
  },
  async headers() {
    return [{
      // El service worker siempre se revalida: así cada despliegue llega de inmediato.
      source: "/sw.js",
      headers: [{ key: "Cache-Control", value: "no-cache, max-age=0, must-revalidate" }],
    }, {
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
      ],
    }, {
      // La exportación contiene datos personales: ni el navegador ni un proxy deben guardarla.
      source: "/api/export",
      headers: [{ key: "Cache-Control", value: "private, no-store" }],
    }];
  },
  transpilePackages: ["@kai/db", "@kai/contracts"],
  serverExternalPackages: ["pg"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
