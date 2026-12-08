import { serve } from "@hono/node-server";
import { zValidator } from "@hono/zod-validator";
import { HTTPException } from "hono/http-exception";
import { createService, requireUser, log } from "@kai/service-kit";
import { createDb, withUser, eq, and, asc, between, sql } from "@kai/db";
import * as schema from "@kai/db/schema/meal-log";
import { MealCreate, isOwnPhotoKey } from "@kai/contracts";
import { z } from "zod";

const { meals, mealItems, water } = schema;
const db = createDb(process.env.DATABASE_URL_MEAL_LOG!, schema);
const app = createService("meal-log-svc");
app.use("/v1/*", requireUser);

function assertOwnPhoto(userId: string, key: string | undefined) {
  if (key !== undefined && !isOwnPhotoKey(userId, key)) throw new HTTPException(400, { message: "photo_key inválida" });
}

const DateParam = z.object({ date: z.iso.date() });

/** Guarda una comida con sus ingredientes. */
app.post("/v1/meals", zValidator("json", MealCreate), async (c) => {
  const userId = c.get("userId");
  const b = c.req.valid("json");
  assertOwnPhoto(userId, b.photo_key);
  const title = b.title?.trim() || b.items.map((i) => i.name).slice(0, 3).join(", ");
  const id = await withUser(db, userId, async (tx) => {
    const [m] = await tx.insert(meals).values({
      userId, eatenAt: new Date(b.eaten_at), localDate: b.local_date, type: b.type,
      source: b.source, title, photoKey: b.photo_key ?? null,
    }).returning({ id: meals.id });
    await tx.insert(mealItems).values(b.items.map((i) => ({
      mealId: m!.id, userId, name: i.name, grams: i.grams, kcal: i.kcal, proteinG: i.protein_g,
      carbsG: i.carbs_g, fatG: i.fat_g, foodRef: i.food_ref ?? null, aiConfidence: i.ai_confidence ?? null,
      userEdited: i.user_edited,
    })));
    return m!.id;
  });
  return c.json({ id }, 201);
});

app.delete("/v1/meals/:id", zValidator("param", z.object({ id: z.uuid() })), async (c) => {
  // RLS garantiza que solo se borra si es del usuario; si no, 0 filas → 404.
  const n = await withUser(db, c.get("userId"), async (tx) =>
    (await tx.delete(meals).where(eq(meals.id, c.req.valid("param").id)).returning({ id: meals.id })).length);
  if (!n) throw new HTTPException(404);
  return c.json({ ok: true });
});

/** Resumen de un día: comidas con ingredientes, totales y agua. */
app.get("/v1/days/:date", zValidator("param", DateParam), async (c) => {
  const { date } = c.req.valid("param");
  const out = await withUser(db, c.get("userId"), async (tx) => {
    const ms = await tx.select().from(meals).where(eq(meals.localDate, date)).orderBy(asc(meals.eatenAt));
    const items = ms.length
      ? await tx.select().from(mealItems).where(sql`${mealItems.mealId} in ${ms.map((m) => m.id)}`)
      : [];
    const [w] = await tx.select().from(water).where(eq(water.localDate, date));
    const withItems = ms.map((m) => {
      const its = items.filter((i) => i.mealId === m.id);
      const sum = (k: "kcal" | "proteinG" | "carbsG" | "fatG") => its.reduce((a, i) => a + i[k], 0);
      return { ...m, items: its, kcal: sum("kcal"), proteinG: sum("proteinG"), carbsG: sum("carbsG"), fatG: sum("fatG") };
    });
    const totals = withItems.reduce(
      (a, m) => ({ kcal: a.kcal + m.kcal, proteinG: a.proteinG + m.proteinG, carbsG: a.carbsG + m.carbsG, fatG: a.fatG + m.fatG }),
      { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 });
    return { date, meals: withItems, totals, water: w?.glasses ?? 0 };
  });
  return c.json(out);
});

app.put("/v1/water/:date", zValidator("param", DateParam), zValidator("json", z.object({ glasses: z.number().int().min(0).max(30) })), async (c) => {
  const userId = c.get("userId");
  const { date } = c.req.valid("param");
  const { glasses } = c.req.valid("json");
  await withUser(db, userId, (tx) => tx.insert(water).values({ userId, localDate: date, glasses })
    .onConflictDoUpdate({ target: [water.userId, water.localDate], set: { glasses } }));
  return c.json({ ok: true });
});

/** Totales por día en un rango + racha de días con registro. */
const MAX_STATS_DAYS = 366; // evita consultas sin límite
app.get("/v1/stats", zValidator("query", z.object({ from: z.iso.date(), to: z.iso.date() })
  .refine((q) => q.from <= q.to && Date.parse(q.to) - Date.parse(q.from) <= MAX_STATS_DAYS * 86400_000, "Rango de fechas inválido (máx. 366 días)")), async (c) => {
  const { from, to } = c.req.valid("query");
  const out = await withUser(db, c.get("userId"), async (tx) => {
    const days = await tx.select({
      date: meals.localDate,
      kcal: sql<number>`coalesce(sum(${mealItems.kcal}),0)::float`,
      proteinG: sql<number>`coalesce(sum(${mealItems.proteinG}),0)::float`,
      carbsG: sql<number>`coalesce(sum(${mealItems.carbsG}),0)::float`,
      fatG: sql<number>`coalesce(sum(${mealItems.fatG}),0)::float`,
    }).from(meals).leftJoin(mealItems, eq(mealItems.mealId, meals.id))
      .where(between(meals.localDate, from, to)).groupBy(meals.localDate).orderBy(asc(meals.localDate));
    const logged = await tx.selectDistinct({ d: meals.localDate }).from(meals)
      .where(and(sql`${meals.localDate} <= ${to}`)).orderBy(sql`${meals.localDate} desc`).limit(400);
    let streak = 0;
    const cursor = new Date(`${to}T00:00:00Z`);
    const set = new Set(logged.map((r) => r.d));
    if (!set.has(to)) cursor.setUTCDate(cursor.getUTCDate() - 1); // hoy aún sin registro no rompe la racha
    while (set.has(cursor.toISOString().slice(0, 10))) { streak++; cursor.setUTCDate(cursor.getUTCDate() - 1); }
    return { days, streak };
  });
  return c.json(out);
});

/** Fechas con registro en un rango (para los puntitos del selector de semana). */
app.get("/v1/logged-days", zValidator("query", z.object({ from: z.iso.date(), to: z.iso.date() })), async (c) => {
  const { from, to } = c.req.valid("query");
  const rows = await withUser(db, c.get("userId"), (tx) =>
    tx.selectDistinct({ d: meals.localDate }).from(meals).where(between(meals.localDate, from, to)));
  return c.json({ dates: rows.map((r) => r.d) });
});

/** Historial: días con comidas (más reciente primero), paginado por fecha. */
app.get("/v1/history", zValidator("query", z.object({ before: z.iso.date(), days: z.coerce.number().int().min(1).max(60).default(14) })), async (c) => {
  const { before, days } = c.req.valid("query");
  const out = await withUser(db, c.get("userId"), async (tx) => {
    const dates = (await tx.selectDistinct({ d: meals.localDate }).from(meals)
      .where(sql`${meals.localDate} <= ${before}`).orderBy(sql`${meals.localDate} desc`).limit(days)).map((r) => r.d);
    if (!dates.length) return { days: [], next: null };
    const ms = await tx.select({
      id: meals.id, localDate: meals.localDate, eatenAt: meals.eatenAt, type: meals.type, title: meals.title,
      source: meals.source, photoKey: meals.photoKey,
      kcal: sql<number>`coalesce(sum(${mealItems.kcal}),0)::float`,
      proteinG: sql<number>`coalesce(sum(${mealItems.proteinG}),0)::float`,
      carbsG: sql<number>`coalesce(sum(${mealItems.carbsG}),0)::float`,
      fatG: sql<number>`coalesce(sum(${mealItems.fatG}),0)::float`,
    }).from(meals).leftJoin(mealItems, eq(mealItems.mealId, meals.id))
      .where(sql`${meals.localDate} in ${dates}`).groupBy(meals.id)
      .orderBy(sql`${meals.localDate} desc`, asc(meals.eatenAt));
    const grouped = dates.map((d) => {
      const list = ms.filter((m) => m.localDate === d);
      return { date: d, kcal: list.reduce((a, m) => a + m.kcal, 0), meals: list };
    });
    const last = dates[dates.length - 1]!;
    const prev = new Date(`${last}T00:00:00Z`); prev.setUTCDate(prev.getUTCDate() - 1);
    return { days: grouped, next: dates.length === days ? prev.toISOString().slice(0, 10) : null };
  });
  return c.json(out);
});

const IdParam = z.object({ id: z.uuid() });

app.get("/v1/meals/:id", zValidator("param", IdParam), async (c) => {
  const out = await withUser(db, c.get("userId"), async (tx) => {
    const [m] = await tx.select().from(meals).where(eq(meals.id, c.req.valid("param").id));
    if (!m) return null;
    const items = await tx.select().from(mealItems).where(eq(mealItems.mealId, m.id));
    return { ...m, items };
  });
  if (!out) throw new HTTPException(404);
  return c.json(out);
});

/** Editar hora, día, tipo o título (p. ej. si se registró después de comer). */
app.patch("/v1/meals/:id", zValidator("param", IdParam), zValidator("json", z.object({
  eaten_at: z.iso.datetime({ offset: true }).optional(),
  local_date: z.iso.date().optional(),
  type: z.enum(["breakfast", "lunch", "once", "dinner", "snack"]).optional(),
  title: z.string().min(1).max(120).optional(),
})), async (c) => {
  const b = c.req.valid("json");
  const set = {
    ...(b.eaten_at && { eatenAt: new Date(b.eaten_at) }), ...(b.local_date && { localDate: b.local_date }),
    ...(b.type && { type: b.type }), ...(b.title && { title: b.title }),
  };
  if (!Object.keys(set).length) return c.json({ ok: true });
  const n = await withUser(db, c.get("userId"), async (tx) =>
    (await tx.update(meals).set(set).where(eq(meals.id, c.req.valid("param").id)).returning({ id: meals.id })).length);
  if (!n) throw new HTTPException(404);
  return c.json({ ok: true });
});

/**
 * Reemplaza una comida completa (encabezado + alimentos) en una sola transacción.
 * Se usa al revisar una comida que ya quedó registrada automáticamente tras el análisis.
 */
app.put("/v1/meals/:id", zValidator("param", IdParam), zValidator("json", MealCreate), async (c) => {
  const userId = c.get("userId");
  const id = c.req.valid("param").id;
  const b = c.req.valid("json");
  assertOwnPhoto(userId, b.photo_key);
  const title = b.title?.trim() || b.items.map((i) => i.name).slice(0, 3).join(", ");
  const ok = await withUser(db, userId, async (tx) => {
    // RLS: si la comida no es del usuario, 0 filas → 404 (y no se toca nada).
    const [m] = await tx.update(meals).set({
      eatenAt: new Date(b.eaten_at), localDate: b.local_date, type: b.type, source: b.source, title,
      ...(b.photo_key !== undefined && { photoKey: b.photo_key }),
    }).where(eq(meals.id, id)).returning({ id: meals.id });
    if (!m) return false;
    await tx.delete(mealItems).where(eq(mealItems.mealId, id));
    await tx.insert(mealItems).values(b.items.map((i) => ({
      mealId: id, userId, name: i.name, grams: i.grams, kcal: i.kcal, proteinG: i.protein_g,
      carbsG: i.carbs_g, fatG: i.fat_g, foodRef: i.food_ref ?? null, aiConfidence: i.ai_confidence ?? null,
      userEdited: i.user_edited,
    })));
    return true;
  });
  if (!ok) throw new HTTPException(404);
  return c.json({ id });
});

/**
 * Retención de fotos ("30d"): quita la referencia a la foto de las comidas del usuario creadas antes de `before`
 * (los archivos los borra vision-svc con el mismo corte). RLS: solo toca las comidas del usuario del token.
 */
app.post("/v1/photos/expire", zValidator("json", z.object({ before: z.iso.datetime({ offset: true }) })), async (c) => {
  const { before } = c.req.valid("json");
  const cleared = await withUser(db, c.get("userId"), async (tx) =>
    (await tx.update(meals).set({ photoKey: null })
      .where(and(sql`${meals.photoKey} is not null`, sql`${meals.createdAt} < ${new Date(before).toISOString()}::timestamptz`))
      .returning({ id: meals.id })).length);
  return c.json({ ok: true, cleared });
});

app.delete("/v1/me", async (c) => {
  const userId = c.get("userId");
  const photoKeys = await withUser(db, userId, async (tx) => {
    const keys = (await tx.select({ k: meals.photoKey }).from(meals)).map((r) => r.k).filter(Boolean);
    await tx.delete(meals).where(eq(meals.userId, userId)); // items en cascada
    await tx.delete(water).where(eq(water.userId, userId));
    return keys;
  });
  return c.json({ ok: true, photoKeys });
});

app.get("/v1/export", async (c) => {
  const data = await withUser(db, c.get("userId"), async (tx) => ({
    meals: await tx.select().from(meals), items: await tx.select().from(mealItems), water: await tx.select().from(water),
  }));
  return c.json(data);
});

const port = Number(process.env.PORT ?? 4002);
serve({ fetch: app.fetch, port, hostname: process.env.HOST ?? "127.0.0.1" });
log.info({ service: "meal-log-svc", port }, "listening");
