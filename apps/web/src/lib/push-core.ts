import type { DaySummary } from "@kai/contracts";
import { DEFAULT_LOCALE, fmt, getDictFor, INTL } from "@/i18n";
import { fmtInt } from "./format";

/**
 * Lógica pura de las notificaciones push (sin base de datos ni red), para poder probarla.
 * Dos franjas al día en la zona horaria de cada persona; el cron corre cada 5 min y cada franja se envía una vez.
 */
export type PushSlot = "morning" | "evening";
export type PushMessage = { title: string; body: string; url: string; tag: string };

const hourEnv = (v: string | undefined, def: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : def;
};
/** Hora local (0-23) de cada franja; se puede ajustar con PUSH_MORNING_HOUR / PUSH_EVENING_HOUR. */
export const slotHours = (env: Record<string, string | undefined> = process.env): Record<PushSlot, number> => ({
  morning: hourEnv(env.PUSH_MORNING_HOUR, 8),
  evening: hourEnv(env.PUSH_EVENING_HOUR, 20),
});

export const hourIn = (tz: string, d = new Date()) => {
  try {
    return Number(new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hourCycle: "h23" }).format(d));
  } catch { return -1; } // zona inválida: ninguna franja
};

/** Franja que toca ahora para esa zona horaria (entre :00 y :59 de la hora configurada), o null. */
export function slotFor(tz: string, now = new Date(), hours = slotHours()): PushSlot | null {
  const h = hourIn(tz, now);
  if (h === hours.morning) return "morning";
  if (h === hours.evening) return "evening";
  return null;
}

/** Columna de `users` donde se anota el último día enviado de cada franja. */
export const slotColumn = { morning: "lastPushMorningOn", evening: "lastPushEveningOn" } as const;

/** Texto de la notificación; `s` es el resumen de HOY (receta/meta por la mañana, avance por la noche). */
export function buildPushMessage(slot: PushSlot, s: DaySummary, name?: string | null): PushMessage {
  const first = name?.trim().split(/\s+/)[0] || null;
  const d = getDictFor(s.lang ?? DEFAULT_LOCALE).email;
  const n = (x: number) => fmtInt(x, INTL[s.lang ?? DEFAULT_LOCALE]);
  if (slot === "morning") {
    return {
      title: first ? fmt(d.push.morningTitleName, { name: first }) : d.push.morningTitle,
      body: s.streak > 1
        ? fmt(d.push.morningBodyStreak, { recipe: d.recipes[s.goal].title, kcal: n(s.kcalTarget), n: s.streak })
        : fmt(d.push.morningBody, { recipe: d.recipes[s.goal].title, kcal: n(s.kcalTarget) }),
      url: "/", tag: "kai-morning",
    };
  }
  return {
    title: first ? fmt(d.push.eveningTitleName, { name: first }) : d.push.eveningTitle,
    body: s.meals === 0
      ? fmt(d.push.eveningNone, { target: n(s.kcalTarget) })
      : fmt(d.push.eveningBody, { kcal: n(s.kcal), target: n(s.kcalTarget), water: s.waterGlasses, waterTarget: s.waterTarget }),
    url: "/", tag: "kai-evening",
  };
}

/** Config de envío push: hosts permitidos (solo servicios push conocidos) y tiempo máximo por envío. */
export const PUSH_CONFIG = {
  timeoutMs: 10_000,
  hosts: ["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"],
  hostSuffixes: [".push.apple.com", ".notify.windows.com"],
} as const;

/** Solo https y hosts de servicios push conocidos (evita que un usuario apunte el envío a un host arbitrario). */
export function isAllowedPushEndpoint(endpoint: string): boolean {
  let u: URL;
  try { u = new URL(endpoint); } catch { return false; }
  if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) return false;
  const h = u.hostname.toLowerCase();
  return (PUSH_CONFIG.hosts as readonly string[]).includes(h) || PUSH_CONFIG.hostSuffixes.some((s) => h.endsWith(s) && h.length > s.length);
}

export type SendResult = "ok" | "gone" | "error";
/** El cupo de la franja solo se conserva si al menos un dispositivo recibió el aviso; si no, se libera para reintentar. */
export const quotaAction = (results: SendResult[]): "keep" | "release" => (results.includes("ok") ? "keep" : "release");

/** Zona horaria IANA válida (incluye "UTC" y alias que `supportedValuesOf` no lista). */
export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz || tz.length > 100) return false;
  try { new Intl.DateTimeFormat("en", { timeZone: tz }); return true; } catch { return false; }
}
