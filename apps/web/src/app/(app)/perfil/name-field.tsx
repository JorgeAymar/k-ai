"use client";
import { useState, useTransition } from "react";
import { Pencil } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { updateName } from "./actions";
import { toast, useSafely } from "@/components/toast";

export function NameField({ name }: { name: string }) {
  const { t } = useI18n();
  const [edit, setEdit] = useState(false);
  const [v, setV] = useState(name);
  const [pending, start] = useTransition();
  const safely = useSafely();
  if (!edit) return (
    <button onClick={() => setEdit(true)} className="flex min-h-11 max-w-full items-center gap-1.5 text-left font-display text-lg font-bold">
      {name || t.profile.name.add}<Pencil size={14} className="text-ink-muted" />
    </button>
  );
  return (
    <form onSubmit={(e) => { e.preventDefault(); start(async () => { if (await safely(() => updateName(v))) { setEdit(false); toast(t.profile.name.saved); } }); }} className="space-y-2">
      <label className="block text-xs font-medium">{t.profile.name.placeholder}
        <input autoFocus value={v} onChange={(e) => setV(e.target.value)} maxLength={40} className="input mt-1 min-h-11 px-3" placeholder={t.profile.name.placeholder} />
      </label>
      <div className="flex flex-wrap gap-2">
        <button disabled={!v.trim() || pending} className="btn-primary min-h-11 px-3 text-sm">{t.common.save}</button>
        <button type="button" disabled={pending} onClick={() => { setV(name); setEdit(false); }} className="btn-secondary min-h-11 px-3 text-sm">{t.common.cancel}</button>
      </div>
    </form>
  );
}
