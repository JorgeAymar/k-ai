/** Reglas puras de formularios y errores, compartidas entre pantallas y API (con pruebas unitarias). */
import { nowIn } from "./dates";

export type BodyField = "name" | "birth_year" | "height_cm" | "weight_kg" | "target_weight_kg";
export type BodyError = "name" | "age" | "year" | "height" | "weight";

/** Por qué un dato del onboarding no es válido (undefined = válido). El peso meta es opcional. */
export function bodyError(field: BodyField, v: string | number | undefined, year: number): BodyError | undefined {
  if (field === "name") return String(v ?? "").trim() ? undefined : "name";
  if (field === "target_weight_kg" && v === undefined) return undefined;
  const n = typeof v === "number" ? v : NaN;
  if (field === "birth_year") return n > year - 18 && n <= year ? "age" : n >= 1920 && n <= year - 18 ? undefined : "year";
  if (field === "height_cm") return n >= 120 && n <= 230 ? undefined : "height";
  return n >= 35 && n <= 300 ? undefined : "weight";
}

/** Error propio de nuestra API: su mensaje ya viene traducido y se puede mostrar. */
export class ApiError extends Error {}

/** Nunca se muestra el mensaje técnico del navegador ("Failed to fetch", "Load failed"). */
export function requestErrorMessage(e: unknown, msg: { offline: string; fallback: string }) {
  if (e instanceof ApiError) return e.message;
  return e instanceof TypeError ? msg.offline : msg.fallback; // fetch sin red rechaza con TypeError
}

export type When = { date: string; time: string };

/**
 * "Cuándo lo comiste" (opcional): sin datos → undefined (= ahora). Fecha/hora locales de la zona `tz`.
 * Se rechaza el formato no válido y el futuro (con 5 min de tolerancia de reloj).
 */
export function parseWhen(tz: string, date: unknown, time: unknown, now = new Date()): When | "invalid" | "future" | undefined {
  if (!date && !time) return undefined;
  if (typeof date !== "string" || typeof time !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return "invalid";
  const d = new Date(`${date}T12:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== date) return "invalid";
  const max = nowIn(tz, new Date(now.getTime() + 5 * 60_000));
  return `${date}T${time}` > `${max.date}T${max.time}` ? "future" : { date, time };
}

export const MEAL_TYPES = ["breakfast", "lunch", "once", "dinner", "snack"] as const;
export type MealType = (typeof MEAL_TYPES)[number];
/** Tipo de comida recibido de la URL o del formulario; cualquier otro valor se ignora. */
export const parseMealType = (v: unknown): MealType | undefined => MEAL_TYPES.find((m) => m === v);
