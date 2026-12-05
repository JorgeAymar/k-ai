"use server";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, authSchema } from "@/lib/db";
import { inviteCode, sha256 } from "@/lib/crypto";
import { audit, requireAdmin } from "@/lib/session";
import { sendInvite } from "@/lib/mail";
import { svc } from "@/lib/svc";
import { getI18n } from "@/i18n/server";
import { isLocale } from "@/i18n/locales";

const { invites, users, sessions } = authSchema;

/** Crea una invitación. El código solo se muestra UNA vez; en la BD queda su hash. */
export async function createInvite(input: { note?: string; email?: string; days?: number; sendEmail?: boolean }) {
  const admin = await requireAdmin();
  const parsed = z.object({
    note: z.string().trim().max(60).optional(), email: z.email().optional().or(z.literal("")),
    days: z.number().int().min(1).max(30).default(7), sendEmail: z.boolean().default(true),
  }).safeParse(input);
  // Datos no válidos (p. ej. correo mal escrito): respuesta normal con error, no una excepción (HTTP 500).
  if (!parsed.success) return { error: (await getI18n()).t.profile.admin.checkEmail };
  const v = parsed.data;
  const code = inviteCode();
  await db.insert(invites).values({
    codeHash: sha256(code), note: v.note || null, email: v.email ? v.email.toLowerCase() : null,
    createdBy: admin.id, expiresAt: new Date(Date.now() + v.days * 86400_000),
  });
  await audit(admin.id, "invite_create");
  const link = `${process.env.APP_URL}/login?invite=${code}`;
  // Opción del admin: enviar la invitación por correo (solo si la invitación tiene correo).
  const emailed = v.email && v.sendEmail ? await sendInvite(v.email.toLowerCase(), link, code, admin.name || admin.email, isLocale(admin.locale) ? admin.locale : undefined) : undefined;
  if (emailed) await audit(admin.id, "invite_email");
  revalidatePath("/admin");
  return { code, link, emailed, email: v.email || undefined };
}

/**
 * Reenvía por correo una invitación pendiente o vencida. Como en la BD solo está el hash del código,
 * se genera un código NUEVO (el anterior deja de servir) y se renueva el vencimiento a 7 días.
 */
export async function resendInvite(id: string): Promise<boolean> {
  const admin = await requireAdmin();
  const iid = z.uuid().parse(id);
  const [inv] = await db.select().from(invites).where(and(eq(invites.id, iid), isNull(invites.usedAt), isNull(invites.revokedAt)));
  if (!inv?.email) return false;
  const code = inviteCode();
  await db.update(invites).set({ codeHash: sha256(code), expiresAt: new Date(Date.now() + 7 * 86400_000) })
    .where(and(eq(invites.id, iid), isNull(invites.usedAt)));
  const ok = await sendInvite(inv.email, `${process.env.APP_URL}/login?invite=${code}`, code, admin.name || admin.email, isLocale(admin.locale) ? admin.locale : undefined);
  await audit(admin.id, "invite_resend", iid);
  revalidatePath("/admin");
  return ok;
}

export async function revokeInvite(id: string) {
  const admin = await requireAdmin();
  await db.update(invites).set({ revokedAt: new Date() }).where(and(eq(invites.id, z.uuid().parse(id)), isNull(invites.usedAt)));
  await audit(admin.id, "invite_revoke", id);
  revalidatePath("/admin");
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

/**
 * Elimina la cuenta de otra persona y TODOS sus datos (perfil, pesos, comidas, fotos) en cada servicio.
 * Los servicios toman el usuario solo del JWT interno, así que se firma uno con el id de esa persona.
 * No se puede eliminar a uno mismo (para eso está Perfil → Privacidad) ni a otro administrador.
 */
export async function deleteUser(id: string) {
  const admin = await requireAdmin();
  const uid = z.uuid().parse(id);
  const { t } = await getI18n();
  if (uid === admin.id) return { error: t.profile.admin.cannotDeleteSelf };
  const [target] = await db.select({ id: users.id, role: users.role }).from(users).where(eq(users.id, uid)).limit(1);
  if (!target) return { error: t.profile.admin.userNotFound };
  if (target.role === "admin") return { error: t.profile.admin.cannotDeleteAdmin };
  const who = { id: target.id, role: target.role };
  try {
    await svc(who, "vision", "/v1/me", { method: "DELETE" });
    await svc(who, "meal_log", "/v1/me", { method: "DELETE" });
    await svc(who, "profile", "/v1/me", { method: "DELETE" });
  } catch {
    return { error: t.profile.admin.deleteFailed };
  }
  await db.delete(users).where(eq(users.id, uid)); // sesiones en cascada; invitaciones quedan con used_by = null
  await audit(admin.id, "user_delete", uid.slice(0, 8)); // no guardamos email ni id completo
  revalidatePath("/admin");
  return { ok: true };
}
