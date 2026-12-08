/** Fechas en la zona horaria del usuario (el "día" de comidas es local, no UTC). */
export function todayIn(tz: string, d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}
export function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function timeIn(tz: string, d: Date | string, tag = "es-CL") {
  return new Intl.DateTimeFormat(tag, { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(d));
}
/**
 * "Hoy", "Ayer" o la fecha larga. Pasa `l` con los textos del idioma (t.common.today / t.common.yesterday)
 * y su etiqueta Intl; sin `l` usa español.
 */
export function dayLabel(iso: string, today: string, l: { tag: string; today: string; yesterday: string } = { tag: "es-CL", today: "Hoy", yesterday: "Ayer" }) {
  if (iso === today) return l.today;
  if (iso === addDays(today, -1)) return l.yesterday;
  const s = new Intl.DateTimeFormat(l.tag, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" })
    .format(new Date(`${iso}T12:00:00Z`));
  return s.charAt(0).toUpperCase() + s.slice(1);
}
/** Offset ISO (ej. -06:00) de una zona horaria en un instante dado. */
export function offsetIn(tz: string, d = new Date()) {
  const p = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(d);
  const v = p.find((x) => x.type === "timeZoneName")?.value ?? "GMT";
  return v === "GMT" ? "+00:00" : v.replace("GMT", "");
}
const offsetMinutes = (off: string) => {
  const m = /^([+-])(\d{2}):(\d{2})$/.exec(off);
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
};
/**
 * Convierte fecha y hora locales (en la zona `tz`) a ISO con el offset vigente EN ESE INSTANTE,
 * no al mediodía: en días de cambio de horario la diferencia es de una hora.
 */
export function zonedIso(tz: string, date: string, time: string) {
  const naive = Date.parse(`${date}T${time}:00Z`);
  let off = offsetIn(tz, new Date(naive));
  // Dos pasadas: el offset depende del instante real, que depende del offset.
  for (let i = 0; i < 2; i++) off = offsetIn(tz, new Date(naive - offsetMinutes(off) * 60000));
  return `${date}T${time}:00${off}`;
}
/** Fecha (YYYY-MM-DD) y hora (HH:mm) actuales en la zona del usuario. */
export function nowIn(tz: string, d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}
/** Inicio (minutos desde 00:00, hora local) de cada tipo de comida; única fuente de la deducción por hora. */
export const MEAL_START_MIN = { lunch: 11 * 60, once: 16 * 60 + 30, dinner: 19 * 60 + 30, snack: 22 * 60 } as const;
export function mealTypeFor(hour: number, minute = 0) {
  const m = hour * 60 + minute;
  return m < MEAL_START_MIN.lunch ? "breakfast" : m < MEAL_START_MIN.once ? "lunch"
    : m < MEAL_START_MIN.dinner ? "once" : m < MEAL_START_MIN.snack ? "dinner" : "snack";
}
