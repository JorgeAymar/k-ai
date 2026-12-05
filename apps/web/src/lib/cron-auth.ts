import "server-only";
import { timingSafeEqual } from "node:crypto";

/** Rutas /api/cron/*: solo el contenedor "cron" con Authorization: Bearer CRON_SECRET (≥ 32 caracteres). */
export function cronAuthorized(req: Request) {
  const secret = process.env.CRON_SECRET ?? "";
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  return secret.length >= 32 && got.length === secret.length && timingSafeEqual(Buffer.from(got), Buffer.from(secret));
}
