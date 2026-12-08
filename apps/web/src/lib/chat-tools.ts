import "server-only";
import { z } from "zod";
import { svc } from "./svc";
import { audit } from "./audit";
import { chatHistoryEnabled } from "./chat";
import { searchMessages } from "./chat-history";
import { addDays, timeIn, todayIn } from "./dates";
import type { User } from "./session";
import type { Day, ProfileRes } from "./types";

/**
 * Ejecuta las herramientas de solo lectura del asistente. La persona SIEMPRE es la de la sesión (JWT interno);
 * los argumentos del modelo solo pueden elegir fechas o un texto a buscar. En el registro queda solo el nombre.
 */
const MAX_MEALS = 100;
const MAX_RESULT = 12_000;
const TIMEOUT_MS = 8_000;

const day = z.iso.date();
const range = (maxDays: number) => z.strictObject({ from: day, to: day })
  .refine((r) => day.safeParse(r.from).success && day.safeParse(r.to).success && r.from <= r.to && r.to <= addDays(r.from, maxDays - 1), `from <= to, máximo ${maxDays} días`);
const SCHEMAS = {
  get_meals: range(31),
  get_summary: range(31),
  get_weight_history: range(366),
  get_profile_and_targets: z.strictObject({}),
  search_past_chats: z.strictObject({ query: z.string().trim().min(2).max(80) }),
};
type Name = keyof typeof SCHEMAS;
const isName = (n: string): n is Name => Object.hasOwn(SCHEMAS, n);

/** Texto escrito por personas o modelos: sin caracteres de control ni etiquetas, y corto. */
const clean = (s: string, max = 80) => s.replace(/[\u0000-\u001f\u007f<>]+/g, " ").trim().slice(0, max);
const round = (n: number) => Math.round(n * 10) / 10;
const macros = (m: { kcal: number; proteinG: number; carbsG: number; fatG: number }) =>
  ({ kcal: Math.round(m.kcal), proteinG: round(m.proteinG), carbsG: round(m.carbsG), fatG: round(m.fatG) });

/** Los días del rango (máx. 31) que tienen comidas o agua. */
async function loggedDays(user: User, from: string, to: string): Promise<Day[]> {
  const dates: string[] = [];
  for (let d = from; d <= to && dates.length < 31; d = addDays(d, 1)) dates.push(d);
  const days = await Promise.all(dates.map((d) => svc<Day>(user, "meal_log", `/v1/days/${d}`)));
  return days.filter((d) => d.meals.length || d.water);
}

const RUN: { [K in Name]: (user: User, a: z.infer<(typeof SCHEMAS)[K]>, convId?: string) => Promise<unknown> } = {
  async get_meals(user, { from, to }) {
    const all = (await loggedDays(user, from, to)).flatMap((d) => d.meals.map((m) => ({
      date: d.date, time: timeIn(user.timezone, m.eatenAt), type: m.type, title: clean(m.title),
      items: (m.items ?? []).slice(0, 10).map((i) => `${clean(i.name, 50)} ${Math.round(i.grams)} g`), ...macros(m),
    })));
    let meals: (Omit<(typeof all)[number], "items"> & { items?: string[] })[] = all.slice(-MAX_MEALS);
    let truncated = all.length > MAX_MEALS;
    const result = () => ({ from, to, meals, ...(truncated ? { truncated: true, note: "faltan datos: las comidas más antiguas o sus alimentos se omitieron" } : {}), ...(all.length ? {} : { note: "sin registros" }) });
    // Si no cabe: menos alimentos por comida, luego sin ellos y por último fuera las comidas más antiguas.
    for (const keep of [3, 0]) {
      if (JSON.stringify(result()).length <= MAX_RESULT) break;
      truncated = true;
      meals = meals.map(({ items, ...m }) => (keep ? { ...m, items: items?.slice(0, keep) } : m));
    }
    while (meals.length > 1 && JSON.stringify(result()).length > MAX_RESULT) { truncated = true; meals = meals.slice(1); }
    return result();
  },
  async get_summary(user, { from, to }) {
    const [days, p] = await Promise.all([loggedDays(user, from, to), svc<ProfileRes>(user, "profile", "/v1/profile")]);
    const t = p.target;
    // Hoy aún no termina: no entra en el promedio.
    const today = todayIn(user.timezone);
    const withMeals = days.filter((d) => d.meals.length && d.date !== today);
    const avg = (k: "kcal" | "proteinG" | "carbsG" | "fatG") => withMeals.reduce((n, d) => n + d.totals[k], 0) / (withMeals.length || 1);
    return {
      from, to, targets: t ? { ...macros(t), waterGlasses: t.waterGlasses } : null,
      days: days.map((d) => ({ date: d.date, meals: d.meals.length, ...macros(d.totals), waterGlasses: d.water, ...(d.date === today ? { dayInProgress: true } : {}) })),
      completeDaysWithMeals: withMeals.length,
      averagePerCompleteDay: withMeals.length ? macros({ kcal: avg("kcal"), proteinG: avg("proteinG"), carbsG: avg("carbsG"), fatG: avg("fatG") }) : null,
      totalWaterGlasses: days.reduce((n, d) => n + d.water, 0),
      note: "los días que no aparecen no tienen registros",
    };
  },
  async get_weight_history(user, { from, to }) {
    const r = await svc<{ weights: { date: string; kg: number }[] }>(user, "profile", `/v1/weights?from=${from}`);
    const weights = r.weights.filter((w) => w.date <= to).slice(-100).map((w) => ({ date: w.date, kg: w.kg }));
    return { from, to, weights, ...(weights.length ? {} : { note: "sin registros" }) };
  },
  async get_profile_and_targets(user) {
    const p = await svc<ProfileRes>(user, "profile", "/v1/profile");
    return {
      goal: p.profile?.goal ?? null, targetWeightKg: p.profile?.targetWeightKg ?? null, weeklyRateKg: p.profile?.weeklyRateKg ?? null,
      targets: p.target ? { ...macros(p.target), waterGlasses: p.target.waterGlasses } : null,
      weight: p.weight ? { kg: p.weight.kg, date: p.weight.date } : null,
    };
  },
  async search_past_chats(user, { query }, convId) {
    if (!chatHistoryEnabled()) return { matches: [], note: "el historial está desactivado" };
    const matches = (await searchMessages(user.id, query, convId)).map((m) => ({
      date: todayIn(user.timezone, m.createdAt), role: m.role,
      excerpt: clean(m.content.slice(Math.max(0, m.content.toLowerCase().indexOf(query.toLowerCase()) - 80)), 200),
    }));
    return { matches, ...(matches.length ? {} : { note: "sin coincidencias" }) };
  },
};

export type ToolResult = { id: string; content: string; is_error?: boolean };

export async function runChatTool(user: User, call: { id: string; name: string; input: unknown }, convId?: string): Promise<ToolResult> {
  const fail = (content: string): ToolResult => ({ id: call.id, content, is_error: true });
  if (!isName(call.name)) return fail("herramienta desconocida");
  const args = SCHEMAS[call.name].safeParse(call.input);
  if (!args.success) return fail("argumentos no válidos (fechas YYYY-MM-DD dentro del rango permitido)");
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const run = RUN[call.name] as (u: User, a: unknown, c?: string) => Promise<unknown>;
    const data = await Promise.race([
      run(user, args.data, convId),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("timeout")), TIMEOUT_MS); }),
    ]);
    await audit(user.id, "chat_tool", undefined, { meta: { tool: call.name } });
    const json = JSON.stringify(data);
    return json.length > MAX_RESULT ? fail("demasiados datos: pide un rango de fechas más corto") : { id: call.id, content: json };
  } catch {
    await audit(user.id, "chat_tool", undefined, { outcome: "error", meta: { tool: call.name } });
    return fail("no se pudieron leer los datos ahora");
  } finally {
    clearTimeout(timer);
  }
}
