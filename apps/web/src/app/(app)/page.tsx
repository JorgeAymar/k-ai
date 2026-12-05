import Link from "next/link";
import { Camera, ChevronLeft, ChevronRight, Flame } from "lucide-react";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import { addDays, todayIn } from "@/lib/dates";
import type { Day, ProfileRes } from "@/lib/types";
import { Ring } from "@/components/ring";
import { MealCard } from "@/components/meal-card";
import { WaterCard } from "@/components/water-card";
import { WeekBudget, rich } from "@/components/week-budget";
import { getBudget, weekRange } from "@/lib/budget";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/locales";
import { Logo } from "@/components/logo";

// La tira va de lunes a domingo, igual que el presupuesto semanal.
const DOW = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const dayHref = (d: string, today: string) => (d === today ? "/" : `/?d=${d}`);

export default async function Hoy({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  const { t: dict, num, date: fdate } = await getI18n();
  const tt = dict.today;
  const fmtInt = (n: number) => num(Math.round(n) || 0);
  const shortDate = (iso: string) => fdate(`${iso}T12:00:00Z`, { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "");
  const today = todayIn(user.timezone);
  const sp = await searchParams;
  const date = typeof sp.d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.d) && sp.d <= today ? sp.d : today;
  const { start: weekStart, end: weekEnd } = weekRange(date);
  const prevWeek = addDays(weekStart, -1); // domingo de la semana anterior
  const nextWeek = addDays(weekEnd, 1) <= today ? (addDays(weekEnd, 7) <= today ? addDays(weekEnd, 7) : today) : null;

  const [{ target }, day, logged, budget] = await Promise.all([
    svc<ProfileRes>(user, "profile", "/v1/profile"),
    svc<Day>(user, "meal_log", `/v1/days/${date}`),
    svc<{ dates: string[] }>(user, "meal_log", `/v1/logged-days?from=${weekStart}&to=${weekEnd < today ? weekEnd : today}`),
    getBudget(user, date),
  ]);
  const t = target ?? { kcal: 2000, proteinG: 120, carbsG: 220, fatG: 65, waterGlasses: 8 };
  const eaten = Math.round(day.totals.kcal);
  const left = t.kcal - eaten;
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: user.timezone, hour: "numeric", hour12: false }).format(new Date()));
  const greeting = tt.greeting[hour < 12 ? "morning" : hour < 19 ? "afternoon" : "evening"];
  const name = user.name || user.email.split("@")[0];

  return (
    <main className="space-y-5 px-5 pb-6 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Logo size={40} wordmark={false} />
          <div className="min-w-0">
          <p className="text-sm text-ink-muted">{greeting}</p>
          <h1 className="truncate font-display text-2xl font-bold capitalize">{name}</h1>
          </div>
        </div>
        <Link href="/perfil" aria-label={dict.profile.title} className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-full bg-primary font-display text-lg font-bold text-on-primary ring-2 ring-primary-soft">
          {user.avatarUpdatedAt
            ? <img src={`/api/avatar?v=${user.avatarUpdatedAt.getTime()}`} alt="" className="size-full object-cover" />
            : name[0]!.toUpperCase()}
        </Link>
      </header>

      <nav aria-label={tt.week} className="-mt-1">
        <div className="mb-1 flex items-center justify-between">
          <Link href={dayHref(prevWeek, today)} aria-label={tt.prevWeek} className="icon-btn"><ChevronLeft size={20} /></Link>
          <p className="text-xs font-medium text-ink-muted">{shortDate(weekStart)} – {shortDate(weekEnd)}</p>
          {nextWeek
            ? <Link href={dayHref(nextWeek, today)} aria-label={tt.nextWeek} className="icon-btn"><ChevronRight size={20} /></Link>
            : <span className="size-11" aria-hidden />}
        </div>
        <div className="flex justify-between">
          {DOW.map((k, i) => {
            const label = tt.dow[k];
            const d = addDays(weekStart, i);
            const active = d === date;
            const future = d > today;
            const inner = (
              <>
                <span className="text-xs font-medium text-ink-muted">{label}</span>
                <span className={`grid h-11 w-10 place-items-center rounded-full text-sm font-semibold tabular ${
                  active ? "bg-primary text-on-primary" : d === today ? "ring-2 ring-primary text-ink" : future ? "text-ink-muted/50" : "text-ink"}`}>
                  {Number(d.slice(8))}
                </span>
                <span className={`size-1.5 rounded-full ${logged.dates.includes(d) ? (active ? "bg-primary" : "bg-secondary") : "bg-transparent"}`} />
              </>
            );
            return future
              ? <span key={d} aria-disabled className="flex flex-col items-center gap-1">{inner}</span>
              : <Link key={d} href={dayHref(d, today)} aria-current={active ? "date" : undefined} className="flex flex-col items-center gap-1">{inner}</Link>;
          })}
        </div>
      </nav>

      <section className="flex items-center justify-between gap-2 rounded-[1.5rem] bg-primary-soft p-5">
        <div className="w-20 text-center">
          <p className="font-display text-xl font-bold tabular">{fmtInt(eaten)}</p>
          <p className="text-xs text-ink-muted">{tt.consumed}</p>
        </div>
        <Ring value={eaten} max={t.kcal} size={176} stroke={14} track="var(--color-surface)" color={left < 0 ? "var(--color-warn)" : "var(--color-primary)"}>
          <div>
            <Flame size={18} className={`mx-auto ${left < 0 ? "text-warn" : "text-primary-strong"}`} />
            <p className="font-display text-4xl font-extrabold leading-tight tabular">{fmtInt(Math.abs(left))}</p>
            <p className="text-xs text-ink-muted">{left >= 0 ? tt.kcalLeft : tt.kcalOver}</p>
          </div>
        </Ring>
        <div className="w-20 text-center">
          <p className="font-display text-xl font-bold tabular">{fmtInt(t.kcal)}</p>
          <p className="text-xs text-ink-muted">{tt.dailyMax}</p>
        </div>
      </section>

      {eaten > 0 && (left < 0 || eaten >= t.kcal * 0.9) && (
        <p className={`-mt-2 rounded-xl p-3 text-sm ${left < 0 ? "bg-warn-soft text-warn" : "bg-grain-soft text-ink"}`}>
          {left < 0 ? rich(tt.overDaily, { kcal: `${fmtInt(Math.abs(left))} kcal` })
            : rich(tt.nearDaily, { kcal: `${fmtInt(left)} kcal` })}
        </p>
      )}

      <section className="grid grid-cols-3 gap-3">
        {([
          [tt.macroLabel.protein, day.totals.proteinG, t.proteinG, "var(--color-protein)"],
          [tt.macroLabel.carbs, day.totals.carbsG, t.carbsG, "var(--color-carbs)"],
          [tt.macroLabel.fat, day.totals.fatG, t.fatG, "var(--color-fat)"],
        ] as const).map(([label, v, max, color]) => (
          <div key={label} className="card flex flex-col items-center p-3">
            <Ring value={v} max={max} size={64} stroke={7} color={color}>
              <span className="text-xs font-bold tabular">{Math.round(v)}</span>
            </Ring>
            <p className="mt-2 text-sm font-semibold">{label}</p>
            <p className="text-xs text-ink-muted tabular">{fmt(tt.macroOf, { max: fmtInt(max) })}</p>
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 className="section-title">{date === today ? tt.mealsToday : tt.mealsOfDay}</h2>
          <Link href="/agregar" className="text-sm font-semibold text-primary-strong">{tt.add}</Link>
        </div>
        {day.meals.length === 0 ? (
          <Link href="/escanear" className="card flex items-center gap-4 p-4">
            <img src="/img/meal-lunch.webp" alt="" className="size-16 shrink-0 rounded-2xl object-cover" />
            <span className="flex-1"><b className="block">{tt.emptyTitle}</b><span className="text-sm text-ink-muted">{tt.emptyHint}</span></span>
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary text-on-primary"><Camera size={20} /></span>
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
