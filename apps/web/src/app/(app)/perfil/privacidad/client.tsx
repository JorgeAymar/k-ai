"use client";
import { useState, useTransition } from "react";
import { useI18n } from "@/i18n/client";
import { ConfirmCard } from "@/components/confirm-card";
import { toast, useSafely } from "@/components/toast";
import { closeSessions, deleteAccount, setRetention } from "../actions";

export function Retention({ value }: { value: string }) {
  const [v, setV] = useState(value);
  const [, start] = useTransition();
  const { t: all } = useI18n();
  const safely = useSafely();
  const r = all.profile.privacy.retention;
  const OPTS = [["none", r.none, r.noneDesc], ["30d", r.d30, r.d30Desc], ["forever", r.forever, r.foreverDesc]] as const;
  return (
    <div className="card divide-y divide-border">
      {OPTS.map(([k, t, d]) => (
        <label key={k} className="flex min-h-11 items-center gap-3 p-4">
          <input type="radio" name="ret" checked={v === k} onChange={() => { const before = v; setV(k); start(async () => { if (await safely(() => setRetention(k))) toast(all.common.saved); else setV(before); }); }} aria-label={t} className="size-6 shrink-0 accent-primary-line" />
          <span className="min-w-0"><b className="block text-sm">{t}</b><span className="text-xs text-ink-muted">{d}</span></span>
        </label>
      ))}
    </div>
  );
}

export function SessionButtons({ hasOthers }: { hasOthers: boolean }) {
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const safely = useSafely();
  const t = useI18n().t.profile.privacy;
  return (
    <div className="grid gap-2">
      {hasOthers && <button disabled={pending} onClick={() => start(async () => { if (await safely(() => closeSessions(false))) toast(t.othersClosed); })} className="btn-secondary text-sm">{t.closeOthers}</button>}
      {confirm ? (
        <ConfirmCard message={t.closeAllAsk} action={t.closeAllYes} pending={pending} onCancel={() => setConfirm(false)}
          onConfirm={() => start(async () => { await safely(() => closeSessions(true)); })} />
      ) : (
        <button disabled={pending} onClick={() => setConfirm(true)} className="min-h-11 py-2 text-sm font-semibold text-ink-muted">{t.closeAll}</button>
      )}
    </div>
  );
}

export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const { t: all, locale } = useI18n();
  const safely = useSafely();
  const t = all.profile.privacy;
  const word = t.confirmWord;
  const [before, after] = t.deleteBody.split("{word}");
  if (!open) return <button onClick={() => setOpen(true)} className="w-full py-3 text-sm font-semibold text-danger">{t.deleteOpen}</button>;
  return (
    <div className="card space-y-3 border-danger/40 p-4">
      <p className="font-semibold text-danger">{t.deleteTitle}</p>
      <p id="delete-label" className="text-sm text-ink-muted">{before}<b>{word}</b>{after}</p>
      <input autoFocus value={text} onChange={(e) => setText(e.target.value)} className="input" aria-labelledby="delete-label" placeholder={word} autoCapitalize="characters" />
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2">
        <button onClick={() => setOpen(false)} className="btn-secondary">{all.common.cancel}</button>
        <button disabled={pending || text.trim().toLocaleUpperCase(locale) !== word} className="btn-danger"
          onClick={() => start(async () => { await safely(async () => { const r = await deleteAccount(text); if (r?.error) setErr(r.error); }); })}>{pending ? t.deleting : t.deleteYes}</button>
      </div>
    </div>
  );
}
