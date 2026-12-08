"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { saveDraft } from "@/lib/draft";
import { parseMealType } from "@/lib/forms";
import { Loading } from "@/components/loading";

/** Registro manual: abre la revisión vacía con el buscador. `?d=` registra para ese día. */
export default function Agregar() {
  const router = useRouter();
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const d = q.get("d");
    saveDraft({ items: [], source: "search", type: parseMealType(q.get("t")), when: d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? { date: d, time: "" } : undefined });
    router.replace("/revisar");
  }, [router]);
  return <Loading />;
}
