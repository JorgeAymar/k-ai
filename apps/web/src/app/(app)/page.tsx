import { z } from "zod";
import Link from "next/link";
import { Camera, ChevronLeft, ChevronRight, Flame, Plus, Sparkles, Zap } from "lucide-react";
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
import { MEAL_TYPES } from "@/lib/forms";
import { fmt, INTL } from "@/i18n/locales";
import { DayContent, DayLink, DayProvider } from "@/components/day-nav";
import { dayLabel } from "@/lib/dates";
import { chatEnabled } from "@/lib/chat";

// La tira va de lunes a domingo, igual que el presupuesto semanal.
const DOW = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
const dayHref = (d: string, today: string) => (d === today ? "/" : `/?d=${d}`);

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: `${t.common.nav.today} · K-AI` };
}

export default async function Hoy({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  const { t: dict, num, date: fdate, locale } = await getI18n();
  const tt = dict.today;
  const fmtInt = (n: number) => num(Math.round(n) || 0);
  const shortDate = (iso: string) => fdate(`${iso}T12:00:00Z`, { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "");
  const today = todayIn(user.timezone);
  const sp = await searchParams;
  const date = typeof sp.d === "string" && z.iso.date().safeParse(sp.d).success && sp.d <= today ? sp.d : today;
  const { start: weekStart, end: weekEnd } = weekRange(date);
  const prevWeek = addDays(weekStart, -1); // domingo de la semana anterior
  const nextWeek = addDays(weekEnd, 1) <= today ? (addDays(weekEnd, 7) <= today ? addDays(weekEnd, 7) : today) : null;

  const [{ target }, day, weekStats, budget] = await Promise.all([
    svc<ProfileRes>(user, "profile", "/v1/profile"),
    svc<Day>(user, "meal_log", `/v1/days/${date}`),
    svc<{ days: { date: string; kcal: number }[] }>(user, "meal_log", `/v1/stats?from=${weekStart}&to=${weekEnd < today ? weekEnd : today}`),
    getBudget(user, date),
  ]);
  const kcalByDay = new Map(weekStats.days.filter((x) => x.kcal > 0).map((x) => [x.date, Math.round(x.kcal)]));
  const t = target ?? { kcal: 2000, proteinG: 120, carbsG: 220, fatG: 65, waterGlasses: 8 };
  const eaten = Math.round(day.totals.kcal);
  const left = t.kcal - eaten;
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: user.timezone, hour: "numeric", hour12: false }).format(new Date()));
  const greeting = tt.greeting[hour < 12 ? "morning" : hour < 19 ? "afternoon" : "evening"];
  const name = user.name || user.email.split("@")[0];
  const past = date !== today;
  const label = dayLabel(date, today, { tag: INTL[locale], today: dict.common.today, yesterday: dict.common.yesterday });
  // "Ayer, lun 7 dic" / "viernes, 4 de diciembre"
  const longLabel = date === addDays(today, -1) ? `${label}, ${fdate(`${date}T12:00:00Z`, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}` : label;
  const waterDay = !past ? undefined : date === addDays(today, -1) ? dict.common.yesterday.toLocaleLowerCase(locale) : shortDate(date);
  const q = past ? `?d=${date}` : "";

  const byType = MEAL_TYPES.map((type) => ({ type, meals: day.meals.filter((m) => m.type === type) }));

  return (
    <DayProvider>
    <main className="space-y-4 px-5 pb-8 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <header className="flex items-center gap-3">
        <Link href="/perfil" aria-label={dict.profile.title} className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-full bg-primary font-display text-lg font-semibold text-on-primary">
          {user.avatarUpdatedAt
            ? <img src={`/api/avatar?v=${user.avatarUpdatedAt.getTime()}`} alt="" className="size-full object-cover" />
            : name[0]!.toUpperCase()}
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-sm text-ink-muted">{greeting}</p>
          <h1 className="line-clamp-2 break-words title capitalize">{name}</h1>
        </div>
      </header>

      {past && (
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-ink px-4 py-1.5 text-sm text-white shadow-lg">
          <p className="font-semibold">{fmt(tt.viewing, { day: longLabel })}</p>
          <DayLink href="/" className="flex min-h-11 shrink-0 items-center font-semibold underline">{tt.backToToday}</DayLink>
        </div>
      )}

      <nav aria-label={tt.week} className="card px-2 py-3">
        <div className="mb-2 flex items-center justify-between gap-2 px-2">
          <DayLink href={dayHref(addDays(date, -1), today)} aria-label={tt.prevDay} className="icon-btn !bg-bg"><ChevronLeft size={20} /></DayLink>
          <p aria-live="polite" className="min-w-0 flex-1 text-center font-display text-lg font-semibold capitalize">{longLabel}</p>
          {date < today
            ? <DayLink href={dayHref(addDays(date, 1), today)} aria-label={tt.nextDay} className="icon-btn !bg-bg"><ChevronRight size={20} /></DayLink>
            : <span className="size-11" aria-hidden />}
        </div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-2">
          <p className="min-w-0 font-display text-lg font-semibold">{shortDate(weekStart)} – {shortDate(weekEnd)}</p>
          <div className="ml-auto flex gap-2">
            <DayLink href={dayHref(prevWeek, today)} aria-label={tt.prevWeek} className="icon-btn !bg-bg"><ChevronLeft size={20} /></DayLink>
            {nextWeek
              ? <DayLink href={dayHref(nextWeek, today)} aria-label={tt.nextWeek} className="icon-btn !bg-bg"><ChevronRight size={20} /></DayLink>
              : <span className="grid size-11 place-items-center text-ink-muted/40" aria-hidden><ChevronRight size={20} /></span>}
          </div>
        </div>
        <div className="grid grid-cols-7">
          {DOW.map((k, i) => {
            const label = tt.dow[k];
            const d = addDays(weekStart, i);
            const active = d === date;
            const future = d > today;
            const full = fdate(`${d}T12:00:00Z`, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
            const inner = (
              <>
                <span className="sr-only">{kcalByDay.has(d) ? `${full}, ${tt.withMeals}, ${fmtInt(kcalByDay.get(d)!)} ${dict.common.kcal}` : full}</span>
                <span aria-hidden className={`flex w-full max-w-11 flex-col items-center gap-1 rounded-full py-2 ${active ? "bg-primary text-on-primary" : d === today ? "ring-2 ring-inset ring-primary-line" : ""}`}>
                  <span className={`text-xs font-medium ${active ? "" : "text-ink-muted"}`}>{label}</span>
                  <span className={`text-[length:clamp(14px,0.9375rem,4.2vw)] font-semibold tabular ${future ? "text-ink-muted/70" : ""}`}>{Number(d.slice(8))}</span>
                  <span className={`text-[10px] leading-none tabular ${active ? "" : "text-ink-muted"}`}>{future ? "" : kcalByDay.has(d) ? fmtInt(kcalByDay.get(d)!) : "–"}</span>
                  <span className={`size-1.5 rounded-full ${kcalByDay.has(d) ? (active ? "bg-ink" : "bg-primary-line") : "bg-transparent"}`} />
                </span>
              </>
            );
            return future
              ? <span key={d} aria-disabled className="flex min-w-0 flex-col items-center">{inner}</span>
              : <DayLink key={d} href={dayHref(d, today)} aria-current={active ? "date" : undefined} className="flex min-w-0 flex-col items-center rounded-full">{inner}</DayLink>;
          })}
        </div>
      </nav>

      <DayContent>
      <section className="rounded-3xl bg-primary-soft p-5">
        <p className="flex items-center gap-2 text-sm font-medium">
          <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-full bg-surface"><Zap size={16} /></span>
          {left < 0 ? tt.heroOver : past ? tt.heroDay : tt.heroToday}
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0 flex-[1_1_8rem]">
            <p className="font-display text-5xl font-semibold leading-none tracking-tighter tabular">{fmtInt(Math.abs(left))}</p>
            <p className="mt-1 font-display text-lg font-semibold leading-tight">{left >= 0 ? (past ? tt.kcalLeftPast : tt.kcalLeft) : tt.kcalOver}</p>
          </div>
          <Ring value={eaten} max={t.kcal} size={112} stroke={12} track="var(--color-surface)" color={left < 0 ? "var(--color-warn)" : "var(--color-primary-line)"}>
            <p className="font-display text-xl font-semibold tabular">{fmtInt((eaten / t.kcal) * 100)}%</p>
          </Ring>
        </div>
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-1 text-sm text-ink-muted">
          <p><b className="font-display text-lg font-semibold text-ink tabular">{fmtInt(eaten)}</b> {tt.consumed}</p>
          <p><b className="font-display text-lg font-semibold text-ink tabular">{fmtInt(t.kcal)}</b> {tt.dailyMax}</p>
        </div>
      </section>

      <WeekBudget b={budget} pastRange={past ? `${shortDate(weekStart)} – ${shortDate(weekEnd)}` : undefined} />

      {!past && eaten > 0 && left < 0 && (
        <p className="rounded-xl bg-warn-soft p-4 text-sm text-warn">{rich(tt.overDaily, { kcal: `${fmtInt(Math.abs(left))} kcal` })}</p>
      )}

      <section className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,5.5rem),1fr))] gap-3">
        {([
          [tt.macroLabel.protein, day.totals.proteinG, t.proteinG, "bg-protein"],
          [dict.log.progress.carbsShort, day.totals.carbsG, t.carbsG, "bg-carbs"],
          [tt.macroLabel.fat, day.totals.fatG, t.fatG, "bg-fat"],
        ] as const).map(([label, v, max, color]) => (
          <div key={label} className="card flex min-w-0 flex-col !rounded-3xl p-4">
            <p className="text-sm hyphens-none font-medium">{label}</p>
            <p className="mt-1 font-display text-2xl font-semibold tabular">{fmtInt(v)} <span className="text-sm font-medium text-ink-muted">{dict.common.grams}</span></p>
            <p className="text-xs text-ink-muted tabular">{fmt(tt.macroOf, { max: fmtInt(max) })}</p>
            <div aria-hidden className="mt-auto h-1.5 overflow-hidden rounded-full bg-bg pt-0"><div className={`h-full rounded-full ${color}`} style={{ width: `${max > 0 ? Math.min(100, (v / max) * 100) : 0}%` }} /></div>
          </div>
        ))}
      </section>

      <WaterCard key={date} date={date} glasses={day.water} goal={t.waterGlasses} day={waterDay} />
      </DayContent>


      <DayContent quiet>
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 pt-2">
          <h2 className="section-title">{date === today ? tt.mealsToday : tt.mealsOfDay}</h2>
        </div>
        {day.meals.length === 0 && (
          <Link href={`/escanear${q}`} className="card flex flex-wrap items-center gap-4 p-5">
            <img src="/img/meal-lunch.webp" alt="" className="size-16 shrink-0 rounded-full object-cover" />
            <span className="min-w-0 flex-[1_1_8rem]"><b className="block">{past ? tt.emptyPast : tt.emptyTitle}</b><span className="text-sm text-ink-muted">{past ? tt.emptyPastHint : tt.emptyHint}</span></span>
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary text-on-primary"><Camera size={20} /></span>
          </Link>
        )}
        {day.meals.length === 0 && (
          // Sin comidas: una fila compacta en vez de cuatro tarjetas "Sin registro".
          <div role="group" aria-label={tt.quickAdd} className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-ink-muted">{tt.quickAdd}</span>
            {MEAL_TYPES.map((type) => (
              <Link key={type} href={`/escanear?${past ? `d=${date}&` : ""}t=${type}`} aria-label={fmt(tt.addTo, { meal: dict.common.meal[type] })}
                className="inline-flex min-h-11 items-center rounded-full border border-border bg-surface px-4 text-sm font-semibold">{dict.common.meal[type]}</Link>
            ))}
          </div>
        )}
        {day.meals.length > 0 && byType.map(({ type, meals }) => (
          <div key={type} className="card px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-lg font-semibold">{dict.common.meal[type]}</h3>
                <p className="mt-1 flex items-center gap-2 text-sm text-ink-muted">
                  <span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-xl bg-grain-soft text-carbs"><Flame size={15} fill="currentColor" /></span>
                  {meals.length ? <span className="tabular">{fmtInt(meals.reduce((a, m) => a + m.kcal, 0))} {dict.common.kcal}</span> : <span>{tt.noEntry}</span>}
                </p>
              </div>
              <Link href={`/escanear?${past ? `d=${date}&` : ""}t=${type}`} aria-label={fmt(tt.addTo, { meal: dict.common.meal[type] })}
                className="icon-btn shrink-0 !bg-bg"><Plus size={20} /></Link>
            </div>
            {meals.length > 0 && (
              <div className="mt-3 divide-y divide-border border-t border-border">
                {meals.map((m) => <MealCard key={m.id} meal={m} tz={user.timezone} bare showType={false} />)}
              </div>
            )}
          </div>
        ))}
      </section>
      </DayContent>

      {chatEnabled() && (
        <Link href="/chat" className="card flex min-h-11 items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-primary-strong">
          <Sparkles aria-hidden size={16} />{dict.chat.askButton}
        </Link>
      )}
    </main>
    </DayProvider>
  );
}
