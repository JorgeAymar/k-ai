"use client";
import { useTransition } from "react";
import { LogOut } from "lucide-react";
import { logout } from "./actions";

/** Cierra sesión; antes suelta la suscripción push de este navegador para que no quede ligada a la cuenta. */
export function LogoutButton({ label }: { label: string }) {
  const [pending, start] = useTransition();
  const run = () => start(async () => {
    // La conversación del asistente vive solo en este navegador: se borra al cerrar sesión.
    try { sessionStorage.removeItem("kai.chat"); Object.keys(localStorage).filter((k) => k.startsWith("kai.chat.")).forEach((k) => localStorage.removeItem(k)); } catch { /* sin almacenamiento */ }
    let endpoint: string | undefined;
    try {
      const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration("/") : undefined;
      const sub = await reg?.pushManager.getSubscription();
      if (sub) { endpoint = sub.endpoint; await sub.unsubscribe(); }
    } catch { /* sin push: seguir */ }
    await logout(endpoint);
  });
  return (
    <button type="button" onClick={run} disabled={pending} className="card flex min-h-14 w-full items-center gap-4 p-4 text-left font-semibold text-danger disabled:opacity-60">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-danger-soft"><LogOut size={20} /></span>{label}
    </button>
  );
}
