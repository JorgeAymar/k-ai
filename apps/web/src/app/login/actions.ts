"use server";
import { and, desc, eq, gt, isNull, lte, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db, authSchema } from "@/lib/db";
import { codeHash, safeEqual, sha256 } from "@/lib/crypto";
import { MAX_CODE_ATTEMPTS, lockedMsg, lockLeftMs, userForToken } from "@/lib/login";
import { createLoginCode, retirePending } from "@/lib/login-code";
import { sendLockNotice, sendLoginLink } from "@/lib/mail";
import { createSession } from "@/lib/session";
import { audit, emailRef, errorCode } from "@/lib/audit";
import { getI18n } from "@/i18n/server";
import { fmt, isLocale, LOCALE_COOKIE } from "@/i18n";
import { clientIp } from "@/lib/client-ip";
import { CODE_LOCK_MINUTES, IP_LOCK_MINUTES, IP_MAX_FAILS_24H, IP_MAX_FAILS_30M, MAX_CODE_FAILS_24H } from "@/lib/login-limits";

const { users, loginTokens, loginFailures } = authSchema;

export type LoginState = { ok?: boolean; error?: string; devLink?: string; devCode?: string; email?: string };
// Límite por IP: en memoria del proceso (se reinicia con el contenedor y no se comparte entre réplicas).
// Los límites por correo son persistentes (tabla login_tokens, ver abajo); el bloqueo es users.locked_until.
// Los intentos rechazados NO se anotan: un bloqueo nunca se alarga solo por seguir intentando.
const hits = new Map<string, number[]>();
function limited(key: string, max = 5) {
  const now = Date.now(); const arr = (hits.get(key) ?? []).filter((t) => now - t < 15 * 60_000);
  if (arr.length >= max) { hits.set(key, arr); return true; }
  arr.push(now); hits.set(key, arr); return false;
}
// Un solo registro por clave y ventana: seguir insistiendo no llena la tabla.
const limitLogged = new Map<string, number>();
async function auditLimit(key: string) {
  if (Date.now() - (limitLogged.get(key) ?? 0) < 15 * 60_000) return;
  limitLogged.set(key, Date.now());
  await audit(null, "rate_limited", undefined, { outcome: "denied", meta: { reason: key.split(":")[0]! } });
}

/** Máx. códigos emitidos por correo cada 15 min (persistente: cuenta filas de login_tokens). */
const MAX_CODES_PER_15M = 5;
/**
 * Bloqueo en dos niveles (ver docs/auth.md, "Bloqueo de cuenta"):
 * 1) por (correo, IP): IP_MAX_FAILS_30M códigos incorrectos en 30 min (o IP_MAX_FAILS_24H en 24 h) desde esa IP bloquean
 *    SOLO a esa IP para ese correo; la persona legítima desde otra IP no se ve afectada.
 * 2) tope global por correo, de cualquier IP: MAX_CODE_FAILS_24H incorrectos en 24 h bloquean la cuenta
 *    (users.locked_until = CODE_LOCK_MINUTES) y no se aceptan más códigos hasta que los fallos salgan de la ventana de 24 h
 *    o el admin la desbloquee. Es el respaldo contra fuerza bruta distribuida sobre el código de 4 dígitos.
 */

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

/** Fallos de esta IP para este correo: últimos 30 min y últimas 24 h (la IP se guarda como huella). */
async function ipFailures(email: string, ipHash: string) {
  const [r] = await db.select({
    recent: sql<number>`count(*) filter (where ${loginFailures.createdAt} > now() - interval '${sql.raw(String(IP_LOCK_MINUTES))} minutes')::int`,
    total: sql<number>`count(*)::int`,
  }).from(loginFailures).where(and(eq(loginFailures.email, email), eq(loginFailures.ipHash, ipHash), sql`${loginFailures.createdAt} > now() - interval '24 hours'`));
  return { recent: r?.recent ?? 0, total: r?.total ?? 0 };
}
const ipBlocked = (f: { recent: number; total: number }) => f.recent >= IP_MAX_FAILS_30M || f.total >= IP_MAX_FAILS_24H;

export async function requestLink(_: LoginState, form: FormData): Promise<LoginState> {
  const { t: { auth: { errors: e } } } = await getI18n();
  const parsed = z.object({ email: z.email() }).safeParse({ email: String(form.get("email") ?? "").trim().toLowerCase() });
  if (!parsed.success) return { error: e.invalidEmail };
  const { email } = parsed.data;
  const ip = await clientIp();
  if (limited(`ip:${ip}`, 15)) { await auditLimit(`ip:${ip}`); return { error: e.tooManyRequests, email }; }
  // Decisión del dueño: el correo no autorizado ve un mensaje claro (se acepta la enumeración de usuarios;
  // la mitigan los límites por IP y por correo). verifyCode sigue respondiendo de forma genérica.
  const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const isAdminEmail = !!process.env.ADMIN_EMAIL && email === process.env.ADMIN_EMAIL.toLowerCase();
  const refused = (reason: string) => audit(existing?.id ?? null, "login_code_requested",
    existing ? undefined : emailRef(email), { outcome: "denied", meta: { reason } });
  // Límites persistentes por correo (no dependen de la memoria del proceso).
  if (await codesIssuedRecently(email) >= MAX_CODES_PER_15M || await codeFailures24h(email) >= MAX_CODE_FAILS_24H) {
    await refused("email_limit");
    return { error: e.tryLater, email };
  }
  if (existing) {
    if (existing.status !== "active") { await refused("inactive"); return { error: e.inactive, email }; }
    // El bloqueo por códigos fallidos también impide pedir uno nuevo (mensaje neutro).
    if (lockLeftMs(existing.lockedUntil) > 0) { await refused("locked"); return { error: e.tryLater, email }; }
  } else if (!isAdminEmail) {
    await refused("not_authorized");
    return { error: e.notAuthorized, email };
  }

  const purpose = "login"; // solo para el registro de actividad
  await audit(existing?.id ?? null, "login_code_requested", existing ? undefined : emailRef(email), { meta: { purpose } });
  const sent = await issueCode(email, purpose, existing?.id);
  return { ok: true, email, ...sent };
}

/** Un código de 4 dígitos (para escribirlo en la app) y un enlace (alternativa). Pedir uno nuevo invalida los anteriores. */
async function issueCode(email: string, purpose: "login", userId?: string) {
  const { token, code } = await createLoginCode(email);
  const url = `${process.env.APP_URL}/auth/verify?token=${encodeURIComponent(token)}`;
  const target = userId ? undefined : emailRef(email);
  let devLink: string | undefined;
  try {
    ({ devLink } = await sendLoginLink(email, url, code));
  } catch (err) {
    await audit(userId ?? null, "email_login_code", target, { outcome: "error", meta: { purpose, error: errorCode(err) } });
    throw err;
  }
  await audit(userId ?? null, "email_login_code", target, { meta: { purpose, via: devLink ? "console" : "smtp" } });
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
  const ip = await clientIp();
  if (limited(`codeip:${ip}`, 30)) { await auditLimit(`codeip:${ip}`); return { error: e.tooManyRequests, locked: true }; }
  const [u] = await db.select({ id: users.id, lockedUntil: users.lockedUntil, lastLoginAt: users.lastLoginAt, locale: users.locale }).from(users).where(eq(users.email, email)).limit(1);
  const failedAttempt = (reason: string) => audit(u?.id ?? null, "login_failed", u ? undefined : emailRef(email),
    { outcome: "denied", meta: { method: "code", reason } });
  // Hasta que el código sea correcto, ninguna respuesta depende de si la cuenta existe o está bloqueada.
  // Bloqueo por (correo, IP): solo afecta a quien falla desde esta IP.
  const ipHash = sha256(`ip:${ip}`);
  const ipFails = await ipFailures(email, ipHash);
  if (ipBlocked(ipFails)) { await failedAttempt("ip_limit"); return { error: e.tooManyRequests, locked: true }; }
  if (await codeFailures24h(email) >= MAX_CODE_FAILS_24H) { await failedAttempt("email_limit"); return { error: e.tooManyRequests, locked: true }; }
  const [lt] = await db.select().from(loginTokens).where(and(
    eq(loginTokens.email, email), isNull(loginTokens.usedAt), gt(loginTokens.expiresAt, new Date()),
  )).orderBy(desc(loginTokens.expiresAt)).limit(1);
  if (!lt?.codeHash) { await failedAttempt("expired"); return { error: e.codeExpired, locked: true }; }

  // El intento se reserva ANTES de comparar, en una sola sentencia: peticiones simultáneas no pueden pasar del tope.
  const [r] = await db.update(loginTokens).set({ attempts: sql`${loginTokens.attempts} + 1` })
    .where(and(eq(loginTokens.id, lt.id), isNull(loginTokens.usedAt), lte(loginTokens.attempts, MAX_CODE_ATTEMPTS - 1),
      // El tope de 24 h también se aplica aquí: un código nuevo no regala 5 intentos si quedan menos.
      sql`${loginTokens.attempts} + (select coalesce(sum(o.attempts), 0) from ${loginTokens} o where o.email = ${email} and o.id <> ${lt.id} and o.created_at > now() - interval '24 hours') < ${MAX_CODE_FAILS_24H}`))
    .returning({ attempts: loginTokens.attempts });
  if (!r) { await failedAttempt("too_many_attempts"); return { error: e.tooManyAttempts, locked: true }; }

  if (!safeEqual(lt.codeHash, codeHash(lt.id, code))) {
    await failedAttempt("wrong_code");
    await db.insert(loginFailures).values({ email, ipHash });
    // Fuerza bruta repartida entre varios códigos: tope global de fallos en 24 h por correo → bloqueo + aviso + auditoría.
    if (await codeFailures24h(email) >= MAX_CODE_FAILS_24H) {
      await retirePending(email);
      const wasLocked = lockLeftMs(u?.lockedUntil) > 0;
      if (u) await db.update(users).set({ lockedUntil: new Date(Date.now() + CODE_LOCK_MINUTES * 60_000) }).where(eq(users.id, u.id));
      await audit(u?.id ?? null, "login_code_locked", u ? undefined : emailRef(email), { outcome: "denied", meta: { scope: "email" } });
      // Aviso a la persona: una sola vez por bloqueo y solo si ya había entrado alguna vez (regla del dueño); sin código.
      if (u && u.lastLoginAt && !wasLocked) {
        const sent = await sendLockNotice(email, isLocale(u.locale) ? u.locale : undefined).catch(() => false);
        await audit(u.id, "email_lock_notice", undefined, { outcome: sent ? "ok" : "error" });
      }
      return { error: e.tooManyRequests, locked: true };
    }
    // Esta IP llegó a su tope con este fallo: se bloquea solo a esa IP para este correo.
    // El código y el enlace pendientes NO se retiran: son de la persona legítima (esta IP ya no puede verificar).
    if (ipBlocked({ recent: ipFails.recent + 1, total: ipFails.total + 1 })) {
      await audit(u?.id ?? null, "login_code_locked", u ? undefined : emailRef(email), { outcome: "denied", meta: { scope: "ip" } });
      return { error: e.tooManyRequests, locked: true };
    }
    const left = MAX_CODE_ATTEMPTS - r.attempts;
    return left > 0
      ? { error: left === 1 ? e.codeWrongOne : fmt(e.codeWrongMany, { n: left }) }
      : { error: e.tooManyAttempts, locked: true };
  }
  // El código era correcto: no cuenta como fallo.
  await db.update(loginTokens).set({ attempts: sql`${loginTokens.attempts} - 1` }).where(eq(loginTokens.id, lt.id));
  // Solo quien tiene el código (acceso al buzón) ve que la cuenta está bloqueada.
  const lockLeft = lockLeftMs(u?.lockedUntil);
  if (lockLeft > 0) { await failedAttempt("locked"); return { error: lockedMsg(e, lockLeft), locked: true }; }
  const userId = await db.transaction(async (tx) => {
    const [used] = await tx.update(loginTokens).set({ usedAt: new Date() })
      .where(and(eq(loginTokens.id, lt.id), isNull(loginTokens.usedAt), gt(loginTokens.expiresAt, new Date()))).returning();
    return used ? userForToken(tx, used, tz) : null;
  });
  if (!userId) { await failedAttempt("not_allowed"); return { error: e.loginFailed, locked: true }; }
  await createSession(userId);
  await audit(userId, "login_code");
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userId));
  redirect("/");
}

/** Cambia el idioma antes del login (cookie kai_lang, 1 año) y vuelve a renderizar la página. */
export async function setLocale(form: FormData) {
  const locale = form.get("locale");
  if (!isLocale(locale)) return;
  (await cookies()).set(LOCALE_COOKIE, locale, { maxAge: 60 * 60 * 24 * 365, sameSite: "lax", path: "/" });
  // Acción sin sesión: se limita lo que escribe en el registro de actividad.
  if (!limited(`lang:${await clientIp()}`, 10)) await audit(null, "language_change", undefined, { meta: { locale, via: "login" } });
  refresh();
}
