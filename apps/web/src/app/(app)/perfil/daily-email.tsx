"use client";
import { useOptimistic, useState, useTransition } from "react";
import { Mail } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { sendDigestNow, setDailyEmail } from "./actions";

/** Interruptor del correo diario con recomendaciones (y, para admin, envío de prueba). */
export function DailyEmailToggle({ on, admin }: { on: boolean; admin: boolean }) {
  const { t } = useI18n();
  const d = t.profile.dailyEmail;
  const [pending, start] = useTransition();
  const [value, setValue] = useOptimistic(on);
  const [test, setTest] = useState<string>("");
  return (
    <section className="card space-y-3 p-4">
      <div className="flex items-center gap-4">
        <span className="grid size-10 place-items-center rounded-xl bg-bg text-ink"><Mail size={20} /></span>
        <span className="flex-1">
          <b className="block" id="daily-email-label">{d.title}</b>
          <span className="text-sm text-ink-muted">{d.desc}</span>
        </span>
        <button type="button" role="switch" aria-checked={value} aria-labelledby="daily-email-label" disabled={pending}
          onClick={() => start(async () => { setValue(!value); await setDailyEmail(!value); })}
          className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${value ? "bg-primary" : "bg-border"}`}>
          <span className={`absolute top-1 size-6 rounded-full bg-white shadow transition-all ${value ? "left-7" : "left-1"}`} />
        </button>
      </div>
      {admin && (
        <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
          <span className="text-xs text-ink-muted">{test || d.adminHint}</span>
          <button type="button" disabled={pending} className="shrink-0 text-sm font-semibold text-primary-strong"
            onClick={() => start(async () => { setTest(t.common.sending); const r = await sendDigestNow(); setTest(r.ok ? d.sent : r.error ?? d.failed); })}>
            {d.sendTest}
          </button>
        </div>
      )}
    </section>
  );
}
