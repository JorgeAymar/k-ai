import { NextResponse, type NextRequest } from "next/server";

const PUBLIC = ["/login", "/auth/verify", "/baja", "/api/cron", "/privacidad", "/offline", "/manifest.webmanifest", "/sw.js", "/icons", "/img", "/_next", "/favicon.ico", "/icon.svg", "/logo.svg"];

/** Redirige a /login si no hay cookie de sesión. La validación real se hace en el servidor (getUser). */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname === p || pathname.startsWith(`${p}/`) || pathname.startsWith(p + "?"))) return NextResponse.next();
  if (!req.cookies.get("kai_session")) {
    if (pathname.startsWith("/api/")) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    return NextResponse.redirect(new URL("/login", req.url));
  }
  return NextResponse.next();
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
