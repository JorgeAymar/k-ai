import "server-only";
import { sql } from "drizzle-orm";
import { db } from "./db";
import { emailRef, errorCode } from "./audit";

/**
 * El rol de web no puede modificar ni borrar auth.audit_log; solo a través de estas dos funciones
 * SECURITY DEFINER (migración 0011).
 */
export const auditRetentionDays = () => {
  const n = Math.trunc(Number(process.env.AUDIT_RETENTION_DAYS));
  return n >= 30 ? n : n > 0 ? 30 : 365;
};

export async function purgeAudit(days = auditRetentionDays()): Promise<number> {
  const r = await db.execute(sql`select auth.audit_purge(${days}::int) as n`);
  return Number((r as unknown as { rows: { n: number }[] }).rows[0]?.n ?? 0);
}

/** Tras borrar una cuenta: sus filas pasan a un id aleatorio, sin IP ni referencia al correo. No rompe el borrado. */
export async function anonymizeAudit(userId: string, email: string, pseudonym: string): Promise<void> {
  try {
    await db.execute(sql`select auth.audit_anonymize(${userId}::uuid, ${emailRef(email)}, ${pseudonym}::uuid)`);
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "audit anonymize failed", error: errorCode(e) }));
  }
}
