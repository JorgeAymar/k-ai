"use server";
import { and, eq, gt, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, authSchema } from "@/lib/db";
import { sha256 } from "@/lib/crypto";
import { lockLeftMs, userForToken } from "@/lib/login";
import { createSession } from "@/lib/session";
import { audit } from "@/lib/audit";

const { loginTokens, users } = authSchema;

/** Canjea el enlace mágico (POST: los escáneres de correo no lo consumen al previsualizar). */
export async function verifyLogin(form: FormData) {
  const token = String(form.get("token") ?? "");
  const tz = String(form.get("tz") ?? "");
  const r = await db.transaction(async (tx): Promise<{ userId: string } | { lockLeft: number } | null> => {
    const [lt] = await tx.update(loginTokens).set({ usedAt: new Date() }).where(and(
      eq(loginTokens.tokenHash, sha256(token)), isNull(loginTokens.usedAt), gt(loginTokens.expiresAt, new Date()),
    )).returning();
    if (!lt) return null;
    // Cuenta bloqueada al canjear (aunque el enlace se emitiera antes del bloqueo): el enlace queda gastado
    // y no abre sesión. Mismo texto que el bloqueo por código.
    const [u] = await tx.select({ lockedUntil: users.lockedUntil }).from(users).where(eq(users.email, lt.email)).limit(1);
    const lockLeft = lockLeftMs(u?.lockedUntil);
    if (lockLeft > 0) return { lockLeft };
    const userId = await userForToken(tx, lt, tz);
    return userId ? { userId } : null;
  });
  if (!r || "lockLeft" in r) {
    await audit(null, "login_failed", undefined, { outcome: "denied", meta: { method: "link", reason: r ? "locked" : "expired" } });
  }
  if (r && "lockLeft" in r) redirect(`/login?error=locked&m=${Math.ceil(r.lockLeft / 60_000)}`);
  if (!r) redirect("/login?error=expired");
  const { userId } = r;
  await createSession(userId);
  await audit(userId, "login");
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userId));
  redirect("/");
}
