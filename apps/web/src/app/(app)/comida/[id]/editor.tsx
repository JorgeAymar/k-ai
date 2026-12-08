"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, Download, Trash2 } from "lucide-react";
import type { Meal } from "@/lib/types";
import { MacroTiles } from "@/components/meal-card";
import { fmtInt } from "@/lib/format";
import { dayLabel } from "@/lib/dates";
import { fmt } from "@/i18n/locales";
import { useI18n } from "@/i18n/client";
import { deleteMeal, updateMeal } from "./actions";
import { ConfirmCard } from "@/components/confirm-card";
import { flashNext, toast, useSafely } from "@/components/toast";
import { saveDraft } from "@/lib/draft";

/** Descarga la foto como JPEG (la galería del teléfono la acepta mejor que webp). */
async function photoFile(url: string, name: string) {
  const blob = await (await fetch(url)).blob();
  try {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
    c.getContext("2d")!.drawImage(bmp, 0, 0);
    const jpg = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.92));
    if (jpg) return new File([jpg], name, { type: "image/jpeg" });
  } catch { /* se entrega tal cual */ }
  return new File([blob], name, { type: blob.type || "image/jpeg" });
}

export function MealEditor({ meal, time: t0, today, goal }: { meal: Meal; time: string; today: string; goal: number }) {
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
  const safely = useSafely();
  const [saving, setSaving] = useState(false);
  const savePhoto = async () => {
    if (!meal.photoKey || saving) return;
    setSaving(true);
    try {
      const file = await photoFile(`/api/photo?key=${encodeURIComponent(meal.photoKey)}`, `k-ai-comida-${meal.localDate}.jpg`);
      if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file] });
      } else {
        const href = URL.createObjectURL(file);
        const a = document.createElement("a"); a.href = href; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(href), 10_000);
      }
      toast(tm.photoReady);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) toast(tm.photoError, "error");
    } finally { setSaving(false); }
  };
  const items = meal.items ?? [];
  const tot = items.reduce((a, i) => ({ k: a.k + i.kcal, p: a.p + i.proteinG, c: a.c + i.carbsG, f: a.f + i.fatG }), { k: 0, p: 0, c: 0, f: 0 });
  const dirty = title !== meal.title || date !== meal.localDate || time !== t0 || type !== meal.type;
  const titleError = !title.trim() ? tm.nameRequired : title.trim().length > 120 ? tm.nameTooLong : "";
  const dateError = !date || !time ? tm.pickDateTime : date > today ? tm.futureDate : "";

  const save = () => start(async () => {
    setError("");
    if (titleError || dateError) { setError(titleError || dateError); return; }
    flashNext(dict.common.saved);
    try {
      const res = await updateMeal(meal.id, { title: title.trim(), date, time, type });
      if (res?.error) { flashNext(null); setError(res.error); }
    } catch (e) {
      if (e instanceof Error && e.message.includes("NEXT_REDIRECT")) throw e;
      flashNext(null); setError(tm.saveError);
    }
  });

  // Corregir alimentos y gramos: se reutiliza la pantalla de revisión, que reemplaza la comida (PUT).
  const editFoods = () => {
    saveDraft({
      meal_id: meal.id, photo_key: meal.photoKey ?? undefined, source: meal.source as "photo", editing: true,
      preview: meal.photoKey ? `/api/photo?key=${encodeURIComponent(meal.photoKey)}` : undefined,
      title: meal.title, type: meal.type, when: { date: meal.localDate, time: t0 },
      items: items.map((i) => ({
        name: i.name, name_en: i.name, grams: i.grams, confidence: i.aiConfidence ?? 1, food_ref: i.foodRef ?? undefined, edited: i.userEdited,
        estimated: i.foodRef === "ai-estimate",
        per_g: { kcal: i.kcal / i.grams, protein_g: i.proteinG / i.grams, carbs_g: i.carbsG / i.grams, fat_g: i.fatG / i.grams },
      })),
    });
    router.push("/revisar");
  };

  return (
    <main className="space-y-4 px-5 pb-8 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <header className="flex items-center gap-3">
        <button onClick={() => router.back()} aria-label={dict.common.back} className="icon-btn shrink-0"><ChevronLeft /></button>
        <h1 className="min-w-0 flex-1 text-center title">{dict.common.pages.meal}</h1>
        <span aria-hidden className="size-11 shrink-0" />
      </header>
      {meal.photoKey && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/photo?key=${encodeURIComponent(meal.photoKey)}`} alt="" className="h-64 w-full rounded-3xl object-cover" />
      )}
      {meal.photoKey && (
        <button type="button" onClick={savePhoto} disabled={saving} aria-busy={saving} className="btn-secondary inline-flex min-h-11 w-full items-center justify-center gap-2">
          <Download className="size-5" aria-hidden /> {saving ? tm.photoPreparing : tm.savePhoto}
        </button>
      )}
      <div className="space-y-4">
        <div>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} aria-label={tm.name}
            aria-invalid={!!titleError} placeholder={tm.name} className="w-full border-b border-field bg-transparent pb-2 font-display text-2xl font-semibold" />
          {titleError && <p role="alert" className="mt-1 text-sm text-danger">{titleError}</p>}
          <p className="mt-2 text-sm text-ink-muted">{dict.common.meal[meal.type]} · {dayLabel(meal.localDate, today, { tag, today: dict.common.today, yesterday: dict.common.yesterday })}, {t0}</p>
        </div>
        <section className="card p-5">
          <p className="font-display text-4xl font-semibold tracking-tighter tabular">{fmtInt(tot.k, tag)}<span className="ml-1 text-base font-medium tracking-normal text-ink-muted">{dict.common.kcal}</span></p>
          <p className="mt-1 text-sm text-ink-muted">{fmt(dict.today.ofDailyMax, { pct: Math.round((tot.k / goal) * 100) })}</p>
          <div className="mt-4"><MacroTiles p={tot.p} c={tot.c} f={tot.f} /></div>
        </section>
        <section className="card divide-y divide-border px-1">
          {items.map((i) => (
            <div key={i.id} className="flex flex-wrap items-center justify-between gap-x-3 p-4">
              <span className="min-w-0 flex-[1_1_8rem]"><b className="block">{i.name}</b><span className="text-sm text-ink-muted tabular">{fmtInt(i.grams, tag)} {dict.common.grams}</span>
                {i.foodRef === "ai-estimate" && !i.userEdited && <span className="block text-xs text-ink-muted">{dict.log.review.estimatedShort}</span>}
                {i.kcal === 0 && <span className="block text-xs font-medium text-warn">{dict.log.review.noKcalShort}</span>}</span>
              <span className="ml-auto font-semibold tabular">{fmtInt(i.kcal, tag)} {dict.common.kcal}</span>
            </div>
          ))}
        </section>
        <button type="button" onClick={editFoods} className="btn-secondary w-full">{tm.editFoods}</button>
        <div className="card space-y-3 p-5">
          <label className="block text-xs font-medium">{dict.common.mealType}
            <select value={type} onChange={(e) => setType(e.target.value as Meal["type"])} className="input mt-1 min-h-11 px-3 text-sm">
              {Object.entries(dict.common.meal).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2">
            <label className="block min-w-0 text-xs font-medium">{tm.date}
              <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} className="input mt-1 min-h-11 px-3" />
            </label>
            <label className="block min-w-0 text-xs font-medium">{tm.time}
              <input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="input mt-1 min-h-11 px-3" />
            </label>
          </div>
        </div>
        {dateError && <p role="alert" className="text-sm text-danger">{dateError}</p>}
        {error && error !== titleError && error !== dateError && <p role="alert" className="text-sm text-danger">{error}</p>}
        {dirty && <button disabled={pending || !!titleError || !!dateError} onClick={save} className="btn-primary w-full">{pending ? dict.common.saving : tm.saveChanges}</button>}
        {!confirm ? (
          <button onClick={() => setConfirm(true)} className="flex w-full items-center justify-center gap-2 py-3 text-sm font-semibold text-danger"><Trash2 size={16} />{tm.deleteMeal}</button>
        ) : (
          <ConfirmCard message={meal.photoKey ? tm.confirmDeleteWithPhoto : tm.confirmDelete} action={tm.deleteMeal} pending={pending} onCancel={() => setConfirm(false)}
            onConfirm={() => start(async () => { flashNext(tm.deleted); await safely(() => deleteMeal(meal.id, meal.photoKey)); })} />
        )}
      </div>
    </main>
  );
}
