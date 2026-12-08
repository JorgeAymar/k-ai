"use server";
import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, authSchema } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { audit, errorCode } from "@/lib/audit";
import { anonymizeAudit } from "@/lib/audit-db";
import { createLoginCode, backupCodeEnabled, backupCodeTtlMinutes } from "@/lib/login-code";
import { svc } from "@/lib/svc";
import { getI18n } from "@/i18n/server";
import { isLocale } from "@/i18n/locales";

const { users, sessions, loginTokens, loginFailures } = authSchema;

/**
 * Autoriza a una persona: crea su fila en users (activa, sin consentimiento: su primer acceso pasa por el onboarding).
 * Desde ese momento puede pedir el código de 4 dígitos con ese correo; sin fila, el login responde igual pero no envía nada.
 * Ya no se envía aviso por correo: la persona entra con el código que pide en el login.
 */
export async function authorizePerson(input: { name?: string; email: string }) {
  const admin = await requireAdmin();
  const { t } = await getI18n();
  const parsed = z.object({
    name: z.string().trim().max(60).optional(), email: z.email().max(254),
  }).safeParse({ ...input, email: String(input.email ?? "").trim().toLowerCase() });
  if (!parsed.success) return { error: t.profile.admin.checkEmail };
  const v = parsed.data;
  const [row] = await db.insert(users).values({
    email: v.email, name: v.name || null, role: "user", status: "active", locale: isLocale(admin.locale) ? admin.locale : "es",
  }).onConflictDoNothing({ target: users.email }).returning({ id: users.id });
  if (!row) return { error: t.profile.admin.alreadyAuthorized };
  await audit(admin.id, "user_authorize", row.id);
  revalidatePath("/admin");
  return { ok: true as const, email: v.email };
}

/** Bloquear corta el acceso al instante: borra todas sus sesiones. */
export async function setUserStatus(id: string, status: "active" | "blocked") {
  const admin = await requireAdmin();
  const uid = z.uuid().parse(id);
  if (uid === admin.id) throw new Error((await getI18n()).t.profile.admin.cannotBlockSelf);
  await db.update(users).set({ status: z.enum(["active", "blocked"]).parse(status) }).where(eq(users.id, uid));
  if (status === "blocked") await db.delete(sessions).where(eq(sessions.userId, uid));
  await audit(admin.id, status === "blocked" ? "user_block" : "user_unblock", uid);
  revalidatePath("/admin");
}

/** Quita el bloqueo por intentos fallidos y reinicia los contadores (por correo y por IP). */
export async function unlockUser(id: string) {
  const admin = await requireAdmin();
  const uid = z.uuid().parse(id);
  const [u] = await db.select({ email: users.email }).from(users).where(eq(users.id, uid)).limit(1);
  if (!u) return;
  await db.update(users).set({ lockedUntil: null }).where(eq(users.id, uid));
  await db.update(loginTokens).set({ attempts: 0 }).where(and(eq(loginTokens.email, u.email), sql`${loginTokens.createdAt} > now() - interval '24 hours'`));
  await db.delete(loginFailures).where(eq(loginFailures.email, u.email));
  await audit(admin.id, "user_unlock", uid);
  revalidatePath("/admin");
}

/**
 * Elimina la cuenta de otra persona y TODOS sus datos (perfil, pesos, comidas, fotos) en cada servicio.
 * Los servicios toman el usuario solo del JWT interno, así que se firma uno con el id de esa persona.
 * No se puede eliminar a uno mismo (para eso está Perfil → Privacidad) ni a otro administrador.
 */
export async function deleteUser(id: string) {
  const admin = await requireAdmin();
  const uid = z.uuid().parse(id);
  const { t } = await getI18n();
  const refuse = (reason: string) => audit(admin.id, "user_delete", uid, { outcome: "denied", meta: { reason } });
  if (uid === admin.id) { await refuse("self"); return { error: t.profile.admin.cannotDeleteSelf }; }
  const [target] = await db.select({ id: users.id, role: users.role, email: users.email }).from(users).where(eq(users.id, uid)).limit(1);
  if (!target) { await refuse("not_found"); return { error: t.profile.admin.userNotFound }; }
  if (target.role === "admin") { await refuse("is_admin"); return { error: t.profile.admin.cannotDeleteAdmin }; }
  const who = { id: target.id, role: target.role };
  try {
    await svc(who, "vision", "/v1/me", { method: "DELETE" });
    await svc(who, "meal_log", "/v1/me", { method: "DELETE" });
    await svc(who, "profile", "/v1/me", { method: "DELETE" });
  } catch (e) {
    await audit(admin.id, "user_delete", uid, { outcome: "error", meta: { error: errorCode(e) } });
    return { error: t.profile.admin.deleteFailed };
  }
  await db.delete(users).where(eq(users.id, uid)); // sesiones en cascada; las invitaciones históricas quedan con used_by = null
  const pseudonym = randomUUID();
  await anonymizeAudit(uid, target.email, pseudonym);
  await audit(admin.id, "user_delete", uid.slice(0, 8), { meta: { id: pseudonym } }); // no guardamos email ni id completo
  revalidatePath("/admin");
  return { ok: true };
}

/** Máx. códigos de respaldo por persona y hora (en memoria del proceso, como los límites por IP del login). */
const BACKUP_MAX_PER_HOUR = 5;
const backupHits = new Map<string, number[]>();

/**
 * Código de respaldo para quien no recibe el correo: un token de acceso normal para ese correo (mismos límites
 * de intentos y bloqueo que el código enviado), sin enviar correo. El código en claro se devuelve una sola vez
 * y NO se guarda en la auditoría. La persona entra con su correo y este código en el login.
 */
export async function generateBackupCode(userId: string) {
  const admin = await requireAdmin();
  const { t } = await getI18n();
  const a = t.profile.admin;
  const parsed = z.uuid().safeParse(userId);
  if (!parsed.success) return { error: a.userNotFound };
  const uid = parsed.data;
  const refuse = (reason: string) => audit(admin.id, "backup_code_issue", uid, { outcome: "denied", meta: { reason } });
  if (!backupCodeEnabled()) { await refuse("disabled"); return { error: a.backupOff }; }
  if (uid === admin.id) { await refuse("self"); return { error: a.backupFailed }; }
  const [target] = await db.select({ id: users.id, email: users.email, status: users.status }).from(users).where(eq(users.id, uid)).limit(1);
  if (!target) { await refuse("not_found"); return { error: a.userNotFound }; }
  if (target.status !== "active") { await refuse("inactive"); return { error: a.backupInactive }; }
  const now = Date.now();
  const recent = (backupHits.get(uid) ?? []).filter((x) => now - x < 3_600_000);
  if (recent.length >= BACKUP_MAX_PER_HOUR) { backupHits.set(uid, recent); await refuse("rate_limited"); return { error: a.backupLimit }; }
  backupHits.set(uid, [...recent, now]);
  const minutes = backupCodeTtlMinutes();
  const { code, expiresAt } = await createLoginCode(target.email, minutes * 60_000);
  await audit(admin.id, "backup_code_issue", uid, { meta: { minutes } });
  return { ok: true as const, code, email: target.email, expiresAt: expiresAt.toISOString(), minutes };
}
