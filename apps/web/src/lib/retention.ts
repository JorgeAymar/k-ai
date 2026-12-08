import "server-only";
import { lt, ne, sql } from "drizzle-orm";
import { db, authSchema } from "./db";
import { svc } from "./svc";
import { purgeAudit } from "./audit-db";
import { errorCode } from "./audit";

const { users, sessions, loginTokens, loginFailures } = authSchema;
export const PHOTO_RETENTION_DAYS = 30;

/**
 * Retención de fotos. Para cada usuario sin "forever" ("30d", y también "none" por si quedó alguna foto huérfana):
 * 1) meal-log-svc quita photo_key de sus comidas creadas hace más de 30 días;
 * 2) vision-svc borra sus fotos subidas antes de esa fecha (nunca la foto de perfil).
 * Cada llamada lleva el JWT interno del propio usuario: los servicios solo tocan sus filas/fotos (RLS + prefijo u/{id}/).
 */
export async function runPhotoRetention(now = new Date()) {
  const before = new Date(now.getTime() - PHOTO_RETENTION_DAYS * 86400_000).toISOString();
  const list = await db.select({ id: users.id, role: users.role }).from(users).where(ne(users.photoRetention, "forever"));
  let cleared = 0, deleted = 0, failed = 0;
  for (const u of list) {
    try {
      // Primero se quita la referencia (la comida deja de mostrar la foto) y luego se borra el archivo.
      cleared += (await svc<{ cleared: number }>(u, "meal_log", "/v1/photos/expire", { method: "POST", json: { before } })).cleared;
      deleted += (await svc<{ deleted: number }>(u, "vision", "/v1/photos/expire", { method: "POST", json: { before } })).deleted;
    } catch (err) {
      failed++;
      console.error("[K-AI] retención de fotos falló:", errorCode(err));
    }
  }
  return { users: list.length, cleared, deleted, failed };
}

/**
 * Limpieza de filas de acceso vencidas: sesiones expiradas y códigos de acceso de hace más de 2 días
 * (los límites por correo solo miran las últimas 24 h) y actividad más antigua que AUDIT_RETENTION_DAYS.
 */
export async function purgeExpiredAuthRows() {
  const s = await db.delete(sessions).where(lt(sessions.expiresAt, new Date())).returning({ id: sessions.id });
  const t = await db.delete(loginTokens).where(sql`${loginTokens.createdAt} < now() - interval '2 days'`).returning({ id: loginTokens.id });
  await db.delete(loginFailures).where(sql`${loginFailures.createdAt} < now() - interval '2 days'`);
  return { sessions: s.length, loginTokens: t.length, audit: await purgeAudit() };
}

/** Días que se conserva el historial del chat sin actividad (por updated_at). 0 = nunca se borra; por defecto 180. */
export const chatHistoryRetentionDays = () => {
  const raw = process.env.CHAT_HISTORY_RETENTION_DAYS;
  if (raw === undefined || raw.trim() === "") return 180;
  const n = Math.trunc(Number(raw));
  return Number.isFinite(n) && n >= 0 ? n : 180;
};

/** Borra las conversaciones sin actividad desde hace más de `days` días; sus mensajes caen por ON DELETE CASCADE. */
export async function purgeChatHistory(days = chatHistoryRetentionDays()): Promise<{ conversations: number }> {
  if (days <= 0) return { conversations: 0 };
  const r = await db.execute(sql`delete from auth.chat_conversations where updated_at < now() - make_interval(days => ${days}::int) returning id`);
  return { conversations: (r as unknown as { rows: unknown[] }).rows.length };
}
