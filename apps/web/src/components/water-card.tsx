"use client";
import { useOptimistic, useTransition } from "react";
import { GlassWater } from "lucide-react";
import { setWater } from "@/app/(app)/actions";

export function WaterCard({ date, glasses, goal }: { date: string; glasses: number; goal: number }) {
  const [value, setValue] = useOptimistic(glasses);
  const [, start] = useTransition();
  const tap = (n: number) => start(async () => { const next = n === value ? n - 1 : n; setValue(next); await setWater(date, next); });
  return (
    <div className="card p-4">
      <div className="flex items-baseline justify-between">
        <p className="section-title">Agua</p>
        <p className="text-sm text-ink-muted tabular"><b className="text-ink">{value}</b> / {goal} vasos</p>
      </div>
      <div className="mt-3 flex justify-between">
        {Array.from({ length: goal }, (_, i) => (
          <button key={i} onClick={() => tap(i + 1)} aria-label={`${i + 1} vasos`}
            className={`grid size-9 place-items-center rounded-xl transition ${i < value ? "bg-[#E6F0FA] text-fat" : "bg-bg text-[#C9C3BA]"}`}>
            <GlassWater size={20} />
          </button>
        ))}
      </div>
    </div>
  );
}
