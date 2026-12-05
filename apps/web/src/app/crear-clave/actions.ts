"use server";
import { and, eq, ne } from "drizzle-orm";
import { redirect } from "next/navigation";
import { db, authSchema } from "@/lib/db";
import { hashPassword, passwordProblem, verifyPassword } from "@/lib/password";
import { audit, currentSessionHash, requireUser } from "@/lib/session";
import { getI18n } from "@/i18n/server";

const { users, sessions } = authSchema;

export type SavePasswordState = { error?: string };

/** Guarda la contraseña nueva y cierra las demás sesiones del usuario (mantiene la actual). */
export async function savePassword(_: SavePasswordState, form: FormData): Promise<SavePasswordState> {
  const user = await requireUser();
  const { t: { auth: { password: p } } } = await getI18n();
  const pw = String(form.get("password") ?? "");
  if (pw !== String(form.get("confirm") ?? "")) return { error: p.errMismatch };
  const problem = passwordProblem(pw, user.email);
  if (problem) return { error: { short: p.errShort, long: p.errLong, weak: p.errWeak, email: p.errEmail }[problem] };
  if (user.passwordHash && await verifyPassword(pw, user.passwordHash)) return { error: p.errSame };

  await db.update(users).set({
    passwordHash: await hashPassword(pw), passwordUpdatedAt: new Date(),
    failedLogins: 0, lockedUntil: null, mustChangePassword: false,
  }).where(eq(users.id, user.id));
  const current = await currentSessionHash();
  if (current) await db.delete(sessions).where(and(eq(sessions.userId, user.id), ne(sessions.tokenHash, current)));
  await audit(user.id, "password_set");
  redirect("/");
}
