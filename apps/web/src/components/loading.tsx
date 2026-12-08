"use client";
import { useI18n } from "@/i18n/client";

export function Loading() {
  const { t } = useI18n();
  return (
    <div role="status" className="space-y-4 px-5 pb-6 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <p className="text-sm text-ink-muted">{t.common.loading}</p>
      <div aria-hidden className="animate-pulse space-y-4">
        <div className="h-10 w-1/2 rounded-xl bg-border" />
        <div className="card h-40" />
        <div className="card h-24" />
      </div>
    </div>
  );
}
