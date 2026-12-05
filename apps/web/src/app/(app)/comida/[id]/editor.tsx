"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Trash2, Utensils } from "lucide-react";
import type { Meal } from "@/lib/types";
import { MacroPills } from "@/components/meal-card";
import { fmtInt } from "@/lib/format";
import { useI18n } from "@/i18n/client";
import { deleteMeal, updateMeal } from "./actions";

export function MealEditor({ meal, time: t0, today }: { meal: Meal; time: string; today: string }) {
  const router = useRouter();
  const { t: dict, tag } = useI18n();
  const tm = dict.today.meal;
  const [title, setTitle] = useState(meal.title);
  const [date, setDate] = useState(meal.localDate);
  const [time, setTime] = useState(t0);
  const [type, setType] = useState(meal.type);
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const items = meal.items ?? [];
  const tot = items.reduce((a, i) => ({ k: a.k + i.kcal, p: a.p + i.proteinG, c: a.c + i.carbsG, f: a.f + i.fatG }), { k: 0, p: 0, c: 0, f: 0 });
  const dirty = title !== meal.title || date !== meal.localDate || time !== t0 || type !== meal.type;
  const titleError = !title.trim() ? tm.nameRequired : title.trim().length > 120 ? tm.nameTooLong : "";
  const dateError = !date || !time ? tm.pickDateTime : date > today ? tm.futureDate : "";

  const save = () => start(async () => {
    setError("");
    if (titleError || dateError) { setError(titleError || dateError); return; }
    try {
      const res = await updateMeal(meal.id, { title: title.trim(), date, time, type });
      if (res?.error) setError(res.error);
    } catch (e) {
      if (e instanceof Error && e.message.includes("NEXT_REDIRECT")) throw e;
      setError(tm.saveError);
    }
  });

  return (
    <main className="space-y-5 pb-8">
      <div className="relative">
        {meal.photoKey ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={`/api/photo?key=${encodeURIComponent(meal.photoKey)}`} alt="" className="h-60 w-full rounded-b-3xl object-cover" />
        ) : <div className="grid h-36 place-items-center rounded-b-3xl bg-primary-soft text-primary-strong"><Utensils size={36} /></div>}
        <button onClick={() => router.back()} aria-label={dict.common.back}
          className="absolute left-4 top-[max(env(safe-area-inset-top),1rem)] grid size-11 place-items-center rounded-full bg-black/35 text-white backdrop-blur"><ArrowLeft /></button>
      </div>
      <div className="space-y-5 px-5">
        <div>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} aria-label={tm.name}
            aria-invalid={!!titleError} placeholder={tm.name} className="w-full bg-transparent font-display text-2xl font-bold outline-none" />
          {titleError && <p className="mt-1 text-sm text-danger">{titleError}</p>}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <select value={type} onChange={(e) => setType(e.target.value as Meal["type"])} className="input min-h-11 px-3 text-sm">
            {Object.entries(dict.common.meal).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} aria-label={tm.date} className="input min-h-11 px-2 text-sm" />
          <input type="time" value={time} onChange={(e) => setTime(e.target.value)} aria-label={tm.time} className="input min-h-11 px-2 text-sm" />
        </div>
        {dateError && <p className="-mt-3 text-sm text-danger">{dateError}</p>}
        <section className="card p-5">
          <p className="font-display text-4xl font-extrabold tabular">{fmtInt(tot.k, tag)}<span className="ml-1 text-base font-semibold text-ink-muted">{dict.common.kcal}</span></p>
          <div className="mt-3"><MacroPills p={tot.p} c={tot.c} f={tot.f} size="md" /></div>
        </section>
        <section className="card divide-y divide-border">
          {items.map((i) => (
            <div key={i.id} className="flex items-center justify-between p-4">
              <span><b className="block">{i.name}</b><span className="text-sm text-ink-muted tabular">{fmtInt(i.grams, tag)} {dict.common.grams}</span>
                {i.foodRef === "ai-estimate" && !i.userEdited && <span className="block text-xs text-ink-muted">{dict.log.review.estimatedShort}</span>}
                {i.kcal === 0 && <span className="block text-xs font-medium text-warn">{dict.log.review.noKcalShort}</span>}</span>
              <span className="font-semibold tabular">{fmtInt(i.kcal, tag)} {dict.common.kcal}</span>
            </div>
          ))}
        </section>
        {error && error !== titleError && error !== dateError && <p className="text-sm text-danger">{error}</p>}
        {dirty && <button disabled={pending || !!titleError || !!dateError} onClick={save} className="btn-primary w-full">{pending ? dict.common.saving : tm.saveChanges}</button>}
        {!confirm ? (
          <button onClick={() => setConfirm(true)} className="flex w-full items-center justify-center gap-2 py-3 text-sm font-semibold text-danger"><Trash2 size={16} />{tm.deleteMeal}</button>
        ) : (
          <div className="card space-y-3 p-4">
            <p className="text-sm">{meal.photoKey ? tm.confirmDeleteWithPhoto : tm.confirmDelete}</p>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={() => setConfirm(false)} className="btn-secondary">{dict.common.cancel}</button>
              <button disabled={pending} onClick={() => start(() => deleteMeal(meal.id, meal.photoKey))} className="btn-primary bg-danger">{dict.common.delete}</button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
