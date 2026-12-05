import "server-only";
import { svc } from "./svc";
import { addDays, todayIn } from "./dates";
import type { User } from "./session";
import type { ProfileRes } from "./types";

export type Budget = {
  date: string; dailyLimit: number; dayConsumed: number;
  weekStart: string; weekEnd: string; weekLimit: number; weekConsumed: number;
  daysLeft: number;
  /** kcal/día recomendadas para cerrar la semana en el plan. Nunca supera `dailyLimit`. */
  perDayToStayOnTrack: number;
  /** kcal de la semana que quedarían sin usar aun comiendo el máximo diario cada día restante (vas por debajo del plan). */
  underPlanKcal: number;
};

/** Semana de lunes a domingo (en la zona horaria del usuario). */
export function weekRange(date: string) {
  const dow = new Date(`${date}T12:00:00Z`).getUTCDay(); // 0 = domingo
  const start = addDays(date, -((dow + 6) % 7));
  return { start, end: addDays(start, 6) };
}

/** Límite diario = meta de kcal; límite semanal = 7 × diario. */
export async function getBudget(user: User, date = todayIn(user.timezone)): Promise<Budget> {
  const { start, end } = weekRange(date);
  const today = todayIn(user.timezone);
  const [{ target }, stats] = await Promise.all([
    svc<ProfileRes>(user, "profile", "/v1/profile"),
    svc<{ days: { date: string; kcal: number }[] }>(user, "meal_log", `/v1/stats?from=${start}&to=${end}`),
  ]);
  const dailyLimit = target?.kcal ?? 2000;
  const weekLimit = dailyLimit * 7;
  const weekConsumed = stats.days.reduce((a, d) => a + d.kcal, 0);
  const dayConsumed = stats.days.find((d) => d.date === date)?.kcal ?? 0;
  // Días que quedan en la semana contando hoy (si se mira la semana actual).
  const ref = date === today ? today : date;
  const daysLeft = Math.max(1, Math.round((Date.parse(`${end}T12:00:00Z`) - Date.parse(`${ref}T12:00:00Z`)) / 86400000) + 1);
  const consumedBeforeRef = stats.days.filter((d) => d.date < ref).reduce((a, d) => a + d.kcal, 0);
  const remaining = weekLimit - consumedBeforeRef;
  // El máximo diario es un tope de salud: lo que no se comió antes NO se "recupera" comiendo de más.
  const perDayToStayOnTrack = Math.max(0, Math.min(dailyLimit, Math.round(remaining / daysLeft)));
  const underPlanKcal = Math.max(0, Math.round(remaining - dailyLimit * daysLeft));
  return { date, dailyLimit, dayConsumed, weekStart: start, weekEnd: end, weekLimit, weekConsumed, daysLeft, perDayToStayOnTrack, underPlanKcal };
}
