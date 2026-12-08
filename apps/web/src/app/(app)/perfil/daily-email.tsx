"use client";
import { useOptimistic, useState, useTransition } from "react";
import { Mail } from "lucide-react";
import { useI18n } from "@/i18n/client";
import { previewDigestNow, sendDigestNow, setDailyEmail } from "./actions";
import { toast, useSafely } from "@/components/toast";

/** Interruptor del correo diario con recomendaciones (y, para admin, envío de prueba). */
export function DailyEmailToggle({ on, admin }: { on: boolean; admin: boolean }) {
  const { t } = useI18n();
  const d = t.profile.dailyEmail;
  const [pending, start] = useTransition();
  const safely = useSafely();
  const [value, setValue] = useOptimistic(on);
  const [test, setTest] = useState<string>("");
  const [prev, setPrev] = useState<string>("");
  return (
    <section className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-bg text-ink"><Mail size={20} /></span>
        <span className="min-w-0 flex-[1_1_8rem]">
          <b className="block" id="daily-email-label">{d.title}</b>
          <span className="text-sm text-ink-muted">{d.desc}</span>
        </span>
        <button type="button" role="switch" aria-checked={value} aria-labelledby="daily-email-label" disabled={pending}
          onClick={() => start(async () => { setValue(!value); if (await safely(() => setDailyEmail(!value))) toast(t.common.saved); })}
          className="ml-auto grid min-h-11 shrink-0 place-items-center rounded-full">
          <span className={`relative block h-8 w-14 rounded-full transition-colors ${value ? "bg-primary-line" : "bg-field"}`}>
            <span className={`absolute top-1 size-6 rounded-full bg-white shadow transition-all ${value ? "left-7" : "left-1"}`} />
          </span>
        </button>
      </div>
      {admin && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <span role="status" className="text-xs text-ink-muted">{test || d.adminHint}</span>
          <button type="button" disabled={pending} className="min-h-11 shrink-0 text-sm font-semibold text-primary-strong"
            onClick={() => start(async () => { setTest(t.common.sending); if (!await safely(async () => { const r = await sendDigestNow(); setTest(r.ok ? d.sent : r.error ?? d.failed); }, d.failed)) setTest(d.failed); })}>
            {d.sendTest}
          </button>
          <button type="button" disabled={pending} className="min-h-11 shrink-0 text-sm font-semibold text-ink-muted"
            onClick={() => start(async () => { const r = await previewDigestNow(); setPrev(r.ok ? `[${r.ai ? "IA" : "respaldo"}]\n${r.text}` : r.error ?? d.failed); })}>
            {d.preview}
          </button>
          {prev && <pre className="w-full whitespace-pre-wrap text-xs text-ink">{prev}</pre>}
        </div>
      )}
    </section>
  );
}
