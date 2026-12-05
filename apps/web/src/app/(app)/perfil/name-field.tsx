"use client";
import { useState, useTransition } from "react";
import { Pencil } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { updateName } from "./actions";

export function NameField({ name }: { name: string }) {
  const { t } = useI18n();
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(name);
  const [pending, start] = useTransition();
  if (!edit) return (
    <button onClick={() => setEdit(true)} className="flex items-center gap-1.5 font-display text-lg font-bold">
      {name || t.profile.name.add}<Pencil size={14} className="text-ink-muted" />
    </button>
  );
  return (
    <form onSubmit={(e) => { e.preventDefault(); start(async () => { await updateName(v); setEdit(false); }); }} className="flex gap-2">
      <input autoFocus value={v} onChange={(e) => setV(e.target.value)} maxLength={40} className="input min-h-10 px-3" placeholder={t.profile.name.placeholder} />
      <button disabled={!v.trim() || pending} className="btn-primary min-h-10 px-3 text-sm">{t.profile.name.ok}</button>
    </form>
  );
}
