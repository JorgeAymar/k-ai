import { z } from "zod";

/** Claims del JWT interno que `web` firma para los servicios. */
export const InternalClaims = z.object({
  sub: z.uuid(), // userId: la ÚNICA fuente de identidad en los servicios
  role: z.enum(["user", "admin"]),
});
export type InternalClaims = z.infer<typeof InternalClaims>;

export const Macros = z.object({
  kcal: z.number().nonnegative(),
  protein_g: z.number().nonnegative(),
  carbs_g: z.number().nonnegative(),
  fat_g: z.number().nonnegative(),
});
export type Macros = z.infer<typeof Macros>;

/** Lo que devuelve el modelo de visión: identifica, NO calcula calorías. */
export const VisionItem = z.object({
  name_es: z.string().min(1),
  name_en: z.string().min(1),
  grams: z.number().positive().max(3000),
  confidence: z.number().min(0).max(1),
  /** Estimación de la IA por 100 g. Solo se usa si la base nutricional no tiene el alimento. */
  est_100g: z.object({
    kcal: z.number().min(0).max(900), protein_g: z.number().min(0).max(100),
    carbs_g: z.number().min(0).max(100), fat_g: z.number().min(0).max(100),
  }).optional(),
});
export const VisionResult = z.object({
  items: z.array(VisionItem).max(20),
  notes: z.string().optional(),
});
export type VisionResult = z.infer<typeof VisionResult>;

export const MealType = z.enum(["breakfast", "lunch", "once", "dinner", "snack"]);
export const MealSource = z.enum(["photo", "barcode", "search", "text", "manual"]);

export const MealItemInput = Macros.extend({
  name: z.string().min(1).max(120),
  grams: z.number().positive().max(3000),
  food_ref: z.string().max(80).optional(),
  ai_confidence: z.number().min(0).max(1).optional(),
  user_edited: z.boolean().default(false),
});

/** Una foto solo puede asociarse a una comida si está en la carpeta del propio usuario (u/{userId}/). */
export const isOwnPhotoKey = (userId: string, key: string) => key.startsWith(`u/${userId}/`) && !key.includes("..");

export const MealInput = z.object({
  eaten_at: z.iso.datetime({ offset: true }),
  type: MealType,
  source: MealSource,
  title: z.string().max(120).optional(),
  photo_key: z.string().max(200).optional(),
  items: z.array(MealItemInput).min(1).max(30),
});
export type MealInput = z.infer<typeof MealInput>;

export const Goal = z.enum(["lose", "maintain", "gain"]);
export const Activity = z.enum(["sedentary", "light", "moderate", "active", "very_active"]);

export const ProfileInput = z.object({
  sex: z.enum(["female", "male"]),
  // Solo +18. El tope se evalúa en cada validación (no al cargar el módulo): un proceso que sigue vivo
  // al cambiar de año debe aplicar el año nuevo.
  birth_year: z.number().int().min(1900).refine((y) => y <= new Date().getFullYear() - 18, { message: "Debes tener al menos 18 años" }),
  height_cm: z.number().min(120).max(230),
  weight_kg: z.number().min(35).max(300),
  activity: Activity,
  goal: Goal,
  weekly_rate_kg: z.number().min(0).max(1), // máx 1 kg/semana
});
export type ProfileInput = z.infer<typeof ProfileInput>;

export const PhotoRetention = z.enum(["none", "30d", "forever"]);

export const ProfileUpsert = ProfileInput.extend({
  target_weight_kg: z.number().min(35).max(300).optional(),
  local_date: z.iso.date(),
});
export type ProfileUpsert = z.infer<typeof ProfileUpsert>;

export const WeightInput = z.object({ date: z.iso.date(), kg: z.number().min(35).max(300) });

/** Un alimento resuelto con sus macros por gramo (para recalcular al editar). */
export const ResolvedItem = z.object({
  name: z.string(),
  name_en: z.string(),
  grams: z.number().positive(),
  confidence: z.number().min(0).max(1),
  food_ref: z.string().optional(),
  per_g: z.object({ kcal: z.number(), protein_g: z.number(), carbs_g: z.number(), fat_g: z.number() }),
  /** true = calorías estimadas por la IA (el alimento no está en la base nutricional). */
  estimated: z.boolean().optional(),
});
export type ResolvedItem = z.infer<typeof ResolvedItem>;

export const MealCreate = MealInput.extend({ local_date: z.iso.date() });
export type MealCreate = z.infer<typeof MealCreate>;

export * from "./targets";
export * from "./digest";
