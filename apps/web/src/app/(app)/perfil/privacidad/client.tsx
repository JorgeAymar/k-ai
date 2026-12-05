"use client";
import { useState, useTransition } from "react";
import { useI18n } from "@/i18n/client";
import { closeSessions, deleteAccount, setRetention } from "../actions";

export function Retention({ value }: { value: string }) {
  const [v, setV] = useState(value);
  const [, start] = useTransition();
  const r = useI18n().t.profile.privacy.retention;
  const OPTS = [["none", r.none, r.noneDesc], ["30d", r.d30, r.d30Desc], ["forever", r.forever, r.foreverDesc]] as const;
  return (
    <div className="card divide-y divide-border">
      {OPTS.map(([k, t, d]) => (
        <label key={k} className="flex items-center gap-3 p-4">
          <input type="radio" name="ret" checked={v === k} onChange={() => { setV(k); start(() => setRetention(k)); }} className="size-5 accent-primary" />
          <span><b className="block text-sm">{t}</b><span className="text-xs text-ink-muted">{d}</span></span>
        </label>
      ))}
    </div>
  );
}

export function SessionButtons({ hasOthers }: { hasOthers: boolean }) {
  const [pending, start] = useTransition();
  const t = useI18n().t.profile.privacy;
  return (
    <div className="grid gap-2">
      {hasOthers && <button disabled={pending} onClick={() => start(() => closeSessions(false))} className="btn-secondary text-sm">{t.closeOthers}</button>}
      <button disabled={pending} onClick={() => start(() => closeSessions(true))} className="py-2 text-sm font-semibold text-ink-muted">{t.closeAll}</button>
    </div>
  );
}

export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const { t: all, locale } = useI18n();
  const t = all.profile.privacy;
  const word = t.confirmWord;
  const [before, after] = t.deleteBody.split("{word}");
  if (!open) return <button onClick={() => setOpen(true)} className="w-full py-3 text-sm font-semibold text-danger">{t.deleteOpen}</button>;
  return (
    <div className="card space-y-3 border-danger/40 p-4">
      <p className="font-semibold text-danger">{t.deleteTitle}</p>
      <p className="text-sm text-ink-muted">{before}<b>{word}</b>{after}</p>
      <input value={text} onChange={(e) => setText(e.target.value)} className="input" placeholder={word} autoCapitalize="characters" />
      {err && <p className="text-sm text-danger">{err}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => setOpen(false)} className="btn-secondary">{all.common.cancel}</button>
        <button disabled={pending || text.trim().toLocaleUpperCase(locale) !== word} className="btn-primary bg-danger"
          onClick={() => start(async () => { const r = await deleteAccount(text); if (r?.error) setErr(r.error); })}>{pending ? t.deleting : all.common.delete}</button>
      </div>
    </div>
  );
}
