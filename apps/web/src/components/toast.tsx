"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useI18n } from "@/i18n/client";

type Action = { label: string; run: () => void };
type Notice = { text: string; kind: "ok" | "error"; ms?: number; action?: Action };
const EVENT = "kai-toast";
// Aviso pendiente para la pantalla a la que redirige una acción del servidor.
let next: Notice | null = null;

/** `action`: botón dentro del aviso (por ejemplo Deshacer o Reintentar). */
export const toast = (text: string, kind: Notice["kind"] = "ok", ms?: number, action?: Action) => window.dispatchEvent(new CustomEvent<Notice>(EVENT, { detail: { text, kind, ms, action } }));
/** Muestra `text` al llegar a la siguiente pantalla; con null se cancela (la acción falló). */
export const flashNext = (text: string | null) => { next = text ? { text, kind: "ok" } : null; };

export const isRedirect = (e: unknown) => e instanceof Error && (e.message.includes("NEXT_REDIRECT") || String((e as { digest?: string }).digest).startsWith("NEXT_REDIRECT"));

/** Hook: ejecuta una acción del servidor; si falla, avisa sin salir de la pantalla. Devuelve si salió bien. */
export function useSafely() {
  const { t } = useI18n();
  const safely = async (fn: () => Promise<unknown>, message: string = t.common.saveFailed): Promise<boolean> => {
    try { await fn(); return true; }
    catch (e) {
      if (isRedirect(e)) throw e;
      flashNext(null);
      // Con "Reintentar" el error no desaparece solo tan rápido.
      toast(message, "error", 10000, { label: t.common.retry, run: () => { void safely(fn, message); } });
      return false;
    }
  };
  return safely;
}

/** Aviso común, no bloqueante. Se monta una sola vez en el layout raíz. */
export function Toaster() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const path = usePathname();
  useEffect(() => {
    const on = (e: Event) => setNotice((e as CustomEvent<Notice>).detail);
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, []);
  useEffect(() => { if (next) { setNotice(next); next = null; } }, [path]);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(null), notice.ms ?? (notice.kind === "error" ? 7000 : 4000));
    return () => clearTimeout(id);
  }, [notice]);
  return (
    // Abajo, sobre la barra inferior: al alcance del pulgar.
    <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-[calc(max(env(safe-area-inset-bottom),0px)+5.5rem)] z-[60] mx-auto flex max-w-[400px] justify-center">
      {notice && (
        <div role={notice.kind === "error" ? "alert" : "status"}
          className={`flex max-w-full items-center gap-1 rounded-full py-2 pl-4 text-sm font-semibold shadow-lg ${notice.action ? "pointer-events-auto pr-1" : "pr-4"} ${notice.kind === "error" ? "bg-danger text-white" : "bg-ink text-white"}`}>
          <span className="min-w-0 py-0.5 text-center">{notice.text}</span>
          {notice.action && (
            <button type="button" onClick={() => { const a = notice.action!; setNotice(null); a.run(); }}
              className="min-h-11 shrink-0 rounded-full px-3 underline">{notice.action.label}</button>
          )}
        </div>
      )}
    </div>
  );
}
