import { pgSchema, uuid, text, jsonb, timestamp, unique } from "drizzle-orm/pg-core";
import { uuidv7 } from "uuidv7";

/** Caché de alimentos públicos (USDA / Open Food Facts). Sin datos de usuarios. */
export const nutrition = pgSchema("nutrition");
export const foodSource = nutrition.enum("food_source", ["usda", "off", "custom"]);

export const foodsCache = nutrition.table("foods_cache", {
  id: uuid("id").primaryKey().$defaultFn(() => uuidv7()),
  source: foodSource("source").notNull(),
  externalId: text("external_id").notNull(),
  name: text("name").notNull(),
  per100g: jsonb("per100g").$type<{ kcal: number; protein_g: number; carbs_g: number; fat_g: number }>().notNull(),
  fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [unique("foods_source_ext").on(t.source, t.externalId)]);
