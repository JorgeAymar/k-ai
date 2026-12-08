import { z } from "zod";

/** Perfil compacto de hábitos de los últimos días (solo números y nombres de alimentos; sin datos personales). */
export const Habits = z.object({
  windowDays: z.number().int().min(1).max(14),
  daysWithData: z.number().int().min(0).max(14),
  avgKcal: z.number().min(0).max(20000), daysOver: z.number().int().min(0).max(14), daysUnder: z.number().int().min(0).max(14),
  avgProteinG: z.number().min(0).max(1000), avgCarbsG: z.number().min(0).max(2000), avgFatG: z.number().min(0).max(1000),
  avgWater: z.number().min(0).max(40), lowWaterDays: z.number().int().min(0).max(14),
  topFoods: z.array(z.string().max(60)).max(5),
  /** Hora típica (HH:MM, mediana) de la primera y la última comida. */
  firstMeal: z.string().max(5).optional(), lastMeal: z.string().max(5).optional(),
  lateDinners: z.number().int().min(0).max(14),
  skipped: z.array(z.enum(["breakfast", "lunch", "once", "dinner"])).max(4),
  weekdayAvgKcal: z.number().min(0).max(20000).optional(), weekendAvgKcal: z.number().min(0).max(20000).optional(),
  weightChangeKg: z.number().min(-200).max(200).optional(),
  weeklyRateKg: z.number().min(-5).max(5).optional(),
});
export type Habits = z.infer<typeof Habits>;

/** Resumen agregado del día (sin datos personales) que se envía a la IA para generar recomendaciones. */
export const DaySummary = z.object({
  goal: z.enum(["lose", "maintain", "gain"]),
  kcal: z.number().min(0).max(20000), kcalTarget: z.number().min(800).max(6000),
  proteinG: z.number().min(0).max(1000), proteinTarget: z.number().min(0).max(1000),
  carbsG: z.number().min(0).max(2000), carbsTarget: z.number().min(0).max(2000),
  fatG: z.number().min(0).max(1000), fatTarget: z.number().min(0).max(1000),
  waterGlasses: z.number().int().min(0).max(40), waterTarget: z.number().int().min(0).max(40),
  meals: z.number().int().min(0).max(30),
  weekKcal: z.number().min(0).max(140000), weekLimit: z.number().min(0).max(42000), daysLeft: z.number().int().min(1).max(7),
  streak: z.number().int().min(0).max(10000),
  /** Idioma en que la IA debe escribir el titular y las recomendaciones (por defecto es). */
  lang: z.enum(["es", "en", "pt"]).optional(),
  /** Hábitos de los últimos 7 días (opcional: los llamadores antiguos siguen siendo válidos). */
  habits: Habits.optional(),
  /** "evening": correo de la noche (avance de HOY). Sin valor: resumen de AYER por la mañana. */
  moment: z.enum(["morning", "evening"]).optional(),
  /** Últimos 3 días, del más antiguo al más reciente; `partial` = hoy aún en curso. */
  recent: z.array(z.object({
    date: z.string().max(10), partial: z.boolean(), logged: z.boolean(),
    kcal: z.number().min(0), proteinG: z.number().min(0), carbsG: z.number().min(0), fatG: z.number().min(0), water: z.number().min(0), meals: z.number().int().min(0),
  })).max(3).optional(),
  /** Promedios solo de días completos con registro. */
  recentAvg: z.object({ daysWithData: z.number().int().min(0).max(3), completeDays: z.number().int().min(0).max(3), kcal: z.number(), proteinG: z.number(), carbsG: z.number(), fatG: z.number(), water: z.number() }).optional(),
  /** Comidas registradas en el día, por tipo (solo conteos). */
  mealsByType: z.object({ breakfast: z.number().int().min(0), lunch: z.number().int().min(0), once: z.number().int().min(0), dinner: z.number().int().min(0), snack: z.number().int().min(0) }).optional(),
});
export type DaySummary = z.infer<typeof DaySummary>;

/** Receta saludable del día, pensada para el objetivo del perfil (bajar, mantener o subir). */
export const Recipe = z.object({
  title: z.string().min(3).max(80),
  minutes: z.number().int().min(1).max(120),
  kcal: z.number().int().min(50).max(1500),
  ingredients: z.array(z.string().min(2).max(120)).min(2).max(10),
  steps: z.array(z.string().min(5).max(240)).min(1).max(6),
});
export type Recipe = z.infer<typeof Recipe>;

export const DailyTips = z.object({
  headline: z.string().min(3).max(120),
  tips: z.array(z.string().min(5).max(280)).min(1).max(4),
  recipe: Recipe.optional(),
  /** Sugerencias de comida (platos y porciones), además de la receta. */
  foods: z.array(z.string().min(5).max(280)).max(4).optional(),
  /** Actividades suaves con duración; nunca como compensación por lo comido. */
  exercise: z.array(z.string().min(5).max(280)).max(3).optional(),
  /** true si los consejos los escribió la IA; false si son el respaldo por reglas (lo agrega el servicio/web). */
  ai: z.boolean().optional(),
});
export type DailyTips = z.infer<typeof DailyTips>;
