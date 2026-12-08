import { NextResponse } from "next/server";
import { desc, eq, sql } from "drizzle-orm";
import { getUser } from "@/lib/session";
import { audit, errorCode } from "@/lib/audit";
import { db, authSchema } from "@/lib/db";
import { svc } from "@/lib/svc";
import { getI18n } from "@/i18n/server";

/** Exporta todos los datos del usuario (derecho de acceso/portabilidad). */
export async function GET() {
  const user = await getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { t } = await getI18n();
  const [profile, meals] = await Promise.all([svc(user, "profile", "/v1/export"), svc(user, "meal_log", "/v1/export")])
    .catch(async (e) => { await audit(user.id, "export", undefined, { outcome: "error", meta: { error: errorCode(e) } }); throw e; });
  await audit(user.id, "export");
  const l = authSchema.auditLog;
  const activity = await db.select({
    at: l.at, action: l.action, outcome: l.outcome, source: l.source, request_id: l.requestId, target: l.target, meta: l.meta, ip_hash: l.ipHash,
  }).from(l).where(eq(l.actorId, user.id)).orderBy(desc(l.at));
  // Dispositivos con notificaciones: solo cuántos y desde cuándo (endpoint y claves de envío no se exportan).
  const devices = await db.select({ created_at: authSchema.pushSubscriptions.createdAt, user_agent: authSchema.pushSubscriptions.userAgent })
    .from(authSchema.pushSubscriptions).where(eq(authSchema.pushSubscriptions.userId, user.id));
  // Historial del asistente: conversaciones y mensajes (sin fotos: nunca se guardan).
  const chatRes = await db.execute(sql`select c.id, c.title, c.created_at, c.updated_at,
      coalesce((select json_agg(json_build_object('id', m.id, 'role', m.role, 'content', m.content, 'had_photo', m.had_photo, 'sources', m.sources, 'created_at', m.created_at) order by m.created_at, m.id)
        from auth.chat_messages m where m.conversation_id = c.id), '[]'::json) as messages
    from auth.chat_conversations c where c.user_id = ${user.id}::uuid order by c.updated_at desc`);
  const chat = (chatRes as unknown as { rows: unknown[] }).rows;
  const body = JSON.stringify({
    exported_at: new Date().toISOString(),
    account: { email: user.email, name: user.name, timezone: user.timezone, created_at: user.createdAt, consent_version: user.consentVersion, photo_retention: user.photoRetention, push_devices: devices },
    profile, meals, chat_conversations: chat, activity,
  }, null, 2);
  return new Response(body, { headers: {
    "content-type": "application/json", "content-disposition": `attachment; filename="${t.log.api.exportFile}-${new Date().toISOString().slice(0, 10)}.json"`,
  } });
}
