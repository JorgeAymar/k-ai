import "server-only";
import { and, eq, gt, isNull } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { db, authSchema } from "./db";
import { fromAcceptLanguage, isLocale, LOCALE_COOKIE, type Locale } from "@/i18n/locales";

const { users, invites, loginTokens } = authSchema;
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
type LoginToken = typeof loginTokens.$inferSelect;

export const LOGIN_TTL_MS = 15 * 60_000;
export const MAX_CODE_ATTEMPTS = 5;
const DEFAULT_TZ = "America/Mexico_City";

/**
 * Convierte un token de acceso ya marcado como usado en un usuario: entra si existe y está activo;
 * si no existe lo crea (admin por ADMIN_EMAIL o con invitación, que se consume de forma atómica).
 */
export async function userForToken(tx: Tx, lt: LoginToken, tz: string): Promise<string | null> {
  const [u] = await tx.select().from(users).where(eq(users.email, lt.email)).limit(1);
  if (u) {
    if (u.status !== "active") return null;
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
