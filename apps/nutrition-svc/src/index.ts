import { serve } from "@hono/node-server";
import { zValidator } from "@hono/zod-validator";
import { createService, requireUser, log } from "@kai/service-kit";
import { createDb, and, eq } from "@kai/db";
import * as schema from "@kai/db/schema/nutrition";
import { z } from "zod";
import { lookupLocal, searchLocal, type Per100 } from "./foods";

const { foodsCache } = schema;
const db = createDb(process.env.DATABASE_URL_NUTRITION!, schema);
const USDA_KEY = process.env.USDA_API_KEY || "DEMO_KEY";
const USDA_URL = process.env.USDA_API_URL || "https://api.nal.usda.gov/fdc/v1/foods/search";
const USDA_TIMEOUT_MS = Number(process.env.USDA_TIMEOUT_MS) || 5000;
const app = createService("nutrition-svc");
app.use("/v1/*", requireUser);

const norm = (s: string) => s.toLowerCase().trim().replace(/\s+/g, " ");

/** USDA FoodData Central. Solo se envía el NOMBRE del alimento, nunca datos del usuario. */
async function lookupUsda(name: string): Promise<{ ref: string; per100: Per100 } | null> {
  const key = `q:${norm(name)}`;
  const [cached] = await db.select().from(foodsCache).where(and(eq(foodsCache.source, "usda"), eq(foodsCache.externalId, key)));
  if (cached) return { ref: `usda:${cached.name}`, per100: cached.per100g };
  try {
    const url = new URL(USDA_URL);
    url.search = new URLSearchParams({ query: name, pageSize: "3", dataType: "Foundation,SR Legacy,Survey (FNDDS)", api_key: USDA_KEY }).toString();
    const res = await fetch(url, { signal: AbortSignal.timeout(USDA_TIMEOUT_MS) });
    if (!res.ok) return null;
    const data = (await res.json()) as { foods?: { fdcId: number; foodNutrients: { nutrientId: number; value: number }[] }[] };
    const food = data.foods?.[0];
    if (!food) return null;
    const n = (id: number) => food.foodNutrients.find((x) => x.nutrientId === id)?.value ?? 0;
    const per100 = { kcal: n(1008) || n(2047) || n(2048), protein_g: n(1003), carbs_g: n(1005), fat_g: n(1004) };
    if (!per100.kcal) return null;
    await db.insert(foodsCache).values({ source: "usda", externalId: key, name: String(food.fdcId), per100g: per100 }).onConflictDoNothing();
    return { ref: `usda:${food.fdcId}`, per100 };
  } catch {
    return null;
  }
}

const ResolveBody = z.object({
  items: z.array(z.object({ name_en: z.string().min(1).max(100), name_es: z.string().max(100).optional() })).min(1).max(20),
});

/** Devuelve macros por gramo para cada alimento. */
app.post("/v1/resolve", zValidator("json", ResolveBody), async (c) => {
  const out = await Promise.all(c.req.valid("json").items.map(async (it) => {
    const local = lookupLocal(it.name_en) ?? (it.name_es ? lookupLocal(it.name_es) : null);
    const hit = local ?? (await lookupUsda(it.name_en));
    if (!hit) return { found: false as const };
    const p = hit.per100;
    return {
      found: true as const, food_ref: hit.ref,
      per_g: { kcal: p.kcal / 100, protein_g: p.protein_g / 100, carbs_g: p.carbs_g / 100, fat_g: p.fat_g / 100 },
    };
  }));
  return c.json({ items: out });
});

app.get("/v1/search", zValidator("query", z.object({ q: z.string().min(2).max(60) })), (c) =>
  c.json({ results: searchLocal(c.req.valid("query").q) }));

const port = Number(process.env.PORT ?? 4004);
serve({ fetch: app.fetch, port, hostname: process.env.HOST ?? "127.0.0.1" });
log.info({ service: "nutrition-svc", port }, "listening");
