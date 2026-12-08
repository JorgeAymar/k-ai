import "server-only";
import { and, count, eq, gte } from "drizzle-orm";
import { db, authSchema } from "./db";
import { svc } from "./svc";
import { summaryFor } from "./digest";
import { todayIn } from "./dates";
import { dayStartIso } from "./photo-quota";
import { toChatContext } from "./chat";
import type { User } from "./session";
import type { ProfileRes } from "./types";

/** Contexto del asistente: resumen de HOY + hábitos de 7 días + peso, desde los servicios con el JWT del propio usuario. */
export async function buildChatContext(user: User) {
  const [s, p] = await Promise.all([
    summaryFor(user, todayIn(user.timezone)).catch(() => null),
    svc<ProfileRes>(user, "profile", "/v1/profile").catch(() => null),
  ]);
  return s ? toChatContext(s, p?.weight ?? null) : {};
}

/** Mensajes de chat aceptados hoy (día local), contados del registro de actividad (índice actor+fecha). */
export async function chatMessagesToday(user: Pick<User, "id" | "timezone">): Promise<number> {
  const { auditLog } = authSchema;
  const [r] = await db.select({ n: count() }).from(auditLog).where(and(
    eq(auditLog.actorId, user.id), eq(auditLog.action, "chat_message"), eq(auditLog.outcome, "ok"),
    gte(auditLog.at, new Date(dayStartIso(user.timezone))),
  ));
  return Number(r?.n ?? 0);
}
