import Link from "next/link";
import { Utensils } from "lucide-react";
import type { Meal } from "@/lib/types";
import { MEAL_LABEL, timeIn } from "@/lib/dates";

export function MacroPills({ p, c, f, size = "sm" }: { p: number; c: number; f: number; size?: "sm" | "md" }) {
  const cls = size === "md" ? "chip text-sm px-3 py-1" : "chip";
  return (
    <div className="flex flex-wrap gap-1.5">
      <span className={`${cls} bg-[#FDECEC] text-protein`}>P {Math.round(p)} g</span>
      <span className={`${cls} bg-[#FFF4D6] text-[#8a6700]`}>C {Math.round(c)} g</span>
      <span className={`${cls} bg-[#E6F0FA] text-fat`}>G {Math.round(f)} g</span>
    </div>
  );
}

export function MealCard({ meal, tz }: { meal: Meal; tz: string }) {
  return (
    <Link href={`/comida/${meal.id}`} className="card flex items-center gap-3 p-3 active:scale-[.99]">
      {meal.photoKey ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/photo?key=${encodeURIComponent(meal.photoKey)}`} alt="" className="size-16 shrink-0 rounded-2xl object-cover" />
      ) : (
        <div className="grid size-16 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary"><Utensils size={24} /></div>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-ink-muted">{MEAL_LABEL[meal.type]} · {timeIn(tz, meal.eatenAt)}</p>
        <p className="truncate font-semibold">{meal.title}</p>
        <div className="mt-1"><MacroPills p={meal.proteinG} c={meal.carbsG} f={meal.fatG} /></div>
      </div>
      <p className="font-display text-lg font-bold tabular">{Math.round(meal.kcal)}<span className="ml-0.5 text-xs font-medium text-ink-muted">kcal</span></p>
    </Link>
  );
}
