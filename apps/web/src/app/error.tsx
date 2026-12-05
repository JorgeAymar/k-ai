"use client";
import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { useI18n } from "@/i18n/client";

/**
 * La página quedó abierta durante un despliegue: sus Server Actions o sus chunks ya no existen en el
 * servidor. Solo en ese caso se pide recargar; cualquier otro error muestra un mensaje genérico con "Reintentar".
 */
function isStaleDeploy(error: unknown) {
  if (!(error instanceof Error)) return false;
  return error.name === "UnrecognizedActionError" || error.name === "ChunkLoadError"
    || /Server Action .* was not found on the server|failed-to-find-server-action|Loading chunk .* failed/i.test(error.message);
}

export default function ErrorScreen({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  const { t } = useI18n();
  useEffect(() => { console.error(error); }, [error]);
  const stale = isStaleDeploy(error);
  const c = stale ? t.common.updated : t.common.failed;
  return (
    <main role="alert" className="flex min-h-dvh flex-col items-center justify-center gap-4 px-8 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-primary-soft text-primary-strong">
        {stale ? <RefreshCw size={30} aria-hidden /> : <AlertTriangle size={30} aria-hidden />}
      </span>
      <h1 className="font-display text-2xl font-bold">{c.title}</h1>
      <p className="text-ink-muted">{c.body}</p>
      {stale
        ? <button onClick={() => window.location.reload()} className="btn-primary mt-2 w-full max-w-xs">{t.common.updated.reload}</button>
        : <button onClick={() => retry()} className="btn-primary mt-2 w-full max-w-xs">{t.common.retry}</button>}
      {!stale && error.digest && <p className="text-xs text-ink-muted">{t.common.failed.ref} {error.digest}</p>}
    </main>
  );
}
