import Link from "next/link";
import { Flame } from "lucide-react";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import { addDays, todayIn } from "@/lib/dates";
import type { ProfileRes } from "@/lib/types";
import { WeightForm } from "./weight-form";

type Stats = { days: { date: string; kcal: number; proteinG: number; carbsG: number; fatG: number }[]; streak: number };
const RANGES = { semana: 7, mes: 30, "3m": 90 } as const;

export default async function Progreso({ searchParams }: PageProps<"/progreso">) {
  const user = await requireUser();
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
    const label = n === 7 ? "DLMXJVS"[new Date(`${ds[0]}T12:00:00Z`).getUTCDay()]! : `${Number(ds[0]!.slice(8))}/${Number(ds[0]!.slice(5, 7))}`;
    return { label, v: vals.length ? vals.reduce((a, x) => a + x, 0) / vals.length : 0 };
  });
  const maxBar = Math.max(goal * 1.2, ...bars.map((b) => b.v));

  const last = weights.at(-1); const first = weights[0];
  const diff = last && first ? last.kg - first.kg : 0;

  return (
    <main className="space-y-5 px-5 pb-6 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <h1 className="font-display text-2xl font-bold">Progreso</h1>
      <div className="grid grid-cols-3 rounded-2xl bg-border/60 p-1 text-sm font-semibold">
        {(Object.keys(RANGES) as (keyof typeof RANGES)[]).map((k) => (
          <Link key={k} href={`/progreso?r=${k}`} className={`rounded-xl py-2 text-center ${k === r ? "bg-surface shadow-sm" : "text-ink-muted"}`}>
            {k === "semana" ? "Semana" : k === "mes" ? "Mes" : "3 meses"}
          </Link>
        ))}
      </div>

      <section className="card p-5">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm text-ink-muted">Peso</p>
            <p className="font-display text-4xl font-extrabold tabular">{last ? last.kg.toFixed(1).replace(".", ",") : "—"}<span className="ml-1 text-base font-semibold text-ink-muted">kg</span></p>
            {weights.length > 1 && <p className={`text-sm font-semibold ${diff <= 0 ? "text-secondary" : "text-ink-muted"}`}>{diff > 0 ? "+" : "−"}{Math.abs(diff).toFixed(1).replace(".", ",")} kg en el periodo</p>}
          </div>
          <WeightForm today={today} />
        </div>
        <WeightChart data={weights} goal={goalW} />
      </section>

      <section className="card p-5">
        <div className="flex items-baseline justify-between">
          <p className="section-title">Calorías promedio</p>
          <p className="text-sm text-ink-muted tabular"><b className="text-ink">{Math.round(avg("kcal")).toLocaleString("es-MX")}</b> kcal/día</p>
        </div>
        <div className="relative mt-4 flex h-36 items-end gap-1.5">
          <div className="absolute inset-x-0 border-t border-dashed border-ink-muted/50" style={{ bottom: `${(goal / maxBar) * 100}%` }}>
            <span className="absolute -top-5 right-0 text-[10px] text-ink-muted tabular">Máx. {goal.toLocaleString("es-MX")}</span>
          </div>
          {bars.map((b, i) => (
            <div key={i} className="flex flex-1 flex-col items-center gap-1">
              <div className={`w-full rounded-t-lg ${b.v === 0 ? "bg-border" : b.v > goal ? "bg-[#C9C3BA]" : "bg-primary/80"}`} style={{ height: `${Math.max(3, (b.v / maxBar) * 128)}px` }} />
            </div>
          ))}
        </div>
        <div className="mt-1 flex gap-1.5">{bars.map((b, i) => <span key={i} className="flex-1 text-center text-[10px] text-ink-muted">{b.label}</span>)}</div>
      </section>

      <section className="card p-5">
        <p className="section-title">Macros promedio</p>
        {logged.length ? (
          <>
            <div className="mt-4 flex h-3 overflow-hidden rounded-full">
              <div className="bg-protein" style={{ width: `${pct.p}%` }} /><div className="bg-carbs" style={{ width: `${pct.c}%` }} /><div className="bg-fat" style={{ width: `${pct.f}%` }} />
            </div>
            <div className="mt-3 grid grid-cols-3 text-sm">
              {([["Proteína", pct.p, avg("proteinG"), "bg-protein"], ["Carbos", pct.c, avg("carbsG"), "bg-carbs"], ["Grasas", pct.f, avg("fatG"), "bg-fat"]] as const).map(([l, p, g, c]) => (
                <div key={l}><span className={`mr-1.5 inline-block size-2 rounded-full ${c}`} />{l}<p className="font-semibold tabular">{Math.round(p)} % · {Math.round(g)} g</p></div>
              ))}
            </div>
          </>
        ) : <p className="mt-2 text-sm text-ink-muted">Registra comidas para ver tus promedios.</p>}
      </section>

      <section className="card flex items-center gap-4 p-5">
        <span className="grid size-14 place-items-center rounded-2xl bg-primary-soft text-primary"><Flame size={28} /></span>
        <div>
          <p className="font-display text-2xl font-bold tabular">{stats.streak} {stats.streak === 1 ? "día" : "días"}</p>
          <p className="text-sm text-ink-muted">seguidos registrando</p>
        </div>
      </section>
    </main>
  );
}

function WeightChart({ data, goal }: { data: { date: string; kg: number }[]; goal: number | null }) {
  if (data.length < 2) return <p className="mt-4 text-sm text-ink-muted">Registra tu peso varios días para ver la tendencia.</p>;
  const W = 320, H = 120, P = 8;
  const vals = data.map((d) => d.kg).concat(goal ? [goal] : []);
  const min = Math.min(...vals) - 0.5, max = Math.max(...vals) + 0.5;
  const x = (i: number) => P + (i / (data.length - 1)) * (W - 2 * P);
  const y = (v: number) => P + (1 - (v - min) / (max - min)) * (H - 2 * P);
  const path = data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.kg).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-4 w-full" role="img" aria-label="Gráfico de peso">
      {goal && <><line x1={P} x2={W - P} y1={y(goal)} y2={y(goal)} stroke="#2E7D5B" strokeDasharray="4 4" strokeWidth={1.5} />
        <text x={W - P} y={y(goal) - 4} textAnchor="end" fontSize="10" fill="#2E7D5B">Meta {goal} kg</text></>}
      <path d={`${path} L${x(data.length - 1)},${H} L${x(0)},${H} Z`} fill="var(--color-primary)" opacity={0.08} />
      <path d={path} fill="none" stroke="var(--color-primary)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      {data.map((d, i) => <circle key={d.date} cx={x(i)} cy={y(d.kg)} r={3} fill="#fff" stroke="var(--color-primary)" strokeWidth={2} />)}
    </svg>
  );
}
