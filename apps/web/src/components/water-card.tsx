"use client";
import { useOptimistic, useTransition } from "react";
import { Droplet, GlassWater, Minus, Plus } from "lucide-react";
import { setWater } from "@/app/(app)/actions";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/locales";
import { toast, useSafely } from "@/components/toast";

/** `day`: etiqueta del día cuando no es hoy. Se monta con key={date}: nunca arrastra estado de otro día. */
export function WaterCard({ date, glasses, goal, day }: { date: string; glasses: number; goal: number; day?: string }) {
  const { t: { today: { water: t } } } = useI18n();
  const [value, setValue] = useOptimistic(glasses);
  const [pending, start] = useTransition();
  const safely = useSafely();
  const { t: { today } } = useI18n();
  const save = (next: number) => start(async () => { setValue(next); await safely(() => setWater(date, next), today.waterSaveFailed); });
  // Tocar el último vaso lleno lo quita: se avisa para que no sorprenda.
  const tap = (n: number) => { if (n === value) toast(t.removed); save(n === value ? n - 1 : n); };
  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-center gap-3">
        <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-full bg-secondary-soft text-secondary max-[360px]:hidden"><Droplet size={20} fill="currentColor" /></span>
        <div className="min-w-0 flex-1">
          <p className="section-title">{t.title}{day && ` · ${day}`}</p>
          <p className="text-sm text-ink-muted tabular"><b className="text-ink">{value}</b> / {goal} {goal === 1 ? t.glass : t.glasses}</p>
        </div>
        {/* Para anotar más vasos que la meta o quitar uno. */}
        <div className="ml-auto flex gap-2">
          <button type="button" disabled={pending || value <= 0} onClick={() => save(value - 1)} aria-label={t.less} className="grid size-11 place-items-center rounded-full bg-bg disabled:opacity-40"><Minus size={18} /></button>
          <button type="button" disabled={pending || value >= 30} onClick={() => save(value + 1)} aria-label={t.more} className="grid size-11 place-items-center rounded-full bg-bg disabled:opacity-40"><Plus size={18} /></button>
        </div>
      </div>
      {/* 4 por fila para que cada vaso mida al menos 44 px de alto y de ancho en un teléfono. */}
      <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(max(44px,calc(25%-0.5rem)),1fr))] gap-2">
        {Array.from({ length: goal }, (_, i) => (
          <button key={i} onClick={() => tap(i + 1)} aria-label={fmt(i === 0 ? t.glassN : t.glassesN, { n: i + 1 })} aria-pressed={i < value}
            className={`grid h-11 place-items-center rounded-xl transition ${i < value ? "bg-secondary-soft text-secondary" : "bg-bg text-field"}`}>
            <GlassWater size={20} />
          </button>
        ))}
      </div>
    </div>
  );
}
