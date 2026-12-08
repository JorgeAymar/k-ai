import { z } from "zod";
import type { DaySummary } from "@kai/contracts";

/** Lógica pura del asistente nutricionista (sin red ni base de datos): validación, topes y contexto. */
/** Apagado por defecto: solo CHAT_ENABLED=true lo activa. */
export const chatEnabled = () => ["true", "1", "on"].includes((process.env.CHAT_ENABLED ?? "").trim().toLowerCase());

const posInt = (raw: string | undefined, def: number) => {
  const n = Number(raw);
  return raw !== undefined && raw.trim() !== "" && Number.isInteger(n) && n > 0 ? n : def;
};
/** Mensajes de chat por usuario y día local: MAX_CHAT_MESSAGES_PER_DAY (10) / _ADMIN (20). */
export const chatLimitFor = (role: "user" | "admin") =>
  role === "admin" ? posInt(process.env.MAX_CHAT_MESSAGES_PER_DAY_ADMIN, 20) : posInt(process.env.MAX_CHAT_MESSAGES_PER_DAY, 10);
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

/* ---- Historial de conversaciones (guardado en el servidor) ---- */
/** Activo por defecto; CHAT_HISTORY_ENABLED=false/0/off lo apaga (no se guarda nada y la interfaz lo oculta). Solo aplica si el chat está encendido. */
export const chatHistoryEnabled = () => chatEnabled() && !["false", "0", "off", "no"].includes((process.env.CHAT_HISTORY_ENABLED ?? "").trim().toLowerCase());
/** Conversaciones guardadas por persona: CHAT_HISTORY_MAX_CONVERSATIONS (100); al pasarse se borra la más antigua. */
export const chatHistoryMax = () => posInt(process.env.CHAT_HISTORY_MAX_CONVERSATIONS, 100);
export const CHAT_HISTORY_PAGE = 30;
export const MAX_STORED_CONTENT = 8000;
export const MAX_TITLE = 80;
export const AUTO_TITLE = 60;
export const MAX_STORED_SOURCES = 5;

export const ConversationId = z.uuid();
export const RenameBody = z.object({ title: z.string().trim().min(1).max(MAX_TITLE) });
/** Campos opcionales junto a los mensajes: conversationId (uuid) y redo (reenvío del último turno, no duplica el mensaje guardado). */
export function parseChatMeta(raw: unknown): { conversationId?: string; redo: boolean } | undefined {
  const r = z.object({ conversationId: z.uuid().optional(), redo: z.boolean().optional() }).safeParse(raw);
  return r.success ? { ...(r.data.conversationId ? { conversationId: r.data.conversationId } : {}), redo: !!r.data.redo } : undefined;
}
export const ListQuery = z.object({ page: z.coerce.number().int().min(1).max(1000).default(1) });

/** Título automático: primeros 60 caracteres del primer mensaje, sin saltos de línea ni espacios repetidos. */
export const chatTitle = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, AUTO_TITLE).trim();
export const clipContent = (text: string) => text.slice(0, MAX_STORED_CONTENT);

/** Fuentes de búsqueda web: solo título y enlace https (nunca la consulta ni el contenido de la página). */
export function cleanSources(raw: unknown): { title: string; url: string }[] {
  if (!Array.isArray(raw)) return [];
  const out: { title: string; url: string }[] = [];
  for (const x of raw) {
    const o = x as { title?: unknown; url?: unknown } | null;
    if (!o || typeof o.url !== "string" || !o.url.startsWith("https://") || o.url.length > 2000) continue;
    out.push({ title: String(typeof o.title === "string" && o.title ? o.title : o.url).slice(0, 120), url: o.url });
    if (out.length >= MAX_STORED_SOURCES) break;
  }
  return out;
}

/** Acumula el texto y las fuentes de la respuesta a partir de los eventos SSE (sin guardar nada más). */
export function createSseCollector() {
  let buf = ""; let text = ""; let sources: { title: string; url: string }[] = []; let errored = false; let done = false;
  const dec = new TextDecoder();
  return {
    push(chunk: Uint8Array) {
      buf += dec.decode(chunk, { stream: true });
      let i: number;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        const ev = buf.slice(0, i); buf = buf.slice(i + 2);
        const line = ev.split("\n").find((l) => l.startsWith("data:"));
        if (!line) continue;
        let j: { t?: string; v?: string; sources?: unknown };
        try { j = JSON.parse(line.slice(5).trim()); } catch { continue; }
        if (j.t === "delta" && typeof j.v === "string") text += j.v;
        else if (j.t === "search") sources = cleanSources(j.sources);
        else if (j.t === "error") errored = true;
        else if (j.t === "done") done = true;
      }
    },
    result: () => ({ text, sources, errored, done }),
  };
}
