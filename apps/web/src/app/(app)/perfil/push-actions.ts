"use server";
import { and, eq, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { z } from "zod";
import { db, authSchema } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { audit } from "@/lib/audit";
import { isAllowedPushEndpoint } from "@/lib/push-core";

const { pushSubscriptions: subs } = authSchema;
const MAX_DEVICES = 10;

const Sub = z.object({
  endpoint: z.string().url().max(2048).refine(isAllowedPushEndpoint, "push host not allowed"),
  keys: z.object({ p256dh: z.string().min(1).max(256), auth: z.string().min(1).max(256) }),
});

/** Guarda la suscripción push de este dispositivo (las credenciales de envío nunca se registran en la auditoría). */
export async function savePushSubscription(input: unknown) {
  const user = await requireUser();
  const s = Sub.parse(input);
  const ua = ((await headers()).get("user-agent") ?? "").slice(0, 200) || null;
  const [existing] = await db.select({ userId: subs.userId }).from(subs).where(eq(subs.endpoint, s.endpoint)).limit(1);
  if (!existing || existing.userId !== user.id) {
    const [{ n }] = await db.select({ n: sql<number>`count(*)::int` }).from(subs).where(eq(subs.userId, user.id));
    if (n >= MAX_DEVICES) { // renovar claves de un endpoint propio no cuenta para el tope
      await audit(user.id, "push_on", undefined, { outcome: "error", meta: { reason: "too_many_devices" } });
      return { ok: false as const };
    }
  }
  // Un endpoint ya registrado por otra persona solo pasa a la sesión actual porque esta suscribe desde ese navegador (queda auditado).
  await db.insert(subs).values({ userId: user.id, endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth, userAgent: ua })
    .onConflictDoUpdate({ target: subs.endpoint, set: { userId: user.id, p256dh: s.keys.p256dh, auth: s.keys.auth, userAgent: ua } });
  if (existing && existing.userId !== user.id) await audit(user.id, "push_reassigned", undefined, { meta: { from_user: existing.userId } });
  await audit(user.id, "push_on");
  return { ok: true as const };
}

/** Quita la suscripción de este dispositivo. */
export async function removePushSubscription(endpoint: string) {
  const user = await requireUser();
  await db.delete(subs).where(and(eq(subs.userId, user.id), eq(subs.endpoint, z.string().max(2048).parse(endpoint))));
  await audit(user.id, "push_off");
  return { ok: true as const };
}

/** ¿Este endpoint pertenece al usuario de la sesión actual? (el toggle no debe fiarse solo del navegador). */
export async function hasPushSubscription(endpoint: string) {
  const user = await requireUser();
  const [row] = await db.select({ id: subs.id }).from(subs)
    .where(and(eq(subs.userId, user.id), eq(subs.endpoint, z.string().max(2048).parse(endpoint)))).limit(1);
  return !!row;
}
