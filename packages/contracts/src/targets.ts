import type { ProfileInput } from "./index";

const ACTIVITY = { sedentary: 1.2, light: 1.375, moderate: 1.55, active: 1.725, very_active: 1.9 } as const;
const KCAL_PER_KG = 7700;
/** Mínimos seguros: nunca proponer menos que esto. */
export const MIN_KCAL = { female: 1200, male: 1500 } as const;

export type Targets = { kcal: number; protein_g: number; carbs_g: number; fat_g: number; water_glasses: number };

/** BMR Mifflin-St Jeor → TDEE → ajuste por objetivo → reparto de macros. */
export function computeTargets(p: ProfileInput, now = new Date()): Targets {
  const age = now.getFullYear() - p.birth_year;
  const bmr = 10 * p.weight_kg + 6.25 * p.height_cm - 5 * age + (p.sex === "male" ? 5 : -161);
  const tdee = bmr * ACTIVITY[p.activity];
  const delta = (Math.min(p.weekly_rate_kg, 1) * KCAL_PER_KG) / 7;
  let kcal = p.goal === "lose" ? tdee - delta : p.goal === "gain" ? tdee + delta * 0.5 : tdee;
  kcal = Math.max(Math.round(kcal / 10) * 10, MIN_KCAL[p.sex]);
  // Proteína 1.8 g/kg (2.0 si gana), grasa 25 %, resto carbohidratos.
  const protein_g = Math.round(p.weight_kg * (p.goal === "gain" ? 2 : 1.8));
  const fat_g = Math.round((kcal * 0.25) / 9);
  const carbs_g = Math.max(0, Math.round((kcal - protein_g * 4 - fat_g * 9) / 4));
  return { kcal, protein_g, carbs_g, fat_g, water_glasses: 8 };
}
