"use server";
import { and, eq, gt, isNull } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, authSchema } from "@/lib/db";
import { sha256 } from "@/lib/crypto";
import { userForToken } from "@/lib/login";
import { audit, createSession } from "@/lib/session";

const { loginTokens, users } = authSchema;

/** Canjea el enlace mágico (POST: los escáneres de correo no lo consumen al previsualizar). */
export async function verifyLogin(form: FormData) {
  const token = String(form.get("token") ?? "");
  const tz = String(form.get("tz") ?? "");
  const userId = await db.transaction(async (tx) => {
    const [lt] = await tx.update(loginTokens).set({ usedAt: new Date() }).where(and(
      eq(loginTokens.tokenHash, sha256(token)), isNull(loginTokens.usedAt), gt(loginTokens.expiresAt, new Date()),
    )).returning();
    return lt ? userForToken(tx, lt, tz) : null;
  });
  if (!userId) redirect("/login?error=expired");
  await createSession(userId);
  await audit(userId, "login");
  const [u] = await db.select({ passwordHash: users.passwordHash }).from(users).where(eq(users.id, userId)).limit(1);
  // Sin contraseña (activación) o desde "¿Olvidaste tu contraseña?": a crear la contraseña.
  redirect(form.get("p") === "reset" || !u?.passwordHash ? "/crear-clave" : "/");
}
