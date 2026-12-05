"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MealCreate } from "@kai/contracts";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import { nowIn, zonedIso } from "@/lib/dates";
import { getI18n } from "@/i18n/server";

/** Tolerancia para relojes de dispositivo ligeramente adelantados. */
const CLOCK_SKEW_MS = 5 * 60_000;

/** Fecha y hora actuales en la zona del perfil (la misma con la que se guarda la comida). */
export async function localNow() {
  const user = await requireUser();
  return nowIn(user.timezone);
}

/**
 * Coherencia física de cada alimento: nada negativo y nada más denso que la grasa pura
 * (~9 kcal/g; cada macro ≤ su peso). Margen pequeño por el redondeo a 1 decimal.
 */
const ItemCheck = z.object({
  grams: z.number().positive().max(3000),
  kcal: z.number().min(0), protein_g: z.number().min(0), carbs_g: z.number().min(0), fat_g: z.number().min(0),
}).refine((i) => i.kcal <= i.grams * 9.2 + 1 && Math.max(i.protein_g, i.carbs_g, i.fat_g) <= i.grams + 0.5
  && i.protein_g + i.carbs_g + i.fat_g <= i.grams * 1.02 + 1, "Valores nutricionales imposibles para el peso indicado");

/** Guarda la comida. Fecha y hora llegan en hora local del usuario y se convierten con su zona. */
export async function saveMeal(input: {
  date: string; time: string; type: string; title?: string; source: string; photo_key?: string;
  items: { name: string; grams: number; kcal: number; protein_g: number; carbs_g: number; fat_g: number; food_ref?: string; ai_confidence?: number; user_edited: boolean }[];
}): Promise<{ error: string } | void> {
  const user = await requireUser();
  const tr = (await getI18n()).t.log.review;
  const when = z.object({ date: z.iso.date(), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }).safeParse(input);
  if (!when.success) return { error: tr.invalidWhen };
  const eatenAt = zonedIso(user.timezone, when.data.date, when.data.time);
  if (Date.parse(eatenAt) > Date.now() + CLOCK_SKEW_MS) return { error: tr.futureWhen };
  if (!Array.isArray(input.items) || !input.items.every((i) => ItemCheck.safeParse(i).success)) {
    return { error: tr.invalidItems };
  }
  const parsed = MealCreate.safeParse({
    eaten_at: eatenAt, local_date: when.data.date, type: input.type,
    source: input.source, title: input.title, photo_key: input.photo_key, items: input.items,
  });
  if (!parsed.success) return { error: tr.invalidMeal };
  const meal = parsed.data;
  await svc(user, "meal_log", "/v1/meals", { method: "POST", json: meal });
  // Retención "none": la foto se borra al guardar la comida.
  if (meal.photo_key && user.photoRetention === "none") {
    await svc(user, "vision", `/v1/photo?key=${encodeURIComponent(meal.photo_key)}`, { method: "DELETE" }).catch(() => {});
  }
  revalidatePath("/");
  redirect(`/?d=${meal.local_date}`);
}
