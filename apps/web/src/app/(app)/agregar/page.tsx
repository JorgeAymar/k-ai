"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { saveDraft } from "@/lib/draft";

/** Registro manual: abre la revisión vacía con el buscador. */
export default function Agregar() {
  const router = useRouter();
  useEffect(() => { saveDraft({ items: [], source: "search" }); router.replace("/revisar"); }, [router]);
  return null;
}
