"use client";
import { createContext, useContext, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

const Ctx = createContext<{ pending: string | null; go: (href: string) => void }>({ pending: null, go: () => {} });

/**
 * Cambio de día en Hoy. Mientras carga el día tocado, ese enlace se marca al instante y el contenido
 * (que aún es del día anterior) queda atenuado e inactivo: así nada se guarda en el día equivocado.
 */
export function DayProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [href, setHref] = useState("");
  const go = (to: string) => { setHref(to); start(() => router.push(to)); };
  return <Ctx.Provider value={{ pending: isPending ? href : null, go }}>{children}</Ctx.Provider>;
}

export function DayLink({ href, className, children, ...rest }: React.ComponentProps<typeof Link> & { href: string }) {
  const { go, pending } = useContext(Ctx);
  return (
    <Link {...rest} href={href} className={`${className ?? ""} ${pending === href ? "animate-pulse" : ""}`}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        go(href);
      }}>
      {children}
    </Link>
  );
}

/** `quiet`: segundo bloque de la misma pantalla (también queda inactivo, sin repetir aria-busy). */
export function DayContent({ children, quiet }: { children: React.ReactNode; quiet?: boolean }) {
  const { pending } = useContext(Ctx);
  const busy = pending !== null;
  return <div aria-busy={quiet ? undefined : busy} inert={busy} className={`space-y-5 transition-opacity ${busy ? "pointer-events-none opacity-40" : ""}`}>{children}</div>;
}
