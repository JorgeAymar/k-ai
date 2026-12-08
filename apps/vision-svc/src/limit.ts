/** Lógica pura del tope diario de fotos (sin dependencias de config ni base de datos). */
const HOUR = 3600_000;

/** Inicio del día local enviado por web: debe estar en las últimas 26 h y no en el futuro; si no, ventana móvil de 24 h. */
export function resolveDayStart(raw: unknown, now = Date.now()): Date {
  if (typeof raw === "string" && raw.length <= 40) {
    const t = Date.parse(raw);
    if (Number.isFinite(t) && t <= now && t >= now - 26 * HOUR) return new Date(t);
  }
  return new Date(now - 24 * HOUR);
}

export const photoLimitFor = (role: "user" | "admin", user: number, admin: number) => (role === "admin" ? admin : user);

/** `used` = intentos ya registrados (done + failed) + análisis de foto en curso de OTROS pedidos del mismo usuario. */
export const limitReached = (used: number, limit: number) => used >= limit;
