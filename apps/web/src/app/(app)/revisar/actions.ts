"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { MealCreate } from "@kai/contracts";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import { offsetIn } from "@/lib/dates";

/** Guarda la comida. Fecha y hora llegan en hora local del usuario y se convierten con su zona. */
export async function saveMeal(input: {
  date: string; time: string; type: string; title?: string; source: string; photo_key?: string;
  items: { name: string; grams: number; kcal: number; protein_g: number; carbs_g: number; fat_g: number; food_ref?: string; ai_confidence?: number; user_edited: boolean }[];
}) {
  const user = await requireUser();
  const off = offsetIn(user.timezone, new Date(`${input.date}T12:00:00Z`));
  const meal = MealCreate.parse({
    eaten_at: `${input.date}T${input.time}:00${off}`, local_date: input.date, type: input.type,
    source: input.source, title: input.title, photo_key: input.photo_key, items: input.items,
  });
  await svc(user, "meal_log", "/v1/meals", { method: "POST", json: meal });
  // Retención "none": la foto se borra al guardar la comida.
  if (meal.photo_key && user.photoRetention === "none") {
    await svc(user, "vision", `/v1/photo?key=${encodeURIComponent(meal.photo_key)}`, { method: "DELETE" }).catch(() => {});
  }
  revalidatePath("/");
  redirect(input.date ? `/?d=${input.date}` : "/");
}
