"use client";
import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { addWeight } from "../actions";
import { useI18n } from "@/i18n/client";
import { toast } from "@/components/toast";
import { fmt } from "@/i18n/locales";

export function WeightForm({ today, currentKcal }: { today: string; currentKcal?: number }) {
  const { t, num } = useI18n();
  const tp = t.log.progress;
  const [open, setOpen] = useState(false);
  const [kg, setKg] = useState("");
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const v = Number(kg.replace(",", "."));
  const save = () => start(async () => {
    setError("");
    const res = await addWeight(v, today).catch(() => ({ error: tp.weightSaveFailed }));
    if (res?.error) { setError(res.error); return; }
    setOpen(false); setKg("");
    const n = res && "kcal" in res ? res.kcal : undefined;
    const prev = currentKcal;
    const text = n ? (prev && prev !== n ? fmt(tp.weightSavedMax, { prev: num(prev), n: num(n) }) : fmt(tp.weightSavedSame, { n: num(n) })) : tp.weightSaved;
    setDone(text); toast(text, "ok", 8000);
    // Lleva a la tarjeta del máximo y la resalta un momento.
    setTimeout(() => {
      const el = document.getElementById("max-kcal-card");
      if (!el) return;
      el.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
      el.classList.add("ring-4", "ring-primary-line");
      setTimeout(() => el.classList.remove("ring-4", "ring-primary-line"), 3500);
    }, 400);
  });
  if (!open) return (
    <div className="flex max-w-full flex-col items-end gap-1">
      <button onClick={() => { setDone(""); setOpen(true); }} className="flex min-h-11 items-center gap-1 rounded-full bg-primary-soft px-3 py-2 text-sm font-semibold text-primary-strong"><Plus size={16} />{tp.addWeight}</button>
      {done && <p role="status" className="max-w-[16rem] text-right text-xs font-medium text-ink">{done}</p>}
    </div>
  );
  return (
    <div className="flex max-w-full flex-col items-end gap-1">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <input autoFocus inputMode="decimal" placeholder={t.common.kg} aria-label={tp.weightAria} aria-describedby="weight-hint" value={kg} onChange={(e) => setKg(e.target.value.replace(/[^\d.,]/g, ""))}
          className="input min-h-11 w-24 px-3 tabular" />
        <button type="button" disabled={pending} onClick={() => { setOpen(false); setKg(""); setError(""); }} className="min-h-11 px-2 text-sm font-semibold text-ink-muted">{t.common.cancel}</button>
        <button disabled={!(v >= 35 && v <= 300) || pending} onClick={save} className="btn-primary min-h-11 px-3 text-sm">{t.common.save}</button>
      </div>
      <p id="weight-hint" role={kg && !(v >= 35 && v <= 300) ? "status" : undefined} className="max-w-[16rem] text-right text-xs text-ink-muted">{kg && !(v >= 35 && v <= 300) ? tp.weightRange : tp.weightSaveHint}</p>
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
    </div>
  );
}
