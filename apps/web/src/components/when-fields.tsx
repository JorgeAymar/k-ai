"use client";
import { useI18n } from "@/i18n/client";
import { addDays } from "@/lib/dates";
import type { When } from "@/lib/forms";

/** Fecha y hora con título y accesos rápidos. `now` es la hora actual en la zona del perfil. */
export function WhenFields({ value, now, onChange, dark }: { value: When; now: When | null; onChange: (v: When) => void; dark?: boolean }) {
  const { t } = useI18n();
  const w = t.log.when;
  const chips = now ? [
    [w.now, now, value.date === now.date && value.time === now.time],
    [t.common.today, { date: now.date, time: value.time || now.time }, value.date === now.date && value.time !== now.time],
    [t.common.yesterday, { date: addDays(now.date, -1), time: value.time || now.time }, value.date === addDays(now.date, -1)],
  ] as const : [];
  const input = dark ? "min-h-11 w-full min-w-0 rounded-xl border border-white/50 bg-white/10 px-3 text-base text-white [color-scheme:dark]" : "input min-h-11 px-3";
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {chips.map(([label, v, active]) => (
          <button key={label} type="button" aria-pressed={active} onClick={() => onChange(v)}
            className={`min-h-11 flex-1 rounded-xl px-2 text-sm font-semibold ${active ? "bg-primary text-on-primary" : dark ? "bg-white/10" : "border border-border bg-surface"}`}>{label}</button>
        ))}
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,8rem),1fr))] gap-2">
        <label className="block min-w-0 text-xs font-medium">{w.date}
          <input type="date" value={value.date} max={now?.date} onChange={(e) => onChange({ ...value, date: e.target.value })} className={`mt-1 ${input}`} />
        </label>
        <label className="block min-w-0 text-xs font-medium">{w.time}
          <input type="time" value={value.time} onChange={(e) => onChange({ ...value, time: e.target.value })} className={`mt-1 ${input}`} />
        </label>
      </div>
    </div>
  );
}
