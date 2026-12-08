"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/session";
import { audited } from "@/lib/audit";
import { svc } from "@/lib/svc";
import { zonedIso, todayIn } from "@/lib/dates";
import { getI18n } from "@/i18n/server";
import type { Dict } from "@/i18n";

const mealEdit = (m: Dict["today"]["meal"]) => z.object({
  date: z.iso.date({ error: m.checkDate }),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: m.checkTime }),
  type: z.enum(["breakfast", "lunch", "once", "dinner", "snack"], { error: m.pickType }),
  title: z.string().trim().min(1, { error: m.nameRequired }).max(120, { error: m.nameTooLong }),
});

/** Devuelve `{ error }` si los datos no son válidos (mensaje para mostrar en línea); si no, guarda y redirige. */
export async function updateMeal(id: string, input: { date: string; time: string; type: string; title: string }): Promise<{ error: string } | void> {
  const user = await requireUser();
  const { t: { today: { meal: m } } } = await getI18n();
  const parsed = mealEdit(m).safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? m.checkData };
  const v = parsed.data;
  const eatenAt = zonedIso(user.timezone, v.date, v.time);
  if (Date.parse(eatenAt) > Date.now() + 5 * 60_000) return { error: m.futureDateTime };
  const mealId = z.uuid().parse(id);
  await audited(user.id, "meal_update", () => svc(user, "meal_log", `/v1/meals/${mealId}`, {
    method: "PATCH", json: { eaten_at: eatenAt, local_date: v.date, type: v.type, title: v.title },
  }), { target: mealId });
  revalidatePath("/");
  redirect(v.date === todayIn(user.timezone) ? "/" : `/?d=${v.date}`);
}

export async function deleteMeal(id: string, photoKey: string | null) {
  const user = await requireUser();
  const mealId = z.uuid().parse(id);
  const day = await svc<{ localDate: string }>(user, "meal_log", `/v1/meals/${mealId}`).then((m) => m.localDate).catch(() => null);
  await audited(user.id, "meal_delete", () => svc(user, "meal_log", `/v1/meals/${mealId}`, { method: "DELETE" }),
    { target: mealId, meta: { photo: !!photoKey } });
  if (photoKey) await svc(user, "vision", `/v1/photo?key=${encodeURIComponent(photoKey)}`, { method: "DELETE" }).catch(() => {});
  revalidatePath("/");
  redirect(day && day !== todayIn(user.timezone) ? `/?d=${day}` : "/");
}
