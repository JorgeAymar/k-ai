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
/** Para qué se pide el código: entrar con una invitación, entrar sin contraseña, o recuperar la contraseña. */
export type Purpose = "activate" | "login" | "reset";
const purposeOf = (v: FormDataEntryValue | null): Purpose => (v === "reset" ? "reset" : v === "login" ? "login" : "activate");

// Límite por IP: en memoria del proceso (se reinicia con el contenedor y no se comparte entre réplicas).
// Los límites por correo son persistentes (tabla login_tokens, ver abajo); el bloqueo es users.locked_until.
// Los intentos rechazados NO se anotan: un bloqueo nunca se alarga solo por seguir intentando.
const hits = new Map<string, number[]>();
function limited(key: string, max = 5) {
  const now = Date.now(); const arr = (hits.get(key) ?? []).filter((t) => now - t < 15 * 60_000);
  if (arr.length >= max) { hits.set(key, arr); return true; }
  arr.push(now); hits.set(key, arr); return false;
}

/** Máx. códigos emitidos por correo cada 15 min (persistente: cuenta filas de login_tokens). */
const MAX_CODES_PER_15M = 5;
/** Máx. códigos incorrectos por correo en 24 h, sumando todos sus códigos; al llegar se bloquea. */
const MAX_CODE_FAILS_24H = 10;
const CODE_LOCK_MINUTES = 60;

async function codesIssuedRecently(email: string) {
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(loginTokens)
    .where(and(eq(loginTokens.email, email), sql`${loginTokens.createdAt} > now() - interval '15 minutes'`));
  return r?.n ?? 0;
}
async function codeFailures24h(email: string) {
  const [r] = await db.select({ n: sql<number>`coalesce(sum(${loginTokens.attempts}), 0)::int` }).from(loginTokens)
    .where(and(eq(loginTokens.email, email), sql`${loginTokens.createdAt} > now() - interval '24 hours'`));
  return r?.n ?? 0;
}

export async function requestLink(_: LoginState, form: FormData): Promise<LoginState> {
  const { t: { auth: { errors: e } } } = await getI18n();
  const parsed = z.object({ email: z.email(), invite: z.string().max(40).optional() })
    .safeParse({ email: String(form.get("email") ?? "").trim().toLowerCase(), invite: String(form.get("invite") ?? "") || undefined });
  if (!parsed.success) return { error: e.invalidEmail };
  const { email, invite } = parsed.data;
  const h = await headers();
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (limited(`ip:${ip}`, 15)) return { error: e.tooManyRequests, email };
  // Respuesta genérica ("si el correo tiene acceso, te enviamos un código") cuando no se envía nada:
  // así no se revela si la cuenta existe, está desactivada o bloqueada. Solo con invitación hay errores concretos.
  const generic: LoginState = { ok: true, email };

  const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const isAdminEmail = !!process.env.ADMIN_EMAIL && email === process.env.ADMIN_EMAIL.toLowerCase();
  let inviteId: string | null = null;
  // Límites persistentes por correo (no dependen de la memoria del proceso).
  if (await codesIssuedRecently(email) >= MAX_CODES_PER_15M || await codeFailures24h(email) >= MAX_CODE_FAILS_24H) {
    return invite && !existing ? { error: e.tooManyRequests, email } : generic;
  }

  if (existing) {
    if (existing.status !== "active") return generic;
    // El bloqueo por contraseñas o códigos fallidos también aplica a la entrada con código.
    if ((existing.lockedUntil?.getTime() ?? 0) > Date.now()) return generic;
  } else if (!isAdminEmail) {
    if (!invite) return generic;
    const [inv] = await db.select().from(invites).where(and(
      eq(invites.codeHash, sha256(normalizeCode(invite))), isNull(invites.usedAt), isNull(invites.revokedAt),
      gt(invites.expiresAt, new Date()),
    )).limit(1);
    if (!inv) return { error: e.inviteInvalid, email };
    if (inv.email && inv.email !== email) return { error: e.inviteOtherEmail, email };
    inviteId = inv.id;
  }

  const purpose = purposeOf(form.get("purpose"));
  const sent = await issueCode(email, inviteId, purpose);
  return { ok: true, email, ...sent };
}

/** Un código de 4 dígitos (para escribirlo en la app) y un enlace (alternativa). Pedir uno nuevo invalida los anteriores. */
async function issueCode(email: string, inviteId: string | null, purpose: Purpose) {
  await db.update(loginTokens).set({ usedAt: new Date() }).where(and(eq(loginTokens.email, email), isNull(loginTokens.usedAt)));
  const token = randomToken();
  const code = loginCode();
  const [lt] = await db.insert(loginTokens).values({
    tokenHash: sha256(token), email, inviteId, expiresAt: new Date(Date.now() + LOGIN_TTL_MS),
  }).returning({ id: loginTokens.id });
  await db.update(loginTokens).set({ codeHash: codeHash(lt!.id, code) }).where(eq(loginTokens.id, lt!.id));
  const url = `${process.env.APP_URL}/auth/verify?token=${encodeURIComponent(token)}${purpose === "reset" ? "&p=reset" : ""}`;
  const { devLink } = await sendLoginLink(email, url, code);
  return { devLink, devCode: devLink ? code : undefined };
}

export type CodeState = { error?: string; locked?: boolean };

/** Verifica el código de 4 dígitos: máximo 5 intentos por código; después hay que pedir otro. */
export async function verifyCode(_: CodeState, form: FormData): Promise<CodeState> {
  const { t: { auth: { errors: e } } } = await getI18n();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const code = String(form.get("code") ?? "").replace(/\D/g, "");
  const tz = String(form.get("tz") ?? "");
  if (!/^\d{4}$/.test(code)) return { error: e.codeFormat };
  const [u] = await db.select({ id: users.id, lockedUntil: users.lockedUntil }).from(users).where(eq(users.email, email)).limit(1);
  const lockLeft = (u?.lockedUntil?.getTime() ?? 0) - Date.now();
  if (lockLeft > 0) return { error: lockedMsg(e, lockLeft), locked: true };
  if (await codeFailures24h(email) >= MAX_CODE_FAILS_24H) return { error: e.tooManyRequests, locked: true };
  const [lt] = await db.select().from(loginTokens).where(and(
    eq(loginTokens.email, email), isNull(loginTokens.usedAt), gt(loginTokens.expiresAt, new Date()),
  )).orderBy(desc(loginTokens.expiresAt)).limit(1);
  if (!lt?.codeHash) return { error: e.codeExpired, locked: true };
  if (lt.attempts >= MAX_CODE_ATTEMPTS) return { error: e.tooManyAttempts, locked: true };

  if (!safeEqual(lt.codeHash, codeHash(lt.id, code))) {
    const [r] = await db.update(loginTokens).set({ attempts: sql`${loginTokens.attempts} + 1` })
      .where(eq(loginTokens.id, lt.id)).returning({ attempts: loginTokens.attempts });
    // Fuerza bruta repartida entre varios códigos: tope de fallos en 24 h por correo → bloqueo + auditoría.
    if (await codeFailures24h(email) >= MAX_CODE_FAILS_24H) {
      await db.update(loginTokens).set({ usedAt: new Date() }).where(and(eq(loginTokens.email, email), isNull(loginTokens.usedAt)));
      if (u) await db.update(users).set({ lockedUntil: new Date(Date.now() + CODE_LOCK_MINUTES * 60_000) }).where(eq(users.id, u.id));
      await audit(u?.id ?? null, "login_code_locked");
      return { error: u ? lockedMsg(e, CODE_LOCK_MINUTES * 60_000) : e.tooManyRequests, locked: true };
    }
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
  // El código confirma el correo: ya no hace falta crear ni cambiar contraseña.
  await db.update(users).set({ lastLoginAt: new Date(), mustChangePassword: false }).where(eq(users.id, userId));
  redirect(purposeOf(form.get("purpose")) === "reset" ? "/crear-clave" : "/");
}

export type PasswordState = { error?: string; email?: string; needsActivation?: boolean; codeSent?: boolean; devLink?: string; devCode?: string };

/**
 * Entrada con correo y contraseña. Error genérico (no revela si la cuenta existe); tras
 * MAX_FAILED_LOGINS fallos seguidos la cuenta se bloquea LOCK_MINUTES minutos.
 */
export async function loginWithPassword(_: PasswordState, form: FormData): Promise<PasswordState> {
  const { t: { auth: { errors: e } } } = await getI18n();
  const email = String(form.get("email") ?? "").trim().toLowerCase().slice(0, 254);
  const password = String(form.get("password") ?? "").slice(0, 256);
  if (!z.email().safeParse(email).success || !password) return { error: e.badCredentials, email, needsActivation: true };
  const h = await headers();
  const ip = h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (limited(`pwip:${ip}`, 30)) return { error: e.tooManyRequests, email };

  const [u] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const ok = await verifyPassword(password, u?.passwordHash); // siempre calcula (mismo tiempo exista o no)
  if (!u || u.status !== "active") return { error: e.badCredentials, email, needsActivation: true };
  const now = Date.now();
  if (u.lockedUntil && u.lockedUntil.getTime() > now) return { error: lockedMsg(e, u.lockedUntil.getTime() - now), email };
  // Sin contraseña la verificación nunca pasa: mismo error que una contraseña incorrecta (no revela que la
  // cuenta existe sin contraseña); el texto de badCredentials ya sugiere entrar con un código.
  if (!u.passwordHash) return { error: e.badCredentials, email, needsActivation: true };
  if (!ok) {
    const [r] = await db.update(users).set({ failedLogins: sql`${users.failedLogins} + 1` })
      .where(eq(users.id, u.id)).returning({ failed: users.failedLogins });
    if ((r?.failed ?? 0) >= MAX_FAILED_LOGINS) {
      await db.update(users).set({ failedLogins: 0, lockedUntil: new Date(now + LOCK_MINUTES * 60_000) }).where(eq(users.id, u.id));
      await audit(u.id, "login_locked");
      return { error: lockedMsg(e, LOCK_MINUTES * 60_000), email };
    }
    return { error: e.badCredentials, email, needsActivation: true };
  }
  // Primera vez (nunca entró o tiene la contraseña inicial): además de la contraseña, un código de 4 dígitos
  // enviado a su correo. Confirma que el correo es suyo antes de abrir la sesión.
  if (!u.lastLoginAt || u.mustChangePassword) {
    await db.update(users).set({ failedLogins: 0, lockedUntil: null }).where(eq(users.id, u.id));
    // Mismos límites persistentes por correo que "Entrar con un código" (aquí la contraseña ya fue correcta).
    if (await codesIssuedRecently(email) >= MAX_CODES_PER_15M || await codeFailures24h(email) >= MAX_CODE_FAILS_24H) {
      return { error: e.tooManyRequests, email };
    }
    const sent = await issueCode(email, null, "login");
    await audit(u.id, "login_code_sent");
    return { codeSent: true, email, ...sent };
  }
  await db.update(users).set({ failedLogins: 0, lockedUntil: null, lastLoginAt: new Date() }).where(eq(users.id, u.id));
  await createSession(u.id);
  await audit(u.id, "login_password");
  redirect("/"); // la contraseña inicial (mustChangePassword) ya pasó por el código de arriba: no se obliga a cambiarla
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
