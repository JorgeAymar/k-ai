"use client";
import { Fragment, useEffect, useMemo, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, ChevronLeft, Lock, Minus, Plus, Trash2 } from "lucide-react";
import type { Budget } from "@/lib/budget";
import { clearDraft, loadDraft, type Draft, type DraftItem } from "@/lib/draft";
import { FoodSearch } from "@/components/food-search";
import { MacroTiles } from "@/components/meal-card";
import { mealTypeFor } from "@/lib/dates";
import { useI18n } from "@/i18n/client";
import type { Dict } from "@/i18n";
import { discardMeal, localNow, saveMeal } from "./actions";
import { ConfirmCard } from "@/components/confirm-card";
import { Loading } from "@/components/loading";
import { flashNext, toast } from "@/components/toast";
import { WhenFields } from "@/components/when-fields";
import { dayLabel } from "@/lib/dates";
import { fmt } from "@/i18n/locales";

type MealType = keyof Dict["common"]["meal"];
const MEAL_TYPES: MealType[] = ["breakfast", "lunch", "once", "dinner", "snack"];
const r1 = (n: number) => Math.round(n * 10) / 10;
/** Paso proporcional de los botones − y +: 5 g bajo 50 g, 10 g hasta 200 g y 25 g por encima. */
const stepFor = (g: number) => (g < 50 ? 5 : g < 200 ? 10 : 25);

export default function Revisar() {
  const router = useRouter();
  const { t, num, tag } = useI18n();
  const tr = t.log.review;
  const PORTIONS = [[1, tr.portionAll], [0.75, "¾"], [0.5, "½"], [0.25, "¼"]] as const;
  const [draft, setDraft] = useState<Draft | null>(null);
  const [items, setItems] = useState<DraftItem[]>([]);
  const [portion, setPortion] = useState(1);
  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [type, setType] = useState<MealType>("lunch");
  const [search, setSearch] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [dirty, setDirty] = useState(false);
  // El tipo sigue a la hora mientras la persona no lo haya elegido.
  const [typeChosen, setTypeChosen] = useState(false);
  const [budget, setBudget] = useState<Budget | null>(null);
  // "Ahora" en la zona del perfil (no la del dispositivo): es la misma con la que se guarda.
  const [now, setNow] = useState<{ date: string; time: string } | null>(null);

  // La comida ya quedó guardada automáticamente (draft.meal_id): se excluye del consumido para no contarla dos veces.
  const mealId = draft?.meal_id;
  useEffect(() => {
    if (!date) return;
    const ex = mealId ? `&exclude=${encodeURIComponent(mealId)}` : "";
    fetch(`/api/budget?date=${date}${ex}`).then((r) => (r.ok ? r.json() : null)).then(setBudget).catch(() => {});
  }, [date, mealId]);

  useEffect(() => {
    const d = loadDraft();
    if (!d) { router.replace("/"); return; }
    setDraft(d); setItems(d.items);
    setTitle(d.title ?? d.items.map((i) => i.name).slice(0, 3).join(", "));
    if (d.type) { setType(d.type); setTypeChosen(true); }
    if (!d.items.length) setSearch(true);
    localNow().then((n) => {
      const w = d.when ?? n;
      setNow(n); setDate(w.date); setTime(w.time || n.time);
      if (!d.type) setType(mealTypeFor(Number((w.time || n.time).slice(0, 2)), Number((w.time || n.time).slice(3, 5))));
    }).catch(() => setError(tr.profileTimeError));
  }, [router]); // eslint-disable-line react-hooks/exhaustive-deps

  const calc = (i: DraftItem) => {
    const g = i.grams * portion;
    return { kcal: i.per_g.kcal * g, protein_g: i.per_g.protein_g * g, carbs_g: i.per_g.carbs_g * g, fat_g: i.per_g.fat_g * g };
  };
  const totals = useMemo(() => items.reduce((a, i) => {
    const c = calc(i); return { kcal: a.kcal + c.kcal, p: a.p + c.protein_g, c: a.c + c.carbs_g, f: a.f + c.fat_g };
  }, { kcal: 0, p: 0, c: 0, f: 0 }), [items, portion]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = (k: number, grams: number) => setItems((xs) => xs.map((x, j) => (j === k ? { ...x, grams: Math.max(1, Math.min(3000, Math.round(grams))), edited: true } : x)));
  // Multiplica los gramos ACTUALES del alimento (mismos límites 1–3000 g); kcal y macros salen de per_g.
  const scale = (k: number, f: number) => { setDirty(true); update(k, (items[k]?.grams ?? 0) * f); };
  const remove = (k: number) => {
    const it = items[k]; const wasDirty = dirty;
    if (!it) return;
    setDirty(true); setItems((xs) => xs.filter((_, j) => j !== k));
    // Aviso de 5 s con "Deshacer": devuelve el alimento a su sitio.
    toast(fmt(tr.removed, { name: it.name }), "ok", 5000, { label: t.common.undo, run: () => {
      setItems((xs) => { const c = [...xs]; c.splice(Math.min(k, c.length), 0, it); return c; }); setDirty(wasDirty);
    } });
  };
  const setWhen = (w: { date: string; time: string }) => {
    setDirty(true); setDate(w.date); setTime(w.time);
    if (!typeChosen && w.time) setType(mealTypeFor(Number(w.time.slice(0, 2)), Number(w.time.slice(3, 5))));
  };
  const back = () => (dirty && draft?.meal_id ? setConfirmLeave(true) : router.back());

  // Fecha y hora futuras (en la zona del perfil) no se permiten; el servidor lo vuelve a validar.
  const future = !!now && (date > now.date || (date === now.date && time > now.time));
  const whenError = !date || !time ? tr.pickWhen : future ? tr.futureWhen : "";

  const save = () => start(async () => {
    setError("");
    // La fecha/hora no válida ya se muestra en línea bajo los campos (y desaparece al corregirla): no se duplica.
    if (whenError) return;
    flashNext(t.today.meal.saved);
    try {
      const res = await saveMeal({
        meal_id: draft!.meal_id, date, time, type, title: title.trim() || undefined, source: draft!.source, photo_key: draft!.photo_key,
        // Todo lo que comió queda registrado: también los alimentos sin datos (con 0 kcal y marcados).
        items: items.map((i) => {
          const c = calc(i);
          return { name: i.name, grams: r1(i.grams * portion), kcal: r1(c.kcal), protein_g: r1(c.protein_g), carbs_g: r1(c.carbs_g), fat_g: r1(c.fat_g),
            food_ref: i.food_ref, ai_confidence: draft!.source === "photo" || draft!.source === "text" ? i.confidence : undefined, user_edited: !!i.edited || portion !== 1 };
        }),
      });
      if (res?.error) { flashNext(null); setError(res.error); return; }
      clearDraft();
    } catch (e) {
      if (e instanceof Error && e.message.includes("NEXT_REDIRECT")) { clearDraft(); throw e; }
      flashNext(null); setError(tr.saveFailed);
    }
  });

  if (!draft) return <Loading />;
  // Autoguardada y sin cambios: "Guardar" solo confirma (toast) y sale; con cambios reemplaza la comida.
  const isDone = !!draft.meal_id && !dirty;
  const finish = () => {
    toast(t.today.meal.saved, "ok");
    if (draft.editing) { router.back(); return; }
    clearDraft();
    router.replace(now && date && date !== now.date ? `/?d=${date}` : "/");
  };
  const valid = items.length > 0;
  const missing = items.filter((i) => i.unknown && i.per_g.kcal === 0).length;
  const discard = () => start(async () => {
    flashNext(tr.discarded);
    try { const res = await discardMeal(draft!.meal_id!, draft!.photo_key); if (res?.error) { flashNext(null); setError(res.error); } }
    catch (e) { if (e instanceof Error && e.message.includes("NEXT_REDIRECT")) { clearDraft(); throw e; } flashNext(null); setError(tr.discardFailed); }
  });

  return (
    <main className="fixed inset-0 z-30 overflow-y-auto bg-bg pb-36 md:absolute">
      <header className="flex items-center gap-3 px-5 pt-[max(env(safe-area-inset-top),1.25rem)]">
        <button onClick={back} aria-label={t.common.back} className="icon-btn shrink-0"><ChevronLeft /></button>
        <h1 className="min-w-0 flex-1 text-center title">{t.common.pages.review}</h1>
        <span aria-hidden className="size-11 shrink-0" />
      </header>
      {draft.preview && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={draft.preview} alt="" className="mx-5 mt-4 h-60 w-[calc(100%-2.5rem)] rounded-3xl object-cover" />
      )}

      <div className="space-y-5 px-5 pt-5">
        {confirmLeave && <ConfirmCard message={tr.leaveAsk} action={tr.leaveYes} onCancel={() => setConfirmLeave(false)} onConfirm={() => router.back()} />}
        {draft.meal_id && !draft.editing && (
          <p className="flex items-start gap-2 rounded-xl bg-primary-soft p-3 text-sm text-ink">
            <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-primary-strong" />{tr.autoSaved}
          </p>
        )}
        <input value={title} onChange={(e) => { setDirty(true); setTitle(e.target.value); }} placeholder={tr.titlePlaceholder} aria-label={tr.titlePlaceholder}
          className="w-full border-b border-field bg-transparent pb-2 font-display text-2xl font-semibold" />

          {now && date && date !== now.date && (
            <p role="status" className="rounded-xl bg-grain-soft p-3 text-sm font-semibold">
              {fmt(tr.forDay, { day: dayLabel(date, now.date, { tag, today: t.common.today, yesterday: t.common.yesterday }) })}
            </p>
          )}
        <section className="card p-5">
          <p className="font-display text-5xl font-semibold tracking-tighter tabular">{num(totals.kcal)}<span className="ml-1 text-lg font-medium tracking-normal text-ink-muted">{t.common.kcal}</span></p>
          <div className="mt-4"><MacroTiles p={totals.p} c={totals.c} f={totals.f} /></div>
        </section>

        {budget && totals.kcal > 0 && <BudgetCheck b={budget} meal={totals.kcal} isToday={!!now && date === now.date} />}

        <section className="space-y-2">
          <h2 className="section-title">{draft.source === "photo" || draft.source === "text" ? tr.detected : tr.foods}</h2>
          {draft.text && <p className="rounded-xl bg-surface p-3 text-sm italic text-ink-muted">“{draft.text}”</p>}
          {items.map((it, k) => {
            const low = (draft.source === "photo" || draft.source === "text") && it.confidence < 0.6 && !it.edited;
            const flagged = it.unknown && it.per_g.kcal === 0;
            const estimatedNote = it.estimated && !it.edited;
            return (
              <div key={k} className="card p-3">
                <div className="flex flex-wrap items-center gap-2">
                  {/* El punto solo aparece cuando hay un texto que lo explica: nunca se informa solo por color. */}
                  {(flagged || estimatedNote) && <span aria-hidden className={`size-2 shrink-0 rounded-full ${flagged ? "bg-warn" : "bg-carbs"}`} />}
                  <p className="min-w-0 flex-[1_1_6rem] font-semibold">{it.name}</p>
                  <p className="ml-auto text-sm font-semibold tabular">{num(calc(it).kcal)} {t.common.kcal}</p>
                  <button onClick={() => remove(k)} aria-label={tr.remove} className="-my-2 ml-3 grid size-11 place-items-center text-ink-muted"><Trash2 size={16} /></button>
                </div>
                {low && <p className="ml-4 mt-1 text-xs font-medium text-warn">{tr.lowConfidence}</p>}
                {it.unknown && it.per_g.kcal === 0 && <p className="ml-4 mt-1 text-xs font-medium text-warn">{tr.unknown}</p>}
                {it.estimated && !it.edited && <p className="ml-4 mt-1 text-xs text-ink-muted">{tr.estimated}</p>}
                <div className="ml-4 mt-2 flex flex-wrap items-center gap-2">
                  <button onClick={() => { setDirty(true); update(k, Math.max(5, it.grams - stepFor(it.grams - 1))); }} aria-label={tr.less} className="grid size-11 place-items-center rounded-full bg-bg"><Minus size={16} /></button>
                  <GramsInput value={it.grams} label={tr.grams} onCommit={(g) => { if (g !== it.grams) { setDirty(true); update(k, g); } }} />
                  <span className="text-sm text-ink-muted">{t.common.grams}</span>
                  <button onClick={() => { setDirty(true); update(k, it.grams + stepFor(it.grams)); }} aria-label={tr.more} className="grid size-11 place-items-center rounded-full bg-bg"><Plus size={16} /></button>
                </div>
                <div className="ml-4 mt-2 flex flex-wrap items-center gap-2">
                  {([[2, "×2", tr.qtyDouble], [3, "×3", tr.qtyTriple], [0.5, "×½", tr.qtyHalf]] as const).map(([f, l, a]) => (
                    <button key={f} onClick={() => scale(k, f)} aria-label={fmt(a, { name: it.name })}
                      className="min-h-11 min-w-11 rounded-full bg-bg px-3 text-sm font-semibold tabular">{l}</button>
                  ))}
                </div>
                {portion !== 1 && <p className="ml-4 mt-1 text-xs text-ink-muted tabular">{fmt(tr.portionApplied, { g: num(r1(it.grams * portion)) })}</p>}
              </div>
            );
          })}
          <button id="add-ingredient" onClick={() => setSearch(true)} className="btn-secondary w-full"><Plus size={18} />{tr.addIngredient}</button>
        </section>

        <section>
          <h2 className="mb-2 text-sm font-semibold text-ink-muted">{tr.howMuch}</h2>
          <div className="flex flex-wrap gap-2">
            {PORTIONS.map(([v, l]) => (
              <button key={v} onClick={() => { setDirty(true); setPortion(v); }} aria-pressed={portion === v}
                className={`min-h-11 flex-1 rounded-xl px-3 py-2.5 text-sm font-semibold ${portion === v ? "bg-primary text-on-primary" : "border border-border bg-surface"}`}>{l}</button>
            ))}
          </div>
        </section>

        <section className="card space-y-3 p-5">
          <h2 className="section-title">{t.log.when.title}</h2>
          <WhenFields value={{ date, time }} now={now} onChange={setWhen} />
          <label className="block text-xs font-medium">{t.common.mealType}
            <select value={type} onChange={(e) => { setDirty(true); setTypeChosen(true); setType(e.target.value as typeof type); }} className="input mt-1 min-h-11 px-3 text-sm">
              {MEAL_TYPES.map((k) => <option key={k} value={k}>{t.common.meal[k]}</option>)}
            </select>
          </label>
        </section>
        {now && whenError && <p role="alert" className="text-sm text-danger">{whenError}</p>}

        {draft.source === "photo" && (
          <p className="flex items-center gap-2 text-xs text-ink-muted"><Lock size={14} />{tr.privacyNote}</p>
        )}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        {draft.meal_id && !draft.editing && (confirmDiscard ? (
          <ConfirmCard message={tr.discardAsk} action={tr.discardYes} pending={pending} onCancel={() => setConfirmDiscard(false)} onConfirm={discard} />
        ) : (
          <button disabled={pending} onClick={() => setConfirmDiscard(true)}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full text-sm font-semibold text-danger">
            <Trash2 size={16} />{tr.discard}
          </button>
        ))}
      </div>

      <div className="fixed inset-x-0 bottom-0 border-t border-border bg-surface px-5 py-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] md:absolute">
        {missing > 0 && <p role="status" className="mb-2 text-center text-xs font-medium text-warn">{tr.missingKcal}</p>}
        {isDone
          ? <button onClick={finish} className="btn-primary w-full">{tr.saveMeal}</button>
          : <button disabled={!valid || pending || !now} onClick={save} className="btn-primary w-full">{pending ? t.common.saving : tr.saveMeal}</button>}
      </div>

      {search && <FoodSearch onClose={() => setSearch(false)} onAdd={(i) => { setDirty(true); setItems((xs) => [...xs, i]); setSearch(false); }} />}
    </main>
  );
}

/**
 * Gramos editables: mientras se escribe se permite el campo vacío; al salir (o con Enter) se valida
 * (1 a 3000 g) y, si no es válido, vuelve al último valor correcto.
 */
function GramsInput({ value, label, onCommit }: { value: number; label: string; onCommit: (g: number) => void }) {
  const [text, setText] = useState(String(value));
  const [focused, setFocused] = useState(false);
  const n = Number(text.replace(",", "."));
  const ok = text.trim() !== "" && Number.isFinite(n) && n >= 1 && n <= 3000;
  const commit = () => { setFocused(false); if (ok) onCommit(n); else setText(String(value)); };
  return (
    <input className={`w-16 rounded-xl border border-field bg-bg py-2.5 text-center font-semibold tabular ${focused && !ok ? "ring-2 ring-danger" : ""}`}
      inputMode="numeric" aria-label={label} aria-invalid={focused && !ok}
      value={focused ? text : String(value)}
      onFocus={() => { setFocused(true); setText(String(value)); }}
      onChange={(e) => setText(e.target.value.replace(/[^\d.,]/g, ""))}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
  );
}

/** Inserta valores en un texto del diccionario: los de `bold` en negritas, los de `plain` tal cual. */
function rich(s: string, bold: Record<string, ReactNode>, plain: Record<string, ReactNode> = {}) {
  return s.split(/(\{\w+\})/).map((p, i) => {
    const k = /^\{(\w+)\}$/.exec(p)?.[1];
    if (k && k in bold) return <b key={i}>{bold[k]}</b>;
    return <Fragment key={i}>{k && k in plain ? plain[k] : p}</Fragment>;
  });
}

/** Antes de guardar: ¿esta comida te hace pasar el máximo diario o semanal? */
function BudgetCheck({ b, meal, isToday }: { b: Budget; meal: number; isToday: boolean }) {
  const { t, num } = useI18n();
  const tb = t.log.budget;
  const kcal = (n: number) => `${num(n)} ${t.common.kcal}`;
  const day = isToday ? tb.today : tb.thatDay;
  const dayAfter = b.dayConsumed + meal;
  const weekAfter = b.weekConsumed + meal;
  const dayOver = dayAfter - b.dailyLimit;
  const weekOver = weekAfter - b.weekLimit;
  if (weekOver > 0 || dayOver > 0) {
    return (
      <div role="status" className="flex gap-3 rounded-xl bg-warn-soft p-4 text-sm text-warn">
        <AlertTriangle size={20} className="shrink-0" />
        <div className="space-y-1 text-ink">
          {dayOver > 0 && <p>{rich(tb.dayOver, { dailyMax: tb.dailyMax, over: kcal(dayOver) }, { day, limit: num(b.dailyLimit) })}</p>}
          {weekOver > 0
            ? <p>{rich(dayOver > 0 ? tb.weekOverAlso : tb.weekOver, { weeklyMax: tb.weeklyMax, over: kcal(weekOver) })}</p>
            : <p>{rich(tb.weekLeft, { left: kcal(b.weekLimit - weekAfter) })}</p>}
          <p className="text-xs text-ink-muted">{tb.tryLess}</p>
        </div>
      </div>
    );
  }
  const near = dayAfter >= b.dailyLimit * 0.9;
  return (
    <div className={`flex items-center gap-3 rounded-xl p-4 text-sm ${near ? "bg-warn-soft text-warn" : "bg-secondary-soft text-secondary"}`}>
      {near ? <AlertTriangle size={20} className="shrink-0" /> : <CheckCircle2 size={20} className="shrink-0" />}
      <p className={near ? "text-ink" : undefined}>{rich(near ? tb.remainingNear : tb.remaining, { left: kcal(b.dailyLimit - dayAfter) }, { day })}</p>
    </div>
  );
}
