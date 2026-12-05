"use server";
import { and, desc, eq, gt, isNull, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, authSchema } from "@/lib/db";
import { codeHash, loginCode, normalizeCode, randomToken, safeEqual, sha256 } from "@/lib/crypto";
import { LOGIN_TTL_MS, MAX_CODE_ATTEMPTS, userForToken } from "@/lib/login";
import { sendLoginLink } from "@/lib/mail";
import { audit, createSession } from "@/lib/session";
import { LOCK_MINUTES, MAX_FAILED_LOGINS, verifyPassword } from "@/lib/password";
import { getI18n } from "@/i18n/server";
import { fmt, isLocale, LOCALE_COOKIE } from "@/i18n";

const { users, invites, loginTokens } = authSchema;

export type LoginState = { ok?: boolean; error?: string; devLink?: string; devCode?: string; email?: string };
/** Para qué se pide el código: activar la cuenta (crear contraseña) o recuperar la contraseña. */
export type Purpose = "activate" | "reset";
const purposeOf = (v: FormDataEntryValue | null): Purpose => (v === "reset" ? "reset" : "activate");

// Límite simple por correo: 5 enlaces cada 15 min (en memoria; en producción va en Redis).
const hits = new Map<string, number[]>();
function limited(key: string, max = 5) {
  const now = Date.now(); const arr = (hits.get(key) ?? []).filter((t) => now - t < 15 * 60_000);
  arr.push(now); hits.set(key, arr); return arr.length > max;
}

export async function requestLink(_: LoginState, form: FormData): Promise<LoginState> {
  const { t: { auth: { errors: e } } } = await getI18n();
  const parsed = z.object({ email: z.email(), invite: z.string().max(40).optional() })
    .safeParse({ email: String(form.get("email") ?? "").trim().toLowerCase(), invite: String(form.get("invite") ?? "") || undefined });
  if (!parsed.success) return { error: e.invalidEmail };
  const { email, invite } = parsed.data;
  const h = await headers();
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (limited(email) || limited(`ip:${ip}`, 15)) return { error: e.tooManyRequests, email };

  const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const isAdminEmail = !!process.env.ADMIN_EMAIL && email === process.env.ADMIN_EMAIL.toLowerCase();
  let inviteId: string | null = null;

  if (existing) {
    if (existing.status !== "active") return { error: e.accountDisabled, email };
  } else if (!isAdminEmail) {
    if (!invite) return { error: e.inviteRequired, email };
    const [inv] = await db.select().from(invites).where(and(
      eq(invites.codeHash, sha256(normalizeCode(invite))), isNull(invites.usedAt), isNull(invites.revokedAt),
      gt(invites.expiresAt, new Date()),
    )).limit(1);
    if (!inv) return { error: e.inviteInvalid, email };
    if (inv.email && inv.email !== email) return { error: e.inviteOtherEmail, email };
    inviteId = inv.id;
  }

  // Un código de 4 dígitos (para escribirlo en la app) y un enlace (alternativa). Pedir uno nuevo invalida los anteriores.
  await db.update(loginTokens).set({ usedAt: new Date() }).where(and(eq(loginTokens.email, email), isNull(loginTokens.usedAt)));
  const token = randomToken();
  const code = loginCode();
  const [lt] = await db.insert(loginTokens).values({
    tokenHash: sha256(token), email, inviteId, expiresAt: new Date(Date.now() + LOGIN_TTL_MS),
  }).returning({ id: loginTokens.id });
  await db.update(loginTokens).set({ codeHash: codeHash(lt!.id, code) }).where(eq(loginTokens.id, lt!.id));
  const purpose = purposeOf(form.get("purpose"));
  const url = `${process.env.APP_URL}/auth/verify?token=${encodeURIComponent(token)}${purpose === "reset" ? "&p=reset" : ""}`;
  const { devLink } = await sendLoginLink(email, url, code);
  return { ok: true, email, devLink, devCode: devLink ? code : undefined };
}

export type CodeState = { error?: string; locked?: boolean };

/** Verifica el código de 4 dígitos: máximo 5 intentos por código; después hay que pedir otro. */
export async function verifyCode(_: CodeState, form: FormData): Promise<CodeState> {
  const { t: { auth: { errors: e } } } = await getI18n();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const code = String(form.get("code") ?? "").replace(/\D/g, "");
  const tz = String(form.get("tz") ?? "");
  if (!/^\d{4}$/.test(code)) return { error: e.codeFormat };
  const [lt] = await db.select().from(loginTokens).where(and(
    eq(loginTokens.email, email), isNull(loginTokens.usedAt), gt(loginTokens.expiresAt, new Date()),
  )).orderBy(desc(loginTokens.expiresAt)).limit(1);
  if (!lt?.codeHash) return { error: e.codeExpired, locked: true };
  if (lt.attempts >= MAX_CODE_ATTEMPTS) return { error: e.tooManyAttempts, locked: true };

  if (!safeEqual(lt.codeHash, codeHash(lt.id, code))) {
    const [r] = await db.update(loginTokens).set({ attempts: sql`${loginTokens.attempts} + 1` })
      .where(eq(loginTokens.id, lt.id)).returning({ attempts: loginTokens.attempts });
    const left = MAX_CODE_ATTEMPTS - (r?.attempts ?? MAX_CODE_ATTEMPTS);
    return left > 0
      ? { error: left === 1 ? e.codeWrongOne : fmt(e.codeWrongMany, { n: left }) }
      : { error: e.tooManyAttempts, locked: true };
  }
  const userId = await db.transaction(async (tx) => {
    const [used] = await tx.update(loginTokens).set({ usedAt: new Date() })
      .where(and(eq(loginTokens.id, lt.id), isNull(loginTokens.usedAt), gt(loginTokens.expiresAt, new Date()))).returning();
    return used ? userForToken(tx, used, tz) : null;
  });
  if (!userId) return { error: e.loginFailed, locked: true };
  await createSession(userId);
  await audit(userId, "login_code");
  const [u] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, userId)).limit(1);
  redirect(purposeOf(form.get("purpose")) === "reset" || !u?.passwordHash ? "/crear-clave" : "/");
}

export type PasswordState = { error?: string; email?: string; needsActivation?: boolean };

/**
 * Entrada con correo y contraseña. Error genérico (no revela si la cuenta existe); tras
 * MAX_FAILED_LOGINS fallos seguidos la cuenta se bloquea LOCK_MINUTES minutos.
 */
export async function loginWithPassword(_: PasswordState, form: FormData): Promise<PasswordState> {
  const { t: { auth: { errors: e } } } = await getI18n();
  const email = String(form.get("email") ?? "").trim().toLowerCase().slice(0, 254);
  const password = String(form.get("password") ?? "").slice(0, 256);
  if (!z.email().safeParse(email).success || !password) return { error: e.badCredentials, email };
  const h = await headers();
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (limited(`pw:${email}`, 10) || limited(`pwip:${ip}`, 30)) return { error: e.tooManyRequests, email };

  const [u] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const ok = await verifyPassword(password, u?.passwordHash); // siempre calcula (mismo tiempo exista o no)
  if (!u || u.status !== "active") return { error: e.badCredentials, email };
  const now = Date.now();
  if (u.lockedUntil && u.lockedUntil.getTime() > now) return { error: lockedMsg(e, u.lockedUntil.getTime() - now), email };
  if (!u.passwordHash) return { error: e.needsActivation, email, needsActivation: true };
  if (!ok) {
    const [r] = await db.update(users).set({ failedLogins: sql`${users.failedLogins} + 1` })
      .where(eq(users.id, u.id)).returning({ failed: users.failedLogins });
    if ((r?.failed ?? 0) >= MAX_FAILED_LOGINS) {
      await db.update(users).set({ failedLogins: 0, lockedUntil: new Date(now + LOCK_MINUTES * 60_000) }).where(eq(users.id, u.id));
      await audit(u.id, "login_locked");
      return { error: lockedMsg(e, LOCK_MINUTES * 60_000), email };
    }
    return { error: e.badCredentials, email };
  }
  await db.update(users).set({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() }).where(eq(users.id, u.id));
  await createSession(u.id);
  await audit(u.id, "login_password");
  redirect(u.mustChangePassword ? "/crear-clave" : "/"); // contraseña inicial (seed): hay que cambiarla
}

function lockedMsg(e: { lockedOne: string; lockedMany: string }, ms: number) {
  const n = Math.max(1, Math.ceil(ms / 60_000));
  return n === 1 ? e.lockedOne : fmt(e.lockedMany, { n });
}

/** Valida invitación al escribirla (para mostrar "Invitación válida"). */
export async function checkInvite(code: string): Promise<boolean> {
  if (!code || code.length > 40) return false;
  // Máx. 20 comprobaciones cada 15 min por IP: evita adivinar códigos de invitación.
  const ip = (await headers()).get("x-real-ip") ?? (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (limited(`invite:${ip}`, 20)) return false;
  const [inv] = await db.select({ id: invites.id }).from(invites).where(and(
    eq(invites.codeHash, sha256(normalizeCode(code))), isNull(invites.usedAt), isNull(invites.revokedAt),
    gt(invites.expiresAt, new Date()),
  )).limit(1);
  return !!inv;
}

/** Cambia el idioma antes del login (cookie kai_lang, 1 año) y vuelve a renderizar la página. */
export async function setLocale(form: FormData) {
  const locale = form.get("locale");
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { maxAge: 60 * 60 * 24 * 365, sameSite: "lax", path: "/" });
  refresh();
}
