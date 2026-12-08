import { todayIn, zonedIso } from "./dates";

/** Inicio del día local del usuario como instante ISO (UTC). vision-svc lo valida y lo usa para contar las fotos del día. */
export function dayStartIso(tz: string, now = new Date()) {
  return new Date(zonedIso(tz, todayIn(tz, now), "00:00")).toISOString();
}

/** Cuerpo del 429 `daily_photo_limit` de vision-svc, o undefined si es otro error. */
export function photoLimitBody(body: Record<string, unknown> | undefined) {
  if (body?.code !== "daily_photo_limit" || typeof body.limit !== "number") return undefined;
  return { limit: body.limit, used: typeof body.used === "number" ? body.used : body.limit };
}
