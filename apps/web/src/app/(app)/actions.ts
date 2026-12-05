"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { WeightInput } from "@kai/contracts";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import { todayIn } from "@/lib/dates";
import { getI18n } from "@/i18n/server";

export async function setWater(date: string, glasses: number) {
  const user = await requireUser();
  const d = z.iso.date().parse(date);
  await svc(user, "meal_log", `/v1/water/${d}`, { method: "PUT", json: { glasses: z.number().int().min(0).max(30).parse(glasses) } });
  revalidatePath("/");
}

/** Registra el peso. Mismos límites que la UI y el contrato (35–300 kg); la fecha no puede ser futura. */
export async function addWeight(kg: number, date: string): Promise<{ error: string } | void> {
  const user = await requireUser();
  const tp = (await getI18n()).t.log.progress;
  const v = WeightInput.safeParse({ kg, date });
  if (!v.success) return { error: tp.weightInvalid };
  if (v.data.date > todayIn(user.timezone)) return { error: tp.weightFuture };
  await svc(user, "profile", "/v1/weights", { method: "POST", json: { kg: Math.round(v.data.kg * 10) / 10, date: v.data.date } });
  revalidatePath("/progreso");
}
