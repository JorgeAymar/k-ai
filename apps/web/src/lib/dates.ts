/** Fechas en la zona horaria del usuario (el "día" de comidas es local, no UTC). */
export function todayIn(tz: string, d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
export function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function timeIn(tz: string, d: Date | string) {
  return new Intl.DateTimeFormat("es-MX", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(d));
}
export function dayLabel(iso: string, today: string) {
  if (iso === today) return "Hoy";
  if (iso === addDays(today, -1)) return "Ayer";
  const s = new Intl.DateTimeFormat("es-MX", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
    .format(new Date(`${iso}T12:00:00Z`));
  return s.charAt(0).toUpperCase() + s.slice(1);
}
/** Offset ISO (ej. -06:00) de una zona horaria en una fecha dada. */
export function offsetIn(tz: string, d = new Date()) {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(d);
  const v = p.find((x) => x.type === "timeZoneName")?.value ?? "GMT";
  return v === "GMT" ? "+00:00" : v.replace("GMT", "");
}
export const MEAL_LABEL = { breakfast: "Desayuno", lunch: "Almuerzo", dinner: "Cena", snack: "Snack" } as const;
export function mealTypeFor(hour: number) {
  return hour < 11 ? "breakfast" : hour < 16 ? "lunch" : hour < 22 ? "dinner" : "snack";
}
