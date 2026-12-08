import "server-only";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { setVapidDetails, sendNotification } from "web-push";
import { db, authSchema } from "./db";
import { audit, errorCode } from "./audit";
import { todayIn } from "./dates";
import { summaryFor } from "./digest";
import { PUSH_CONFIG, buildPushMessage, isAllowedPushEndpoint, quotaAction, slotColumn, slotFor, type PushSlot, type SendResult } from "./push-core";

const { users, pushSubscriptions: subs } = authSchema;

/**
 * Claves VAPID solo desde el entorno (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT). Nunca se registran.
 * Sin ellas las notificaciones quedan desactivadas (la app sigue funcionando).
 */
export const vapidPublicKey = () => process.env.VAPID_PUBLIC_KEY || null;
function vapidReady() {
  const { VAPID_PUBLIC_KEY: pub, VAPID_PRIVATE_KEY: priv, VAPID_SUBJECT: subject } = process.env;
  if (!pub || !priv || !subject) return false;
  setVapidDetails(subject, pub, priv);
  return true;
}

/** Resultado de enviar a un dispositivo: ok, suscripción caducada (404/410) o fallo temporal. */
async function sendTo(sub: { id: string; endpoint: string; p256dh: string; auth: string }, payload: string): Promise<SendResult> {
  if (!isAllowedPushEndpoint(sub.endpoint)) return "gone"; // host no permitido: se descarta, nunca se contacta
  try {
    await sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, payload, { TTL: 3 * 3600, urgency: "normal", timeout: PUSH_CONFIG.timeoutMs });
    return "ok";
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    return status === 404 || status === 410 ? "gone" : "error";
  }
}

/**
 * Lo llama el cron cada 5 min. Para cada persona activa con algún dispositivo suscrito, si en su zona horaria toca
 * una franja (8:00 / 20:00) y hoy aún no se envió, manda la notificación a todos sus dispositivos.
 * La franja se "reserva" con un UPDATE atómico: dos ejecuciones simultáneas no envían doble.
 */
export async function runPush(now = new Date()) {
  if (!vapidReady()) return { configured: false, candidates: 0, sent: 0, skipped: 0, failed: 0, expired: 0 };
  const rows = await db.select({ u: users, s: subs }).from(subs).innerJoin(users, eq(users.id, subs.userId))
    .where(and(eq(users.status, "active"), isNotNull(users.consentAt), isNotNull(users.lastLoginAt)));
  const byUser = new Map<string, { u: typeof rows[number]["u"]; s: typeof rows[number]["s"][] }>();
  for (const r of rows) (byUser.get(r.u.id) ?? byUser.set(r.u.id, { u: r.u, s: [] }).get(r.u.id)!).s.push(r.s);

  let sent = 0, skipped = 0, failed = 0, expired = 0;
  for (const { u, s: devices } of byUser.values()) {
    const slot: PushSlot | null = slotFor(u.timezone, now);
    const col = slot && slotColumn[slot];
    const today = todayIn(u.timezone, now);
    if (!slot || !col || (u[col] && u[col]! >= today)) { skipped++; continue; }
    const column = users[col];
    const [claimed] = await db.update(users).set({ [col]: today }).where(and(
      eq(users.id, u.id), sql`(${column} IS NULL OR ${column} < ${today})`,
    )).returning({ id: users.id });
    if (!claimed) { skipped++; continue; }
    try {
      const summary = await summaryFor(u, today);
      if (!summary) { skipped++; await db.update(users).set({ [col]: u[col] }).where(eq(users.id, u.id)); continue; } // sin perfil aún: libera el cupo
      const payload = JSON.stringify(buildPushMessage(slot, summary, u.name));
      const results = await Promise.all(devices.map((d) => sendTo(d, payload)));
      for (let i = 0; i < devices.length; i++) if (results[i] === "error") results[i] = await sendTo(devices[i]!, payload); // un reintento
      for (let i = 0; i < devices.length; i++) {
        if (results[i] !== "gone") continue;
        expired++;
        await db.delete(subs).where(eq(subs.id, devices[i]!.id));
        await audit(u.id, "push_expired", undefined, { source: "cron" });
      }
      if (quotaAction(results) === "release") await db.update(users).set({ [col]: u[col] }).where(eq(users.id, u.id)); // nada enviado: libera el cupo
      if (results.includes("ok")) {
        sent++;
        await audit(u.id, slot === "morning" ? "push_morning" : "push_evening", undefined, { source: "cron" });
      } else if (results.includes("error")) {
        failed++; // el cupo ya se liberó arriba: reintenta en la próxima ejecución
        await audit(u.id, slot === "morning" ? "push_morning" : "push_evening", undefined, { source: "cron", outcome: "error", meta: { reason: "send_failed" } });
      } else skipped++; // todas caducadas
    } catch (err) {
      failed++;
      console.error("[K-AI] push falló:", errorCode(err));
      await db.update(users).set({ [col]: u[col] }).where(eq(users.id, u.id));
    }
  }
  return { configured: true, candidates: byUser.size, sent, skipped, failed, expired };
}
