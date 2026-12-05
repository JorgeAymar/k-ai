"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import { offsetIn } from "@/lib/dates";

export async function updateMeal(id: string, input: { date: string; time: string; type: string; title: string }) {
  const user = await requireUser();
  const v = z.object({ date: z.iso.date(), time: z.string().regex(/^\d{2}:\d{2}$/), type: z.enum(["breakfast", "lunch", "dinner", "snack"]), title: z.string().min(1).max(120) }).parse(input);
  const off = offsetIn(user.timezone, new Date(`${v.date}T12:00:00Z`));
  await svc(user, "meal_log", `/v1/meals/${z.uuid().parse(id)}`, {
    method: "PATCH", json: { eaten_at: `${v.date}T${v.time}:00${off}`, local_date: v.date, type: v.type, title: v.title },
  });
  revalidatePath("/"); revalidatePath("/diario");
  redirect("/diario");
}

export async function deleteMeal(id: string, photoKey: string | null) {
  const user = await requireUser();
  await svc(user, "meal_log", `/v1/meals/${z.uuid().parse(id)}`, { method: "DELETE" });
  if (photoKey) await svc(user, "vision", `/v1/photo?key=${encodeURIComponent(photoKey)}`, { method: "DELETE" }).catch(() => {});
  revalidatePath("/"); revalidatePath("/diario");
  redirect("/diario");
}
