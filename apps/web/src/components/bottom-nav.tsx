"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ChartColumn, House, ScanLine, Sparkles, User } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { LinkPending } from "@/components/link-pending";

const base = [
  { href: "/", key: "today", icon: House },
  { href: "/progreso", key: "progress", icon: ChartColumn },
  null,
  { href: "/perfil", key: "profile", icon: User },
] as const;

/** Con el asistente activo (CHAT_ENABLED), "Asistente" es la segunda opción: Hoy · Asistente · [Registrar] · Progreso · Perfil. */
const withChat = [base[0], { href: "/chat", key: "assistant", icon: Sparkles } as const, base[2], base[1], base[3]] as const;

export function BottomNav({ chat = false, inChat = false }: { chat?: boolean; inChat?: boolean }) {
  const items = chat ? withChat : base;
  const path = usePathname();
  const { t } = useI18n();
  // Viendo un día pasado en Hoy, la cámara registra para ese día.
  const d = useSearchParams().get("d");
  const scan = path === "/" && d ? `/escanear?d=${encodeURIComponent(d)}` : "/escanear";
  // El asistente (/chat) ocupa toda la pantalla: pinta él mismo el menú bajo su compositor (inChat).
  if (path.startsWith("/chat") && !inChat) return null;
  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <nav aria-label={t.common.mainNav} className="sticky bottom-0 z-20 rounded-t-[2rem] bg-surface/95 shadow-[0_-4px_20px_rgb(20_23_20/0.05)] pb-[env(safe-area-inset-bottom)] backdrop-blur">
      <ul className={`grid items-end ${chat ? "grid-cols-5" : "grid-cols-4"}`}>
        {items.map((it, i) =>
          it ? (
            <li key={it.href} className="min-w-0">
              <Link href={it.href} aria-current={isActive(it.href) ? "page" : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-1 py-2 text-center ${chat ? "text-[10px] min-[360px]:text-[11px]" : "text-xs"} ${isActive(it.href) ? "font-semibold text-ink" : "font-medium text-ink-muted"}`}>
                <span className={`grid h-7 w-11 max-w-full place-items-center rounded-full ${isActive(it.href) ? "bg-primary-soft" : ""}`}><it.icon size={21} strokeWidth={isActive(it.href) ? 2.4 : 1.8} /></span>
                <span>{it.key === "assistant" ? t.chat.navLabel : t.common.nav[it.key]}<LinkPending /></span>
              </Link>
            </li>
          ) : (
            <li key={i} className="flex min-w-0 justify-center">
              {/* Rótulo visible: "Registrar" (foto, texto, voz o búsqueda), no solo "escanear". */}
              <Link href={scan} className={`-mt-7 flex min-h-14 w-full flex-col items-center gap-1 ${chat ? "text-[10px] min-[360px]:text-[11px]" : "text-xs"} pb-2 text-center font-semibold text-ink active:scale-95`}>
                <span aria-hidden className="grid aspect-square w-[min(4rem,70%)] place-items-center rounded-full bg-primary text-on-primary shadow-[0_8px_24px_rgb(122_170_20/0.55)] ring-4 ring-surface"><ScanLine size={28} /></span>
                <span>{t.common.nav.scan}<LinkPending /></span>
              </Link>
            </li>
          ),
        )}
      </ul>
    </nav>
  );
}
