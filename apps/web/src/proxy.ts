import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = ["/login", "/auth/verify", "/baja", "/api/cron", "/privacidad", "/offline", "/manifest.webmanifest", "/sw.js", "/icons", "/img", "/_next", "/favicon.ico", "/icon.svg", "/logo.svg"];

/**
 * CSP con nonce por petición (Next lo aplica solo a sus scripts; todas las páginas son dinámicas).
 * style-src admite 'unsafe-inline' porque la interfaz usa atributos style. En desarrollo React necesita
 * eval y HMR usa WebSocket. blob:/data: son para las vistas previas de la cámara y de las fotos.
 */
function contentSecurityPolicy(nonce: string) {
  const dev = process.env.NODE_ENV === "development";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "media-src 'self' blob:",
    "font-src 'self'",
    `connect-src 'self'${dev ? " ws: wss:" : ""}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

/** Redirige a /login si no hay cookie de sesión. La validación real se hace en el servidor (getUser). */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // Id de correlación nuevo en cada petición (el que traiga el cliente se descarta). Se devuelve en la respuesta.
  const id = crypto.randomUUID();
  const headers = new Headers(req.headers);
  headers.set("x-request-id", id);
  headers.set("x-audit-source", pathname.startsWith("/api/cron/") ? "cron" : "web");
  const csp = contentSecurityPolicy(btoa(crypto.randomUUID()));
  headers.set("content-security-policy", csp); // Next lee de aquí el nonce al renderizar
  const tag = (res: NextResponse) => {
    res.headers.set("x-request-id", id);
    res.headers.set("content-security-policy", csp);
    return res;
  };
  const pass = () => tag(NextResponse.next({ request: { headers } }));
  // CSRF: las rutas /api que cambian datos solo se aceptan desde la propia app (SameSite=Lax no cubre subdominios).
  const site = req.headers.get("sec-fetch-site");
  if (pathname.startsWith("/api/") && req.method !== "GET" && req.method !== "HEAD" && site && site !== "same-origin" && site !== "none") {
    return tag(NextResponse.json({ error: "forbidden" }, { status: 403 }));
  }
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(`${p}/`) || pathname.startsWith(p + "?"))) return pass();
  if (!req.cookies.get("kai_session")) {
    if (pathname.startsWith("/api/")) return tag(NextResponse.json({ error: "unauthorized" }, { status: 401 }));
    return tag(NextResponse.redirect(new URL("/login", req.url)));
  }
  return pass();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
