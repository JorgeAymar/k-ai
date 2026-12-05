"use client";
import { useState, useTransition } from "react";
import { Plus } from "lucide-react";
import { addWeight } from "../actions";

export function WeightForm({ today }: { today: string }) {
  const [open, setOpen] = useState(false);
  const [kg, setKg] = useState("");
  const [pending, start] = useTransition();
  const v = Number(kg.replace(",", "."));
  if (!open) return <button onClick={() => setOpen(true)} className="flex items-center gap-1 rounded-full bg-primary-soft px-3 py-2 text-sm font-semibold text-primary-strong"><Plus size={16} />Peso</button>;
  return (
    <div className="flex items-center gap-2">
      <input autoFocus inputMode="decimal" placeholder="kg" value={kg} onChange={(e) => setKg(e.target.value)} className="input min-h-10 w-20 px-3 tabular" />
      <button disabled={!(v >= 35 && v <= 300) || pending} onClick={() => start(async () => { await addWeight(v, today); setOpen(false); setKg(""); })}
        className="btn-primary min-h-10 px-3 text-sm">OK</button>
    </div>
  );
}
