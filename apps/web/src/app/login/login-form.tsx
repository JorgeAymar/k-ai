"use client";
import { useActionState, useEffect, useState } from "react";
import { CheckCircle2, Mail } from "lucide-react";
import { requestLink, checkInvite, type LoginState } from "./actions";

export function LoginForm({ invite: initialInvite }: { invite: string }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(requestLink, {});
  const [invite, setInvite] = useState(initialInvite);
  const [valid, setValid] = useState<boolean | null>(null);
  const [showInvite, setShowInvite] = useState(!!initialInvite);

  useEffect(() => {
    if (!invite) return setValid(null);
    const t = setTimeout(() => checkInvite(invite).then(setValid), 350);
    return () => clearTimeout(t);
  }, [invite]);

  if (state.ok) {
    return (
      <div className="card mt-6 space-y-3 p-5">
        <Mail className="text-primary" />
        <p className="font-display text-lg font-bold">Revisa tu correo</p>
        <p className="text-sm text-ink-muted">Enviamos un enlace de acceso a <b>{state.email}</b>. Vence en 15 minutos.</p>
        {state.devLink && (
          <a href={state.devLink} className="btn-primary block text-center">Modo desarrollo: entrar ahora</a>
        )}
      </div>
    );
  }

  return (
    <form action={action} className="mt-6 space-y-3">
      {showInvite ? (
        <label className="block">
          <span className="mb-1 block text-sm font-medium">Código de invitación</span>
          <input name="invite" value={invite} onChange={(e) => setInvite(e.target.value.toUpperCase())}
            placeholder="KAI-XXXX-XXXX" autoCapitalize="characters" className="input" />
          {valid === true && <span className="mt-1 flex items-center gap-1 text-sm text-secondary"><CheckCircle2 size={16} />Invitación válida</span>}
          {valid === false && <span className="mt-1 block text-sm text-[#A83836]">Invitación no válida o vencida</span>}
        </label>
      ) : (
        <input type="hidden" name="invite" value="" />
      )}
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Correo</span>
        <input name="email" type="email" inputMode="email" autoComplete="email" required defaultValue={state.email}
          placeholder="tu@correo.com" className="input" />
      </label>
      {state.error && <p className="text-sm text-[#A83836]">{state.error}</p>}
      <button disabled={pending} className="btn-primary w-full">{pending ? "Enviando…" : "Enviarme enlace de acceso"}</button>
      {!showInvite && (
        <button type="button" onClick={() => setShowInvite(true)} className="w-full py-2 text-sm text-ink-muted">
          ¿Tienes un código de invitación?
        </button>
      )}
    </form>
  );
}
