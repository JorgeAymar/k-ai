"use server";
import { and, eq, ne } from "drizzle-orm";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { db, authSchema } from "@/lib/db";
import { audit, COOKIE, currentSessionHash, destroySession, requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/locales";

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

/** Cambia el idioma de la app (y la cookie, para la pantalla de login). */
export async function setLocale(l: string) {
  const { isLocale, LOCALE_COOKIE } = await import("@/i18n");
  const user = await requireUser();
  if (!isLocale(l)) throw new Error((await getI18n()).t.profile.errors.invalidLanguage);
  await db.update(users).set({ locale: l }).where(eq(users.id, user.id));
  (await cookies()).set(LOCALE_COOKIE, l, { path: "/", maxAge: 365 * 86400, sameSite: "lax" });
  revalidatePath("/", "layout");
}

/** Activa o desactiva el correo diario con recomendaciones. */
export async function setDailyEmail(on: boolean) {
  const user = await requireUser();
  await db.update(users).set({ dailyEmail: z.boolean().parse(on) }).where(eq(users.id, user.id));
  await audit(user.id, on ? "daily_email_on" : "daily_email_off");
  revalidatePath("/perfil");
}

/** Solo admin: envía ahora el correo diario (resumen de ayer) a su propio correo, para probarlo. */
export async function sendDigestNow(): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser();
  const e = (await getI18n()).t.profile.errors;
  if (user.role !== "admin") return { ok: false, error: e.adminOnly };
  const { sendDigestTo } = await import("@/lib/digest");
  const { addDays, todayIn } = await import("@/lib/dates");
  try {
    const ok = await sendDigestTo(user, addDays(todayIn(user.timezone), -1));
    return ok ? { ok } : { ok, error: e.digestMissing };
  } catch { return { ok: false, error: e.digestFailed }; }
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
  // La palabra de confirmación depende del idioma del usuario (ELIMINAR / DELETE / EXCLUIR).
  const { t, locale } = await getI18n();
  const word = t.profile.privacy.confirmWord;
  if (confirm.trim().toLocaleUpperCase(locale) !== word) return { error: fmt(t.profile.privacy.confirmError, { word }) };
  await svc(user, "vision", "/v1/me", { method: "DELETE" });
  await svc(user, "meal_log", "/v1/me", { method: "DELETE" });
  await svc(user, "profile", "/v1/me", { method: "DELETE" });
  await audit(null, "delete_account", user.id.slice(0, 8)); // no guardamos email ni id completo
  await db.delete(users).where(eq(users.id, user.id)); // sesiones en cascada
  (await cookies()).delete(COOKIE);
  redirect("/login");
}

/** Sube la foto de perfil (vision-svc la recorta a 256×256 y elimina metadatos). */
export async function uploadAvatar(fd: FormData) {
  const user = await requireUser();
  const { t } = await getI18n();
  const file = fd.get("image");
  if (!(file instanceof File) || file.size === 0 || file.size > 5 * 1024 * 1024 || !file.type.startsWith("image/"))
    return { error: t.profile.avatar.invalid };
  const body = new FormData();
  body.append("image", file);
  try {
    await svc(user, "vision", "/v1/avatar", { method: "PUT", body });
  } catch {
    return { error: t.profile.avatar.failed };
  }
  await db.update(users).set({ avatarUpdatedAt: new Date() }).where(eq(users.id, user.id));
  await audit(user.id, "avatar_update");
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function removeAvatar() {
  const user = await requireUser();
  await svc(user, "vision", "/v1/avatar", { method: "DELETE" });
  await db.update(users).set({ avatarUpdatedAt: null }).where(eq(users.id, user.id));
  await audit(user.id, "avatar_remove");
  revalidatePath("/", "layout");
  return { ok: true };
}
