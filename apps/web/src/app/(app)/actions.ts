"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";

export async function setWater(date: string, glasses: number) {
  const user = await requireUser();
  const d = z.iso.date().parse(date);
  await svc(user, "meal_log", `/v1/water/${d}`, { method: "PUT", json: { glasses: z.number().int().min(0).max(30).parse(glasses) } });
  revalidatePath("/");
}

export async function addWeight(kg: number, date: string) {
  const user = await requireUser();
  await svc(user, "profile", "/v1/weights", { method: "POST", json: { kg, date } });
  revalidatePath("/progreso");
}
