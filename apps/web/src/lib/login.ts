import "server-only";
import { and, eq, gt, isNull } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { db, authSchema } from "./db";
import { fmt, fromAcceptLanguage, isLocale, LOCALE_COOKIE, type Locale } from "@/i18n/locales";

const { users, invites, loginTokens } = authSchema;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type LoginToken = typeof loginTokens.$inferSelect;

export const LOGIN_TTL_MS = 15 * 60_000;
export const MAX_CODE_ATTEMPTS = 5;
const DEFAULT_TZ = "America/Mexico_City";

/** Milisegundos que le quedan al bloqueo de la cuenta (users.locked_until); 0 si no está bloqueada. */
export const lockLeftMs = (lockedUntil: Date | null | undefined, now = Date.now()) => Math.max(0, (lockedUntil?.getTime() ?? 0) - now);

/** Texto de cuenta bloqueada ("Intenta en N minutos"), común a contraseña, código y enlace. */
export function lockedMsg(e: { lockedOne: string; lockedMany: string }, ms: number) {
  const n = Math.max(1, Math.ceil(ms / 60_000));
  return n === 1 ? e.lockedOne : fmt(e.lockedMany, { n });
}

/**
 * Convierte un token de acceso ya marcado como usado en un usuario: entra si existe, está activo y no
 * está bloqueado en este momento (un token emitido antes del bloqueo no sirve durante el bloqueo); si no existe lo crea (admin por ADMIN_EMAIL o con invitación, que se consume de forma atómica).
 */
export async function userForToken(tx: Tx, lt: LoginToken, tz: string): Promise<string | null> {
  const [u] = await tx.select().from(users).where(eq(users.email, lt.email)).limit(1);
  if (u) {
    if (u.status !== "active" || lockLeftMs(u.lockedUntil) > 0) return null;
    await tx.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, u.id));
    return u.id;
  }
  const isAdmin = !!process.env.ADMIN_EMAIL && lt.email === process.env.ADMIN_EMAIL.toLowerCase();
  if (!isAdmin) {
    if (!lt.inviteId) return null;
    const [inv] = await tx.update(invites).set({ usedAt: new Date() }).where(and(
      eq(invites.id, lt.inviteId), isNull(invites.usedAt), isNull(invites.revokedAt), gt(invites.expiresAt, new Date()),
    )).returning();
    if (!inv) return null;
  }
  const validTz = Intl.supportedValuesOf("timeZone").includes(tz) ? tz : DEFAULT_TZ;
  const [nu] = await tx.insert(users).values({
    email: lt.email, role: isAdmin ? "admin" : "user", timezone: validTz, locale: await requestLocale(), lastLoginAt: new Date(),
  }).returning();
  if (lt.inviteId) await tx.update(invites).set({ usedBy: nu!.id }).where(eq(invites.id, lt.inviteId));
  return nu!.id;
}

/** Idioma elegido antes del login (cookie kai_lang) o, si no hay, el del navegador. */
async function requestLocale(): Promise<Locale> {
  const c = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(c) ? c : fromAcceptLanguage((await headers()).get("accept-language"));
}
