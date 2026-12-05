import Link from "next/link";
import { Camera, Flame } from "lucide-react";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import { addDays, todayIn } from "@/lib/dates";
import type { Day, ProfileRes } from "@/lib/types";
import { Ring } from "@/components/ring";
import { MealCard } from "@/components/meal-card";
import { WaterCard } from "@/components/water-card";
import { WeekBudget } from "@/components/week-budget";
import { getBudget } from "@/lib/budget";

const DOW = ["D", "L", "M", "X", "J", "V", "S"];

export default async function Hoy({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  const today = todayIn(user.timezone);
  const sp = await searchParams;
  const date = typeof sp.d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.d) && sp.d <= today ? sp.d : today;
  const weekStart = addDays(today, -6);

  const [{ target }, day, logged, budget] = await Promise.all([
    svc<ProfileRes>(user, "profile", "/v1/profile"),
    svc<Day>(user, "meal_log", `/v1/days/${date}`),
    svc<{ dates: string[] }>(user, "meal_log", `/v1/logged-days?from=${weekStart}&to=${today}`),
    getBudget(user, date),
  ]);
  const t = target ?? { kcal: 2000, proteinG: 120, carbsG: 220, fatG: 65, waterGlasses: 8 };
  const eaten = Math.round(day.totals.kcal);
  const left = t.kcal - eaten;
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: user.timezone, hour: "numeric", hour12: false }).format(new Date()));
  const greeting = hour < 12 ? "Buenos días" : hour < 19 ? "Buenas tardes" : "Buenas noches";
  const name = user.name || user.email.split("@")[0];

  return (
    <main className="space-y-5 px-5 pb-6 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <header>
        <p className="text-sm text-ink-muted">{greeting}</p>
        <h1 className="font-display text-2xl font-bold capitalize">{name}</h1>
      </header>

      <nav className="flex justify-between" aria-label="Semana">
        {Array.from({ length: 7 }, (_, i) => {
          const d = addDays(weekStart, i);
          const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
          const active = d === date;
          return (
            <Link key={d} href={d === today ? "/" : `/?d=${d}`} className="flex flex-col items-center gap-1">
              <span className="text-xs font-medium text-ink-muted">{DOW[dow]}</span>
              <span className={`grid size-10 place-items-center rounded-full text-sm font-semibold tabular ${
                active ? "bg-primary text-white" : d === today ? "border-2 border-primary text-primary-strong" : "bg-surface border border-border"}`}>
                {Number(d.slice(8))}
              </span>
              <span className={`size-1.5 rounded-full ${logged.dates.includes(d) ? (active ? "bg-primary" : "bg-secondary") : "bg-transparent"}`} />
            </Link>
          );
        })}
      </nav>

      <section className="card flex items-center justify-between gap-2 p-5">
        <div className="w-20 text-center">
          <p className="font-display text-xl font-bold tabular">{eaten.toLocaleString("es-MX")}</p>
          <p className="text-xs text-ink-muted">Consumidas</p>
        </div>
        <Ring value={eaten} max={t.kcal} size={176} stroke={14} color={left < 0 ? "#B9B2A8" : "var(--color-primary)"}>
          <div>
            <Flame size={18} className="mx-auto text-primary" />
            <p className="font-display text-4xl font-extrabold leading-tight tabular">{Math.abs(left).toLocaleString("es-MX")}</p>
            <p className="text-xs text-ink-muted">{left >= 0 ? "kcal disponibles" : "kcal sobre el máximo"}</p>
          </div>
        </Ring>
        <div className="w-20 text-center">
          <p className="font-display text-xl font-bold tabular">{t.kcal.toLocaleString("es-MX")}</p>
          <p className="text-xs text-ink-muted">Máx. diario</p>
        </div>
      </section>

      {eaten > 0 && (left < 0 || eaten >= t.kcal * 0.9) && (
        <p className={`-mt-2 rounded-xl p-3 text-sm ${left < 0 ? "bg-[#F3EEE7]" : "bg-[#FFF4D6] text-[#6b5000]"}`}>
          {left < 0 ? <>Pasaste tu máximo diario por <b>{Math.abs(left).toLocaleString("es-MX")} kcal</b>. Lo compensamos en tu presupuesto semanal.</>
            : <>Estás cerca de tu máximo diario: te quedan <b>{left.toLocaleString("es-MX")} kcal</b>. Elige algo ligero.</>}
        </p>
      )}

      <section className="grid grid-cols-3 gap-3">
        {([
          ["Proteína", day.totals.proteinG, t.proteinG, "var(--color-protein)"],
          ["Carbos", day.totals.carbsG, t.carbsG, "var(--color-carbs)"],
          ["Grasas", day.totals.fatG, t.fatG, "var(--color-fat)"],
        ] as const).map(([label, v, max, color]) => (
          <div key={label} className="card flex flex-col items-center p-3">
            <Ring value={v} max={max} size={64} stroke={7} color={color}>
              <span className="text-xs font-bold tabular">{Math.round(v)}</span>
            </Ring>
            <p className="mt-2 text-sm font-semibold">{label}</p>
            <p className="text-xs text-ink-muted tabular">de {max} g</p>
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="section-title">{date === today ? "Comidas de hoy" : "Comidas del día"}</h2>
          <Link href="/agregar" className="text-sm font-semibold text-primary-strong">+ Agregar</Link>
        </div>
        {day.meals.length === 0 ? (
          <Link href="/escanear" className="card flex items-center gap-4 border-dashed p-5">
            <span className="grid size-12 place-items-center rounded-full bg-primary-soft text-primary"><Camera /></span>
            <span><b className="block">Registra tu primera comida</b><span className="text-sm text-ink-muted">Toma una foto y la IA hace el resto</span></span>
          </Link>
        ) : (
          day.meals.map((m) => <MealCard key={m.id} meal={m} tz={user.timezone} />)
        )}
      </section>

      <WeekBudget b={budget} />

      <WaterCard date={date} glasses={day.water} goal={t.waterGlasses} />
    </main>
  );
}
