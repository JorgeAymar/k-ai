import Link from "next/link";
import { NotebookText } from "lucide-react";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import { dayLabel, todayIn } from "@/lib/dates";
import { INTL } from "@/i18n/locales";
import type { Meal, ProfileRes } from "@/lib/types";
import { MealCard } from "@/components/meal-card";
import { getI18n } from "@/i18n/server";

type History = { days: { date: string; kcal: number; meals: Meal[] }[]; next: string | null };

export default async function Diario({ searchParams }: PageProps<"/diario">) {
  const user = await requireUser();
  const { t, num, locale } = await getI18n();
  const fmtInt = (n: number) => num(Math.round(n) || 0);
  const dl = { tag: INTL[locale], today: t.common.today, yesterday: t.common.yesterday };
  const today = todayIn(user.timezone);
  const sp = await searchParams;
  const before = typeof sp.antes === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.antes) ? sp.antes : today;
  const [h, { target }] = await Promise.all([
    svc<History>(user, "meal_log", `/v1/history?before=${before}&days=10`),
    svc<ProfileRes>(user, "profile", "/v1/profile"),
  ]);
  const goal = target?.kcal ?? 2000;

  return (
    <main className="space-y-6 px-5 pb-6 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <header>
        <h1 className="font-display text-2xl font-bold">{t.today.diary.title}</h1>
        <p className="text-sm text-ink-muted">{t.today.diary.subtitle}</p>
      </header>

      {h.days.length === 0 && (
        <div className="card flex flex-col items-center gap-2 p-8 text-center">
          <NotebookText className="text-primary-strong" size={32} />
          <p className="font-semibold">{t.today.diary.empty}</p>
          <Link href="/escanear" className="btn-primary mt-2">{t.today.diary.logMeal}</Link>
        </div>
      )}

      {h.days.map((d) => {
        const pct = Math.min(100, (d.kcal / goal) * 100);
        return (
          <section key={d.date} className="space-y-2">
            <div className="flex items-end justify-between">
              <Link href={d.date === today ? "/" : `/?d=${d.date}`} className="font-display text-lg font-bold">{dayLabel(d.date, today, dl)}</Link>
              <p className="text-sm tabular text-ink-muted"><b className="text-ink">{fmtInt(d.kcal)}</b> / {fmtInt(goal)} kcal</p>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-border">
              <div className={`h-full rounded-full ${d.kcal > goal ? "bg-warn" : "bg-primary"}`} style={{ width: `${pct}%` }} />
            </div>
            <div className="space-y-2 pt-1">
              {d.meals.map((m) => <MealCard key={m.id} meal={m} tz={user.timezone} />)}
            </div>
          </section>
        );
      })}

      {h.next && <Link href={`/diario?antes=${h.next}`} className="btn-secondary w-full">{t.today.diary.older}</Link>}
    </main>
  );
}
