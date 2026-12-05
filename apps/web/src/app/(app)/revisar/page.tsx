"use client";
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, CheckCircle2, Lock, Minus, Plus, Trash2, Utensils } from "lucide-react";
import type { Budget } from "@/lib/budget";
import { clearDraft, loadDraft, type Draft, type DraftItem } from "@/lib/draft";
import { FoodSearch } from "@/components/food-search";
import { MacroPills } from "@/components/meal-card";
import { MEAL_LABEL, mealTypeFor } from "@/lib/dates";
import { saveMeal } from "./actions";

const PORTIONS = [[1, "Todo"], [0.75, "¾"], [0.5, "½"], [0.25, "¼"]] as const;
const r1 = (n: number) => Math.round(n * 10) / 10;

export default function Revisar() {
  const router = useRouter();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [items, setItems] = useState<DraftItem[]>([]);
  const [portion, setPortion] = useState(1);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [type, setType] = useState<keyof typeof MEAL_LABEL>("lunch");
  const [search, setSearch] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [budget, setBudget] = useState<Budget | null>(null);

  useEffect(() => {
    if (!date) return;
    fetch(`/api/budget?date=${date}`).then((r) => (r.ok ? r.json() : null)).then(setBudget).catch(() => {});
  }, [date]);

  useEffect(() => {
    const d = loadDraft();
    if (!d) { router.replace("/"); return; }
    setDraft(d); setItems(d.items);
    const now = new Date();
    setDate(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`);
    setTime(now.toTimeString().slice(0, 5));
    setType(mealTypeFor(now.getHours()));
    setTitle(d.items.map((i) => i.name).slice(0, 3).join(", "));
    if (!d.items.length) setSearch(true);
  }, [router]);

  const calc = (i: DraftItem) => {
    const g = i.grams * portion;
    return { kcal: i.per_g.kcal * g, protein_g: i.per_g.protein_g * g, carbs_g: i.per_g.carbs_g * g, fat_g: i.per_g.fat_g * g };
  };
  const totals = useMemo(() => items.reduce((a, i) => {
    const c = calc(i); return { kcal: a.kcal + c.kcal, p: a.p + c.protein_g, c: a.c + c.carbs_g, f: a.f + c.fat_g };
  }, { kcal: 0, p: 0, c: 0, f: 0 }), [items, portion]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = (k: number, grams: number) => setItems((xs) => xs.map((x, j) => (j === k ? { ...x, grams: Math.max(5, Math.min(3000, grams)), edited: true } : x)));
  const remove = (k: number) => setItems((xs) => xs.filter((_, j) => j !== k));

  const save = () => start(async () => {
    setError("");
    try {
      await saveMeal({
        date, time, type, title: title.trim() || undefined, source: draft!.source, photo_key: draft!.photo_key,
        items: items.filter((i) => !i.unknown || i.per_g.kcal > 0).map((i) => {
          const c = calc(i);
          return { name: i.name, grams: r1(i.grams * portion), kcal: r1(c.kcal), protein_g: r1(c.protein_g), carbs_g: r1(c.carbs_g), fat_g: r1(c.fat_g),
            food_ref: i.food_ref, ai_confidence: draft!.source === "photo" || draft!.source === "text" ? i.confidence : undefined, user_edited: !!i.edited || portion !== 1 };
        }),
      });
      clearDraft();
    } catch (e) {
      if (e instanceof Error && e.message.includes("NEXT_REDIRECT")) { clearDraft(); throw e; }
      setError("No pudimos guardar la comida. Intenta de nuevo.");
    }
  });

  if (!draft) return null;
  const valid = items.some((i) => !i.unknown || i.per_g.kcal > 0);

  return (
    <main className="fixed inset-0 z-30 overflow-y-auto bg-bg pb-28 md:absolute">
      <div className="relative">
        {draft.preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={draft.preview} alt="" className="h-64 w-full rounded-b-3xl object-cover" />
        ) : (
          <div className="grid h-40 place-items-center rounded-b-3xl bg-primary-soft text-primary"><Utensils size={40} /></div>
        )}
        <button onClick={() => router.back()} aria-label="Atrás"
          className="absolute left-4 top-[max(env(safe-area-inset-top),1rem)] grid size-10 place-items-center rounded-full bg-black/35 text-white backdrop-blur"><ArrowLeft /></button>
      </div>

      <div className="space-y-5 px-5 pt-5">
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Nombre de la comida"
          className="w-full bg-transparent font-display text-2xl font-bold outline-none" />

        <div className="grid grid-cols-3 gap-2">
          <select value={type} onChange={(e) => setType(e.target.value as typeof type)} className="input min-h-11 px-3 text-sm">
            {Object.entries(MEAL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input min-h-11 px-2 text-sm" />
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="input min-h-11 px-2 text-sm" />
        </div>

        <section className="card p-5">
          <p className="font-display text-5xl font-extrabold tabular">{Math.round(totals.kcal)}<span className="ml-1 text-lg font-semibold text-ink-muted">kcal</span></p>
          <div className="mt-3"><MacroPills p={totals.p} c={totals.c} f={totals.f} size="md" /></div>
        </section>

        {budget && totals.kcal > 0 && <BudgetCheck b={budget} meal={totals.kcal} />}

        <section className="space-y-2">
          <h2 className="section-title">{draft.source === "photo" || draft.source === "text" ? "Alimentos detectados" : "Alimentos"}</h2>
          {draft.text && <p className="rounded-xl bg-surface p-3 text-sm italic text-ink-muted">“{draft.text}”</p>}
          {items.map((it, k) => {
            const low = (draft.source === "photo" || draft.source === "text") && it.confidence < 0.6 && !it.edited;
            return (
              <div key={k} className="card p-3">
                <div className="flex items-center gap-2">
                  <span className={`size-2 shrink-0 rounded-full ${it.unknown ? "bg-[#C9C3BA]" : low ? "bg-carbs" : "bg-secondary"}`} />
                  <p className="flex-1 font-semibold">{it.name}</p>
                  <p className="text-sm font-semibold tabular">{Math.round(calc(it).kcal)} kcal</p>
                  <button onClick={() => remove(k)} aria-label="Quitar" className="grid size-8 place-items-center text-ink-muted"><Trash2 size={16} /></button>
                </div>
                {low && <p className="ml-4 mt-1 text-xs font-medium text-[#8a6700]">¿Es correcto? Revisa la porción</p>}
                {it.unknown && <p className="ml-4 mt-1 text-xs text-ink-muted">Sin datos nutricionales: reemplázalo con “Añadir ingrediente”.</p>}
                <div className="ml-4 mt-2 flex items-center gap-2">
                  <button onClick={() => update(k, it.grams - 10)} aria-label="Menos" className="grid size-9 place-items-center rounded-full bg-bg"><Minus size={16} /></button>
                  <input className="w-16 rounded-lg bg-bg py-1.5 text-center font-semibold tabular outline-none" inputMode="numeric"
                    value={it.grams} onChange={(e) => update(k, Number(e.target.value) || 0)} />
                  <span className="text-sm text-ink-muted">g</span>
                  <button onClick={() => update(k, it.grams + 10)} aria-label="Más" className="grid size-9 place-items-center rounded-full bg-bg"><Plus size={16} /></button>
                </div>
              </div>
            );
          })}
          <button onClick={() => setSearch(true)} className="btn-secondary w-full"><Plus size={18} />Añadir ingrediente</button>
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-ink-muted">¿Cuánto comiste?</h2>
          <div className="flex gap-2">
            {PORTIONS.map(([v, l]) => (
              <button key={v} onClick={() => setPortion(v)}
                className={`flex-1 rounded-xl py-2.5 text-sm font-semibold ${portion === v ? "bg-primary text-white" : "border border-border bg-surface"}`}>{l}</button>
            ))}
          </div>
        </section>

        {draft.source === "photo" && (
          <p className="flex items-center gap-2 text-xs text-ink-muted"><Lock size={14} />Analizado en tu servidor privado. Nadie más ve tu foto.</p>
        )}
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>

      <div className="fixed inset-x-0 bottom-0 bg-gradient-to-t from-bg via-bg to-transparent p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)] md:absolute">
        <button disabled={!valid || pending} onClick={save} className="btn-primary w-full">{pending ? "Guardando…" : "Guardar comida"}</button>
      </div>

      {search && <FoodSearch onClose={() => setSearch(false)} onAdd={(i) => { setItems((xs) => [...xs, i]); setSearch(false); }} />}
    </main>
  );
}

const fmt = (n: number) => Math.round(n).toLocaleString("es-MX");

/** Antes de guardar: ¿esta comida te hace pasar el máximo diario o semanal? */
function BudgetCheck({ b, meal }: { b: Budget; meal: number }) {
  const dayAfter = b.dayConsumed + meal;
  const weekAfter = b.weekConsumed + meal;
  const dayOver = dayAfter - b.dailyLimit;
  const weekOver = weekAfter - b.weekLimit;
  if (weekOver > 0 || dayOver > 0) {
    return (
      <div className="flex gap-3 rounded-2xl bg-[#FFF4D6] p-4 text-sm text-[#6b5000]">
        <AlertTriangle size={20} className="shrink-0" />
        <div className="space-y-1">
          {dayOver > 0 && <p>Con esta comida pasarías tu <b>máximo diario</b> ({fmt(b.dailyLimit)} kcal) por <b>{fmt(dayOver)} kcal</b>.</p>}
          {weekOver > 0
            ? <p>También superarías tu <b>máximo semanal</b> por <b>{fmt(weekOver)} kcal</b>.</p>
            : <p>En la semana aún te quedarían <b>{fmt(b.weekLimit - weekAfter)} kcal</b>: puedes compensar los próximos días.</p>}
          <p className="text-xs opacity-80">Prueba con una porción menor (½ o ¾) o guárdala igual: es tu decisión.</p>
        </div>
      </div>
    );
  }
  const near = dayAfter >= b.dailyLimit * 0.9;
  return (
    <div className={`flex items-center gap-3 rounded-2xl p-4 text-sm ${near ? "bg-[#FFF4D6] text-[#6b5000]" : "bg-secondary-soft text-secondary"}`}>
      {near ? <AlertTriangle size={20} className="shrink-0" /> : <CheckCircle2 size={20} className="shrink-0" />}
      <p>Después de esta comida te quedarán <b>{fmt(b.dailyLimit - dayAfter)} kcal</b> hoy{near ? ": estás cerca del máximo." : "."}</p>
    </div>
  );
}
