"use client";
import { useOptimistic, useTransition } from "react";
import { GlassWater } from "lucide-react";
import { setWater } from "@/app/(app)/actions";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/locales";

export function WaterCard({ date, glasses, goal }: { date: string; glasses: number; goal: number }) {
  const { t: { today: { water: t } } } = useI18n();
  const [value, setValue] = useOptimistic(glasses);
  const [, start] = useTransition();
  const tap = (n: number) => start(async () => { const next = n === value ? n - 1 : n; setValue(next); await setWater(date, next); });
  return (
    <div className="card p-4">
      <div className="flex items-baseline justify-between">
        <p className="section-title">{t.title}</p>
        <p className="text-sm text-ink-muted tabular"><b className="text-ink">{value}</b> / {goal} {goal === 1 ? t.glass : t.glasses}</p>
      </div>
      {/* 4 por fila para que cada vaso mida al menos 44 px de alto y de ancho en un teléfono. */}
      <div className="mt-3 grid grid-cols-4 gap-2">
        {Array.from({ length: goal }, (_, i) => (
          <button key={i} onClick={() => tap(i + 1)} aria-label={fmt(i === 0 ? t.glassN : t.glassesN, { n: i + 1 })} aria-pressed={i < value}
            className={`grid h-11 min-w-11 place-items-center rounded-xl transition ${i < value ? "bg-secondary-soft text-secondary" : "bg-bg text-ink-muted/40"}`}>
            <GlassWater size={20} />
          </button>
        ))}
      </div>
    </div>
  );
}
