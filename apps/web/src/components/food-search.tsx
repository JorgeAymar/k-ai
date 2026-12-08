"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import type { DraftItem } from "@/lib/draft";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/locales";
import type { Dict } from "@/i18n";

type Result = { ref: string; name: string; name_en: string; per100: { kcal: number; protein_g: number; carbs_g: number; fat_g: number } };

/** Hoja inferior para buscar y agregar alimentos. */
export function FoodSearch({ onAdd, onClose }: { onAdd: (i: DraftItem) => void; onClose: () => void }) {
  const { t, locale, num: n } = useI18n();
  const tf = t.log.food;
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [status, setStatus] = useState<"" | "searching" | "done" | "failed">("");
  const [manual, setManual] = useState(false);
  const [m, setM] = useState<Record<"name" | NumKey, string>>({ name: "", grams: "100", kcal: "", p: "", c: "", f: "" });
  const [touched, setTouched] = useState(false);
  const check = validateCustom(m, tf);
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const search = useRef<HTMLInputElement>(null);

  // Diálogo modal real: retiene el foco, Escape lo cierra y al cerrar el foco vuelve al botón que lo abrió.
  useEffect(() => {
    const d = dialog.current!;
    const before = document.activeElement as HTMLElement | null;
    d.showModal();
    search.current?.focus();
    return () => {
      d.close();
      (before && before !== document.body && before.isConnected ? before : document.getElementById("add-ingredient"))?.focus();
    };
  }, []);

  useEffect(() => {
    setResults([]);
    if (q.trim().length < 2) return setStatus("");
    setStatus("searching");
    let stale = false; // una respuesta vieja no pisa a la nueva
    const t = setTimeout(() => fetch(`/api/foods?q=${encodeURIComponent(q)}`)
      .then((r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((d) => { if (!stale) { setResults(d.results ?? []); setStatus("done"); } })
      .catch(() => { if (!stale) setStatus("failed"); }), 250);
    return () => { stale = true; clearTimeout(t); };
  }, [q]);

  // La base local tiene nombres en español e inglés; en portugués se muestra el español.
  const label = (r: Result) => (locale === "en" ? r.name_en : r.name);
  const add = (r: Result) => onAdd({
    name: label(r), name_en: r.name_en, grams: 100, confidence: 1, food_ref: r.ref, edited: true,
    per_g: { kcal: r.per100.kcal / 100, protein_g: r.per100.protein_g / 100, carbs_g: r.per100.carbs_g / 100, fat_g: r.per100.fat_g / 100 },
  });

  return (
    <dialog ref={dialog} aria-labelledby={titleId} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      className="mx-auto mb-0 mt-auto max-h-[85dvh] w-full max-w-[480px] overflow-y-auto rounded-t-3xl bg-bg p-0 text-ink backdrop:bg-black/40">
      <div className="relative z-40 p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]">
        <div className="mb-4 flex items-center justify-between">
          <h2 id={titleId} className="section-title min-w-0">{manual ? tf.customTitle : tf.title}</h2>
          <button onClick={onClose} aria-label={t.common.close} className="grid size-11 shrink-0 place-items-center rounded-full bg-surface"><X size={18} /></button>
        </div>
        {!manual ? (
          <>
            <div className="relative">
              <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-muted" />
              <input ref={search} value={q} onChange={(e) => setQ(e.target.value)} placeholder={tf.placeholder} aria-labelledby={titleId} className="input pl-11" />
            </div>
            <p role="status" className="mt-3 text-sm text-ink-muted">
              {status === "searching" ? tf.searching : status === "failed" ? tf.searchFailed : status === "done" && !results.length ? fmt(tf.noResults, { q: q.trim() }) : ""}
              {status === "done" && results.length > 0 && <span className="sr-only">{fmt(tf.resultsCount, { n: results.length })}</span>}
            </p>
            <ul className="mt-1 space-y-2">
              {results.map((r) => (
                <li key={r.ref}>
                  <button onClick={() => add(r)} className="card flex w-full items-center gap-3 p-3 text-left">
                    <span className="min-w-0 flex-1"><b className="block">{label(r)}</b><span className="text-xs text-ink-muted tabular">{fmt(tf.per100, { kcal: n(r.per100.kcal) })}</span></span>
                    <Plus className="text-primary-strong" />
                  </button>
                </li>
              ))}
            </ul>
            <button onClick={() => { setManual(true); setM((x) => ({ ...x, name: q })); }} className="mt-4 w-full py-2 text-sm font-semibold text-primary-strong">
              {tf.notFound}
            </button>
          </>
        ) : (
          <div className="space-y-3">
            <label className="block"><span className="mb-1 block text-xs text-ink-muted">{tf.name}</span>
              <input autoFocus className="input" placeholder={tf.name} maxLength={120} value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} /></label>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,7rem),1fr))] gap-3">
              {([["grams", tf.grams], ["kcal", tf.kcalPortion], ["p", tf.proteinG], ["c", tf.carbsG], ["f", tf.fatG]] as const).map(([k, l]) => (
                <label key={k} className="block"><span className="mb-1 block text-xs text-ink-muted">{l}</span>
                  {/* Solo dígitos y separador decimal: no se pueden escribir negativos. */}
                  <input className="input tabular" inputMode="decimal" value={m[k]} placeholder="0"
                    onChange={(e) => setM({ ...m, [k]: e.target.value.replace(/[^\d.,]/g, "") })} /></label>
              ))}
            </div>
            {touched && check.error && <p role="alert" className="text-sm text-danger">{check.error}</p>}
            <button disabled={!m.name.trim()} className="btn-primary w-full" onClick={() => {
              setTouched(true);
              if (!check.ok) return;
              const v = check.v;
              onAdd({
                name: m.name.trim(), name_en: m.name.trim(), grams: v.grams, confidence: 1, edited: true,
                per_g: { kcal: v.kcal / v.grams, protein_g: v.p / v.grams, carbs_g: v.c / v.grams, fat_g: v.f / v.grams },
              });
            }}>{tf.add}</button>
          </div>
        )}
      </div>
    </dialog>
  );
}

type NumKey = "grams" | "kcal" | "p" | "c" | "f";
const num = (s: string) => (s.trim() === "" ? 0 : Number(s.replace(",", ".")));

/** Alimento personalizado: sin negativos, gramos 1–3000 y valores físicamente posibles para ese peso. */
export function validateCustom(m: Record<"name" | NumKey, string>, msg: Dict["log"]["food"]):
  { ok: true; v: Record<NumKey, number>; error?: undefined } | { ok: false; error: string } {
  const v = { grams: num(m.grams), kcal: num(m.kcal), p: num(m.p), c: num(m.c), f: num(m.f) };
  if (!m.name.trim()) return { ok: false, error: msg.errName };
  if (Object.values(v).some((x) => !Number.isFinite(x) || x < 0)) return { ok: false, error: msg.errPositive };
  if (v.grams < 1 || v.grams > 3000) return { ok: false, error: msg.errGrams };
  if (v.kcal > v.grams * 9) return { ok: false, error: fmt(msg.errKcal, { max: Math.round(v.grams * 9), grams: v.grams }) };
  if (v.p + v.c + v.f > v.grams) return { ok: false, error: msg.errMacros };
  return { ok: true, v };
}
