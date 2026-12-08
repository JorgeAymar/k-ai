import { pgSchema, uuid, text, smallint, real, date, timestamp, unique, uniqueIndex } from "drizzle-orm/pg-core";
import { uuidv7 } from "uuidv7";
import { ownerOnly, userIdCol } from "./_rls";

export const profile = pgSchema("profile");

export const sex = profile.enum("sex", ["female", "male"]);
export const activity = profile.enum("activity", ["sedentary", "light", "moderate", "active", "very_active"]);
export const goal = profile.enum("goal", ["lose", "maintain", "gain"]);

export const profiles = profile
  .table("profiles", {
    userId: userIdCol().primaryKey(),
    sex: sex("sex").notNull(),
    birthYear: smallint("birth_year").notNull(),
    heightCm: real("height_cm").notNull(),
    activity: activity("activity").notNull(),
    goal: goal("goal").notNull(),
    weeklyRateKg: real("weekly_rate_kg").notNull().default(0.5),
    targetWeightKg: real("target_weight_kg"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  }, (t) => [ownerOnly(t)])
  .enableRLS();

export const weights = profile
  .table("weights", {
    id: uuid("id").primaryKey().$defaultFn(() => uuidv7()),
    userId: userIdCol(),
    date: date("date").notNull(),
    kg: real("kg").notNull(),
  }, (t) => [unique("weights_user_date").on(t.userId, t.date), ownerOnly(t)])
  .enableRLS();

export const targets = profile
  .table("targets", {
    id: uuid("id").primaryKey().$defaultFn(() => uuidv7()),
    userId: userIdCol(),
    kcal: smallint("kcal").notNull(),
    proteinG: smallint("protein_g").notNull(),
    carbsG: smallint("carbs_g").notNull(),
    fatG: smallint("fat_g").notNull(),
    waterGlasses: smallint("water_glasses").notNull().default(8),
    fromDate: date("from_date").notNull(),
  }, (t) => [uniqueIndex("targets_user_from").on(t.userId, t.fromDate), ownerOnly(t)])
  .enableRLS();
