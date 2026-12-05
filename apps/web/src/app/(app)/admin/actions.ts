"use server";
import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db, authSchema } from "@/lib/db";
import { inviteCode, sha256 } from "@/lib/crypto";
import { audit, requireAdmin } from "@/lib/session";
import { sendInvite } from "@/lib/mail";

const { invites, users, sessions } = authSchema;

/** Crea una invitación. El código solo se muestra UNA vez; en la BD queda su hash. */
export async function createInvite(input: { note?: string; email?: string; days?: number }) {
  const admin = await requireAdmin();
  const v = z.object({
    note: z.string().trim().max(60).optional(), email: z.email().optional().or(z.literal("")),
    days: z.number().int().min(1).max(30).default(7),
  }).parse(input);
  const code = inviteCode();
  await db.insert(invites).values({
    codeHash: sha256(code), note: v.note || null, email: v.email ? v.email.toLowerCase() : null,
    createdBy: admin.id, expiresAt: new Date(Date.now() + v.days * 86400_000),
  });
  await audit(admin.id, "invite_create");
  const link = `${process.env.APP_URL}/login?invite=${code}`;
  // Si la invitación es para un correo concreto, se le envía automáticamente.
  const emailed = v.email ? await sendInvite(v.email.toLowerCase(), link, code, admin.name || admin.email) : false;
  revalidatePath("/admin");
  return { code, link, emailed, email: v.email || undefined };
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
  if (uid === admin.id) throw new Error("No puedes bloquearte a ti mismo");
  await db.update(users).set({ status: z.enum(["active", "blocked"]).parse(status) }).where(eq(users.id, uid));
  if (status === "blocked") await db.delete(sessions).where(eq(sessions.userId, uid));
  await audit(admin.id, status === "blocked" ? "user_block" : "user_unblock", uid);
  revalidatePath("/admin");
}
