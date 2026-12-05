"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Camera, Home, LineChart, NotebookText, User } from "lucide-react";

const items = [
  { href: "/", label: "Hoy", icon: Home },
  { href: "/progreso", label: "Progreso", icon: LineChart },
  null,
  { href: "/diario", label: "Diario", icon: NotebookText },
  { href: "/perfil", label: "Perfil", icon: User },
] as const;

export function BottomNav() {
  const path = usePathname();
  return (
    <nav className="sticky bottom-0 z-20 border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <ul className="grid grid-cols-5 items-end">
        {items.map((it, i) =>
          it ? (
            <li key={it.href}>
              <Link href={it.href} className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium ${
                (it.href === "/" ? path === "/" : path.startsWith(it.href)) ? "text-primary" : "text-ink-muted"}`}>
                <it.icon size={22} strokeWidth={2} />
                {it.label}
              </Link>
            </li>
          ) : (
            <li key={i} className="flex justify-center">
              <Link href="/escanear" aria-label="Escanear comida"
                className="-mt-6 grid size-16 place-items-center rounded-full bg-primary text-white shadow-lg shadow-primary/30 ring-4 ring-bg active:scale-95">
                <Camera size={28} />
              </Link>
            </li>
          ),
        )}
      </ul>
    </nav>
  );
}
