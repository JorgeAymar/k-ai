import "server-only";
import { and, count, desc, eq, ilike, inArray, ne, sql } from "drizzle-orm";
import { db, authSchema } from "./db";
import { CHAT_HISTORY_PAGE, chatHistoryMax, chatTitle, clipContent } from "./chat";

/**
 * Historial del asistente en el servidor. Todas las consultas van acotadas por user_id (una persona nunca ve ni toca lo de otra).
 * Solo texto: la imagen nunca se guarda (had_photo solo marca que hubo foto). Nada de esto va al registro de actividad.
 */
const { chatConversations: conv, chatMessages: msg } = authSchema;

export class HistoryNotFound extends Error {}

/** ¿La conversación es de esta persona? */
export async function ownsConversation(userId: string, id: string): Promise<boolean> {
  const [r] = await db.select({ id: conv.id }).from(conv).where(and(eq(conv.id, id), eq(conv.userId, userId))).limit(1);
  return !!r;
}

/** Borra las conversaciones más antiguas que pasen el tope por persona. Devuelve cuántas borró. */
export async function enforceCap(userId: string, max = chatHistoryMax()): Promise<number> {
  const [c] = await db.select({ n: count() }).from(conv).where(eq(conv.userId, userId));
  const over = Number(c?.n ?? 0) - max;
  if (over <= 0) return 0;
  const old = await db.select({ id: conv.id }).from(conv).where(eq(conv.userId, userId)).orderBy(conv.updatedAt).limit(over);
  if (!old.length) return 0;
  await db.delete(conv).where(and(eq(conv.userId, userId), inArray(conv.id, old.map((r) => r.id))));
  return old.length;
}

/** Guarda el mensaje del usuario (antes de llamar al modelo). Crea la conversación si no hay id. Con `redo` reemplaza la respuesta anterior en vez de duplicar el mensaje. */
export async function startTurn(userId: string, o: { conversationId?: string; content: string; hadPhoto: boolean; redo?: boolean }): Promise<string> {
  const content = clipContent(o.content);
  let id = o.conversationId;
  if (id) {
    if (!(await ownsConversation(userId, id))) throw new HistoryNotFound();
    if (o.redo) {
      // Regenerar: se quita la respuesta anterior; si el mensaje del usuario ya está guardado, no se duplica.
      const lastOf = async () => (await db.select({ id: msg.id, role: msg.role, content: msg.content }).from(msg).where(and(eq(msg.conversationId, id!), eq(msg.userId, userId))).orderBy(desc(msg.createdAt), desc(msg.id)).limit(1))[0];
      let last = await lastOf();
      if (last?.role === "assistant") {
        await db.delete(msg).where(and(eq(msg.id, last.id), eq(msg.userId, userId)));
        await db.update(conv).set({ messageCount: sql`greatest(${conv.messageCount} - 1, 0)`, updatedAt: new Date() }).where(and(eq(conv.id, id), eq(conv.userId, userId)));
        last = await lastOf();
      }
      if (last?.role === "user" && last.content === content) return id;
    }
  }
  const now = new Date();
  if (!id) {
    const [c] = await db.insert(conv).values({ userId, title: chatTitle(content) || "…", createdAt: now, updatedAt: now }).returning({ id: conv.id });
    id = c!.id;
    await enforceCap(userId);
  }
  await db.insert(msg).values({ conversationId: id, userId, role: "user", content, hadPhoto: o.hadPhoto, createdAt: now });
  await db.update(conv).set({ messageCount: sql`${conv.messageCount} + 1`, updatedAt: now }).where(and(eq(conv.id, id), eq(conv.userId, userId)));
  return id;
}

/** Guarda la respuesta del asistente (completa o parcial si la persona pulsó Detener). */
export async function saveAssistant(userId: string, conversationId: string, text: string, sources: { title: string; url: string }[]): Promise<boolean> {
  const content = clipContent(text).trim();
  if (!content) return false;
  const now = new Date();
  await db.insert(msg).values({ conversationId, userId, role: "assistant", content, hadPhoto: false, sources: sources.length ? sources : null, createdAt: now });
  await db.update(conv).set({ messageCount: sql`${conv.messageCount} + 1`, updatedAt: now }).where(and(eq(conv.id, conversationId), eq(conv.userId, userId)));
  return true;
}

export async function listConversations(userId: string, page = 1) {
  const rows = await db.select({ id: conv.id, title: conv.title, updatedAt: conv.updatedAt, messageCount: conv.messageCount }).from(conv)
    .where(eq(conv.userId, userId)).orderBy(desc(conv.updatedAt), desc(conv.id)).limit(CHAT_HISTORY_PAGE + 1).offset((page - 1) * CHAT_HISTORY_PAGE);
  return { items: rows.slice(0, CHAT_HISTORY_PAGE), hasMore: rows.length > CHAT_HISTORY_PAGE, page };
}

export async function getConversation(userId: string, id: string) {
  const [c] = await db.select({ id: conv.id, title: conv.title, updatedAt: conv.updatedAt }).from(conv).where(and(eq(conv.id, id), eq(conv.userId, userId))).limit(1);
  if (!c) return null;
  const messages = await db.select({ id: msg.id, role: msg.role, content: msg.content, hadPhoto: msg.hadPhoto, sources: msg.sources, createdAt: msg.createdAt }).from(msg)
    .where(and(eq(msg.conversationId, id), eq(msg.userId, userId))).orderBy(msg.createdAt, msg.id);
  return { ...c, messages };
}

/** Mensajes guardados de ESTA persona que contienen el texto (para el asistente); sin la conversación abierta. */
export async function searchMessages(userId: string, query: string, excludeId?: string) {
  const like = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
  return db.select({ role: msg.role, content: msg.content, createdAt: msg.createdAt }).from(msg)
    .where(and(eq(msg.userId, userId), ilike(msg.content, like), ...(excludeId ? [ne(msg.conversationId, excludeId)] : [])))
    .orderBy(desc(msg.createdAt)).limit(8);
}

export async function renameConversation(userId: string, id: string, title: string): Promise<boolean> {
  const r = await db.update(conv).set({ title }).where(and(eq(conv.id, id), eq(conv.userId, userId))).returning({ id: conv.id });
  return r.length > 0;
}

export async function deleteConversation(userId: string, id: string): Promise<boolean> {
  const r = await db.delete(conv).where(and(eq(conv.id, id), eq(conv.userId, userId))).returning({ id: conv.id });
  return r.length > 0;
}

export async function clearHistory(userId: string): Promise<number> {
  const r = await db.delete(conv).where(eq(conv.userId, userId)).returning({ id: conv.id });
  return r.length;
}

/** Tope de peticiones al historial por persona y minuto (en memoria; basta para una sola instancia). */
const hits = new Map<string, number[]>();
export const HISTORY_RATE = 60;
export function historyRateOk(userId: string, now = Date.now()): boolean {
  const recent = (hits.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= HISTORY_RATE) { hits.set(userId, recent); return false; }
  recent.push(now); hits.set(userId, recent);
  return true;
}
