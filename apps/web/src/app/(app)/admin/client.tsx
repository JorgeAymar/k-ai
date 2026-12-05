"use client";
import { useState, useTransition } from "react";
import { Check, Copy, Lock, LockOpen, Mail, Share2, Trash2, UserPlus } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/locales";
import { createInvite, deleteUser, resendInvite, revokeInvite, setUserStatus } from "./actions";

export function InviteCreator() {
  const [note, setNote] = useState("");
  const [email, setEmail] = useState("");
  const [sendEmail, setSendEmail] = useState(true);
  const [res, setRes] = useState<{ code: string; link: string; emailed?: boolean; email?: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const { t } = useI18n();
  const a = t.profile.admin;
  const text = res ? fmt(a.shareText, { link: res.link, code: res.code }) : "";

  if (res) return (
    <section className="card space-y-3 p-5">
      <p className="section-title">{a.created}</p>
      {res.emailed && <p className="rounded-xl bg-secondary-soft p-3 text-sm font-semibold text-secondary">{fmt(a.emailedTo, { email: res.email ?? "" })}</p>}
      {res.email && res.emailed === false && <p className="rounded-xl bg-primary-soft p-3 text-sm font-semibold text-primary-strong">{fmt(a.emailFailed, { email: res.email })}</p>}
      {res.email && res.emailed === undefined && <p className="rounded-xl bg-bg p-3 text-sm text-ink-muted">{fmt(a.notEmailed, { email: res.email })}</p>}
      <p className="text-sm text-ink-muted">{res.emailed ? a.alsoShare : a.shareNow} {a.shareNote}</p>
      <p className="rounded-xl bg-bg p-3 text-center font-mono text-lg font-bold tracking-wider">{res.code}</p>
      <div className="grid grid-cols-2 gap-2">
        <button className="btn-secondary text-sm" onClick={async () => { await navigator.clipboard.writeText(text); setCopied(true); }}>
          {copied ? <Check size={16} /> : <Copy size={16} />}{copied ? t.common.copied : t.common.copy}
        </button>
        <button className="btn-primary min-h-12 text-sm" onClick={() => navigator.share ? navigator.share({ title: a.shareTitle, text }) : navigator.clipboard.writeText(text)}>
          <Share2 size={16} />{t.common.share}
        </button>
      </div>
      <button onClick={() => { setRes(null); setNote(""); setEmail(""); setSendEmail(true); setCopied(false); }} className="w-full py-2 text-sm font-semibold text-ink-muted">{a.createAnother}</button>
    </section>
  );

  return (
    <section className="card space-y-3 p-5">
      <p className="section-title flex items-center gap-2"><UserPlus size={20} className="text-primary-strong" />{a.inviteTitle}</p>
      <input className="input" placeholder={a.notePlaceholder} value={note} onChange={(e) => setNote(e.target.value)} maxLength={60} />
      <input className="input" type="email" placeholder={a.emailPlaceholder} value={email} onChange={(e) => setEmail(e.target.value)} />
      <label className={`flex items-center gap-3 rounded-xl border border-border p-3 text-sm ${email.trim() ? "" : "opacity-50"}`}>
        <input type="checkbox" className="size-5 accent-primary" checked={sendEmail && !!email.trim()} disabled={!email.trim()}
          onChange={(e) => setSendEmail(e.target.checked)} />
        <span className="flex-1"><b className="block">{a.sendByEmail}</b>
          <span className="text-xs text-ink-muted">{email.trim() ? fmt(a.willReceive, { email: email.trim() }) : a.needEmail}</span></span>
        <Mail size={18} className="text-ink-muted" />
      </label>
      {err && <p className="text-sm text-danger">{err}</p>}
      <button disabled={pending} className="btn-primary w-full" onClick={() => start(async () => {
        setErr("");
        try {
          const r = await createInvite({ note, email: email.trim(), sendEmail: sendEmail && !!email.trim() });
          if (r.code !== undefined) setRes({ code: r.code, link: r.link, emailed: r.emailed, email: r.email }); else setErr(r.error ?? a.checkEmail);
        } catch { setErr(t.common.errorGeneric); }
      })}>{pending ? a.creating : a.create}</button>
    </section>
  );
}

const STATE = {
  pending: "bg-primary-soft text-primary-strong", used: "bg-secondary-soft text-secondary",
  revoked: "bg-bg text-ink-muted", expired: "bg-bg text-ink-muted",
} as const;

export function InviteRow({ i }: { i: { id: string; note: string | null; email: string | null; state: keyof typeof STATE; expiresAt: string; usedBy: string | null } }) {
  const [pending, start] = useTransition();
  const [sent, setSent] = useState<"" | "ok" | "fail">("");
  const { t, date } = useI18n();
  const a = t.profile.admin;
  const label = a.state[i.state];
  const cls = STATE[i.state];
  return (
    <div className="flex items-center gap-3 p-4">
      <span className="min-w-0 flex-1">
        <b className="block truncate text-sm">{i.note || i.email || a.inviteFallback}</b>
        <span className="block truncate text-xs text-ink-muted">
          {i.state === "used" ? fmt(a.usedBy, { email: i.usedBy ?? "—" }) : i.state === "pending" ? `${fmt(a.expiresOn, { date: date(i.expiresAt, { dateStyle: "short" }) })}${i.email ? ` · ${i.email}` : ""}` : ""}
        </span>
        {sent && <span className={`block text-xs font-semibold ${sent === "ok" ? "text-secondary" : "text-danger"}`}>{sent === "ok" ? a.resentOk : a.resentFail}</span>}
      </span>
      <span className={`chip ${cls}`}>{label}</span>
      {i.email && (i.state === "pending" || i.state === "expired") && (
        <button disabled={pending} aria-label={fmt(a.resendAria, { email: i.email })} onClick={() => start(async () => setSent((await resendInvite(i.id)) ? "ok" : "fail"))}
          className="text-xs font-semibold text-primary-strong">{pending ? t.common.sending : a.resend}</button>
      )}
      {i.state === "pending" && <button disabled={pending} onClick={() => start(() => revokeInvite(i.id))} className="text-xs font-semibold text-danger">{a.revoke}</button>}
    </div>
  );
}

export function UserRow({ u, self }: { u: { id: string; email: string; name: string | null; role: string; status: string; lastLoginAt: string | null }; self: boolean }) {
  const [pending, start] = useTransition();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const blocked = u.status === "blocked";
  const { t, date } = useI18n();
  const a = t.profile.admin;
  const canDelete = !self && u.role !== "admin";
  return (
    <div className="p-4">
      <div className="flex items-center gap-3">
        <span className={`flex min-w-0 flex-1 items-center gap-3 ${blocked ? "opacity-60" : ""}`}>
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-bg font-bold">{(u.name || u.email)[0]!.toUpperCase()}</span>
        <span className="min-w-0 flex-1">
          <b className="block truncate text-sm">{u.name || u.email}{self && a.you}</b>
          <span className="block truncate text-xs text-ink-muted">
            {u.role === "admin" ? a.adminPrefix : ""}{blocked ? a.blocked : u.lastLoginAt ? fmt(a.lastLogin, { date: date(u.lastLoginAt, { dateStyle: "short" }) }) : a.neverLoggedIn}
          </span>
        </span>
        </span>
        {!self && (
          <button disabled={pending} onClick={() => start(() => setUserStatus(u.id, blocked ? "active" : "blocked"))}
            className={`flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-semibold ${blocked ? "bg-secondary-soft text-secondary" : "bg-warn-soft text-warn"}`}>
            {blocked ? <LockOpen size={14} /> : <Lock size={14} />}{blocked ? a.unblock : a.block}
          </button>
        )}
        {canDelete && (
          <button disabled={pending} onClick={() => { setError(null); setConfirm(true); }} aria-label={`${a.delete} ${u.email}`}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-danger-soft text-danger"><Trash2 size={16} /></button>
        )}
      </div>
      {confirm && (
        <div role="alertdialog" className="mt-3 rounded-2xl bg-danger-soft p-3">
          <p className="text-sm text-ink">{fmt(a.deleteConfirm, { who: u.name || u.email })}</p>
          <div className="mt-3 flex gap-2">
            <button disabled={pending} onClick={() => setConfirm(false)} className="btn-secondary min-h-11 flex-1 text-sm">{a.cancel}</button>
            <button disabled={pending} onClick={() => start(async () => { const r = await deleteUser(u.id); if (r.error) setError(r.error); else setConfirm(false); })}
              className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full bg-danger text-sm font-semibold text-white">
              <Trash2 size={15} />{a.deleteYes}
            </button>
          </div>
          {error && <p role="alert" className="mt-2 text-xs font-semibold text-danger">{error}</p>}
        </div>
      )}
    </div>
  );
}
