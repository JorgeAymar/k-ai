"use client";
import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { addWeight } from "../actions";
import { useI18n } from "@/i18n/client";

export function WeightForm({ today }: { today: string }) {
  const { t } = useI18n();
  const tp = t.log.progress;
  const [open, setOpen] = useState(false);
  const [kg, setKg] = useState("");
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const v = Number(kg.replace(",", "."));
  const save = () => start(async () => {
    setError("");
    const res = await addWeight(v, today).catch(() => ({ error: tp.weightSaveFailed }));
    if (res?.error) { setError(res.error); return; }
    setOpen(false); setKg("");
  });
  if (!open) return <button onClick={() => setOpen(true)} className="flex items-center gap-1 rounded-full bg-primary-soft px-3 py-2 text-sm font-semibold text-primary-strong"><Plus size={16} />{tp.addWeight}</button>;
  return (
    <div className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        <input autoFocus inputMode="decimal" placeholder="kg" aria-label={tp.weightAria} value={kg} onChange={(e) => setKg(e.target.value.replace(/[^\d.,]/g, ""))}
          className="input min-h-11 w-20 px-3 tabular" />
        <button disabled={!(v >= 35 && v <= 300) || pending} onClick={save} className="btn-primary min-h-11 px-3 text-sm">{tp.ok}</button>
      </div>
      {kg && !(v >= 35 && v <= 300) && <p className="text-xs text-ink-muted">{tp.weightRange}</p>}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}
