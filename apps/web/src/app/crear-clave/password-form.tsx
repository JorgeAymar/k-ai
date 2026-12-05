"use client";
import { useActionState, useState } from "react";
import { Check, Circle } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { MIN_PASSWORD, MAX_PASSWORD } from "@/lib/password-rules";
import { PasswordInput } from "../login/login-form";
import { savePassword, type SavePasswordState } from "./actions";

/** Reglas en vivo (las mismas que passwordProblem en el servidor, que es quien decide). */
function rules(pw: string, email: string) {
  const local = email.split("@")[0]?.toLowerCase() ?? "";
  return {
    length: pw.length >= MIN_PASSWORD && pw.length <= MAX_PASSWORD,
    mix: /\p{L}/u.test(pw) && /\d/.test(pw),
    email: pw.length > 0 && !(local.length >= 3 && pw.toLowerCase().includes(local)),
  };
}

export function PasswordForm({ email }: { email: string }) {
  const { t } = useI18n();
  const p = t.auth.password;
  const [state, action, pending] = useActionState<SavePasswordState, FormData>(savePassword, {});
  const [pw, setPw] = useState("");
  const [confirm, setConfirm] = useState("");
  const r = rules(pw, email);
  const match = pw.length > 0 && pw === confirm;
  const ready = r.length && r.mix && r.email && match;
  return (
    <form action={action} className="space-y-4">
      {/* Para que el gestor de contraseñas asocie la nueva contraseña al correo. */}
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
      <PasswordInput name="password" label={p.newLabel} autoComplete="new-password" value={pw} onChange={setPw} />
      <div className="text-sm">
        <p className="mb-1 text-ink-muted">{p.rulesTitle}</p>
        <ul className="space-y-1" aria-live="polite">
          <Rule ok={r.length}>{p.ruleLength}</Rule>
          <Rule ok={r.mix}>{p.ruleMix}</Rule>
          <Rule ok={r.email}>{p.ruleEmail}</Rule>
        </ul>
      </div>
      <PasswordInput name="confirm" label={p.confirmLabel} autoComplete="new-password" value={confirm} onChange={setConfirm} />
      {match && <p className="flex items-center gap-1 text-sm text-success"><Check size={16} />{p.match}</p>}
      {state.error && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">{state.error}</p>}
      <button disabled={!ready || pending} className="btn-primary w-full">{pending ? t.common.saving : p.save}</button>
    </form>
  );
}

function Rule({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return (
    <li className={`flex items-center gap-2 ${ok ? "text-success" : "text-ink-muted"}`}>
      {ok ? <Check size={16} aria-hidden /> : <Circle size={16} aria-hidden />}
      <span>{children}</span>
    </li>
  );
}
