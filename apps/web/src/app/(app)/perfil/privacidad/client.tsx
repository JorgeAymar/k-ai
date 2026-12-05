"use client";
import { useState, useTransition } from "react";
import { closeSessions, deleteAccount, setRetention } from "../actions";

const OPTS = [
  ["none", "Borrar al guardar la comida", "La foto se usa solo para el análisis."],
  ["30d", "Guardar 30 días", "Recomendado: puedes revisar tus comidas recientes."],
  ["forever", "Guardar siempre", "Hasta que borres la comida o tu cuenta."],
] as const;

export function Retention({ value }: { value: string }) {
  const [v, setV] = useState(value);
  const [, start] = useTransition();
  return (
    <div className="card divide-y divide-border">
      {OPTS.map(([k, t, d]) => (
        <label key={k} className="flex items-center gap-3 p-4">
          <input type="radio" name="ret" checked={v === k} onChange={() => { setV(k); start(() => setRetention(k)); }} className="size-5 accent-[#FF6B3D]" />
          <span><b className="block text-sm">{t}</b><span className="text-xs text-ink-muted">{d}</span></span>
        </label>
      ))}
    </div>
  );
}

export function SessionButtons({ hasOthers }: { hasOthers: boolean }) {
  const [pending, start] = useTransition();
  return (
    <div className="grid gap-2">
      {hasOthers && <button disabled={pending} onClick={() => start(() => closeSessions(false))} className="btn-secondary text-sm">Cerrar las demás sesiones</button>}
      <button disabled={pending} onClick={() => start(() => closeSessions(true))} className="py-2 text-sm font-semibold text-ink-muted">Cerrar sesión en todos los dispositivos</button>
    </div>
  );
}

export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [pending, start] = useTransition();
  if (!open) return <button onClick={() => setOpen(true)} className="w-full py-3 text-sm font-semibold text-danger">Eliminar mi cuenta y todos mis datos</button>;
  return (
    <div className="card space-y-3 border-danger/40 p-4">
      <p className="font-semibold text-danger">Eliminar cuenta</p>
      <p className="text-sm text-ink-muted">Se borrarán tu perfil, pesos, comidas y fotos de forma permanente. Escribe <b>ELIMINAR</b> para confirmar.</p>
      <input value={text} onChange={(e) => setText(e.target.value)} className="input" placeholder="ELIMINAR" autoCapitalize="characters" />
      {err && <p className="text-sm text-danger">{err}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button onClick={() => setOpen(false)} className="btn-secondary">Cancelar</button>
        <button disabled={pending || text.trim().toUpperCase() !== "ELIMINAR"} className="btn-primary bg-danger"
          onClick={() => start(async () => { const r = await deleteAccount(text); if (r?.error) setErr(r.error); })}>{pending ? "Eliminando…" : "Eliminar"}</button>
      </div>
    </div>
  );
}
