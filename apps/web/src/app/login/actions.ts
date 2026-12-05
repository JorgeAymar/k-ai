"use server";
import { and, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { db, authSchema } from "@/lib/db";
import { normalizeCode, randomToken, sha256 } from "@/lib/crypto";
import { sendLoginLink } from "@/lib/mail";

const { users, invites, loginTokens } = authSchema;

export type LoginState = { ok?: boolean; error?: string; devLink?: string; email?: string };

// Límite simple por correo: 5 enlaces cada 15 min (en memoria; en producción va en Redis).
const hits = new Map<string, number[]>();
function limited(key: string) {
  const now = Date.now(); const arr = (hits.get(key) ?? []).filter((t) => now - t < 15 * 60_000);
  arr.push(now); hits.set(key, arr); return arr.length > 5;
}

export async function requestLink(_: LoginState, form: FormData): Promise<LoginState> {
  const parsed = z.object({ email: z.email(), invite: z.string().max(40).optional() })
    .safeParse({ email: String(form.get("email") ?? "").trim().toLowerCase(), invite: String(form.get("invite") ?? "") || undefined });
  if (!parsed.success) return { error: "Escribe un correo válido." };
  const { email, invite } = parsed.data;
  if (limited(email)) return { error: "Demasiados intentos. Espera unos minutos.", email };

  const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const isAdminEmail = !!process.env.ADMIN_EMAIL && email === process.env.ADMIN_EMAIL.toLowerCase();
  let inviteId: string | null = null;

  if (existing) {
    if (existing.status !== "active") return { error: "Esta cuenta está desactivada. Habla con el administrador.", email };
  } else if (!isAdminEmail) {
    if (!invite) return { error: "Necesitas un código de invitación para crear tu cuenta.", email };
    const [inv] = await db.select().from(invites).where(and(
      eq(invites.codeHash, sha256(normalizeCode(invite))), isNull(invites.usedAt), isNull(invites.revokedAt),
      gt(invites.expiresAt, new Date()),
    )).limit(1);
    if (!inv) return { error: "La invitación no es válida o ya venció.", email };
    if (inv.email && inv.email !== email) return { error: "Esta invitación es para otro correo.", email };
    inviteId = inv.id;
  }

  const token = randomToken();
  await db.insert(loginTokens).values({
    tokenHash: sha256(token), email, inviteId, expiresAt: new Date(Date.now() + 15 * 60_000),
  });
  const url = `${process.env.APP_URL}/auth/verify?token=${encodeURIComponent(token)}`;
  const { devLink } = await sendLoginLink(email, url);
  return { ok: true, email, devLink };
}

/** Valida invitación al escribirla (para mostrar "Invitación válida"). */
export async function checkInvite(code: string): Promise<boolean> {
  if (!code || code.length > 40) return false;
  const [inv] = await db.select({ id: invites.id }).from(invites).where(and(
    eq(invites.codeHash, sha256(normalizeCode(code))), isNull(invites.usedAt), isNull(invites.revokedAt),
    gt(invites.expiresAt, new Date()),
  )).limit(1);
  return !!inv;
}
