import Link from "next/link";
import { ChevronLeft } from "lucide-react";

/** Cabecera de las pantallas secundarias: botón para volver, título y acción opcional. */
export function PageHeader({ back, backLabel, title, children }: { back: string; backLabel: string; title: string; children?: React.ReactNode }) {
  return (
    <header className="flex items-center gap-3">
      <Link href={back} aria-label={backLabel} className="icon-btn shrink-0"><ChevronLeft /></Link>
      <h1 className="min-w-0 flex-1 title">{title}</h1>
      {children}
    </header>
  );
}
