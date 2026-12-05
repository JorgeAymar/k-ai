"use client";
import Link from "next/link";
import { Utensils } from "lucide-react";
import type { Meal } from "@/lib/types";
import { timeIn } from "@/lib/dates";
import { useI18n } from "@/i18n/client";

export function MacroPills({ p, c, f, size = "sm" }: { p: number; c: number; f: number; size?: "sm" | "md" }) {
  const { t } = useI18n();
  const a = t.today.macroAbbr;
  const cls = size === "md" ? "chip text-sm px-3 py-1" : "chip";
  return (
    <div className="flex flex-wrap gap-1.5">
      <span className={`${cls} bg-protein/10 text-protein-ink`} title={t.common.macros.protein}>{a.protein} {Math.round(p)} g</span>
      <span className={`${cls} bg-grain-soft text-ink`} title={t.common.macros.carbs}>{a.carbs} {Math.round(c)} g</span>
      <span className={`${cls} bg-fat/15 text-fat-ink`} title={t.common.macros.fat}>{a.fat} {Math.round(f)} g</span>
    </div>
  );
}

export function MealCard({ meal, tz }: { meal: Meal; tz: string }) {
  const { t, tag, num } = useI18n();
  return (
    <Link href={`/comida/${meal.id}`} className="card flex items-center gap-3 p-3 active:scale-[.99]">
      {meal.photoKey ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/photo?key=${encodeURIComponent(meal.photoKey)}`} alt="" className="size-16 shrink-0 rounded-2xl object-cover" />
      ) : (
        // Sin foto propia: icono (una foto genérica de otro plato confundiría).
        <div className="grid size-16 shrink-0 place-items-center rounded-2xl bg-primary-soft text-primary-strong"><Utensils size={24} /></div>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium text-ink-muted">{t.common.meal[meal.type]} · {timeIn(tz, meal.eatenAt, tag)}</p>
        <p className="truncate font-semibold">{meal.title}</p>
        <div className="mt-1"><MacroPills p={meal.proteinG} c={meal.carbsG} f={meal.fatG} /></div>
      </div>
      <p className="font-display text-lg font-bold tabular">{num(Math.round(meal.kcal) || 0)}<span className="ml-0.5 text-xs font-medium text-ink-muted">{t.common.kcal}</span></p>
    </Link>
  );
}
