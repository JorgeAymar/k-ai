import { Fragment } from "react";
import { CalendarRange } from "lucide-react";
import type { Budget } from "@/lib/budget";
import { fmt as fill } from "@/i18n/locales";
import { getI18n } from "@/i18n/server";

/** Inserta valores en un texto del diccionario y los resalta en negrita ({var} → <b>valor</b>). */
export function rich(s: string, vars: Record<string, React.ReactNode>) {
  return s.split(/\{(\w+)\}/g).map((part, i) =>
    i % 2 === 0 ? <Fragment key={i}>{part}</Fragment> : <b key={i}>{part in vars ? vars[part] : `{${part}}`}</b>);
}

/** Presupuesto semanal: límite, consumido, restante y kcal/día para no pasarse. */
export async function WeekBudget({ b, pastRange }: { b: Budget; pastRange?: string }) {
  const { t: { today: t }, num } = await getI18n();
  const pct = Math.min(100, (b.weekConsumed / b.weekLimit) * 100);
  const left = b.weekLimit - b.weekConsumed;
  const over = left < 0;
  const tight = !over && b.perDayToStayOnTrack < b.dailyLimit * 0.85;
  const under = !over && b.underPlanKcal > 0;
  const when = b.daysLeft === 1 ? t.budget.whenToday : fill(t.budget.whenDays, { n: b.daysLeft });
  const kcal = (n: number) => `${num(Math.round(n) || 0)} kcal`;
  const perDay = (n: number) => fill(t.budget.kcalPerDay, { n: num(n) });
  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-3">
        <p className="section-title flex items-center gap-2"><CalendarRange size={18} className="text-primary-strong" />{pastRange ? fill(t.budget.pastTitle, { range: pastRange }) : t.budget.title}</p>
        <p className="shrink-0 text-xs text-ink-muted">{t.budget.range}</p>
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-x-3">
        <p className="font-display text-4xl font-semibold tracking-tighter tabular">{num(Math.round(b.weekConsumed))}</p>
        <p className="pb-1 text-sm text-ink-muted tabular">{rich(t.budget.ofMax, { max: <span className="text-ink">{num(b.weekLimit)}</span> })}</p>
      </div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-bg">
        <div className={`h-full rounded-full transition-all ${over ? "bg-warn" : pct > 90 ? "bg-carbs" : "bg-primary-line"}`} style={{ width: `${pct}%` }} />
      </div>
      <p className={`mt-3 rounded-xl p-4 text-sm ${over ? "bg-warn-soft text-warn" : tight && !pastRange ? "bg-grain-soft text-ink" : "bg-secondary-soft text-secondary"}`}>
        {pastRange
          // Viendo un día pasado: solo el total de esa semana, sin consejos para "hoy" o "mañana".
          ? rich(over ? t.budget.pastOver : t.budget.pastLeft, { kcal: kcal(Math.abs(left)) })
          : over
          ? rich(t.budget.over, { kcal: kcal(-left) })
          : under
            // Vas por debajo del plan: el máximo diario sigue siendo el tope; no se recomienda "recuperar" kcal.
            ? rich(fill(t.budget.under, { when }), { perDay: perDay(b.dailyLimit) })
            : rich(fill(t.budget.left, { when }), { kcal: kcal(left), perDay: perDay(b.perDayToStayOnTrack) })}
      </p>
    </section>
  );
}
