"use server";
import { and, eq, ne } from "drizzle-orm";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { db, authSchema } from "@/lib/db";
import { COOKIE, currentSessionHash, destroySession, requireUser } from "@/lib/session";
import { audit, audited, errorCode } from "@/lib/audit";
import { anonymizeAudit } from "@/lib/audit-db";
import { svc } from "@/lib/svc";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/locales";

const { users, sessions } = authSchema;

/** Cierra sesión y borra en servidor la suscripción push de ESTE navegador (no sobrevive a la sesión). */
export async function logout(endpoint?: string) {
  if (typeof endpoint === "string" && endpoint.length <= 2048) {
    try {
      const user = await requireUser();
      await db.delete(authSchema.pushSubscriptions).where(and(eq(authSchema.pushSubscriptions.userId, user.id), eq(authSchema.pushSubscriptions.endpoint, endpoint)));
      await audit(user.id, "push_off");
    } catch { /* sin sesión válida: solo cerrar */ }
  }
  await destroySession();
  redirect("/login");
}

export async function setRetention(v: string) {
  const user = await requireUser();
  const val = z.enum(["none", "30d", "forever"]).parse(v);
  await db.update(users).set({ photoRetention: val }).where(eq(users.id, user.id));
  await audit(user.id, "photo_retention_change", undefined, { meta: { value: val } });
  revalidatePath("/perfil/privacidad");
}

/** Cambia el idioma de la app (y la cookie, para la pantalla de login). */
export async function setLocale(l: string) {
  const { isLocale, LOCALE_COOKIE } = await import("@/i18n");
  const user = await requireUser();
  if (!isLocale(l)) throw new Error((await getI18n()).t.profile.errors.invalidLanguage);
  await db.update(users).set({ locale: l }).where(eq(users.id, user.id));
  await audit(user.id, "language_change", undefined, { meta: { locale: l } });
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

/** Solo admin: se envía ahora los dos correos (resumen de ayer y avance de hoy), para probarlos. */
export async function sendDigestNow(): Promise<{ ok: boolean; error?: string }> {
  const user = await requireUser();
  const e = (await getI18n()).t.profile.errors;
  if (user.role !== "admin") return { ok: false, error: e.adminOnly };
  const { sendDigestTo, sendEveningTo } = await import("@/lib/digest");
  const { addDays, todayIn } = await import("@/lib/dates");
  try {
    const today = todayIn(user.timezone);
    const morning = await sendDigestTo(user, addDays(today, -1));
    const ok = (await sendEveningTo(user, today)) && morning;
    return ok ? { ok } : { ok, error: e.digestMissing };
  } catch { return { ok: false, error: e.digestFailed }; }
}

/** Solo admin: arma el correo diario exacto con sus datos y lo devuelve como texto, SIN enviarlo. */
export async function previewDigestNow(): Promise<{ ok: boolean; text?: string; ai?: boolean; error?: string }> {
  const user = await requireUser();
  const e = (await getI18n()).t.profile.errors;
  if (user.role !== "admin") return { ok: false, error: e.adminOnly };
  const { previewDigestFor, previewEveningFor } = await import("@/lib/digest");
  const { addDays, todayIn } = await import("@/lib/dates");
  try {
    const today = todayIn(user.timezone);
    const [p, ev] = [await previewDigestFor(user, addDays(today, -1)), await previewEveningFor(user, today)];
    return p && ev ? { ok: true, ai: p.ai && ev.ai, text: `${p.subject}\n\n${p.text}\n\n----------\n\n${ev.subject}\n\n${ev.text}` } : { ok: false, error: e.digestMissing };
  } catch { return { ok: false, error: e.digestFailed }; }
}

export async function updateName(name: string) {
  const user = await requireUser();
  await db.update(users).set({ name: z.string().trim().min(1).max(40).parse(name) }).where(eq(users.id, user.id));
  await audit(user.id, "name_update");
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
  try {
    await svc(user, "vision", "/v1/me", { method: "DELETE" });
    await svc(user, "meal_log", "/v1/me", { method: "DELETE" });
    await svc(user, "profile", "/v1/me", { method: "DELETE" });
    await db.delete(users).where(eq(users.id, user.id)); // sesiones en cascada
  } catch (e) {
    await audit(user.id, "delete_account", undefined, { outcome: "error", meta: { error: errorCode(e) } });
    throw e;
  }
  // La traza se conserva anonimizada: id aleatorio en lugar del usuario, sin IP ni referencia al correo.
  const pseudonym = randomUUID();
  await anonymizeAudit(user.id, user.email, pseudonym);
  await audit(pseudonym, "delete_account", user.id.slice(0, 8), { noIp: true }); // no guardamos email ni id completo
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
  } catch (e) {
    await audit(user.id, "avatar_update", undefined, { outcome: "error", meta: { error: errorCode(e) } });
    return { error: t.profile.avatar.failed };
  }
  await db.update(users).set({ avatarUpdatedAt: new Date() }).where(eq(users.id, user.id));
  await audit(user.id, "avatar_update");
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function removeAvatar() {
  const user = await requireUser();
  await audited(user.id, "avatar_remove", () => svc(user, "vision", "/v1/avatar", { method: "DELETE" }));
  await db.update(users).set({ avatarUpdatedAt: null }).where(eq(users.id, user.id));
  revalidatePath("/", "layout");
  return { ok: true };
}
