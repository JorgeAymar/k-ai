import { z } from "zod";
import Link from "next/link";
import { ChevronRight, NotebookText } from "lucide-react";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import { dayLabel, todayIn } from "@/lib/dates";
import { INTL } from "@/i18n/locales";
import type { Meal, ProfileRes } from "@/lib/types";
import { MealCard } from "@/components/meal-card";
import { getI18n } from "@/i18n/server";
import { EmptyState } from "@/components/empty-state";
import { LinkPending } from "@/components/link-pending";

type History = { days: { date: string; kcal: number; meals: Meal[] }[]; next: string | null };

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: `${t.today.diary.title} · K-AI` };
}

export default async function Diario({ searchParams }: PageProps<"/diario">) {
  const user = await requireUser();
  const { t, num, locale } = await getI18n();
  const fmtInt = (n: number) => num(Math.round(n) || 0);
  const dl = { tag: INTL[locale], today: t.common.today, yesterday: t.common.yesterday };
  const today = todayIn(user.timezone);
  const sp = await searchParams;
  const before = typeof sp.antes === "string" && z.iso.date().safeParse(sp.antes).success ? sp.antes : today;
  const [h, { target }] = await Promise.all([
    svc<History>(user, "meal_log", `/v1/history?before=${before}&days=10`),
    svc<ProfileRes>(user, "profile", "/v1/profile"),
  ]);
  const goal = target?.kcal ?? 2000;

  return (
    <main className="space-y-4 px-5 pb-8 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <header>
        <h1 className="title">{t.today.diary.title}</h1>
      </header>

      {h.days.length === 0 && (
        <EmptyState icon={<NotebookText size={32} />} title={t.today.diary.empty}>
          <Link href="/escanear" className="btn-primary mt-2">{t.today.diary.logMeal}</Link>
        </EmptyState>
      )}

      {h.days.map((d) => {
        const pct = Math.min(100, (d.kcal / goal) * 100);
        return (
          <section key={d.date} className="card px-5 py-4">
            <div>
              <Link href={d.date === today ? "/" : `/?d=${d.date}`} className="inline-flex min-h-11 items-center font-display text-xl font-semibold">{dayLabel(d.date, today, dl)}<span aria-hidden className="ml-2 inline-flex items-center text-sm font-medium text-primary-strong">{t.today.diary.viewDay}<ChevronRight size={16} /></span></Link>
              <p className="-mt-1 mb-2 text-sm tabular text-ink-muted"><b className="text-ink">{fmtInt(d.kcal)}</b> / {fmtInt(goal)} kcal</p>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-bg">
              <div className={`h-full rounded-full ${d.kcal > goal ? "bg-warn" : "bg-primary-line"}`} style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-2 divide-y divide-border">
              {d.meals.map((m) => <MealCard key={m.id} meal={m} tz={user.timezone} bare />)}
            </div>
          </section>
        );
      })}

      {h.next && <Link href={`/diario?antes=${h.next}`} className="btn-secondary w-full">{t.today.diary.older}<LinkPending /></Link>}
    </main>
  );
}
