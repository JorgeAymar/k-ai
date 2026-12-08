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
import { sendDailyDigest, sendEveningEmail } from "./mail";
import type { User } from "./session";
import { DEFAULT_LOCALE, fmt, getDictFor, INTL, isLocale, type Locale } from "@/i18n";
import { fmtInt } from "./format";
import type { Day, ProfileRes } from "./types";
import { smtpConfigured } from "@/lib/smtp-config";
import { computeHabits, type HabitDay } from "./habits";

const { users } = authSchema;
/**
 * Hora local (0-23) del correo diario: sale entre las 8:00 y las 8:59 de la zona horaria de cada persona
 * (el cron revisa cada 5 min, así que llega cerca de las 8:00). Si no sale en esa hora, ese día no se envía.
 */
const hourEnv = (v: string | undefined, def: number) => {
  const n = Number(v || def);
  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : def;
};
const MORNING_HOUR = hourEnv(process.env.DIGEST_HOUR, 8);
/** El de la noche sale igual, entre las 20:00 y las 20:59 locales. */
const EVENING_HOUR = hourEnv(process.env.EVENING_EMAIL_HOUR, 20);

/** Lo registrado es muy bajo respecto del máximo: el texto nunca debe animar a comer más. */
const isLow = (s: DaySummary) => s.meals > 0 && s.kcal < s.kcalTarget * 0.7;

/** Miles con el formato del idioma (es-CL: 1.500), también dentro del texto escrito por la IA. */
export function groupNumbers(text: string, lang: Locale = DEFAULT_LOCALE): string {
  const t = lang === "en" ? text : text.replace(/(?<![\d.,])(\d{1,3}),(\d{3})(?![\d.,]*\d)/g, "$1.$2");
  return t.replace(/(?<![\d.,:/-])\d{4,6}(?![\d:/-]|[.,]\d)/g, (m) => fmtInt(Number(m), INTL[lang]));
}
const groupTips = (t: DailyTips, lang?: Locale): DailyTips => {
  const g = (x: string) => groupNumbers(x, lang);
  return {
    ...t, headline: g(t.headline), tips: t.tips.map(g),
    ...(t.foods ? { foods: t.foods.map(g) } : {}), ...(t.exercise ? { exercise: t.exercise.map(g) } : {}),
    ...(t.recipe ? { recipe: { ...t.recipe, ingredients: t.recipe.ingredients.map(g), steps: t.recipe.steps.map(g) } } : {}),
  };
};

const over = (s: DaySummary) => ({ carbs: s.carbsG > s.carbsTarget, fat: s.fatG > s.fatTarget });
const HIGH_CARB = /\b(pan|p[aã]o|bread|arroz|rice|quinoa|pasta|massa|fideos|tallarines|noodles|papas?|potato(es)?|batatas?|avena|aveia|oats|tortillas?)\b/i;
const HIGH_FAT = /\b(frit\w*|fried|mantequilla|butter|manteiga|crema|cream|tocino|bacon|palta|avocado|abacate|nueces|nuts|castanhas)\b/i;

/** Cena de respaldo: la ligera si ya pasó carbohidratos o grasas, o si le quedan pocas kcal. */
export function fallbackDinner(s: DaySummary) {
  const d = getDictFor(s.lang ?? DEFAULT_LOCALE).email.dinners;
  const o = over(s);
  return !o.carbs && !o.fat && s.kcalTarget - s.kcal >= d.full.kcal ? d.full : d.light;
}

/** La cena de la IA solo vale si calza con lo que queda del día y no usa alimentos ricos en un macro ya superado. */
export function dinnerFits(r: DailyTips["recipe"], s: DaySummary): boolean {
  if (!r || r.kcal < 200 || r.kcal > Math.max(450, Math.min(RECIPE_KCAL[s.goal][1], s.kcalTarget - s.kcal))) return false;
  const text = [r.title, ...r.ingredients].join(" ");
  return !(over(s).carbs && HIGH_CARB.test(text)) && !(over(s).fat && HIGH_FAT.test(text));
}

const BURN = /quem|burn|compens|castig|punish/i;

/** Comida y movimiento de respaldo, según sus macros, objetivo, hábitos y el momento del día. */
export function fallbackExtras(s: DaySummary) {
  const x = getDictFor(s.lang ?? DEFAULT_LOCALE).email.extras;
  const o = over(s);
  const evening = s.moment === "evening";
  const foods = o.carbs || o.fat ? [x.protein, x.veg, x.dairy]
    : s.goal === "gain" ? [x.grains, x.legumes, x.snack]
    : (s.recentAvg && s.recentAvg.daysWithData >= 2 ? s.recentAvg.proteinG : s.proteinG) < s.proteinTarget * 0.8 ? [x.protein, x.legumes, x.dairy] : [x.veg, x.legumes, x.dairy];
  const walk = evening ? x.walkNight : x.walkDay;
  const second = evening ? x.stretch : x.mobility;
  const late = (s.habits?.lateDinners ?? 0) >= 2;
  const exercise = s.goal === "gain" ? [x.strength, second] : evening && late ? [x.stretch, x.walkNight] : [walk, second];
  return { foods, exercise };
}

/** Completa o reemplaza lo de la IA: nada de "quemar" ni compensar; de noche, sin alimentos de un macro ya superado. */
function withExtras(t: DailyTips, s: DaySummary): DailyTips {
  const f = fallbackExtras(s);
  const o = over(s);
  const night = s.moment === "evening";
  const foodsOk = t.foods?.length && !(night && t.foods.some((x) => (o.carbs && HIGH_CARB.test(x)) || (o.fat && HIGH_FAT.test(x))));
  const exerciseOk = t.exercise?.length && !t.exercise.some((x) => BURN.test(x));
  return { ...t, foods: foodsOk ? t.foods!.slice(0, 3) : f.foods, exercise: exerciseOk ? t.exercise!.slice(0, 2) : f.exercise };
}

/** Respaldo sin IA del correo de la noche: nota, exactamente 3 recomendaciones con sus números y una cena. */
export function eveningRuleTips(s: DaySummary): DailyTips {
  const lang = s.lang ?? DEFAULT_LOCALE;
  const all = getDictFor(lang).email.rules;
  const r = all.evening;
  const n = (x: number) => fmtInt(x, INTL[lang]);
  const h = s.habits;
  const o = over(s);
  const own = { kcal: n(s.kcal), target: n(s.kcalTarget) };
  const food = !o.carbs && !o.fat && h?.topFoods[0] ? fmt(all.habits.topFood, { food: h.topFoods[0] }) : null;
  const late = h && h.lateDinners >= 2 ? fmt(all.habits.lateDinner, { n: h.lateDinners }) : null;
  const none = s.meals === 0;
  const kcalOver = s.kcal > s.kcalTarget;
  const lowProtein = s.proteinG < s.proteinTarget * 0.8 ? fmt(r.protein, { g: n(s.proteinG), target: n(s.proteinTarget) }) : null;
  const candidates = none ? [r.noMeals, patternTip(s), late, food, r.light, r.calm, all.habits.action] : [
    kcalOver ? fmt(r.over, own) : isLow(s) ? fmt(r.low, own) : null,
    o.carbs ? fmt(r.carbsOver, { g: n(s.carbsG), target: n(s.carbsTarget) }) : null,
    o.fat ? fmt(r.fatOver, { g: n(s.fatG), target: n(s.fatTarget) }) : null,
    patternTip(s),
    lowProtein,
    !kcalOver && !isLow(s) && !o.carbs && !o.fat ? fmt(r.dinner, own) : null,
    s.waterGlasses < s.waterTarget ? fmt(r.water, { n: s.waterGlasses, target: s.waterTarget }) : null,
    late, food, r.light, r.calm,
  ];
  const headline = none ? r.headlineNoMeals : kcalOver ? r.headlineOver : r.headlineDefault;
  return { headline, tips: candidates.filter((x): x is string => !!x).slice(0, 3), recipe: fallbackDinner(s), ...fallbackExtras(s), ai: false };
}

const hourIn = (tz: string, d = new Date()) =>
  Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(d));

/** Recomendaciones de respaldo (sin IA) si el modelo no responde, en el idioma del resumen (s.lang). Usa los hábitos si hay. */
export function ruleTips(s: DaySummary): DailyTips {
  const t = dayRuleTips(s);
  const p = patternTip(s);
  return p ? { ...t, tips: [t.tips[0]!, p, ...t.tips.slice(1)].slice(0, 3) } : t;
}

function dayRuleTips(s: DaySummary): DailyTips {
  const r = getDictFor(s.lang ?? DEFAULT_LOCALE).email.rules;
  const h = s.habits;
  const pct = s.kcalTarget ? s.kcal / s.kcalTarget : 0;
  const headline = s.meals === 0 ? r.headlineNoMeals : isLow(s) ? r.headlineLow : pct > 1.1 ? r.headlineOver : r.headlineDefault;
  if (h && h.daysWithData < 3) {
    return { headline, tips: [r.habits.fewData, r.habits.starter, r.walk], recipe: fallbackRecipe(s), ai: false };
  }
  if (h) {
    const f = (x: number) => fmtInt(x, INTL[s.lang ?? DEFAULT_LOCALE]);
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
    const tips = [habit ?? (s.meals === 0 ? r.noMeals : pct > 1.1 ? fmt(r.over, { kcal: f(s.kcal - s.kcalTarget) }) : isLow(s) ? r.under : r.onTarget), food ?? r.plate[s.goal], weight ?? r.habits.action];
    return { headline, tips, recipe: fallbackRecipe(s), ai: false };
  }
  const tips: string[] = [];
  if (s.meals === 0) tips.push(r.noMeals);
  else if (pct > 1.1) tips.push(fmt(r.over, { kcal: fmtInt(s.kcal - s.kcalTarget, INTL[s.lang ?? DEFAULT_LOCALE]) }));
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

const countByType = (d: Day) => {
  const c = { breakfast: 0, lunch: 0, once: 0, dinner: 0, snack: 0 };
  for (const m of d.meals) if (m.type in c) c[m.type]++;
  return c;
};

/** Los 3 días que terminan en `day`, del propio usuario. Un día que no se pudo leer se omite (no es "sin registro"). */
async function recentFor(user: User, day: string, d: Day, partial: boolean) {
  const dates = [addDays(day, -2), addDays(day, -1), day];
  const read = await Promise.all(dates.map((x) => (x === day ? d : svc<Day>(user, "meal_log", `/v1/days/${x}`).catch(() => null))));
  const recent = read.flatMap((r, i) => (r ? [{
    date: dates[i]!, partial: partial && dates[i] === day, logged: r.meals.length > 0,
    kcal: Math.round(r.totals.kcal), proteinG: Math.round(r.totals.proteinG), carbsG: Math.round(r.totals.carbsG), fatG: Math.round(r.totals.fatG),
    water: r.water, meals: r.meals.length,
  }] : []));
  const complete = recent.filter((r) => !r.partial);
  const used = complete.filter((r) => r.logged);
  const avg = (k: "kcal" | "proteinG" | "carbsG" | "fatG" | "water") => (used.length ? Math.round(used.reduce((a, r) => a + r[k], 0) / used.length) : 0);
  return { recent, recentAvg: { daysWithData: used.length, completeDays: complete.length, kcal: avg("kcal"), proteinG: avg("proteinG"), carbsG: avg("carbsG"), fatG: avg("fatG"), water: avg("water") } };
}

/** Lectura sin IA del patrón de los últimos días; nunca concluye nada de días sin registro. */
function patternTip(s: DaySummary): string | null {
  const a = s.recentAvg;
  if (!a) return null;
  const lang = s.lang ?? DEFAULT_LOCALE;
  const r = getDictFor(lang).email.recent;
  const v = (key: string, avg: number, target: number) => fmt(key, { avg: fmtInt(avg, INTL[lang]), target: fmtInt(target, INTL[lang]) });
  if (a.daysWithData < 2) return r.few;
  if (a.carbsG > s.carbsTarget) return v(r.carbs, a.carbsG, s.carbsTarget);
  if (a.fatG > s.fatTarget) return v(r.fat, a.fatG, s.fatTarget);
  if (a.proteinG < s.proteinTarget * 0.8) return v(r.protein, a.proteinG, s.proteinTarget);
  if (a.water < s.waterTarget * 0.7) return v(r.water, a.water, s.waterTarget);
  return r.steady;
}

/** Arma el resumen de un día (AYER por la mañana, HOY por la noche) con el JWT del propio usuario (respeta RLS). */
export async function summaryFor(user: User, day: string, moment: "morning" | "evening" = "morning"): Promise<DaySummary | null> {
  const [p, d, stats, budget] = await Promise.all([
    svc<ProfileRes>(user, "profile", "/v1/profile"),
    svc<Day>(user, "meal_log", `/v1/days/${day}`),
    svc<{ streak: number }>(user, "meal_log", `/v1/stats?from=${addDays(day, -6)}&to=${day}`),
    getBudget(user, day),
  ]);
  if (!p.profile || !p.target) return null;
  const t = p.target;
  // De noche el día está a medias: los hábitos (y el peso) se calculan hasta AYER, siempre con datos del propio usuario.
  const end = moment === "evening" ? addDays(day, -1) : day;
  const endDay = end === day ? d : await svc<Day>(user, "meal_log", `/v1/days/${end}`).catch(() => null);
  const habits = endDay ? await habitsFor(user, end, { kcal: t.kcal, waterGlasses: t.waterGlasses }, p.profile.weeklyRateKg, endDay) : undefined;
  const last3 = await recentFor(user, day, d, moment === "evening");
  // De noche no se envían horas típicas: la IA las confundía con las de hoy.
  if (habits && moment === "evening") { delete habits.firstMeal; delete habits.lastMeal; }
  return {
    ...last3,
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
    ...(moment === "evening" ? { moment, mealsByType: countByType(d) } : {}),
  };
}

/** Consejos del día: IA con los hábitos; si falla, expira o devuelve JSON inválido, respaldo por reglas. Registra cuál se usó. */
export async function tipsFor(user: User, s: DaySummary): Promise<DailyTips> {
  let tips: DailyTips;
  const evening = s.moment === "evening";
  try { tips = { ...(await svc<DailyTips>(user, "vision", "/v1/tips", { method: "POST", json: s })), ai: true }; }
  catch (e) {
    console.warn("[K-AI] consejos con IA fallaron, uso respaldo:", errorCode(e));
    tips = evening ? eveningRuleTips(s) : ruleTips(s);
  }
  console.info(`[K-AI] correo ${evening ? "de la noche" : "diario"}: ${tips.ai ? "ia" : "respaldo"}`);
  const r = getDictFor(s.lang ?? DEFAULT_LOCALE).email.rules;
  // Con poco registrado el titular es fijo y neutro: no se confía en el modelo para no animar a comer más.
  if (isLow(s)) tips.headline = evening ? r.evening.headlineDefault : r.headlineLow;
  if (evening) {
    return groupTips(withExtras({
      headline: tips.headline, ai: tips.ai, foods: tips.foods, exercise: tips.exercise,
      tips: [...new Set([...tips.tips, ...eveningRuleTips(s).tips])].slice(0, 3),
      recipe: dinnerFits(tips.recipe, s) ? tips.recipe : fallbackDinner(s),
    }, s), s.lang);
  }
  // Siempre hay receta del día pensada para su objetivo; si la de la IA no calza con el objetivo, la de respaldo.
  if (!recipeFitsGoal(tips.recipe, s.goal)) tips.recipe = fallbackRecipe(s);
  return groupTips(withExtras(tips, s), s.lang);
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

/** Igual que la vista previa de la mañana, para el correo de la noche (HOY). */
export async function previewEveningFor(user: User, day: string) {
  const s = await summaryFor(user, day, "evening");
  if (!s) return null;
  const tips = await tipsFor(user, s);
  const { renderEveningEmail } = await import("./mail");
  return { ai: !!tips.ai, summary: s, ...renderEveningEmail(user.name, day, s, tips, "#", localeOf(user)) };
}

async function sendTo(user: User, day: string, moment: "morning" | "evening"): Promise<boolean> {
  const s = await summaryFor(user, day, moment);
  if (!s) return false;
  const tips = await tipsFor(user, s);
  const unsub = `${process.env.APP_URL}/baja?t=${encodeURIComponent(await unsubscribeToken(user.id))}`;
  const action = moment === "evening" ? "email_evening" : "email_daily";
  const send = moment === "evening" ? sendEveningEmail : sendDailyDigest;
  let sent: boolean;
  try {
    sent = await send(user.email, user.name, day, s, tips, unsub, localeOf(user));
  } catch (e) {
    await audit(user.id, action, undefined, { outcome: "error", meta: { error: errorCode(e) } });
    throw e;
  }
  await audit(user.id, action, undefined, sent ? undefined : { outcome: "error", meta: { reason: smtpConfigured() ? "send_failed" : "no_smtp" } });
  return sent;
}

/** Envía el correo de la mañana (resumen de `day`) sin comprobar la hora. Devuelve true si se envió. */
export const sendDigestTo = (user: User, day: string) => sendTo(user, day, "morning");
/** Envía el correo de la noche (avance de `day`) sin comprobar la hora. */
export const sendEveningTo = (user: User, day: string) => sendTo(user, day, "evening");

/**
 * Para cada usuario activo, que ya inició sesión y con el correo diario activado, si en su zona horaria es la hora
 * de la franja y hoy aún no lo recibió, lo envía. El día se "reserva" con un UPDATE atómico: dos ejecuciones
 * simultáneas no envían doble.
 */
async function runSlot(moment: "morning" | "evening", now: Date) {
  const hour = moment === "evening" ? EVENING_HOUR : MORNING_HOUR;
  const key = moment === "evening" ? "lastEveningEmailOn" : "lastDigestOn";
  const column = users[key];
  const candidates = await db.select().from(users).where(and(
    eq(users.status, "active"), eq(users.dailyEmail, true), isNotNull(users.consentAt), isNotNull(users.lastLoginAt),
  ));
  let sent = 0, skipped = 0, failed = 0;
  for (const u of candidates) {
    const today = todayIn(u.timezone, now);
    const last = u[key];
    if (hourIn(u.timezone, now) !== hour || (last && last >= today)) { skipped++; continue; }
    const [claimed] = await db.update(users).set({ [key]: today }).where(and(
      eq(users.id, u.id), sql`(${column} IS NULL OR ${column} < ${today})`,
    )).returning({ id: users.id });
    if (!claimed) { skipped++; continue; }
    try {
      if (await sendTo(u, moment === "evening" ? today : addDays(today, -1), moment)) sent++;
      else skipped++;
    } catch (err) {
      failed++;
      console.error(`[K-AI] correo ${moment === "evening" ? "de la noche" : "diario"} falló:`, errorCode(err));
      // Se libera el día para reintentar en la próxima ejecución.
      await db.update(users).set({ [key]: last }).where(eq(users.id, u.id));
    }
  }
  return { candidates: candidates.length, sent, skipped, failed };
}

/** Los dos los llama el cron cada 5 min desde /api/cron/daily-digest. */
export const runDailyDigest = (now = new Date()) => runSlot("morning", now);
export const runEveningEmail = (now = new Date()) => runSlot("evening", now);
