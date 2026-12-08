"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Share, X } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { rememberInstallDismissed } from "./pwa-actions";

type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const KEY = "kai_install_dismissed";
const wasDismissed = () => document.cookie.includes(`${KEY}=1`) || localStorage.getItem(KEY) === "1";

/** Registra el service worker y sugiere instalar la app (Android: prompt nativo; iOS: instrucciones). */
export function Pwa() {
  const { t } = useI18n();
  const [bip, setBip] = useState<BIP | null>(null);
  const [ios, setIos] = useState(false);
  const path = usePathname();

  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
    if (standalone || wasDismissed()) return;
    // preventDefault evita además el aviso propio del navegador; si ya se cerró, no se muestra nada.
    const onBip = (e: Event) => { e.preventDefault(); if (!wasDismissed()) setBip(e as BIP); };
    window.addEventListener("beforeinstallprompt", onBip);
    if (/iPhone|iPad/.test(navigator.userAgent) && /Safari/.test(navigator.userAgent) && !/CriOS|FxiOS/.test(navigator.userAgent)) {
      const t = setTimeout(() => setIos(true), 4000);
      return () => { clearTimeout(t); window.removeEventListener("beforeinstallprompt", onBip); };
    }
    return () => window.removeEventListener("beforeinstallprompt", onBip);
  }, []);

  const dismiss = () => {
    localStorage.setItem(KEY, "1");
    setBip(null); setIos(false);
    rememberInstallDismissed().catch(() => {});
  };
  // Escape cierra el aviso, salvo que se esté usando un campo, una ventana o un menú.
  const shown = !!(bip || ios);
  useEffect(() => {
    if (!shown) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || (e.target as Element).closest("input, textarea, select") || document.querySelector("dialog[open], [role=alertdialog], [role=menu]")) return;
      dismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  // No tapar los botones de acción en la cámara ni en la revisión.
  if ((!bip && !ios) || ["/escanear", "/revisar"].some((p) => path.startsWith(p))) return null;
  return (
    <div className="px-3 pt-[max(env(safe-area-inset-top),0.75rem)]">
      <div className="card flex flex-wrap items-center gap-3 p-4 shadow-xl">
        <img src="/icons/icon-192.png" alt="" className="size-11 rounded-xl" />
        <div className="min-w-0 flex-[1_1_8rem] text-sm">
          <b className="block">{t.today.pwa.title}</b>
          {ios ? <span className="text-ink-muted">{t.today.pwa.iosHint.split("{icon}").flatMap((s, i) => i ? [<Share key={i} size={14} className="inline -mt-1" />, s] : [s])}</span>
               : <span className="text-ink-muted">{t.today.pwa.androidHint}</span>}
        </div>
        {bip && <button className="btn-primary min-h-11 px-4 text-sm" onClick={async () => { await bip.prompt(); dismiss(); }}>{t.today.pwa.install}</button>}
        <button onClick={dismiss} aria-label={t.common.close} className="-m-1.5 grid size-11 place-items-center text-ink-muted"><X size={18} /></button>
      </div>
    </div>
  );
}
