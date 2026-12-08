import { serve } from "@hono/node-server";
import { zValidator } from "@hono/zod-validator";
import { createService, requireUser, log } from "@kai/service-kit";
import { createDb, withUser, eq, desc, gte } from "@kai/db";
import * as schema from "@kai/db/schema/profile";
import { ProfileUpsert, WeightInput, computeTargets, type ProfileInput } from "@kai/contracts";
import { z } from "zod";

const { profiles, weights, targets } = schema;
const db = createDb(process.env.DATABASE_URL_PROFILE!, schema);
const app = createService("profile-svc");
app.use("/v1/*", requireUser);

/** Perfil + meta vigente + último peso. */
app.get("/v1/profile", async (c) => {
  const out = await withUser(db, c.get("userId"), async (tx) => {
    const [p] = await tx.select().from(profiles).limit(1);
    const [t] = await tx.select().from(targets).orderBy(desc(targets.fromDate)).limit(1);
    const [w] = await tx.select().from(weights).orderBy(desc(weights.date)).limit(1);
    return { profile: p ?? null, target: t ?? null, weight: w ?? null };
  });
  return c.json(out);
});

/** Crea o actualiza el perfil y recalcula la meta diaria. */
app.put("/v1/profile", zValidator("json", ProfileUpsert), async (c) => {
  const userId = c.get("userId");
  const b = c.req.valid("json");
  const t = computeTargets(b);
  await withUser(db, userId, async (tx) => {
    const row = {
      userId, sex: b.sex, birthYear: b.birth_year, heightCm: b.height_cm, activity: b.activity,
      goal: b.goal, weeklyRateKg: b.weekly_rate_kg, targetWeightKg: b.target_weight_kg ?? null, updatedAt: new Date(),
    };
    await tx.insert(profiles).values(row).onConflictDoUpdate({ target: profiles.userId, set: row });
    await tx.insert(weights).values({ userId, date: b.local_date, kg: b.weight_kg })
      .onConflictDoUpdate({ target: [weights.userId, weights.date], set: { kg: b.weight_kg } });
    const tRow = {
      userId, kcal: t.kcal, proteinG: t.protein_g, carbsG: t.carbs_g, fatG: t.fat_g,
      waterGlasses: t.water_glasses, fromDate: b.local_date,
    };
    await tx.insert(targets).values(tRow).onConflictDoUpdate({ target: [targets.userId, targets.fromDate], set: tRow });
  });
  return c.json({ target: t });
});

app.get("/v1/weights", zValidator("query", z.object({ from: z.iso.date() })), async (c) => {
  const { from } = c.req.valid("query");
  const rows = await withUser(db, c.get("userId"), (tx) =>
    Promise.all([
      tx.select({ date: weights.date, kg: weights.kg }).from(weights).where(gte(weights.date, from)).orderBy(weights.date),
      tx.select({ fromDate: targets.fromDate, kcal: targets.kcal }).from(targets).orderBy(targets.fromDate),
    ]));
  const [list, goals] = rows;
  // Cada peso lleva el máximo diario que quedó vigente ese día.
  return c.json({ weights: list.map((w) => ({ ...w, kcal: goals.findLast((g) => g.fromDate <= w.date)?.kcal ?? null })) });
});

/** Guarda el peso en el historial; si es el más reciente, recalcula la meta con él. */
app.post("/v1/weights", zValidator("json", WeightInput), async (c) => {
  const userId = c.get("userId");
  const { date, kg } = c.req.valid("json");
  // Sin fechas futuras; se admite hasta mañana UTC para tolerar husos horarios.
  if (date > new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)) return c.json({ error: "future_date" }, 400);
  const target = await withUser(db, userId, async (tx) => {
    await tx.insert(weights).values({ userId, date, kg }).onConflictDoUpdate({ target: [weights.userId, weights.date], set: { kg } });
    // Un peso con fecha anterior solo completa el historial: no cambia la meta vigente.
    const [latest] = await tx.select({ date: weights.date }).from(weights).orderBy(desc(weights.date)).limit(1);
    const [p] = await tx.select().from(profiles).limit(1);
    if (!p || latest!.date !== date) return null;
    const t = computeTargets({
      sex: p.sex as ProfileInput["sex"], birth_year: p.birthYear, height_cm: p.heightCm, weight_kg: kg,
      activity: p.activity as ProfileInput["activity"], goal: p.goal as ProfileInput["goal"], weekly_rate_kg: p.weeklyRateKg,
    });
    const tRow = {
      userId, kcal: t.kcal, proteinG: t.protein_g, carbsG: t.carbs_g, fatG: t.fat_g,
      waterGlasses: t.water_glasses, fromDate: date,
    };
    await tx.insert(targets).values(tRow).onConflictDoUpdate({ target: [targets.userId, targets.fromDate], set: tRow });
    return t;
  });
  return c.json({ ok: true, target });
});

/** Borrado de cuenta: elimina todos los datos del usuario en este servicio. */
app.delete("/v1/me", async (c) => {
  const userId = c.get("userId");
  await withUser(db, userId, async (tx) => {
    await tx.delete(weights).where(eq(weights.userId, userId));
    await tx.delete(targets).where(eq(targets.userId, userId));
    await tx.delete(profiles).where(eq(profiles.userId, userId));
  });
  return c.json({ ok: true });
});

app.get("/v1/export", async (c) => {
  const data = await withUser(db, c.get("userId"), async (tx) => ({
    profile: await tx.select().from(profiles),
    weights: await tx.select().from(weights),
    targets: await tx.select().from(targets),
  }));
  return c.json(data);
});

const port = Number(process.env.PORT ?? 4001);
serve({ fetch: app.fetch, port, hostname: process.env.HOST ?? "127.0.0.1" });
log.info({ service: "profile-svc", port }, "listening");
