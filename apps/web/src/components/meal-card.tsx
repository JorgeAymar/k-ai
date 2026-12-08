"use client";
import Link from "next/link";
import { Utensils } from "lucide-react";
import type { Meal } from "@/lib/types";
import { timeIn } from "@/lib/dates";
import { useI18n } from "@/i18n/client";

/** Fila de una comida. `showType`: antepone el tipo (en listas que no están agrupadas por tipo). `bare`: sin tarjeta propia (va dentro de otra). */
export function MealCard({ meal, tz, bare, showType = true }: { meal: Meal; tz: string; bare?: boolean; showType?: boolean }) {
  const { t, tag, num } = useI18n();
  const a = t.today.macroAbbr;
  return (
    <Link href={`/comida/${meal.id}`} className={`flex flex-wrap items-center gap-3 active:scale-[.99] ${bare ? "py-3" : "card p-4"}`}>
      {meal.photoKey ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/photo?key=${encodeURIComponent(meal.photoKey)}`} alt="" className="size-14 shrink-0 rounded-full object-cover" />
      ) : (
        // Sin foto propia: icono (una foto genérica de otro plato confundiría).
        <div className="grid size-14 shrink-0 place-items-center rounded-full bg-bg text-ink-muted"><Utensils size={20} /></div>
      )}
      <div className="min-w-0 flex-[1_1_8rem]">
        <p className="line-clamp-2 font-semibold leading-snug">{meal.title}</p>
        <p className="mt-0.5 text-xs text-ink-muted">{showType && `${t.common.meal[meal.type]} · `}{timeIn(tz, meal.eatenAt, tag)}</p>
        <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs font-semibold tabular">
          <span className="text-protein-ink" title={t.common.macros.protein}>{a.protein} {Math.round(meal.proteinG)} g</span>
          <span className="text-carbs-ink" title={t.common.macros.carbs}>{a.carbs} {Math.round(meal.carbsG)} g</span>
          <span className="text-fat-ink" title={t.common.macros.fat}>{a.fat} {Math.round(meal.fatG)} g</span>
        </p>
      </div>
      <p className="ml-auto font-display text-lg font-semibold tabular">{num(Math.round(meal.kcal) || 0)}<span className="ml-0.5 text-xs font-medium text-ink-muted">{t.common.kcal}</span></p>
    </Link>
  );
}

/** Totales de macros en tres casillas (detalle y revisión de una comida). */
export function MacroTiles({ p, c, f }: { p: number; c: number; f: number }) {
  const { t, num } = useI18n();
  return (
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,5rem),1fr))] gap-2">
      {([[t.common.macros.protein, p, "bg-protein"], [t.log.progress.carbsShort, c, "bg-carbs"], [t.common.macros.fat, f, "bg-fat"]] as const).map(([l, v, color]) => (
        <div key={l} className="min-w-0 rounded-xl bg-bg p-3">
          <span aria-hidden className={`mb-2 block h-1.5 w-6 rounded-full ${color}`} />
          <p className="font-display text-xl font-semibold tabular">{num(Math.round(v))} {t.common.grams}</p>
          <p className="text-xs text-ink-muted">{l}</p>
        </div>
      ))}
    </div>
  );
}
