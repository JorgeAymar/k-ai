"use server";
import { isValidTimeZone } from "@/lib/push-core";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { WeightInput } from "@kai/contracts";
import { requireUser } from "@/lib/session";
import { audit, audited } from "@/lib/audit";
import { svc } from "@/lib/svc";
import { todayIn } from "@/lib/dates";
import { getI18n } from "@/i18n/server";
import { eq } from "drizzle-orm";
import { db, authSchema } from "@/lib/db";

export async function setWater(date: string, glasses: number) {
  const user = await requireUser();
  const d = z.iso.date().parse(date);
  const json = { glasses: z.number().int().min(0).max(30).parse(glasses) };
  await audited(user.id, "water_set", () => svc(user, "meal_log", `/v1/water/${d}`, { method: "PUT", json }));
  revalidatePath("/");
}

/** Registra el peso. Mismos límites que la UI y el contrato (35–300 kg); la fecha no puede ser futura. */
export async function addWeight(kg: number, date: string): Promise<{ error?: string; kcal?: number} | void> {
  const user = await requireUser();
  const tp = (await getI18n()).t.log.progress;
  const v = WeightInput.safeParse({ kg, date });
  if (!v.success) return { error: tp.weightInvalid };
  if (v.data.date > todayIn(user.timezone)) return { error: tp.weightFuture };
  const res = await audited(user.id, "weight_add", () =>
    svc<{ target: { kcal: number } | null }>(user, "profile", "/v1/weights", { method: "POST", json: { kg: Math.round(v.data.kg * 10) / 10, date: v.data.date } }));
  // La meta nueva también cambia "Hoy" y el presupuesto semanal.
  revalidatePath("/", "layout");
  return { kcal: res.target?.kcal };
}

/**
 * Zona horaria del teléfono → cuenta. Se llama sola al abrir la app si no coinciden, para que "hoy",
 * las horas de las comidas y el correo diario de las 8:00 usen la hora local real de la persona.
 */
export async function syncTimezone(tz: string) {
  const user = await requireUser();
  if (tz === user.timezone || !isValidTimeZone(tz)) return;
  await db.update(authSchema.users).set({ timezone: tz }).where(eq(authSchema.users.id, user.id));
  await audit(user.id, "timezone_sync", undefined, { meta: { timezone: tz } });
  revalidatePath("/", "layout");
}
