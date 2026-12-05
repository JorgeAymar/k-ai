import { z } from "zod";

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
});
export type DaySummary = z.infer<typeof DaySummary>;

export const DailyTips = z.object({
  headline: z.string().min(3).max(120),
  tips: z.array(z.string().min(5).max(280)).min(1).max(4),
});
export type DailyTips = z.infer<typeof DailyTips>;
