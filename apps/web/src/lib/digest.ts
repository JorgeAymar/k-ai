import "server-only";
import { createPublicKey } from "node:crypto";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { SignJWT, importPKCS8, jwtVerify } from "jose";
import type { DailyTips, DaySummary } from "@kai/contracts";
import { db, authSchema } from "./db";
import { svc } from "./svc";
import { addDays, todayIn } from "./dates";
import { getBudget } from "./budget";
import { sendDailyDigest } from "./mail";
import type { User } from "./session";
import { DEFAULT_LOCALE, fmt, getDictFor, isLocale, type Locale } from "@/i18n";
import type { Day, ProfileRes } from "./types";

const { users } = authSchema;
/** Hora local (0-23) a partir de la cual se envía el correo del día; no se envía después de DIGEST_LAST_HOUR. */
const FIRST_HOUR = Number(process.env.DIGEST_HOUR ?? 8);
const LAST_HOUR = 21;

const hourIn = (tz: string, d = new Date()) =>
  Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(d));

/** Recomendaciones de respaldo (sin IA) si el modelo no responde, en el idioma del resumen (s.lang). */
export function ruleTips(s: DaySummary): DailyTips {
  const r = getDictFor(s.lang ?? DEFAULT_LOCALE).email.rules;
  const tips: string[] = [];
  const pct = s.kcalTarget ? s.kcal / s.kcalTarget : 0;
  if (s.meals === 0) tips.push(r.noMeals);
  else if (pct > 1.1) tips.push(fmt(r.over, { kcal: Math.round(s.kcal - s.kcalTarget) }));
  else if (pct < 0.7) tips.push(r.under);
  else tips.push(r.onTarget);
  if (s.proteinTarget && s.proteinG < s.proteinTarget * 0.8) tips.push(fmt(r.protein, { g: Math.round(s.proteinTarget - s.proteinG) }));
  if (s.waterTarget && s.waterGlasses < s.waterTarget) tips.push(fmt(r.water, { n: s.waterGlasses, target: s.waterTarget }));
  tips.push(r.walk);
  const headline = s.meals === 0 ? r.headlineNoMeals : pct > 1.1 ? r.headlineOver : r.headlineDefault;
  return { headline, tips: tips.slice(0, 3) };
}

async function key() { return importPKCS8(process.env.INTERNAL_JWT_PRIVATE_KEY!.replace(/\\n/g, "\n"), "ES256"); }

/** Token firmado para darse de baja del correo diario sin iniciar sesión (válido 60 días). */
export async function unsubscribeToken(userId: string) {
  return new SignJWT({ p: "daily_email" }).setProtectedHeader({ alg: "ES256" }).setSubject(userId)
    .setIssuer("kai-web").setAudience("kai-unsubscribe").setIssuedAt().setExpirationTime("60d").sign(await key());
}

export async function verifyUnsubscribeToken(token: string): Promise<string | null> {
  try {
    const pub = createPublicKey(process.env.INTERNAL_JWT_PRIVATE_KEY!.replace(/\\n/g, "\n"));
    const { payload } = await jwtVerify(token, pub, { issuer: "kai-web", audience: "kai-unsubscribe", algorithms: ["ES256"] });
    return payload.p === "daily_email" && typeof payload.sub === "string" ? payload.sub : null;
  } catch { return null; }
}

const localeOf = (user: User): Locale => (isLocale(user.locale) ? user.locale : DEFAULT_LOCALE);

/** Arma el resumen de AYER para un usuario a partir de sus servicios (con su propio JWT: respeta RLS). */
export async function summaryFor(user: User, day: string): Promise<DaySummary | null> {
  const [p, d, stats, budget] = await Promise.all([
    svc<ProfileRes>(user, "profile", "/v1/profile"),
    svc<Day>(user, "meal_log", `/v1/days/${day}`),
    svc<{ streak: number }>(user, "meal_log", `/v1/stats?from=${addDays(day, -6)}&to=${day}`),
    getBudget(user, day),
  ]);
  if (!p.profile || !p.target) return null;
  const t = p.target;
  return {
    goal: (["lose", "maintain", "gain"].includes(p.profile.goal) ? p.profile.goal : "maintain") as DaySummary["goal"],
    kcal: Math.round(d.totals.kcal), kcalTarget: t.kcal,
    proteinG: Math.round(d.totals.proteinG), proteinTarget: t.proteinG,
    carbsG: Math.round(d.totals.carbsG), carbsTarget: t.carbsG,
    fatG: Math.round(d.totals.fatG), fatTarget: t.fatG,
    waterGlasses: d.water, waterTarget: t.waterGlasses, meals: d.meals.length,
    weekKcal: Math.round(budget.weekConsumed), weekLimit: budget.weekLimit, daysLeft: Math.min(7, Math.max(1, budget.daysLeft)),
    streak: stats.streak ?? 0,
    lang: localeOf(user),
  };
}

/** Envía el correo diario a un usuario (sin comprobar la hora). Devuelve true si se envió. */
export async function sendDigestTo(user: User, day: string): Promise<boolean> {
  const s = await summaryFor(user, day);
  if (!s) return false;
  let tips: DailyTips;
  try { tips = await svc<DailyTips>(user, "vision", "/v1/tips", { method: "POST", json: s }); }
  catch { tips = ruleTips(s); }
  const unsub = `${process.env.APP_URL}/baja?t=${encodeURIComponent(await unsubscribeToken(user.id))}`;
  return sendDailyDigest(user.email, user.name, day, s, tips, unsub, localeOf(user));
}

/**
 * Lo llama el cron cada 15 min. Para cada usuario activo con el correo diario activado, si en su zona
 * horaria ya son las 8:00 (y antes de las 22:00) y hoy aún no lo recibió, le envía el resumen de ayer.
 * El día se "reserva" con un UPDATE atómico: dos ejecuciones simultáneas no envían doble.
 */
export async function runDailyDigest(now = new Date()) {
  const candidates = await db.select().from(users).where(and(
    eq(users.status, "active"), eq(users.dailyEmail, true), isNotNull(users.consentAt),
  ));
  let sent = 0, skipped = 0, failed = 0;
  for (const u of candidates) {
    const h = hourIn(u.timezone, now);
    const today = todayIn(u.timezone, now);
    if (h < FIRST_HOUR || h > LAST_HOUR || (u.lastDigestOn && u.lastDigestOn >= today)) { skipped++; continue; }
    const [claimed] = await db.update(users).set({ lastDigestOn: today }).where(and(
      eq(users.id, u.id), sql`(${users.lastDigestOn} IS NULL OR ${users.lastDigestOn} < ${today})`,
    )).returning({ id: users.id });
    if (!claimed) { skipped++; continue; }
    try {
      if (await sendDigestTo(u, addDays(today, -1))) sent++;
      else { skipped++; }
    } catch (err) {
      failed++;
      console.error("[K-AI] correo diario falló:", (err as Error).message);
      // Se libera el día para reintentar en la próxima ejecución.
      await db.update(users).set({ lastDigestOn: u.lastDigestOn }).where(eq(users.id, u.id));
    }
  }
  return { candidates: candidates.length, sent, skipped, failed };
}
