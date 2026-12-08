import { z } from "zod";
import type { DaySummary } from "@kai/contracts";

/** Lógica pura del asistente nutricionista (sin red ni base de datos): validación, topes y contexto. */
/** Apagado por defecto: solo CHAT_ENABLED=true lo activa. */
export const chatEnabled = () => ["true", "1", "on"].includes((process.env.CHAT_ENABLED ?? "").trim().toLowerCase());

const posInt = (raw: string | undefined, def: number) => {
  const n = Number(raw);
  return raw !== undefined && raw.trim() !== "" && Number.isInteger(n) && n > 0 ? n : def;
};
/** Mensajes de chat por usuario y día local: MAX_CHAT_MESSAGES_PER_DAY (20) / _ADMIN (50). */
export const chatLimitFor = (role: "user" | "admin") =>
  role === "admin" ? posInt(process.env.MAX_CHAT_MESSAGES_PER_DAY_ADMIN, 50) : posInt(process.env.MAX_CHAT_MESSAGES_PER_DAY, 20);
export const chatLimitReached = (used: number, limit: number) => used >= limit;

export const MAX_CHAT_IMAGE_BYTES = 6 * 1024 * 1024;

export const ChatMessages = z.array(z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().trim().min(1).max(500),
})).min(1).max(10).refine((m) => m.at(-1)?.role === "user");

/** Cuerpo JSON o campo `payload` del multipart → mensajes validados, o undefined. */
export function parseChatMessages(raw: unknown) {
  const r = z.object({ messages: ChatMessages }).safeParse(raw);
  return r.success ? r.data.messages : undefined;
}

/** Contexto que se envía a la IA: solo números y nombres de alimentos, armado en el servidor (nunca viene del cliente). */
export function toChatContext(s: DaySummary, weight: { date: string; kg: number } | null) {
  return {
    ...(s.habits ? { habits: s.habits } : {}),
    goal: s.goal,
    targets: { kcal: s.kcalTarget, proteinG: s.proteinTarget, carbsG: s.carbsTarget, fatG: s.fatTarget, waterGlasses: s.waterTarget },
    weight: weight ? { kg: weight.kg, date: weight.date } : null,
    todaySummary: {
      kcal: s.kcal, kcalLeft: s.kcalTarget - s.kcal, meals: s.meals, proteinG: s.proteinG, carbsG: s.carbsG, fatG: s.fatG,
      waterGlasses: s.waterGlasses, weekKcal: s.weekKcal, weekLimit: s.weekLimit, daysLeft: s.daysLeft, streak: s.streak,
    },
  };
}
