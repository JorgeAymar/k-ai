"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { Mail, RefreshCw } from "lucide-react";
import { requestLink, verifyCode, type CodeState, type LoginState } from "./actions";
import { TzInput } from "@/components/tz-input";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/locales";

/** Entrada única: correo y, después, el código de 4 dígitos (o el enlace) que llega por correo. */
export function LoginForm({ initialEmail }: { initialEmail: string }) {
  const { t } = useI18n();
  const l = t.auth.login;
  const [state, action, pending] = useActionState<LoginState, FormData>(requestLink, {});
  const [email, setEmail] = useState(initialEmail);
  // Código de respaldo que el administrador le pasó: se escribe sin pedir otro (pedirlo retiraría el de respaldo).
  const [have, setHave] = useState(false);

  if (have) return <CodeStep email={email.trim().toLowerCase()} />;
  if (state.ok) return <CodeStep email={state.email!} devLink={state.devLink} devCode={state.devCode} />;

  return (
    <form action={action} className="card mt-3 space-y-2 p-4">
      <div>
        <p className="font-display text-xl font-semibold">{l.codeLoginTitle}</p>
        <p className="text-sm text-ink-muted">{l.codeLoginIntro}</p>
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">{l.emailLabel}</span>
        <input name="email" type="email" inputMode="email" autoComplete="email" required value={email}
          onChange={(e) => setEmail(e.target.value)} placeholder={l.emailPlaceholder} className="input" />
      </label>
      {state.error && <p role="alert" className="text-sm text-danger">{state.error}</p>}
      <button disabled={pending} className="btn-primary w-full">{pending ? t.common.sending : l.sendCode}</button>
      <button type="button" onClick={() => { if (/^\S+@\S+\.\S+$/.test(email.trim())) setHave(true); else (document.querySelector('input[name="email"]') as HTMLInputElement | null)?.reportValidity(); }}
        className="min-h-11 w-full text-sm font-semibold text-ink-muted">{l.haveCode}</button>
    </form>
  );
}

/** Paso 2: escribir el código de 4 dígitos que llegó al correo (o usar el enlace del mismo correo). */
function CodeStep({ email, devLink, devCode }: { email: string; devLink?: string; devCode?: string }) {
  const { t } = useI18n();
  const l = t.auth.login;
  const [state, action, pending] = useActionState<CodeState, FormData>(verifyCode, {});
  const [resend, resendAction, resending] = useActionState<LoginState, FormData>(requestLink, {});
  const [code, setCode] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const locked = state.locked && !resend.ok;
  // Espera visual tras cada reenvío (el servidor ya limita los envíos; esto solo evita toques repetidos).
  const [wait, setWait] = useState(0);
  useEffect(() => { if (resend.ok) setWait(30); }, [resend]);
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  // Al completar los 4 dígitos se envía solo.
  useEffect(() => { if (code.length === 4 && !pending) form.current?.requestSubmit(); }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (resend.ok) setCode(""); }, [resend]);
  useEffect(() => { if (state.error) setCode(""); }, [state]);

  return (
    <div className="card mt-6 space-y-4 p-5">
      <Mail className="text-primary-strong" />
      <div>
        <p className="font-display text-lg font-bold">{l.checkEmail}</p>
        <p id="code-sent" className="text-sm text-ink-muted">{l.codeSentPrefix}<b>{email}</b>{l.codeSentSuffix}</p>
      </div>
      {/* Solo en desarrollo (sin SMTP): arriba del campo, para que se vea sin desplazar. */}
      {devLink && (
        <div className="space-y-2 rounded-xl border border-dashed border-border p-3 text-center text-xs text-ink-muted">
          <p>{l.devCode} <b className="font-mono text-ink">{resend.devCode ?? devCode}</b></p>
          <a href={resend.devLink ?? devLink} className="btn-secondary block text-center">{l.devEnter}</a>
        </div>
      )}
      <form ref={form} action={action} className="space-y-3">
        <input type="hidden" name="email" value={email} />
        <TzInput />
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{l.codeLabel}</span>
          <input name="code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
            inputMode="numeric" autoComplete="one-time-code" pattern="\d{4}" maxLength={4} required autoFocus disabled={locked}
            aria-label={l.codeAria} aria-describedby="code-sent code-hint" placeholder="0000"
            className="input text-center font-mono text-3xl font-bold tracking-[0.6em]" />
        </label>
        <p id="code-hint" className="text-sm text-ink-muted">{l.spamHint}</p>
        {(state.error && !resend.ok) && <p role="alert" className="text-sm text-danger">{state.error}</p>}
        {resend.ok && <p role="status" className="text-sm text-success">{l.newCodeSent}</p>}
        {resend.error && <p role="alert" className="text-sm text-danger">{resend.error}</p>}
        <button disabled={pending || code.length !== 4 || locked} className="btn-primary w-full">{pending ? l.verifying : l.enter}</button>
      </form>
      <form action={resendAction}>
        <input type="hidden" name="email" value={email} />
        <button disabled={resending || wait > 0} className="btn-secondary w-full tabular disabled:opacity-60">
          <RefreshCw size={18} aria-hidden className={resending ? "animate-spin" : ""} />
          {resending ? t.common.sending : wait > 0 ? fmt(l.resendIn, { n: wait }) : l.resend}
        </button>
      </form>
      <p className="text-center text-xs text-ink-muted">{l.emailButtonHint}</p>
    </div>
  );
}
