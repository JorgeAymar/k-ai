import Link from "next/link";
import { NotebookText } from "lucide-react";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import { dayLabel, todayIn } from "@/lib/dates";
import type { Meal, ProfileRes } from "@/lib/types";
import { MealCard } from "@/components/meal-card";

type History = { days: { date: string; kcal: number; meals: Meal[] }[]; next: string | null };

export default async function Diario({ searchParams }: PageProps<"/diario">) {
  const user = await requireUser();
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
        <h1 className="font-display text-2xl font-bold">Diario</h1>
        <p className="text-sm text-ink-muted">Todo lo que comiste, día por día y a qué hora.</p>
      </header>

      {h.days.length === 0 && (
        <div className="card flex flex-col items-center gap-2 p-8 text-center">
          <NotebookText className="text-primary" size={32} />
          <p className="font-semibold">Aún no hay comidas registradas</p>
          <Link href="/escanear" className="btn-primary mt-2">Registrar comida</Link>
        </div>
      )}

      {h.days.map((d) => {
        const pct = Math.min(100, (d.kcal / goal) * 100);
        return (
          <section key={d.date} className="space-y-2">
            <div className="flex items-end justify-between">
              <Link href={d.date === today ? "/" : `/?d=${d.date}`} className="font-display text-lg font-bold">{dayLabel(d.date, today)}</Link>
              <p className="text-sm tabular text-ink-muted"><b className="text-ink">{Math.round(d.kcal).toLocaleString("es-MX")}</b> / {goal.toLocaleString("es-MX")} kcal</p>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-border">
              <div className={`h-full rounded-full ${d.kcal > goal ? "bg-[#B9B2A8]" : "bg-primary"}`} style={{ width: `${pct}%` }} />
            </div>
            <div className="space-y-2 pt-1">
              {d.meals.map((m) => <MealCard key={m.id} meal={m} tz={user.timezone} />)}
            </div>
          </section>
        );
      })}

      {h.next && <Link href={`/diario?antes=${h.next}`} className="btn-secondary w-full">Ver días anteriores</Link>}
    </main>
  );
}
