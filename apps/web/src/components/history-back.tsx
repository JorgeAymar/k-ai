"use client";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";

/** Vuelve a la pantalla anterior. En una pestaña nueva (sin historial) la cierra o va a `fallback`. */
export function HistoryBack({ label, fallback = "/" }: { label: string; fallback?: string }) {
  const router = useRouter();
  return (
    <button type="button" aria-label={label} className="-ml-2 grid size-11 shrink-0 place-items-center rounded-full"
      onClick={() => { if (window.history.length > 1) router.back(); else { window.close(); router.push(fallback); } }}>
      <ArrowLeft />
    </button>
  );
}
