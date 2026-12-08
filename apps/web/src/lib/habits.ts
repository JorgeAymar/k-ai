import type { Habits } from "@kai/contracts";

/** Entrada mínima por día (ya en la zona horaria de la persona). Lógica pura: sin red ni base de datos. */
export type HabitMeal = { type: "breakfast" | "lunch" | "once" | "dinner" | "snack"; minutes: number; items: string[] };
export type HabitDay = { date: string; weekday: number; kcal: number; proteinG: number; carbsG: number; fatG: number; water: number; meals: HabitMeal[] };
export type HabitTargets = { kcal: number; waterGlasses: number };

const LATE_MIN = 22 * 60;
const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const median = (xs: number[]) => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)]!;
};
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const norm = (n: string) => n.trim().toLowerCase().replace(/\s+/g, " ");

/** Hábitos de la ventana (días con al menos una comida cuentan como "con datos"). */
export function computeHabits(
  days: HabitDay[], t: HabitTargets, weights: { date: string; kg: number }[] = [], weeklyRateKg?: number,
): Habits {
  const d = days.filter((x) => x.meals.length > 0);
  const n = d.length;
  const over = d.filter((x) => t.kcal && x.kcal > t.kcal * 1.1).length;
  const under = d.filter((x) => t.kcal && x.kcal < t.kcal * 0.7).length;

  const counts = new Map<string, { label: string; n: number }>();
  for (const day of d) for (const m of day.meals) for (const raw of m.items) {
    const k = norm(raw); if (!k) continue;
    const c = counts.get(k) ?? { label: raw.trim().slice(0, 60), n: 0 };
    c.n++; counts.set(k, c);
  }
  const topFoods = [...counts.values()].filter((c) => c.n >= 2).sort((a, b) => b.n - a.n || a.label.localeCompare(b.label)).slice(0, 5).map((c) => c.label);

  const firsts = d.map((x) => Math.min(...x.meals.map((m) => m.minutes)));
  const lasts = d.map((x) => Math.max(...x.meals.map((m) => m.minutes)));
  const lateDinners = d.filter((x) => x.meals.some((m) => m.type === "dinner" && m.minutes >= LATE_MIN)).length;

  // Un tipo de comida "se salta" si falta en más de la mitad de los días con datos (solo con 3+ días).
  const skipped = n < 3 ? [] : (["breakfast", "lunch", "once", "dinner"] as const)
    .filter((ty) => d.filter((x) => x.meals.some((m) => m.type === ty)).length < n / 2);

  const wk = d.filter((x) => x.weekday >= 1 && x.weekday <= 5).map((x) => x.kcal);
  const we = d.filter((x) => x.weekday === 0 || x.weekday === 6).map((x) => x.kcal);

  const w = [...weights].sort((a, b) => a.date.localeCompare(b.date));
  const wChange = w.length >= 2 ? Math.round((w[w.length - 1]!.kg - w[0]!.kg) * 10) / 10 : undefined;
  const fixed = (x: number) => Math.round(x * 10) / 10;

  return {
    windowDays: Math.min(14, Math.max(1, days.length)), daysWithData: n,
    avgKcal: Math.round(avg(d.map((x) => x.kcal))), daysOver: over, daysUnder: under,
    avgProteinG: Math.round(avg(d.map((x) => x.proteinG))), avgCarbsG: Math.round(avg(d.map((x) => x.carbsG))), avgFatG: Math.round(avg(d.map((x) => x.fatG))),
    avgWater: fixed(avg(d.map((x) => x.water))), lowWaterDays: d.filter((x) => t.waterGlasses && x.water < t.waterGlasses * 0.6).length,
    topFoods,
    ...(median(firsts) !== undefined ? { firstMeal: hhmm(median(firsts)!), lastMeal: hhmm(median(lasts)!) } : {}),
    lateDinners, skipped: [...skipped],
    ...(wk.length >= 2 && we.length >= 1 ? { weekdayAvgKcal: Math.round(avg(wk)), weekendAvgKcal: Math.round(avg(we)) } : {}),
    ...(wChange !== undefined ? { weightChangeKg: wChange } : {}),
    ...(weeklyRateKg !== undefined ? { weeklyRateKg } : {}),
  };
}
