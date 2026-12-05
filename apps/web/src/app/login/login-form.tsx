"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { CheckCircle2, Eye, EyeOff, Mail } from "lucide-react";
import { requestLink, checkInvite, verifyCode, loginWithPassword, type CodeState, type LoginState, type PasswordState, type Purpose } from "./actions";
import { TzInput } from "@/components/tz-input";
import { useI18n } from "@/i18n/client";

type Mode = "password" | Purpose;

/** Entrada: correo + contraseña (la primera vez, además un código de 4 dígitos) o solo con un código por correo. Nadie está obligado a crear contraseña. */
export function LoginForm({ invite, initialMode, initialEmail }: { invite: string; initialMode: Mode; initialEmail: string }) {
  const [mode, setMode] = useState<Mode>(invite ? "activate" : initialMode);
  const [email, setEmail] = useState(initialEmail);
  return mode === "password"
    ? <PasswordForm email={email} setEmail={setEmail} setMode={setMode} />
    : <CodeRequest key={mode} purpose={mode} email={email} setEmail={setEmail} initialInvite={invite} onBack={() => setMode("password")} />;
}

function PasswordForm({ email, setEmail, setMode }: { email: string; setEmail: (v: string) => void; setMode: (m: Mode) => void }) {
  const { t } = useI18n();
  const l = t.auth.login;
  const [state, action, pending] = useActionState<PasswordState, FormData>(loginWithPassword, {});
  // Primera vez: la contraseña era correcta y llegó un código de 4 dígitos al correo.
  if (state.codeSent) return <CodeStep email={state.email!} devLink={state.devLink} devCode={state.devCode} invite="" purpose="login" />;
  return (
    <div className="mt-6 space-y-3">
      <form action={action} className="space-y-3">
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{l.emailLabel}</span>
          <input name="email" type="email" inputMode="email" autoComplete="username" required value={email}
            onChange={(e) => setEmail(e.target.value)} placeholder={l.emailPlaceholder} className="input" />
        </label>
        <PasswordInput name="password" label={l.passwordLabel} autoComplete="current-password" />
        {state.error && (
          <div role="alert" className="rounded-xl bg-danger-soft p-3 text-sm text-danger">
            <p>{state.error}</p>
            {state.needsActivation && (
              <button type="button" onClick={() => setMode("login")} className="mt-2 font-semibold underline">{l.codeLogin}</button>
            )}
          </div>
        )}
        <button disabled={pending} className="btn-primary w-full">{pending ? l.signingIn : l.enter}</button>
      </form>
      <div className="flex flex-col items-center gap-1 text-sm">
        <button type="button" onClick={() => setMode("login")} className="min-h-11 px-2 font-semibold text-primary-strong">{l.codeLogin}</button>
        <p className="px-4 text-center text-ink-muted">{l.inviteOnlyHint}</p>
      </div>
    </div>
  );
}

/** Campo de contraseña con botón para mostrar u ocultar. */
export function PasswordInput({ name, label, autoComplete, value, onChange }: {
  name: string; label: string; autoComplete: string; value?: string; onChange?: (v: string) => void;
}) {
  const { t } = useI18n();
  const [show, setShow] = useState(false);
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      <span className="relative block">
        <input name={name} type={show ? "text" : "password"} autoComplete={autoComplete} required maxLength={128}
          value={value} onChange={onChange && ((e) => onChange(e.target.value))}
          autoCapitalize="none" autoCorrect="off" spellCheck={false} className="input pr-12" />
        <button type="button" onClick={() => setShow((v) => !v)} aria-pressed={show}
          aria-label={show ? t.auth.login.hidePassword : t.auth.login.showPassword}
          className="absolute inset-y-0 right-0 grid w-12 place-items-center text-ink-muted">
          {show ? <EyeOff size={20} /> : <Eye size={20} />}
        </button>
      </span>
    </label>
  );
}

/** Paso 1 de activar / recuperar: pedir el código de 4 dígitos al correo. */
function CodeRequest({ purpose, email, setEmail, initialInvite, onBack }: {
  purpose: Purpose; email: string; setEmail: (v: string) => void; initialInvite: string; onBack: () => void;
}) {
  const { t } = useI18n();
  const l = t.auth.login;
  const [state, action, pending] = useActionState<LoginState, FormData>(requestLink, {});
  const [invite, setInvite] = useState(initialInvite);
  const [valid, setValid] = useState<boolean | null>(null);
  const [showInvite, setShowInvite] = useState(!!initialInvite);

  useEffect(() => {
    if (!invite) return setValid(null);
    const t = setTimeout(() => checkInvite(invite).then(setValid), 350);
    return () => clearTimeout(t);
  }, [invite]);

  if (state.ok) return <CodeStep email={state.email!} devLink={state.devLink} devCode={state.devCode} invite={invite} purpose={purpose} />;

  return (
    <form action={action} className="mt-6 space-y-3">
      <div>
        <p className="font-display text-lg font-bold">{purpose === "reset" ? l.resetTitle : purpose === "login" ? l.codeLoginTitle : l.activateTitle}</p>
        <p className="text-sm text-ink-muted">{purpose === "reset" ? l.resetIntro : purpose === "login" ? l.codeLoginIntro : l.activateIntro}</p>
      </div>
      <input type="hidden" name="purpose" value={purpose} />
      {purpose === "activate" && showInvite ? (
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{l.inviteLabel}</span>
          <input name="invite" value={invite} onChange={(e) => setInvite(e.target.value.toUpperCase())}
            placeholder="KAI-XXXX-XXXX" autoCapitalize="characters" className="input" />
          {valid === true && <span className="mt-1 flex items-center gap-1 text-sm text-success"><CheckCircle2 size={16} />{l.inviteValid}</span>}
          {valid === false && <span className="mt-1 block text-sm text-danger">{l.inviteInvalid}</span>}
        </label>
      ) : (
        <input type="hidden" name="invite" value="" />
      )}
      <label className="block">
        <span className="mb-1 block text-sm font-medium">{l.emailLabel}</span>
        <input name="email" type="email" inputMode="email" autoComplete="email" required value={email}
          onChange={(e) => setEmail(e.target.value)} placeholder={l.emailPlaceholder} className="input" />
      </label>
      {state.error && <p role="alert" className="text-sm text-danger">{state.error}</p>}
      <button disabled={pending} className="btn-primary w-full">{pending ? t.common.sending : l.sendCode}</button>
      {purpose === "activate" && !showInvite && (
        <button type="button" onClick={() => setShowInvite(true)} className="w-full py-2 text-sm text-ink-muted">
          {l.haveInvite}
        </button>
      )}
      <button type="button" onClick={onBack} className="w-full py-2 text-sm font-semibold text-primary-strong">{l.backToLogin}</button>
    </form>
  );
}

/** Paso 2: escribir el código de 4 dígitos que llegó al correo (o usar el enlace del mismo correo). */
function CodeStep({ email, devLink, devCode, invite, purpose }: { email: string; devLink?: string; devCode?: string; invite: string; purpose: Purpose }) {
  const { t } = useI18n();
  const l = t.auth.login;
  const [state, action, pending] = useActionState<CodeState, FormData>(verifyCode, {});
  const [resend, resendAction, resending] = useActionState<LoginState, FormData>(requestLink, {});
  const [code, setCode] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const locked = state.locked && !resend.ok;

  // Al completar los 4 dígitos se envía solo.
  useEffect(() => { if (code.length === 4 && !pending) form.current?.requestSubmit(); }, [code]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (resend.ok) setCode(""); }, [resend]);
  useEffect(() => { if (state.error) setCode(""); }, [state]);

  return (
    <div className="card mt-6 space-y-4 p-5">
      <Mail className="text-primary-strong" />
      <div>
        <p className="font-display text-lg font-bold">{l.checkEmail}</p>
        <p className="text-sm text-ink-muted">{l.codeSentPrefix}<b>{email}</b>{l.codeSentSuffix}</p>
      </div>
      <form ref={form} action={action} className="space-y-3">
        <input type="hidden" name="email" value={email} />
        <input type="hidden" name="purpose" value={purpose} />
        <TzInput />
        <label className="block">
          <span className="mb-1 block text-sm font-medium">{l.codeLabel}</span>
          <input name="code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
            inputMode="numeric" autoComplete="one-time-code" pattern="\d{4}" maxLength={4} required autoFocus disabled={locked}
            aria-label={l.codeAria} placeholder="0000"
            className="input text-center font-mono text-3xl font-bold tracking-[0.6em]" />
        </label>
        {(state.error && !resend.ok) && <p role="alert" className="text-sm text-danger">{state.error}</p>}
        {resend.ok && <p className="text-sm text-success">{l.newCodeSent}</p>}
        {resend.error && <p role="alert" className="text-sm text-danger">{resend.error}</p>}
        <button disabled={pending || code.length !== 4 || locked} className="btn-primary w-full">{pending ? l.verifying : l.enter}</button>
      </form>
      <form action={resendAction}>
        <input type="hidden" name="email" value={email} />
        <input type="hidden" name="invite" value={invite} />
        <input type="hidden" name="purpose" value={purpose} />
        <button disabled={resending} className="w-full py-2 text-sm font-semibold text-primary-strong">{resending ? t.common.sending : l.resend}</button>
      </form>
      <p className="text-center text-xs text-ink-muted">{l.emailButtonHint}</p>
      {devLink && (
        <div className="space-y-2 rounded-xl border border-dashed border-border p-3 text-center text-xs text-ink-muted">
          <p>{l.devCode} <b className="font-mono text-ink">{resend.devCode ?? devCode}</b></p>
          <a href={resend.devLink ?? devLink} className="btn-secondary block text-center">{l.devEnter}</a>
        </div>
      )}
    </div>
  );
}
