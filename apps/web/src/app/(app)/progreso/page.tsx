import Link from "next/link";
import { Flame } from "lucide-react";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import { addDays, todayIn } from "@/lib/dates";
import type { ProfileRes } from "@/lib/types";
import { WeightForm } from "./weight-form";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/locales";
import { Scale, Utensils } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { LinkPending } from "@/components/link-pending";

type Stats = { days: { date: string; kcal: number; proteinG: number; carbsG: number; fatG: number }[]; streak: number };
const RANGES = { semana: 7, mes: 30, "3m": 90 } as const;

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: `${t.log.progress.title} · K-AI` };
}

export default async function Progreso({ searchParams }: PageProps<"/progreso">) {
  const user = await requireUser();
  const { t, num, date: fdate } = await getI18n();
  const tp = t.log.progress;
  const sp = await searchParams;
  const r = (typeof sp.r === "string" && Object.hasOwn(RANGES, sp.r) ? sp.r : "semana") as keyof typeof RANGES;
  const n = RANGES[r];
  const today = todayIn(user.timezone);
  const from = addDays(today, -(n - 1));
  const [stats, { weights: history }, prof] = await Promise.all([
    svc<Stats>(user, "meal_log", `/v1/stats?from=${from}&to=${today}`),
    svc<{ weights: { date: string; kg: number; kcal: number | null }[] }>(user, "profile", "/v1/weights?from=2000-01-01"),
    svc<ProfileRes>(user, "profile", "/v1/profile"),
  ]);
  const goal = prof.target?.kcal ?? 2000;
  const since = addDays(today, -Math.max(n, 30) + 1);
  const weights = history.filter((w) => w.date >= since);
  const goalW = prof.profile?.targetWeightKg ?? null;
  const logged = stats.days.filter((d) => d.kcal > 0);
  const avg = (k: "kcal" | "proteinG" | "carbsG" | "fatG") => (logged.length ? logged.reduce((a, d) => a + d[k], 0) / logged.length : 0);
  const mKcal = avg("proteinG") * 4 + avg("carbsG") * 4 + avg("fatG") * 9 || 1;
  const pct = { p: (avg("proteinG") * 4) / mKcal * 100, c: (avg("carbsG") * 4) / mKcal * 100, f: (avg("fatG") * 9) / mKcal * 100 };

  // Barras: un valor por día del rango (semana: 7 barras; mes/3m: agrupado por semana).
  const byDate = new Map(stats.days.map((d) => [d.date, d.kcal]));
  const bucket = n === 7 ? 1 : 7;
  const bars = Array.from({ length: Math.ceil(n / bucket) }, (_, b) => {
    const ds = Array.from({ length: bucket }, (_, k) => addDays(from, b * bucket + k)).filter((d) => d <= today);
    const vals = ds.map((d) => byDate.get(d) ?? 0).filter((v) => v > 0);
    const label = fdate(`${ds[0]}T12:00:00Z`, n === 7 ? { weekday: "narrow", timeZone: "UTC" } : { day: "numeric", month: "numeric", timeZone: "UTC" });
    const name = fdate(`${ds[0]}T12:00:00Z`, n === 7 ? { weekday: "long", timeZone: "UTC" } : { day: "numeric", month: "long", timeZone: "UTC" });
    return { label, name: n === 7 ? name : fmt(tp.weekOf, { date: name }), v: vals.length ? vals.reduce((a, x) => a + x, 0) / vals.length : 0 };
  });
  const maxBar = Math.max(goal * 1.1, ...bars.map((b) => b.v));

  const last = weights.at(-1); const first = weights[0];
  const diff = last && first ? last.kg - first.kg : 0;

  return (
    <main className="space-y-4 px-5 pb-8 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <h1 className="title">{tp.title}</h1>
      <div className="flex flex-wrap rounded-full bg-surface p-1 text-sm font-semibold">
        {(Object.keys(RANGES) as (keyof typeof RANGES)[]).map((k) => (
          <Link key={k} href={`/progreso?r=${k}`} aria-current={k === r ? "page" : undefined} className={`flex min-h-11 flex-1 items-center justify-center rounded-full px-2 py-2 text-center ${k === r ? "bg-primary text-on-primary" : "text-ink-muted"}`}>
            {k === "semana" ? tp.week : k === "mes" ? tp.month : tp.months3}<LinkPending />
          </Link>
        ))}
      </div>

      <section className="card p-5">
        <p className="section-title">{tp.avgKcal}</p>
        <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="text-sm text-ink-muted"><b className="mr-1 font-display text-5xl font-semibold tracking-tighter text-ink tabular">{num(avg("kcal"))}</b> {tp.perDay}</p>
          <p className="text-sm font-semibold tabular">{fmt(tp.max, { n: num(goal) })}</p>
        </div>
        <p className="mt-1 text-xs text-ink-muted">{fmt(tp.avgDays, { n: logged.length, total: n })}</p>
        {/* El gráfico es visual; el lector de pantalla recibe la lista de abajo. */}
        <ul className="sr-only">
          {bars.map((b, i) => <li key={i}>{fmt(b.v > 0 ? tp.barDay : tp.barEmpty, { day: b.name, kcal: num(b.v), pct: Math.round((b.v / goal) * 100) })}</li>)}
        </ul>
        {logged.length === 0 ? (
          <EmptyState icon={<Utensils size={28} />} title={tp.noMeals} className="pt-4">
            <Link href="/escanear" className="btn-secondary mt-1 text-sm">{t.today.diary.logMeal}</Link>
          </EmptyState>
        ) : (<>
        {/* Cada columna: barra rayada = máximo del día; barra de color = lo consumido. */}
        <div aria-hidden data-clip className="relative mt-6 flex h-52 items-end gap-0.5 min-[360px]:gap-1.5">
          {bars.map((b, i) => (
            <div key={i} className="flex min-w-0 flex-1 flex-col items-center gap-1">
              {b.v > 0 && bars.length <= 7 && <span className={`whitespace-nowrap text-xs font-semibold tabular ${b.v > goal ? "text-warn" : "text-ink-muted"}`}>{Math.round((b.v / goal) * 100)}%</span>}
              <div className="flex w-full items-end justify-center gap-0.5">
                <div className="hatch w-1/2 max-w-3.5 rounded-full" style={{ height: `${(goal / maxBar) * 168}px` }} />
                <div className={`w-1/2 max-w-3.5 rounded-full ${b.v === 0 ? "" : b.v > goal ? "bg-warn" : i === bars.length - 1 ? "bg-primary-line" : "border border-primary-line bg-primary"}`} style={{ height: `${b.v === 0 ? 0 : Math.max(6, (b.v / maxBar) * 168)}px` }} />
              </div>
            </div>
          ))}
        </div>
        <div aria-hidden className="mt-2 flex gap-0.5 min-[360px]:gap-1.5">{bars.map((b, i) => <span key={i} className="relative h-[1.25em] min-w-0 flex-1 text-xs text-ink-muted"><span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{bars.length > 7 && i % Math.ceil(bars.length / 5) !== 0 ? "" : b.label}</span></span>)}</div>
        <p className="mt-3 text-xs text-ink-muted">{tp.legend}</p>
        </>)}
      </section>

      <section className="card p-5" data-testid="weight">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm text-ink-muted">{tp.weight}</p>
            <p className="font-display text-4xl font-semibold tracking-tighter tabular">{last ? num(last.kg, 1) : "—"}<span className="ml-1 text-base font-semibold text-ink-muted">{t.common.kg}</span></p>
            {weights.length > 1 && <p className={`text-sm font-semibold ${diff <= 0 ? "text-secondary" : "text-ink-muted"}`}>{fmt(tp.periodDiff, { diff: `${diff > 0 ? "+" : "−"}${num(Math.abs(diff), 1)}` })}</p>}
          </div>
          <WeightForm today={today} currentKcal={prof.target?.kcal} />
        </div>
        <WeightChart num={num} day={(iso) => fdate(`${iso}T12:00:00Z`, { day: "numeric", month: "short", timeZone: "UTC" })} data={weights} goal={goalW} labels={{ empty: tp.noWeights, chart: [tp.chartLabel, first && last ? fmt(tp.chartSummary, { first: num(first.kg, 1), last: num(last.kg, 1) }) : "", goalW ? fmt(tp.goal, { kg: num(goalW, 1) }) : ""].filter(Boolean).join(". "), goal: goalW ? fmt(tp.goal, { kg: num(goalW, 1) }) : "" }} />
      </section>

      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-3">
        <section className="min-w-0 rounded-3xl bg-primary-soft p-5">
          <span aria-hidden className="grid size-11 place-items-center rounded-full bg-surface text-primary-strong"><Flame size={22} /></span>
          <p className="mt-3 font-display text-2xl font-semibold tabular">{fmt(stats.streak === 1 ? tp.streakOne : tp.streakMany, { n: num(stats.streak) })}</p>
          <p className="text-sm">{tp.streakSub}</p>
        </section>
        {prof.target && (
          <section id="max-kcal-card" className="card min-w-0 p-5 transition-shadow" data-testid="max-kcal">
            <h2 className="font-display text-base font-semibold leading-tight">{tp.maxTitle}</h2>
            {([[tp.maxDay, goal], [tp.maxWeek, goal * 7]] as const).map(([label, v]) => (
              <div key={label} className="mt-2">
                <p className="font-display text-2xl font-semibold tabular">{num(v)}<span className="ml-1 inline-block text-sm font-medium text-ink-muted">{t.common.kcal}</span></p>
                <p className="text-xs text-ink-muted">{label}</p>
              </div>
            ))}
          </section>
        )}
      </div>
      {prof.target && <p className="px-2 text-xs text-ink-muted">{tp.maxNote}</p>}

      <section className="card p-5">
        <p className="section-title">{tp.avgMacros}</p>
        {logged.length ? (
          <>
            <div aria-hidden className="mt-4 flex h-3 overflow-hidden rounded-full">
              <div className="bg-protein" style={{ width: `${pct.p}%` }} /><div className="bg-carbs" style={{ width: `${pct.c}%` }} /><div className="bg-fat" style={{ width: `${pct.f}%` }} />
            </div>
            <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(100%,5.5rem),1fr))] gap-2 text-sm">
              {([[t.common.macros.protein, pct.p, avg("proteinG"), "bg-protein"], [t.common.macros.carbs, pct.c, avg("carbsG"), "bg-carbs"], [t.common.macros.fat, pct.f, avg("fatG"), "bg-fat"]] as const).map(([l, p, g, c]) => (
                <div key={l} className="min-w-0"><span className={`mr-1.5 inline-block size-2 rounded-full ${c}`} />{l}<p className="font-semibold tabular">{num(p)} % · {num(g)} {t.common.grams}</p></div>
              ))}
            </div>
          </>
        ) : (
          <EmptyState icon={<Utensils size={28} />} title={tp.noMeals} className="pt-3">
            <Link href="/escanear" className="btn-secondary mt-1 text-sm">{t.today.diary.logMeal}</Link>
          </EmptyState>
        )}
      </section>

      {history.length > 0 && (
        <section className="card p-5">
          <h2 className="section-title">{tp.historyTitle}</h2>
          <ul className="mt-2 max-h-72 divide-y divide-border overflow-y-auto" tabIndex={0} aria-label={tp.historyTitle}>
            {history.toReversed().map((w, i, all) => (
              <li key={w.date} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 py-2 text-sm tabular">
                <span className="text-ink-muted">{fdate(new Date(`${w.date}T12:00:00Z`), { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</span>
                <span className="text-right font-semibold">{num(w.kg, 1)} {t.common.kg}</span>
                {w.kcal && (i === all.length - 1 || w.kcal !== all[i + 1]!.kcal) && <span className="col-span-2 text-xs text-ink-muted">{fmt(tp.historyKcal, { n: num(w.kcal) })}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}

    </main>
  );
}

function WeightChart({ data, goal, labels, num, day }: { data: { date: string; kg: number }[]; goal: number | null; labels: { empty: string; chart: string; goal: string }; num: (n: number, d?: number) => string; day: (iso: string) => string }) {
  // La acción ("Registrar peso") está justo encima, en la misma tarjeta.
  if (data.length < 2) return <EmptyState icon={<Scale size={28} />} title={labels.empty} className="pt-4" />;
  const W = 320, H = 120, P = 8;
  const vals = data.map((d) => d.kg).concat(goal ? [goal] : []);
  const min = Math.min(...vals) - 0.5, max = Math.max(...vals) + 0.5;
  const x = (i: number) => P + (i / (data.length - 1)) * (W - 2 * P);
  const y = (v: number) => P + (1 - (v - min) / (max - min)) * (H - 2 * P);
  const path = data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.kg).toFixed(1)}`).join(" ");
  return (
    <div className="mt-4">
    <div className="flex items-stretch gap-2">
    {/* Ejes: 3 marcas de kg y las fechas de inicio y fin (el resumen para lector de pantalla va en el gráfico). */}
    <div aria-hidden className="flex flex-col justify-between text-right text-xs text-ink-muted tabular">
      {[max, (max + min) / 2, min].map((v) => <span key={v}>{num(v, 1)}</span>)}
    </div>
    <svg viewBox={`0 0 ${W} ${H}`} className="min-w-0 flex-1 self-center" role="img" aria-label={labels.chart}>
      {[max, (max + min) / 2, min].map((v) => <line key={v} x1={P} x2={W - P} y1={y(v)} y2={y(v)} stroke="var(--color-border)" />)}
      {goal && <><line x1={P} x2={W - P} y1={y(goal)} y2={y(goal)} stroke="var(--color-secondary)" strokeDasharray="4 4" strokeWidth={1.5} />
        <text x={W - P} y={y(goal) - 4} textAnchor="end" fontSize="10" fill="var(--color-secondary)">{labels.goal}</text></>}
      <path d={`${path} L${x(data.length - 1)},${H} L${x(0)},${H} Z`} fill="var(--color-primary-line)" opacity={0.08} />
      <path d={path} fill="none" stroke="var(--color-primary-line)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      {data.map((d, i) => <circle key={d.date} cx={x(i)} cy={y(d.kg)} r={3} fill="var(--color-surface)" stroke="var(--color-primary-line)" strokeWidth={2} />)}
    </svg>
    </div>
    <div aria-hidden className="mt-1 flex flex-wrap justify-between gap-x-3 pl-10 text-xs text-ink-muted"><span>{day(data[0]!.date)}</span><span>{day(data.at(-1)!.date)}</span></div>
    </div>
  );
}
