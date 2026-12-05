"use server";
import { and, eq, gt, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, authSchema } from "@/lib/db";
import { sha256 } from "@/lib/crypto";
import { audit, createSession } from "@/lib/session";

const { users, invites, loginTokens } = authSchema;

/** Canjea el enlace mágico (POST: los escáneres de correo no lo consumen al previsualizar). */
export async function verifyLogin(form: FormData) {
  const token = String(form.get("token") ?? "");
  const tz = String(form.get("tz") ?? "") || "America/Mexico_City";
  const userId = await db.transaction(async (tx) => {
    const [lt] = await tx.update(loginTokens).set({ usedAt: new Date() }).where(and(
      eq(loginTokens.tokenHash, sha256(token)), isNull(loginTokens.usedAt), gt(loginTokens.expiresAt, new Date()),
    )).returning();
    if (!lt) return null;
    const [u] = await tx.select().from(users).where(eq(users.email, lt.email)).limit(1);
    if (u) {
      if (u.status !== "active") return null;
      await tx.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, u.id));
      return u.id;
    }
    const isAdmin = !!process.env.ADMIN_EMAIL && lt.email === process.env.ADMIN_EMAIL.toLowerCase();
    if (!isAdmin) {
      if (!lt.inviteId) return null;
      // La invitación se marca como usada de forma atómica: no se puede canjear dos veces.
      const [inv] = await tx.update(invites).set({ usedAt: new Date() }).where(and(
        eq(invites.id, lt.inviteId), isNull(invites.usedAt), isNull(invites.revokedAt), gt(invites.expiresAt, new Date()),
      )).returning();
      if (!inv) return null;
    }
    const validTz = Intl.supportedValuesOf("timeZone").includes(tz) ? tz : "America/Mexico_City";
    const [nu] = await tx.insert(users).values({
      email: lt.email, role: isAdmin ? "admin" : "user", timezone: validTz, lastLoginAt: new Date(),
    }).returning();
    if (lt.inviteId) await tx.update(invites).set({ usedBy: nu!.id }).where(eq(invites.id, lt.inviteId));
    return nu!.id;
  });
  if (!userId) redirect("/login?error=expired");
  await createSession(userId);
  await audit(userId, "login");
  redirect("/");
}
