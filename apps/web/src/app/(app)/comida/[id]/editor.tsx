"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Trash2, Utensils } from "lucide-react";
import type { Meal } from "@/lib/types";
import { MEAL_LABEL } from "@/lib/dates";
import { MacroPills } from "@/components/meal-card";
import { deleteMeal, updateMeal } from "./actions";

export function MealEditor({ meal, time: t0 }: { meal: Meal; time: string }) {
  const router = useRouter();
  const [title, setTitle] = useState(meal.title);
  const [date, setDate] = useState(meal.localDate);
  const [time, setTime] = useState(t0);
  const [type, setType] = useState(meal.type);
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  const items = meal.items ?? [];
  const tot = items.reduce((a, i) => ({ k: a.k + i.kcal, p: a.p + i.proteinG, c: a.c + i.carbsG, f: a.f + i.fatG }), { k: 0, p: 0, c: 0, f: 0 });
  const dirty = title !== meal.title || date !== meal.localDate || time !== t0 || type !== meal.type;

  return (
    <main className="space-y-5 pb-8">
      <div className="relative">
        {meal.photoKey ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/photo?key=${encodeURIComponent(meal.photoKey)}`} alt="" className="h-60 w-full rounded-b-3xl object-cover" />
        ) : <div className="grid h-36 place-items-center rounded-b-3xl bg-primary-soft text-primary"><Utensils size={36} /></div>}
        <button onClick={() => router.back()} aria-label="Atrás"
          className="absolute left-4 top-[max(env(safe-area-inset-top),1rem)] grid size-10 place-items-center rounded-full bg-black/35 text-white backdrop-blur"><ArrowLeft /></button>
      </div>
      <div className="space-y-5 px-5">
        <input value={title} onChange={(e) => setTitle(e.target.value)} className="w-full bg-transparent font-display text-2xl font-bold outline-none" />
        <div className="grid grid-cols-3 gap-2">
          <select value={type} onChange={(e) => setType(e.target.value as Meal["type"])} className="input min-h-11 px-3 text-sm">
            {Object.entries(MEAL_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="input min-h-11 px-2 text-sm" />
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="input min-h-11 px-2 text-sm" />
        </div>
        <section className="card p-5">
          <p className="font-display text-4xl font-extrabold tabular">{Math.round(tot.k)}<span className="ml-1 text-base font-semibold text-ink-muted">kcal</span></p>
          <div className="mt-3"><MacroPills p={tot.p} c={tot.c} f={tot.f} size="md" /></div>
        </section>
        <section className="card divide-y divide-border">
          {items.map((i) => (
            <div key={i.id} className="flex items-center justify-between p-4">
              <span><b className="block">{i.name}</b><span className="text-sm text-ink-muted tabular">{Math.round(i.grams)} g</span></span>
              <span className="font-semibold tabular">{Math.round(i.kcal)} kcal</span>
            </div>
          ))}
        </section>
        {dirty && <button disabled={pending} onClick={() => start(() => updateMeal(meal.id, { title, date, time, type }))} className="btn-primary w-full">{pending ? "Guardando…" : "Guardar cambios"}</button>}
        {!confirm ? (
          <button onClick={() => setConfirm(true)} className="flex w-full items-center justify-center gap-2 py-3 text-sm font-semibold text-danger"><Trash2 size={16} />Eliminar comida</button>
        ) : (
          <div className="card space-y-3 p-4">
            <p className="text-sm">¿Eliminar esta comida{meal.photoKey ? " y su foto" : ""}? No se puede deshacer.</p>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setConfirm(false)} className="btn-secondary">Cancelar</button>
              <button disabled={pending} onClick={() => start(() => deleteMeal(meal.id, meal.photoKey))} className="btn-primary bg-danger">Eliminar</button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
