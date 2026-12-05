"use server";
import { and, eq, ne } from "drizzle-orm";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { db, authSchema } from "@/lib/db";
import { audit, COOKIE, currentSessionHash, destroySession, requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";

const { users, sessions } = authSchema;

export async function logout() {
  await destroySession();
  redirect("/login");
}

export async function setRetention(v: string) {
  const user = await requireUser();
  const val = z.enum(["none", "30d", "forever"]).parse(v);
  await db.update(users).set({ photoRetention: val }).where(eq(users.id, user.id));
  revalidatePath("/perfil/privacidad");
}

export async function updateName(name: string) {
  const user = await requireUser();
  await db.update(users).set({ name: z.string().trim().min(1).max(40).parse(name) }).where(eq(users.id, user.id));
  revalidatePath("/perfil");
}

/** Cierra todas las sesiones excepto la actual (o todas si all=true). */
export async function closeSessions(all: boolean) {
  const user = await requireUser();
  const current = await currentSessionHash();
  await db.delete(sessions).where(all || !current ? eq(sessions.userId, user.id) : and(eq(sessions.userId, user.id), ne(sessions.tokenHash, current)));
  await audit(user.id, all ? "logout_all" : "logout_others");
  if (all) { (await cookies()).delete(COOKIE); redirect("/login"); }
  revalidatePath("/perfil/privacidad");
}

/** Borra la cuenta y TODOS los datos en todos los servicios. */
export async function deleteAccount(confirm: string) {
  const user = await requireUser();
  if (confirm.trim().toUpperCase() !== "ELIMINAR") return { error: "Escribe ELIMINAR para confirmar." };
  await svc(user, "vision", "/v1/me", { method: "DELETE" });
  await svc(user, "meal_log", "/v1/me", { method: "DELETE" });
  await svc(user, "profile", "/v1/me", { method: "DELETE" });
  await audit(null, "delete_account", user.id.slice(0, 8)); // no guardamos email ni id completo
  await db.delete(users).where(eq(users.id, user.id)); // sesiones en cascada
  (await cookies()).delete(COOKIE);
  redirect("/login");
}
