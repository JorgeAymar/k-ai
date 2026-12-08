import { pgSchema, uuid, text, real, date, timestamp, boolean, smallint, index, unique } from "drizzle-orm/pg-core";
import { uuidv7 } from "uuidv7";
import { ownerOnly, userIdCol } from "./_rls";

export const mealLog = pgSchema("meal_log");

export const mealType = mealLog.enum("meal_type", ["breakfast", "lunch", "once", "dinner", "snack"]);
export const mealSource = mealLog.enum("meal_source", ["photo", "barcode", "search", "text", "manual"]);

export const meals = mealLog
  .table("meals", {
    id: uuid("id").primaryKey().$defaultFn(() => uuidv7()),
    userId: userIdCol(),
    eatenAt: timestamp("eaten_at", { withTimezone: true }).notNull(),
    localDate: date("local_date").notNull(), // día en la zona horaria del usuario
    type: mealType("type").notNull(),
    source: mealSource("source").notNull(),
    title: text("title").notNull(),
    photoKey: text("photo_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  }, (t) => [index("meals_user_day").on(t.userId, t.localDate), ownerOnly(t)])
  .enableRLS();

export const mealItems = mealLog
  .table("meal_items", {
    id: uuid("id").primaryKey().$defaultFn(() => uuidv7()),
    mealId: uuid("meal_id").notNull().references(() => meals.id, { onDelete: "cascade" }),
    userId: userIdCol(),
    name: text("name").notNull(),
    grams: real("grams").notNull(),
    kcal: real("kcal").notNull(),
    proteinG: real("protein_g").notNull(),
    carbsG: real("carbs_g").notNull(),
    fatG: real("fat_g").notNull(),
    foodRef: text("food_ref"),
    aiConfidence: real("ai_confidence"),
    userEdited: boolean("user_edited").notNull().default(false),
  }, (t) => [index("items_meal").on(t.mealId), ownerOnly(t)])
  .enableRLS();

export const water = mealLog
  .table("water", {
    userId: userIdCol(),
    localDate: date("local_date").notNull(),
    glasses: smallint("glasses").notNull().default(0),
  }, (t) => [unique("water_user_day").on(t.userId, t.localDate), ownerOnly(t)])
  .enableRLS();
