import Link from "next/link";
import { Flame } from "lucide-react";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import { addDays, todayIn } from "@/lib/dates";
import type { ProfileRes } from "@/lib/types";
import { WeightForm } from "./weight-form";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/locales";

type Stats = { days: { date: string; kcal: number; proteinG: number; carbsG: number; fatG: number }[]; streak: number };
const RANGES = { semana: 7, mes: 30, "3m": 90 } as const;

export default async function Progreso({ searchParams }: PageProps<"/progreso">) {
  const user = await requireUser();
  const { t, num, date: fdate } = await getI18n();
  const tp = t.log.progress;
  const sp = await searchParams;
  const r = (typeof sp.r === "string" && sp.r in RANGES ? sp.r : "semana") as keyof typeof RANGES;
  const n = RANGES[r];
  const today = todayIn(user.timezone);
  const from = addDays(today, -(n - 1));
  const [stats, { weights }, prof] = await Promise.all([
    svc<Stats>(user, "meal_log", `/v1/stats?from=${from}&to=${today}`),
    svc<{ weights: { date: string; kg: number }[] }>(user, "profile", `/v1/weights?from=${addDays(today, -Math.max(n, 30) + 1)}`),
    svc<ProfileRes>(user, "profile", "/v1/profile"),
  ]);
  const goal = prof.target?.kcal ?? 2000;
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
    return { label, v: vals.length ? vals.reduce((a, x) => a + x, 0) / vals.length : 0 };
  });
  const maxBar = Math.max(goal * 1.2, ...bars.map((b) => b.v));

  const last = weights.at(-1); const first = weights[0];
  const diff = last && first ? last.kg - first.kg : 0;

  return (
    <main className="space-y-5 px-5 pb-6 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <h1 className="font-display text-2xl font-bold">{tp.title}</h1>
      <div className="grid grid-cols-3 rounded-2xl bg-border/60 p-1 text-sm font-semibold">
        {(Object.keys(RANGES) as (keyof typeof RANGES)[]).map((k) => (
          <Link key={k} href={`/progreso?r=${k}`} className={`rounded-xl py-2 text-center ${k === r ? "bg-surface shadow-sm" : "text-ink-muted"}`}>
            {k === "semana" ? tp.week : k === "mes" ? tp.month : tp.months3}
          </Link>
        ))}
      </div>

      <section className="card p-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm text-ink-muted">{tp.weight}</p>
            <p className="font-display text-4xl font-extrabold tabular">{last ? num(last.kg, 1) : "—"}<span className="ml-1 text-base font-semibold text-ink-muted">kg</span></p>
            {weights.length > 1 && <p className={`text-sm font-semibold ${diff <= 0 ? "text-secondary" : "text-ink-muted"}`}>{fmt(tp.periodDiff, { diff: `${diff > 0 ? "+" : "−"}${num(Math.abs(diff), 1)}` })}</p>}
          </div>
          <WeightForm today={today} />
        </div>
        <WeightChart data={weights} goal={goalW} labels={{ empty: tp.noWeights, chart: tp.chartLabel, goal: goalW ? fmt(tp.goal, { kg: num(goalW, 1) }) : "" }} />
      </section>

      <section className="card p-5">
        <div className="flex items-baseline justify-between">
          <p className="section-title">{tp.avgKcal}</p>
          <p className="text-sm text-ink-muted tabular"><b className="text-ink">{num(avg("kcal"))}</b> {tp.perDay}</p>
        </div>
        <div className="relative mt-6 flex h-40 items-end gap-2">
          <div className="absolute inset-x-0 border-t border-dashed border-ink-muted/50" style={{ bottom: `${(goal / maxBar) * 100}%` }}>
            <span className="absolute -top-5 right-0 text-[10px] text-ink-muted tabular">{fmt(tp.max, { n: num(goal) })}</span>
          </div>
          {bars.map((b, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-1">
              {b.v > 0 && <span className={`text-[10px] font-semibold tabular ${b.v > goal ? "text-warn" : "text-ink-muted"}`}>{Math.round((b.v / goal) * 100)}%</span>}
              <div className={`w-full max-w-[22px] rounded-full ${b.v === 0 ? "hatch" : b.v > goal ? "bg-warn/80" : i === bars.length - 1 ? "bg-primary" : "bg-primary-soft"}`} style={{ height: `${b.v === 0 ? 128 * 0.5 : Math.max(6, (b.v / maxBar) * 120)}px` }} />
            </div>
          ))}
        </div>
        <div className="mt-1 flex gap-1.5">{bars.map((b, i) => <span key={i} className="flex-1 text-center text-[10px] text-ink-muted">{b.label}</span>)}</div>
      </section>

      <section className="card p-5">
        <p className="section-title">{tp.avgMacros}</p>
        {logged.length ? (
          <>
            <div className="mt-4 flex h-3 overflow-hidden rounded-full">
              <div className="bg-protein" style={{ width: `${pct.p}%` }} /><div className="bg-carbs" style={{ width: `${pct.c}%` }} /><div className="bg-fat" style={{ width: `${pct.f}%` }} />
            </div>
            <div className="mt-3 grid grid-cols-3 text-sm">
              {([[t.common.macros.protein, pct.p, avg("proteinG"), "bg-protein"], [tp.carbsShort, pct.c, avg("carbsG"), "bg-carbs"], [t.common.macros.fat, pct.f, avg("fatG"), "bg-fat"]] as const).map(([l, p, g, c]) => (
                <div key={l}><span className={`mr-1.5 inline-block size-2 rounded-full ${c}`} />{l}<p className="font-semibold tabular">{num(p)} % · {num(g)} {t.common.grams}</p></div>
              ))}
            </div>
          </>
        ) : <p className="mt-2 text-sm text-ink-muted">{tp.noMeals}</p>}
      </section>

      <section className="card flex items-center gap-4 p-5">
        <span className="grid size-14 place-items-center rounded-2xl bg-primary-soft text-primary-strong"><Flame size={28} /></span>
        <div>
          <p className="font-display text-2xl font-bold tabular">{fmt(stats.streak === 1 ? tp.streakOne : tp.streakMany, { n: num(stats.streak) })}</p>
          <p className="text-sm text-ink-muted">{tp.streakSub}</p>
        </div>
      </section>
    </main>
  );
}

function WeightChart({ data, goal, labels }: { data: { date: string; kg: number }[]; goal: number | null; labels: { empty: string; chart: string; goal: string } }) {
  if (data.length < 2) return <p className="mt-4 text-sm text-ink-muted">{labels.empty}</p>;
  const W = 320, H = 120, P = 8;
  const vals = data.map((d) => d.kg).concat(goal ? [goal] : []);
  const min = Math.min(...vals) - 0.5, max = Math.max(...vals) + 0.5;
  const x = (i: number) => P + (i / (data.length - 1)) * (W - 2 * P);
  const y = (v: number) => P + (1 - (v - min) / (max - min)) * (H - 2 * P);
  const path = data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.kg).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-4 w-full" role="img" aria-label={labels.chart}>
      {goal && <><line x1={P} x2={W - P} y1={y(goal)} y2={y(goal)} stroke="var(--color-secondary)" strokeDasharray="4 4" strokeWidth={1.5} />
        <text x={W - P} y={y(goal) - 4} textAnchor="end" fontSize="10" fill="var(--color-secondary)">{labels.goal}</text></>}
      <path d={`${path} L${x(data.length - 1)},${H} L${x(0)},${H} Z`} fill="var(--color-primary)" opacity={0.08} />
      <path d={path} fill="none" stroke="var(--color-primary)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      {data.map((d, i) => <circle key={d.date} cx={x(i)} cy={y(d.kg)} r={3} fill="var(--color-surface)" stroke="var(--color-primary)" strokeWidth={2} />)}
    </svg>
  );
}
