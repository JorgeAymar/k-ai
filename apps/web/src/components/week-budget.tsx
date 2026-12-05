import { CalendarRange } from "lucide-react";
import type { Budget } from "@/lib/budget";

const fmt = (n: number) => Math.round(n).toLocaleString("es-MX");

/** Presupuesto semanal: límite, consumido, restante y kcal/día para no pasarse. */
export function WeekBudget({ b }: { b: Budget }) {
  const pct = Math.min(100, (b.weekConsumed / b.weekLimit) * 100);
  const left = b.weekLimit - b.weekConsumed;
  const over = left < 0;
  const tight = !over && b.perDayToStayOnTrack < b.dailyLimit * 0.85;
  return (
    <section className="card p-5">
      <div className="flex items-center justify-between">
        <p className="section-title flex items-center gap-2"><CalendarRange size={18} className="text-primary" />Esta semana</p>
        <p className="text-xs text-ink-muted">Lun a dom</p>
      </div>
      <div className="mt-3 flex items-end justify-between">
        <p className="font-display text-3xl font-extrabold tabular">{fmt(b.weekConsumed)}</p>
        <p className="pb-1 text-sm text-ink-muted tabular">de <b className="text-ink">{fmt(b.weekLimit)}</b> kcal máx.</p>
      </div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-border">
        <div className={`h-full rounded-full transition-all ${over ? "bg-[#B9B2A8]" : pct > 90 ? "bg-carbs" : "bg-primary"}`} style={{ width: `${pct}%` }} />
      </div>
      <p className={`mt-3 rounded-xl p-3 text-sm ${over ? "bg-[#F3EEE7] text-ink" : tight ? "bg-[#FFF4D6] text-[#6b5000]" : "bg-secondary-soft text-secondary"}`}>
        {over
          ? <>Superaste el máximo semanal por <b>{fmt(-left)} kcal</b>. Sin culpa: mañana es un buen día para volver al plan.</>
          : <>Te quedan <b>{fmt(left)} kcal</b> esta semana. Para no pasarte: máximo <b>{fmt(b.perDayToStayOnTrack)} kcal/día</b> {b.daysLeft === 1 ? "hoy" : `los próximos ${b.daysLeft} días`}.</>}
      </p>
    </section>
  );
}
