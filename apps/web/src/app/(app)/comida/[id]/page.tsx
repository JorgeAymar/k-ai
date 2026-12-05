import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { svc, SvcError } from "@/lib/svc";
import { nowIn, timeIn } from "@/lib/dates";
import type { Meal } from "@/lib/types";
import { MealEditor } from "./editor";

export default async function ComidaPage({ params }: PageProps<"/comida/[id]">) {
  const { id } = await params;
  const user = await requireUser();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  let meal: Meal;
  try { meal = await svc<Meal>(user, "meal_log", `/v1/meals/${id}`); }
  catch (e) { if (e instanceof SvcError && e.status === 404) notFound(); throw e; }
  return <MealEditor meal={meal} time={timeIn(user.timezone, meal.eatenAt)} today={nowIn(user.timezone).date} />;
}
