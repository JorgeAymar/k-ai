import { APP_ENV } from "@/lib/env";

/** Etiqueta visible del entorno (DEV / QA). En producción no se muestra. */
export function EnvBadge() {
  if (APP_ENV === "prod") return null;
  return (
    <span aria-hidden className={`pointer-events-none fixed right-2 top-[max(env(safe-area-inset-top),0.5rem)] z-50 rounded-full px-2 py-0.5 text-[10px] font-bold tracking-wider text-white ${APP_ENV === "qa" ? "bg-secondary" : "bg-warn"}`}>
      {APP_ENV.toUpperCase()}
    </span>
  );
}
