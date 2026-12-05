"use client";
import { useState, useTransition } from "react";
import { Check, Copy, Mail, Share2, UserPlus } from "lucide-react";
import { createInvite, resendInvite, revokeInvite, setUserStatus } from "./actions";

export function InviteCreator() {
  const [note, setNote] = useState("");
  const [email, setEmail] = useState("");
  const [sendEmail, setSendEmail] = useState(true);
  const [res, setRes] = useState<{ code: string; link: string; emailed?: boolean; email?: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  const text = res ? `Te invito a K-AI, mi app para contar calorías.\nEntra aquí: ${res.link}\nCódigo: ${res.code}` : "";

  if (res) return (
    <section className="card space-y-3 p-5">
      <p className="section-title">Invitación creada</p>
      {res.emailed && <p className="rounded-xl bg-secondary-soft p-3 text-sm font-semibold text-secondary">Invitación enviada por correo a {res.email}.</p>}
      {res.email && res.emailed === false && <p className="rounded-xl bg-primary-soft p-3 text-sm font-semibold text-primary-strong">No se pudo enviar el correo a {res.email}. Compártela tú.</p>}
      {res.email && res.emailed === undefined && <p className="rounded-xl bg-bg p-3 text-sm text-ink-muted">No se envió correo: compártela tú. Solo {res.email} podrá usarla.</p>}
      <p className="text-sm text-ink-muted">{res.emailed ? "También puedes compartirla tú:" : "Compártela ahora:"} por seguridad el código no se vuelve a mostrar. Vence en 7 días y sirve una sola vez.</p>
      <p className="rounded-xl bg-bg p-3 text-center font-mono text-lg font-bold tracking-wider">{res.code}</p>
      <div className="grid grid-cols-2 gap-2">
        <button className="btn-secondary text-sm" onClick={async () => { await navigator.clipboard.writeText(text); setCopied(true); }}>
          {copied ? <Check size={16} /> : <Copy size={16} />}{copied ? "Copiado" : "Copiar"}
        </button>
        <button className="btn-primary min-h-12 text-sm" onClick={() => navigator.share ? navigator.share({ title: "Invitación a K-AI", text }) : navigator.clipboard.writeText(text)}>
          <Share2 size={16} />Compartir
        </button>
      </div>
      <button onClick={() => { setRes(null); setNote(""); setEmail(""); setSendEmail(true); setCopied(false); }} className="w-full py-2 text-sm font-semibold text-ink-muted">Crear otra</button>
    </section>
  );

  return (
    <section className="card space-y-3 p-5">
      <p className="section-title flex items-center gap-2"><UserPlus size={20} className="text-primary" />Invitar a alguien</p>
      <input className="input" placeholder="¿Para quién? (ej. Ana)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={60} />
      <input className="input" type="email" placeholder="Correo (opcional: solo ese correo podrá usarla)" value={email} onChange={(e) => setEmail(e.target.value)} />
      <label className={`flex items-center gap-3 rounded-xl border border-border p-3 text-sm ${email.trim() ? "" : "opacity-50"}`}>
        <input type="checkbox" className="size-5 accent-primary" checked={sendEmail && !!email.trim()} disabled={!email.trim()}
          onChange={(e) => setSendEmail(e.target.checked)} />
        <span className="flex-1"><b className="block">Enviar invitación por correo</b>
          <span className="text-xs text-ink-muted">{email.trim() ? `Le llegará un correo a ${email.trim()} con el enlace y el código.` : "Escribe un correo para poder enviarla."}</span></span>
        <Mail size={18} className="text-ink-muted" />
      </label>
      {err && <p className="text-sm text-danger">{err}</p>}
      <button disabled={pending} className="btn-primary w-full" onClick={() => start(async () => {
        setErr(""); try { setRes(await createInvite({ note, email, sendEmail: sendEmail && !!email.trim() })); } catch { setErr("Revisa el correo."); }
      })}>{pending ? "Creando…" : "Crear invitación"}</button>
    </section>
  );
}

const STATE = {
  pending: ["Pendiente", "bg-primary-soft text-primary-strong"], used: ["Usada", "bg-secondary-soft text-secondary"],
  revoked: ["Revocada", "bg-bg text-ink-muted"], expired: ["Vencida", "bg-bg text-ink-muted"],
} as const;

export function InviteRow({ i }: { i: { id: string; note: string | null; email: string | null; state: keyof typeof STATE; expiresAt: string; usedBy: string | null } }) {
  const [pending, start] = useTransition();
  const [sent, setSent] = useState<"" | "ok" | "fail">("");
  const [label, cls] = STATE[i.state];
  return (
    <div className="flex items-center gap-3 p-4">
      <span className="min-w-0 flex-1">
        <b className="block truncate text-sm">{i.note || i.email || "Invitación"}</b>
        <span className="block truncate text-xs text-ink-muted">
          {i.state === "used" ? `Usada por ${i.usedBy ?? "—"}` : i.state === "pending" ? `Vence el ${new Date(i.expiresAt).toLocaleDateString("es-MX")}${i.email ? ` · ${i.email}` : ""}` : ""}
        </span>
        {sent && <span className={`block text-xs font-semibold ${sent === "ok" ? "text-secondary" : "text-danger"}`}>{sent === "ok" ? "Correo enviado (código nuevo, vence en 7 días)" : "No se pudo enviar el correo"}</span>}
      </span>
      <span className={`chip ${cls}`}>{label}</span>
      {i.email && (i.state === "pending" || i.state === "expired") && (
        <button disabled={pending} aria-label={`Reenviar invitación a ${i.email}`} onClick={() => start(async () => setSent((await resendInvite(i.id)) ? "ok" : "fail"))}
          className="text-xs font-semibold text-primary-strong">{pending ? "Enviando…" : "Reenviar"}</button>
      )}
      {i.state === "pending" && <button disabled={pending} onClick={() => start(() => revokeInvite(i.id))} className="text-xs font-semibold text-danger">Revocar</button>}
    </div>
  );
}

export function UserRow({ u, self }: { u: { id: string; email: string; name: string | null; role: string; status: string; lastLoginAt: string | null }; self: boolean }) {
  const [pending, start] = useTransition();
  const blocked = u.status === "blocked";
  return (
    <div className={`flex items-center gap-3 p-4 ${blocked ? "opacity-60" : ""}`}>
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-bg font-bold">{(u.name || u.email)[0]!.toUpperCase()}</span>
      <span className="min-w-0 flex-1">
        <b className="block truncate text-sm">{u.name || u.email}{self && " (tú)"}</b>
        <span className="block truncate text-xs text-ink-muted">
          {u.role === "admin" ? "Admin · " : ""}{blocked ? "Bloqueado" : u.lastLoginAt ? `Último acceso ${new Date(u.lastLoginAt).toLocaleDateString("es-MX")}` : "Sin acceso aún"}
        </span>
      </span>
      {!self && (
        <button disabled={pending} onClick={() => start(() => setUserStatus(u.id, blocked ? "active" : "blocked"))}
          className={`rounded-full px-3 py-1.5 text-xs font-semibold ${blocked ? "bg-secondary-soft text-secondary" : "bg-[#FDECEC] text-danger"}`}>
          {blocked ? "Desbloquear" : "Bloquear"}
        </button>
      )}
    </div>
  );
}
