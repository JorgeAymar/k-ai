import { getI18n } from "@/i18n/server";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/session";
import { svc, SvcError } from "@/lib/svc";
import { nowIn, timeIn } from "@/lib/dates";
import type { Meal, ProfileRes } from "@/lib/types";
import { MealEditor } from "./editor";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: `${t.common.pages.meal} · K-AI` };
}

export default async function ComidaPage({ params }: PageProps<"/comida/[id]">) {
  const { id } = await params;
  const user = await requireUser();
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  let meal: Meal;
  try { meal = await svc<Meal>(user, "meal_log", `/v1/meals/${id}`); }
  catch (e) { if (e instanceof SvcError && e.status === 404) notFound(); throw e; }
  const { target } = await svc<ProfileRes>(user, "profile", "/v1/profile");
  return <MealEditor goal={target?.kcal ?? 2000} meal={meal} time={timeIn(user.timezone, meal.eatenAt)} today={nowIn(user.timezone).date} />;
}
