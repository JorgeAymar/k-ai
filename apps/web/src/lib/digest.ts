import "server-only";
import { createPublicKey } from "node:crypto";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { SignJWT, importPKCS8, jwtVerify } from "jose";
import type { DailyTips, DaySummary } from "@kai/contracts";
import { db, authSchema } from "./db";
import { svc } from "./svc";
import { audit, errorCode } from "./audit";
import { addDays, todayIn } from "./dates";
import { getBudget } from "./budget";
import { sendDailyDigest } from "./mail";
import type { User } from "./session";
import { DEFAULT_LOCALE, fmt, getDictFor, isLocale, type Locale } from "@/i18n";
import type { Day, ProfileRes } from "./types";
import { smtpConfigured } from "@/lib/smtp-config";
import { computeHabits, type HabitDay } from "./habits";

const { users } = authSchema;
/**
 * Hora local (0-23) del correo diario: sale entre las 8:00 y las 8:59 de la zona horaria de cada persona
 * (el cron revisa cada 5 min, así que llega cerca de las 8:00). Si no sale en esa hora, ese día no se envía.
 */
const FIRST_HOUR = Number(process.env.DIGEST_HOUR ?? 8);
const LAST_HOUR = FIRST_HOUR;

const hourIn = (tz: string, d = new Date()) =>
  Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(d));

/** Recomendaciones de respaldo (sin IA) si el modelo no responde, en el idioma del resumen (s.lang). Usa los hábitos si hay. */
export function ruleTips(s: DaySummary): DailyTips {
  const r = getDictFor(s.lang ?? DEFAULT_LOCALE).email.rules;
  const h = s.habits;
  const pct = s.kcalTarget ? s.kcal / s.kcalTarget : 0;
  const headline = s.meals === 0 ? r.headlineNoMeals : pct > 1.1 ? r.headlineOver : r.headlineDefault;
  if (h && h.daysWithData < 3) {
    return { headline, tips: [r.habits.fewData, r.habits.starter, r.walk], recipe: fallbackRecipe(s), ai: false };
  }
  if (h) {
    const f = (x: number) => String(Math.round(x));
    const mealName = h.skipped[0] ? r.habits.meal[h.skipped[0]] : "";
    const habit = h.lateDinners >= 2 ? fmt(r.habits.lateDinner, { n: h.lateDinners })
      : h.skipped.length ? fmt(r.habits.skipped, { meal: mealName })
      : h.daysOver >= 3 ? fmt(r.habits.over, { n: h.daysOver, days: h.daysWithData, avg: f(h.avgKcal) })
      : h.weekdayAvgKcal && h.weekendAvgKcal && h.weekendAvgKcal > h.weekdayAvgKcal * 1.15 ? fmt(r.habits.weekend, { we: f(h.weekendAvgKcal), wk: f(h.weekdayAvgKcal) })
      : h.lowWaterDays >= 3 ? fmt(r.habits.water, { avg: String(h.avgWater), n: h.lowWaterDays })
      : null;
    const food = s.proteinTarget && h.avgProteinG < s.proteinTarget * 0.85
      ? fmt(r.habits.protein, { avg: f(h.avgProteinG), target: f(s.proteinTarget) })
      : h.topFoods[0] ? fmt(r.habits.topFood, { food: h.topFoods[0] }) : null;
    const wc = h.weightChangeKg;
    const onTrack = wc !== undefined && (s.goal === "lose" ? wc < 0 : s.goal === "gain" ? wc > 0 : Math.abs(wc) <= 0.5);
    const weight = wc !== undefined && wc !== 0 ? fmt(onTrack ? r.habits.weightOn : r.habits.weightOff, { kg: String(Math.abs(wc)) }) : null;
    const tips = [habit ?? (s.meals === 0 ? r.noMeals : pct > 1.1 ? fmt(r.over, { kcal: Math.round(s.kcal - s.kcalTarget) }) : r.onTarget), food ?? r.plate[s.goal], weight ?? r.habits.action];
    return { headline, tips, recipe: fallbackRecipe(s), ai: false };
  }
  const tips: string[] = [];
  if (s.meals === 0) tips.push(r.noMeals);
  else if (pct > 1.1) tips.push(fmt(r.over, { kcal: Math.round(s.kcal - s.kcalTarget) }));
  else if (pct < 0.7) tips.push(r.under);
  else tips.push(r.onTarget);
  // Sin registros no hay "lo que faltó": en su lugar, un consejo práctico para su objetivo.
  if (s.meals === 0) tips.push(r.plate[s.goal]);
  else if (s.proteinTarget && s.proteinG < s.proteinTarget * 0.8) tips.push(fmt(r.protein, { g: Math.round(s.proteinTarget - s.proteinG) }));
  if (s.meals > 0 && s.waterTarget && s.waterGlasses < s.waterTarget) tips.push(fmt(r.water, { n: s.waterGlasses, target: s.waterTarget }));
  tips.push(r.walk);
  return { headline, tips: tips.slice(0, 3), recipe: fallbackRecipe(s) };
}

/** Rango de kcal por porción aceptado para la receta de cada objetivo (con margen sobre lo pedido a la IA). */
const RECIPE_KCAL: Record<DaySummary["goal"], [number, number]> = { lose: [200, 500], maintain: [350, 700], gain: [550, 1000] };
export const recipeFitsGoal = (r: DailyTips["recipe"], goal: DaySummary["goal"]) =>
  !!r && r.kcal >= RECIPE_KCAL[goal][0] && r.kcal <= RECIPE_KCAL[goal][1];

/** Receta de respaldo según el objetivo del perfil, en el idioma del resumen. */
export const fallbackRecipe = (s: DaySummary) => getDictFor(s.lang ?? DEFAULT_LOCALE).email.recipes[s.goal];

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

const minutesIn = (tz: string, iso: string) => {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(new Date(iso));
  return Number(parts.find((x) => x.type === "hour")?.value ?? 0) * 60 + Number(parts.find((x) => x.type === "minute")?.value ?? 0);
};

/** Hábitos de los últimos 7 días que terminan en `day`. Solo nombres de alimentos y números; si algo falla, se omite. */
async function habitsFor(user: User, day: string, t: { kcal: number; waterGlasses: number }, weeklyRateKg: number | undefined, today: Day) {
  try {
    const dates = Array.from({ length: 7 }, (_, i) => addDays(day, i - 6));
    const [rest, w] = await Promise.all([
      Promise.all(dates.slice(0, 6).map((d) => svc<Day>(user, "meal_log", `/v1/days/${d}`).catch(() => null))),
      svc<{ weights: { date: string; kg: number }[] }>(user, "profile", `/v1/weights?from=${dates[0]}`).catch(() => ({ weights: [] })),
    ]);
    const days: HabitDay[] = [...rest, today].map((d, i) => d && ({
      date: dates[i]!, weekday: new Date(`${dates[i]}T12:00:00Z`).getUTCDay(),
      kcal: d.totals.kcal, proteinG: d.totals.proteinG, carbsG: d.totals.carbsG, fatG: d.totals.fatG, water: d.water,
      meals: d.meals.map((m) => ({ type: m.type, minutes: minutesIn(user.timezone, m.eatenAt), items: (m.items ?? []).map((it) => it.name) })),
    })).filter((x): x is HabitDay => !!x);
    return computeHabits(days, t, w.weights, weeklyRateKg);
  } catch { return undefined; }
}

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
  const habits = await habitsFor(user, day, { kcal: t.kcal, waterGlasses: t.waterGlasses }, p.profile.weeklyRateKg, d);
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
    ...(habits ? { habits } : {}),
  };
}

/** Consejos del día: IA con los hábitos; si falla, expira o devuelve JSON inválido, respaldo por reglas. Registra cuál se usó. */
export async function tipsFor(user: User, s: DaySummary): Promise<DailyTips> {
  let tips: DailyTips;
  try { tips = { ...(await svc<DailyTips>(user, "vision", "/v1/tips", { method: "POST", json: s })), ai: true }; }
  catch (e) {
    console.warn("[K-AI] consejos con IA fallaron, uso respaldo:", errorCode(e));
    tips = ruleTips(s);
  }
  console.info(`[K-AI] correo diario: ${tips.ai ? "ia" : "respaldo"}`);
  // Siempre hay receta del día pensada para su objetivo; si la de la IA no calza con el objetivo, la de respaldo.
  if (!recipeFitsGoal(tips.recipe, s.goal)) tips.recipe = fallbackRecipe(s);
  return tips;
}

/** Primer nombre para saludar (nunca el correo). */
export const firstName = (name: string | null | undefined) => name?.trim().split(/\s+/)[0] || null;

/** Arma el correo exacto del usuario sin enviarlo (vista previa para el admin). */
export async function previewDigestFor(user: User, day: string) {
  const s = await summaryFor(user, day);
  if (!s) return null;
  const tips = await tipsFor(user, s);
  const { renderDailyDigest } = await import("./mail");
  return { ai: !!tips.ai, summary: s, ...renderDailyDigest(user.name, day, s, tips, "#", localeOf(user)) };
}

/** Envía el correo diario a un usuario (sin comprobar la hora). Devuelve true si se envió. */
export async function sendDigestTo(user: User, day: string): Promise<boolean> {
  const s = await summaryFor(user, day);
  if (!s) return false;
  const tips = await tipsFor(user, s);
  const unsub = `${process.env.APP_URL}/baja?t=${encodeURIComponent(await unsubscribeToken(user.id))}`;
  let sent: boolean;
  try {
    sent = await sendDailyDigest(user.email, user.name, day, s, tips, unsub, localeOf(user));
  } catch (e) {
    await audit(user.id, "email_daily", undefined, { outcome: "error", meta: { error: errorCode(e) } });
    throw e;
  }
  await audit(user.id, "email_daily", undefined, sent ? undefined : { outcome: "error", meta: { reason: smtpConfigured() ? "send_failed" : "no_smtp" } });
  return sent;
}

/**
 * Lo llama el cron cada 5 min. Para cada usuario activo con el correo diario activado, si en su zona
 * horaria son entre las 8:00 y las 8:59 y hoy aún no lo recibió, le envía el resumen de ayer.
 * El día se "reserva" con un UPDATE atómico: dos ejecuciones simultáneas no envían doble.
 */
export async function runDailyDigest(now = new Date()) {
  const candidates = await db.select().from(users).where(and(
    eq(users.status, "active"), eq(users.dailyEmail, true), isNotNull(users.consentAt), isNotNull(users.lastLoginAt),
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
      console.error("[K-AI] correo diario falló:", errorCode(err));
      // Se libera el día para reintentar en la próxima ejecución.
      await db.update(users).set({ lastDigestOn: u.lastDigestOn }).where(eq(users.id, u.id));
    }
  }
  return { candidates: candidates.length, sent, skipped, failed };
}
