import { sql } from "drizzle-orm";
import { db, authSchema } from "@/lib/db";
import { IP_LOCK_MINUTES, IP_MAX_FAILS_24H, IP_MAX_FAILS_30M, MAX_CODE_FAILS_24H } from "@/lib/login-limits";

const { loginTokens, loginFailures } = authSchema;

/** "account": el login rechaza a la persona desde cualquier sitio; "ip": solo desde alguna red. */
export type LockState = "account" | "ip" | null;

/** Estado de bloqueo por intentos, con las mismas reglas que aplica el login (app/login/actions.ts). */
export async function lockStates() {
  const global = await db.select({ email: loginTokens.email }).from(loginTokens)
    .where(sql`${loginTokens.createdAt} > now() - interval '24 hours'`)
    .groupBy(loginTokens.email)
    .having(sql`sum(${loginTokens.attempts}) >= ${MAX_CODE_FAILS_24H}`);
  const byIp = await db.select({ email: loginFailures.email }).from(loginFailures)
    .where(sql`${loginFailures.createdAt} > now() - interval '24 hours'`)
    .groupBy(loginFailures.email, loginFailures.ipHash)
    .having(sql`count(*) >= ${IP_MAX_FAILS_24H} or count(*) filter (where ${loginFailures.createdAt} > now() - interval '${sql.raw(String(IP_LOCK_MINUTES))} minutes') >= ${IP_MAX_FAILS_30M}`);
  const account = new Set(global.map((r) => r.email));
  const ip = new Set(byIp.map((r) => r.email));
  return (u: { email: string; lockedUntil: Date | null }): LockState =>
    (u.lockedUntil && u.lockedUntil.getTime() > Date.now()) || account.has(u.email) ? "account" : ip.has(u.email) ? "ip" : null;
}
