"use client";
import { useEffect, useState } from "react";
import { Plus, Search, X } from "lucide-react";
import type { DraftItem } from "@/lib/draft";

type Result = { ref: string; name: string; name_en: string; per100: { kcal: number; protein_g: number; carbs_g: number; fat_g: number } };

/** Hoja inferior para buscar y agregar alimentos. */
export function FoodSearch({ onAdd, onClose }: { onAdd: (i: DraftItem) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<Result[]>([]);
  const [manual, setManual] = useState(false);
  const [m, setM] = useState({ name: "", grams: 100, kcal: 0, p: 0, c: 0, f: 0 });

  useEffect(() => {
    if (q.trim().length < 2) return setResults([]);
    const t = setTimeout(() => fetch(`/api/foods?q=${encodeURIComponent(q)}`).then((r) => r.json()).then((d) => setResults(d.results ?? [])), 250);
    return () => clearTimeout(t);
  }, [q]);

  const add = (r: Result) => onAdd({
    name: r.name, name_en: r.name_en, grams: 100, confidence: 1, food_ref: r.ref, edited: true,
    per_g: { kcal: r.per100.kcal / 100, protein_g: r.per100.protein_g / 100, carbs_g: r.per100.carbs_g / 100, fat_g: r.per100.fat_g / 100 },
  });

  return (
    <div className="fixed inset-0 z-40 flex items-end bg-black/40 md:absolute" onClick={onClose}>
      <div className="max-h-[85dvh] w-full overflow-y-auto rounded-t-3xl bg-bg p-5 pb-[max(env(safe-area-inset-bottom),1.25rem)]" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="section-title">{manual ? "Alimento personalizado" : "Agregar alimento"}</h2>
          <button onClick={onClose} aria-label="Cerrar" className="grid size-9 place-items-center rounded-full bg-surface"><X size={18} /></button>
        </div>
        {!manual ? (
          <>
            <div className="relative">
              <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-muted" />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar: arroz, huevo, tacos…" className="input pl-11" />
            </div>
            <ul className="mt-3 space-y-2">
              {results.map((r) => (
                <li key={r.ref}>
                  <button onClick={() => add(r)} className="card flex w-full items-center gap-3 p-3 text-left">
                    <span className="flex-1"><b className="block">{r.name}</b><span className="text-xs text-ink-muted tabular">{r.per100.kcal} kcal · 100 g</span></span>
                    <Plus className="text-primary" />
                  </button>
                </li>
              ))}
            </ul>
            <button onClick={() => { setManual(true); setM((x) => ({ ...x, name: q })); }} className="mt-4 w-full py-2 text-sm font-semibold text-primary-strong">
              ¿No está? Crear alimento personalizado
            </button>
          </>
        ) : (
          <div className="space-y-3">
            <input className="input" placeholder="Nombre" value={m.name} onChange={(e) => setM({ ...m, name: e.target.value })} />
            <div className="grid grid-cols-2 gap-3">
              {([["grams", "Gramos"], ["kcal", "kcal (porción)"], ["p", "Proteína g"], ["c", "Carbos g"], ["f", "Grasas g"]] as const).map(([k, l]) => (
                <label key={k} className="block"><span className="mb-1 block text-xs text-ink-muted">{l}</span>
                  <input className="input tabular" inputMode="decimal" value={m[k] || ""} onChange={(e) => setM({ ...m, [k]: Number(e.target.value.replace(",", ".")) || 0 })} /></label>
              ))}
            </div>
            <button disabled={!m.name || !m.grams} className="btn-primary w-full" onClick={() => onAdd({
              name: m.name, name_en: m.name, grams: m.grams, confidence: 1, edited: true,
              per_g: { kcal: m.kcal / m.grams, protein_g: m.p / m.grams, carbs_g: m.c / m.grams, fat_g: m.f / m.grams },
            })}>Agregar</button>
          </div>
        )}
      </div>
    </div>
  );
}
