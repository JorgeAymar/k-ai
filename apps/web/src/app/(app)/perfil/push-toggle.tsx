"use client";
import { useEffect, useState, useTransition } from "react";
import { Bell } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { toast } from "@/components/toast";
import { hasPushSubscription, removePushSubscription, savePushSubscription } from "./push-actions";

type State = "loading" | "off" | "on" | "denied" | "unsupported" | "ios" | "unavailable";

const keyBytes = (b64: string) => {
  const raw = atob(b64.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(b64.length / 4) * 4, "="));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};
const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
const registration = async () =>
  (await navigator.serviceWorker.getRegistration("/")) ?? navigator.serviceWorker.register("/sw.js", { scope: "/" });

/** Interruptor de notificaciones push (por dispositivo): 8:00 receta y meta, 20:00 avance del día. */
export function PushToggle({ vapidKey }: { vapidKey: string | null }) {
  const { t } = useI18n();
  const n = t.profile.notifications;
  const [state, setState] = useState<State>("loading");
  const [error, setError] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    (async () => {
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      if (!supported) return setState(isIos() && !standalone() ? "ios" : "unsupported");
      if (!vapidKey) return setState("unavailable");
      if (Notification.permission === "denied") return setState("denied");
      try {
        const sub = await (await registration()).pushManager.getSubscription();
        setState(sub && Notification.permission === "granted" && await hasPushSubscription(sub.endpoint) ? "on" : "off");
      } catch { setState("off"); }
    })();
  }, [vapidKey]);

  const enable = async () => {
    setError(false);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") return setState(perm === "denied" ? "denied" : "off");
      const reg = await registration();
      const sub = (await reg.pushManager.getSubscription())
        ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(vapidKey!) });
      const r = await savePushSubscription(sub.toJSON());
      if (!r.ok) { await sub.unsubscribe(); throw new Error("save"); }
      setState("on"); toast(n.enabled);
    } catch { setError(true); }
  };
  const disable = async () => {
    setError(false);
    try {
      const sub = await (await registration()).pushManager.getSubscription();
      if (sub) { await removePushSubscription(sub.endpoint); await sub.unsubscribe(); }
      setState("off"); toast(n.disabled);
    } catch { setError(true); }
  };

  const on = state === "on";
  const usable = state === "on" || state === "off";
  const msg = error ? n.failed : state === "denied" ? n.denied : state === "unsupported" ? n.unsupported
    : state === "ios" ? n.iosInstall : state === "unavailable" ? n.unavailable : on ? n.on : n.desc;
  return (
    <section className="card flex flex-wrap items-center gap-4 p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-bg text-ink"><Bell size={20} /></span>
      <span className="min-w-0 flex-[1_1_8rem]">
        <b className="block" id="push-label">{n.title}</b>
        <span role="status" className="text-sm text-ink-muted">{msg}</span>
      </span>
      <button type="button" role="switch" aria-checked={on} aria-labelledby="push-label" disabled={pending || !usable}
        onClick={() => start(async () => { await (on ? disable() : enable()); })}
        className="ml-auto grid min-h-11 shrink-0 place-items-center rounded-full disabled:opacity-50">
        <span className={`relative block h-8 w-14 rounded-full transition-colors ${on ? "bg-primary-line" : "bg-field"}`}>
          <span className={`absolute top-1 size-6 rounded-full bg-white shadow transition-all ${on ? "left-7" : "left-1"}`} />
        </span>
      </button>
    </section>
  );
}
