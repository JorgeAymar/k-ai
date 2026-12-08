"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { Copy, KeyRound, Lock, LockOpen, Trash2, UserPlus } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/locales";
import { ConfirmCard } from "@/components/confirm-card";
import { useSafely } from "@/components/toast";
import { authorizePerson, deleteUser, generateBackupCode, setUserStatus, unlockUser } from "./actions";

export function PersonAuthorizer() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [res, setRes] = useState<{ email: string } | null>(null);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const { t } = useI18n();
  const a = t.profile.admin;
  const done = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (res) done.current?.focus(); }, [res]);

  if (res) return (
    <section className="card space-y-3 p-5">
      <h2 ref={done} tabIndex={-1} className="section-title">{fmt(a.added, { email: res.email })}</h2>
      <button onClick={() => { setRes(null); setName(""); setEmail(""); }} className="w-full py-2 text-sm font-semibold text-ink-muted">{a.addAnother}</button>
    </section>
  );

  return (
    <section className="card space-y-3 p-5">
      <p className="section-title flex items-center gap-2"><UserPlus size={20} className="text-primary-strong" />{a.addTitle}</p>
      <label className="block text-sm font-medium">{a.emailLabel}
        <input className="input mt-1 font-normal" type="email" inputMode="email" autoComplete="off" placeholder={a.emailPlaceholder} value={email}
          onChange={(e) => setEmail(e.target.value)} aria-describedby="authorize-email-hint" />
      </label>
      <p id="authorize-email-hint" className="!mt-1 text-xs text-ink-muted">{a.emailHint}</p>
      <label className="block text-sm font-medium">{a.noteLabel}
        <input className="input mt-1 font-normal" placeholder={a.notePlaceholder} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
      </label>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      <button disabled={pending || !email.trim()} className="btn-primary w-full" onClick={() => start(async () => {
        setErr("");
        try {
          const r = await authorizePerson({ name, email: email.trim() });
          if ("error" in r) setErr(r.error ?? t.common.errorGeneric); else setRes({ email: r.email });
        } catch { setErr(t.common.errorGeneric); }
      })}>{pending ? a.adding : a.add}</button>
    </section>
  );
}

export function UserRow({ u, self, backup = false }: { u: { id: string; email: string; name: string | null; role: string; status: string; lastLoginAt: string | null; lock?: "account" | "ip" | null }; self: boolean; backup?: boolean }) {
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const [blockAsk, setBlockAsk] = useState(false);
  const safely = useSafely();
  const [error, setError] = useState<string | null>(null);
  const [bc, setBc] = useState<{ code: string; email: string; expiresAt: string; minutes: number } | null>(null);
  const [bcErr, setBcErr] = useState("");
  const [copied, setCopied] = useState(false);
  const blocked = u.status === "blocked";
  const { t, date } = useI18n();
  const a = t.profile.admin;
  const canDelete = !self && u.role !== "admin";
  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex min-w-0 flex-[1_1_10rem] items-center gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-bg font-bold">{(u.name || u.email)[0]!.toUpperCase()}</span>
        <span className="min-w-0 flex-1">
          <b className="block break-words text-sm">{u.name || u.email}{self && a.you}</b>
          <span className="block break-words text-xs text-ink-muted">
            {u.name ? `${u.email} · ` : ""}{u.role === "admin" ? a.adminPrefix : ""}{blocked ? a.blocked : u.lock === "account" ? a.lockedBadge : u.lock === "ip" ? a.lockedIpBadge : u.lastLoginAt ? fmt(a.lastLogin, { date: date(u.lastLoginAt, { dateStyle: "short" }) }) : a.neverLoggedIn}
          </span>
        </span>
        </span>
        <span className="ml-auto flex flex-wrap items-center justify-end gap-2">
        {!self && (
          <button disabled={pending} onClick={() => { setConfirm(false); if (blocked) start(async () => { await safely(() => setUserStatus(u.id, "active")); }); else setBlockAsk(true); }}
            className={`flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-semibold ${blocked ? "bg-secondary-soft text-secondary" : "bg-warn-soft text-warn"}`}>
            {blocked ? <LockOpen size={14} /> : <Lock size={14} />}{blocked ? a.unblock : a.block}
          </button>
        )}
        {u.lock && !blocked && (
          <button disabled={pending} onClick={() => start(async () => { await safely(() => unlockUser(u.id)); })}
            className="flex min-h-11 items-center gap-1.5 rounded-full bg-secondary-soft px-3 text-xs font-semibold text-secondary">
            <LockOpen size={14} />{a.unlockAccess}
          </button>
        )}
        {backup && !self && !blocked && (
          <button disabled={pending || !!u.lock} onClick={() => start(async () => {
            setBcErr(""); setCopied(false);
            try {
              const r = await generateBackupCode(u.id);
              if ("error" in r) { setBc(null); setBcErr(r.error ?? t.common.errorGeneric); } else setBc(r);
            } catch { setBc(null); setBcErr(t.common.errorGeneric); }
          })} className="flex min-h-11 items-center gap-1.5 rounded-full bg-bg px-3 text-xs font-semibold disabled:opacity-50">
            <KeyRound size={14} />{pending ? a.backupGenerating : a.backupGenerate}
          </button>
        )}
        {canDelete && (
          <button disabled={pending} onClick={() => { setError(null); setBlockAsk(false); setConfirm(true); }} aria-label={`${a.delete} ${u.email}`}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-danger-soft text-danger"><Trash2 size={16} /></button>
        )}
        </span>
      </div>
      {backup && !self && !blocked && u.lock && <p className="mt-3 text-xs text-ink-muted">{a.backupUnlockFirst}</p>}
      {bcErr && <p role="alert" className="mt-3 text-sm text-danger">{bcErr}</p>}
      {bc && (
        <div className="mt-3 space-y-2 rounded-2xl bg-bg p-4" data-testid="backup-code-card">
          <p className="text-sm font-semibold">{fmt(a.backupTitle, { email: bc.email })}</p>
          <p data-testid="backup-code" className="font-mono text-3xl font-bold tracking-widest">{bc.code}</p>
          <p className="text-xs text-ink-muted">{fmt(a.backupExpires, { time: date(bc.expiresAt, { timeStyle: "short" }) })}</p>
          <p className="text-xs text-ink-muted">{fmt(a.backupHint, { n: bc.minutes })}</p>
          <div className="flex gap-2">
            <button onClick={async () => { try { await navigator.clipboard.writeText(bc.code); setCopied(true); } catch { /* sin portapapeles */ } }}
              className="flex min-h-11 items-center gap-1.5 rounded-full bg-primary-soft px-4 text-sm font-semibold"><Copy size={14} />{copied ? a.backupCopied : a.backupCopy}</button>
            <button onClick={() => setBc(null)} className="min-h-11 rounded-full px-4 text-sm font-semibold text-ink-muted">{a.backupClose}</button>
          </div>
        </div>
      )}
      {blockAsk && !blocked && (
        <div className="mt-3">
          <ConfirmCard message={fmt(a.blockAsk, { who: u.name || u.email })} action={a.block} pending={pending} onCancel={() => setBlockAsk(false)}
            onConfirm={() => start(async () => { if (await safely(() => setUserStatus(u.id, "blocked"))) setBlockAsk(false); })} />
        </div>
      )}
      {confirm && (
        <div className="mt-3">
          <ConfirmCard message={fmt(a.deleteConfirm, { who: u.name || u.email })} action={a.deleteAccount} pending={pending} onCancel={() => setConfirm(false)}
            onConfirm={() => start(async () => { await safely(async () => { const r = await deleteUser(u.id); if (r.error) setError(r.error); else setConfirm(false); }, a.deleteFailed); })}>
            {error && <p role="alert" className="mt-2 text-xs font-semibold text-danger">{error}</p>}
          </ConfirmCard>
        </div>
      )}
    </div>
  );
}
