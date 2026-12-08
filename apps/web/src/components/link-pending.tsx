"use client";
import { useLinkStatus } from "next/link";

/** Dentro de un <Link>: señal inmediata de que el toque se registró mientras carga el destino. */
export function LinkPending() {
  const { pending } = useLinkStatus();
  return pending ? <span aria-hidden className="ml-1 inline-block size-2 animate-pulse rounded-full bg-primary" /> : null;
}
