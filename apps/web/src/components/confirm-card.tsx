"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useI18n } from "@/i18n/client";

const nameOf = (el: Element) => el.getAttribute("aria-label") ?? el.textContent;

/**
 * Confirmación en línea, igual en toda la app: texto con el efecto, Cancelar y el verbo + objeto en rojo.
 * Al abrirse el foco va a Cancelar; Escape cancela; al cerrarse el foco vuelve al botón que la abrió.
 */
export function ConfirmCard({ message, action, pending, onCancel, onConfirm, children, returnFocus }: {
  message: string; action: string; pending?: boolean; onCancel: () => void; onConfirm: () => void; children?: React.ReactNode;
  returnFocus?: React.RefObject<HTMLElement | null>;
}) {
  const { t } = useI18n();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  // Se lee al renderizar: después, el botón que abrió la tarjeta puede haber desaparecido.
  const [trigger] = useState(() => (typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)));

  useEffect(() => {
    const card = box.current!;
    const name = trigger && trigger !== document.body ? nameOf(trigger) : null;
    cancel.current?.focus();
    return () => {
      setTimeout(() => {
        if (card.isConnected || (document.activeElement && document.activeElement !== document.body)) return;
        // Si el botón se volvió a crear al cerrar, se busca por su nombre.
        const el = returnFocus?.current ?? (trigger?.isConnected ? trigger : [...document.querySelectorAll<HTMLElement>("button")].find((b) => nameOf(b) === name));
        el?.focus();
      });
    };
  }, [trigger, returnFocus]);

  return (
    <div ref={box} role="alertdialog" aria-label={action} aria-describedby={id} className="rounded-xl bg-danger-soft p-3"
      onKeyDown={(e) => { if (e.key === "Escape" && !pending) { e.preventDefault(); onCancel(); } }}>
      <p id={id} className="text-sm text-ink">{message}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button ref={cancel} type="button" disabled={pending} onClick={onCancel} className="btn-secondary min-h-11 flex-1 text-sm">{t.common.cancel}</button>
        <button type="button" disabled={pending} onClick={onConfirm} className="btn-danger min-h-11 flex-1 text-sm">{action}</button>
      </div>
      {children}
    </div>
  );
}
