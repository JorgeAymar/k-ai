import "server-only";
import { eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { db, authSchema } from "./db";
import { audit } from "./audit";
import { fmt, fromAcceptLanguage, isLocale, LOCALE_COOKIE, type Locale } from "@/i18n/locales";

const { users, loginTokens } = authSchema;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type LoginToken = typeof loginTokens.$inferSelect;

export const LOGIN_TTL_MS = 15 * 60_000;
export const MAX_CODE_ATTEMPTS = 5;
const DEFAULT_TZ = "America/Mexico_City";

/** Milisegundos que le quedan al bloqueo de la cuenta (users.locked_until); 0 si no está bloqueada. */
export const lockLeftMs = (lockedUntil: Date | null | undefined, now = Date.now()) => Math.max(0, (lockedUntil?.getTime() ?? 0) - now);

/** Texto de cuenta bloqueada ("Intenta en N minutos"), común a código y enlace. */
export function lockedMsg(e: { lockedOne: string; lockedMany: string }, ms: number) {
  const n = Math.max(1, Math.ceil(ms / 60_000));
  return n === 1 ? e.lockedOne : fmt(e.lockedMany, { n });
}

/**
 * Convierte un token de acceso ya marcado como usado en un usuario: entra si existe, está activo y no
 * está bloqueado en este momento (un token emitido antes del bloqueo no sirve durante el bloqueo); si no existe solo lo crea para ADMIN_EMAIL; cualquier otro correo debe haber sido autorizado antes por el admin (fila en users).
 */
export async function userForToken(tx: Tx, lt: LoginToken, tz: string): Promise<string | null> {
  const [u] = await tx.select().from(users).where(eq(users.email, lt.email)).limit(1);
  if (u) {
    if (u.status !== "active" || lockLeftMs(u.lockedUntil) > 0) return null;
    // Primer acceso de una persona autorizada por el admin: toma la zona horaria del dispositivo.
    const firstTz = !u.lastLoginAt && Intl.supportedValuesOf("timeZone").includes(tz) ? { timezone: tz } : {};
    await tx.update(users).set({ lastLoginAt: new Date(), ...firstTz }).where(eq(users.id, u.id));
    return u.id;
  }
  const isAdmin = !!process.env.ADMIN_EMAIL && lt.email === process.env.ADMIN_EMAIL.toLowerCase();
  if (!isAdmin) return null;
  const validTz = Intl.supportedValuesOf("timeZone").includes(tz) ? tz : DEFAULT_TZ;
  const [nu] = await tx.insert(users).values({
    email: lt.email, role: isAdmin ? "admin" : "user", timezone: validTz, locale: await requestLocale(), lastLoginAt: new Date(),
  }).returning();
  await audit(nu!.id, "account_create", undefined, { meta: { via: "admin_email" } });
  return nu!.id;
}

/** Idioma elegido antes del login (cookie kai_lang) o, si no hay, el del navegador. */
async function requestLocale(): Promise<Locale> {
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(c) ? c : fromAcceptLanguage((await headers()).get("accept-language"));
}
