"use client";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { Share, X } from "lucide-react";
import { useI18n } from "@/i18n/client";

type BIP = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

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
    if (standalone || localStorage.getItem("kai_install_dismissed")) return;
    const onBip = (e: Event) => { e.preventDefault(); setBip(e as BIP); };
    window.addEventListener("beforeinstallprompt", onBip);
    if (/iPhone|iPad/.test(navigator.userAgent) && /Safari/.test(navigator.userAgent) && !/CriOS|FxiOS/.test(navigator.userAgent)) {
      const t = setTimeout(() => setIos(true), 4000);
      return () => { clearTimeout(t); window.removeEventListener("beforeinstallprompt", onBip); };
    }
    return () => window.removeEventListener("beforeinstallprompt", onBip);
  }, []);

  const dismiss = () => { localStorage.setItem("kai_install_dismissed", "1"); setBip(null); setIos(false); };
  // No tapar los botones de acción en la cámara ni en la revisión.
  if ((!bip && !ios) || ["/escanear", "/revisar"].some((p) => path.startsWith(p))) return null;
  return (
    <div className="fixed inset-x-3 bottom-24 z-50 md:absolute">
      <div className="card flex items-center gap-3 p-4 shadow-xl">
        <img src="/icons/icon-192.png" alt="" className="size-11 rounded-xl" />
        <div className="flex-1 text-sm">
          <b className="block">{t.today.pwa.title}</b>
          {ios ? <span className="text-ink-muted">{t.today.pwa.iosHint.split("{icon}").flatMap((s, i) => i ? [<Share key={i} size={14} className="inline -mt-1" />, s] : [s])}</span>
               : <span className="text-ink-muted">{t.today.pwa.androidHint}</span>}
        </div>
        {bip && <button className="btn-primary min-h-10 px-4 text-sm" onClick={async () => { await bip.prompt(); dismiss(); }}>{t.today.pwa.install}</button>}
        <button onClick={dismiss} aria-label={t.common.close} className="-m-1.5 grid size-11 place-items-center text-ink-muted"><X size={18} /></button>
      </div>
    </div>
  );
}
