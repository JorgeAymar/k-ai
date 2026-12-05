"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowLeft, Check, Dumbbell, Heart, Scale, ShieldCheck, X } from "lucide-react";
import { computeTargets, type ProfileInput } from "@kai/contracts";
import { saveOnboarding } from "./actions";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/locales";

export type Draft = Partial<ProfileInput> & { target_weight_kg?: number; name?: string };
const ACT = ["sedentary", "light", "moderate", "active", "very_active"] as const;
const GOALS = [
  { v: "lose", icon: Scale },
  { v: "maintain", icon: Heart },
  { v: "gain", icon: Dumbbell },
] as const;

/**
 * Asistente de perfil. `initial` precarga los datos actuales (edición desde Perfil) y `cancelHref`
 * permite salir sin guardar cuando el usuario ya tiene un perfil.
 */
export function Onboarding({ needsConsent, initial, cancelHref }: { needsConsent: boolean; initial?: Draft; cancelHref?: string }) {
  const { t, num } = useI18n();
  const o = t.auth.onboarding;
  const steps = [...(needsConsent ? ["consent"] : []), "sex", "body", "activity", "goal", "summary"] as const;
  const [i, setI] = useState(0);
  const [d, setD] = useState<Draft>({ weekly_rate_kg: 0.5, ...initial });
  const [consent, setConsent] = useState({ privacy: false, health: false, adult: false });
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const step = steps[i]!;
  const set = (p: Draft) => setD((x) => ({ ...x, ...p }));
  const year = new Date().getFullYear();

  const canNext =
    step === "consent" ? consent.privacy && consent.health && consent.adult :
    step === "sex" ? !!d.sex :
    step === "body" ? !!d.name?.trim() && !!d.birth_year && d.birth_year <= year - 18 && d.birth_year >= 1920 && !!d.height_cm && d.height_cm >= 120 && d.height_cm <= 230 && !!d.weight_kg && d.weight_kg >= 35 && d.weight_kg <= 300 :
    step === "activity" ? !!d.activity : step === "goal" ? !!d.goal : true;

  const targets = useMemo(() => {
    try { return d.sex && d.birth_year && d.height_cm && d.weight_kg && d.activity && d.goal ? computeTargets(d as ProfileInput) : null; }
    catch { return null; }
  }, [d]);

  const finish = () => start(async () => {
    try { await saveOnboarding({ ...d, weekly_rate_kg: d.goal === "maintain" ? 0 : d.weekly_rate_kg }); }
    catch (e) { if (!(e instanceof Error && e.message.includes("NEXT_REDIRECT"))) setError(t.auth.errors.onboardingSave); }
  });

  return (
    <main className="flex min-h-dvh flex-col px-6 pb-6 pt-4">
      <header className="flex items-center gap-3">
        {i === 0 && cancelHref ? (
          <Link href={cancelHref} aria-label={t.common.cancel} className="-ml-1 grid size-11 place-items-center rounded-full"><X /></Link>
        ) : (
          <button onClick={() => setI((x) => Math.max(0, x - 1))} aria-label={t.common.back}
            className={`-ml-1 grid size-11 place-items-center rounded-full ${i === 0 ? "invisible" : ""}`}><ArrowLeft /></button>
        )}
        <div className="flex flex-1 gap-1.5">
          {steps.map((_, k) => <span key={k} className={`h-1.5 flex-1 rounded-full ${k <= i ? "bg-primary" : "bg-border"}`} />)}
        </div>
        {cancelHref && i > 0 && <Link href={cancelHref} className="text-sm font-semibold text-ink-muted">{t.common.cancel}</Link>}
      </header>

      <section className="mt-8 flex-1">
        {step === "consent" && (
          <>
            <div className="relative" aria-hidden>
              <img src="/img/hero-vegetables.webp" alt="" className="h-36 w-full rounded-[1.75rem] object-cover" />
              <span className="absolute -bottom-5 left-4 grid size-12 place-items-center rounded-full bg-primary text-on-primary shadow-lg"><ShieldCheck size={24} /></span>
            </div>
            <h1 className="mt-8 font-display text-[28px] font-bold leading-tight">{o.consentTitle}</h1>
            <p className="mt-2 text-ink-muted">{o.consentIntro}</p>
            <div className="mt-6 space-y-3">
              {([
                ["health", o.consentHealth],
                ["privacy", o.consentPrivacy],
                ["adult", o.consentAdult],
              ] as const).map(([k, label]) => (
                <label key={k} className={`card flex gap-3 p-4 ${consent[k] ? "border-primary bg-primary-soft" : ""}`}>
                  <input type="checkbox" className="mt-1 size-5 accent-primary" checked={consent[k]}
                    onChange={(e) => setConsent((c) => ({ ...c, [k]: e.target.checked }))} />
                  <span className="text-sm">{label}</span>
                </label>
              ))}
            </div>
            <a href="/privacidad" target="_blank" className="mt-4 inline-block text-sm font-medium text-primary-strong underline">{o.readPolicy}</a>
          </>
        )}

        {step === "sex" && (
          <>
            <h1 className="font-display text-[28px] font-bold leading-tight">{o.sexTitle}</h1>
            <p className="mt-2 text-ink-muted">{o.sexIntro}</p>
            <div className="mt-6 grid gap-3">
              {(["female", "male"] as const).map((v) => (
                <Option key={v} selected={d.sex === v} onClick={() => set({ sex: v })} title={o[v]} />
              ))}
            </div>
          </>
        )}

        {step === "body" && (
          <>
            <h1 className="font-display text-[28px] font-bold leading-tight">{o.bodyTitle}</h1>
            <p className="mt-2 text-ink-muted">{o.bodyIntro}</p>
            <div className="mt-6 space-y-4">
              <label className="block">
                <span className="mb-1 block text-sm font-medium">{o.nameLabel}</span>
                <input className="input" placeholder={o.namePlaceholder} maxLength={40} value={d.name ?? ""} onChange={(e) => set({ name: e.target.value })} />
              </label>
              <Num label={o.birthYear} value={d.birth_year} onChange={(v) => set({ birth_year: v })} placeholder="1990" />
              <Num label={o.height} value={d.height_cm} onChange={(v) => set({ height_cm: v })} placeholder="170" />
              <Num label={o.weight} value={d.weight_kg} onChange={(v) => set({ weight_kg: v })} placeholder="70" decimal />
            </div>
          </>
        )}

        {step === "activity" && (
          <>
            <h1 className="font-display text-[28px] font-bold leading-tight">{o.activityTitle}</h1>
            <div className="mt-6 grid gap-3">
              {ACT.map((a) => <Option key={a} selected={d.activity === a} onClick={() => set({ activity: a })} title={o.activity[a].t} desc={o.activity[a].d} />)}
            </div>
          </>
        )}

        {step === "goal" && (
          <>
            <h1 className="font-display text-[28px] font-bold leading-tight">{o.goalTitle}</h1>
            <p className="mt-2 text-ink-muted">{o.goalIntro}</p>
            <div className="mt-6 grid gap-3">
              {GOALS.map((g) => <Option key={g.v} selected={d.goal === g.v} onClick={() => set({ goal: g.v })} title={o.goal[g.v]} icon={<g.icon size={22} />} />)}
            </div>
            {d.goal && d.goal !== "maintain" && (
              <div className="card mt-6 p-5">
                <p className="font-display text-xl font-bold tabular">{fmt(o.perWeek, { kg: num(d.weekly_rate_kg ?? 0.5, 2) })}</p>
                <input type="range" min={0.25} max={1} step={0.25} value={d.weekly_rate_kg}
                  onChange={(e) => set({ weekly_rate_kg: Number(e.target.value) })} aria-label={fmt(o.perWeek, { kg: num(d.weekly_rate_kg ?? 0.5, 2) })} className="mt-4 w-full accent-primary" />
                <div className="mt-1 flex justify-between text-xs text-ink-muted"><span>{o.rateSlow}</span><span>{o.rateRecommended}</span><span>{o.rateFast}</span></div>
                <p className="mt-4 rounded-xl bg-secondary-soft p-3 text-sm text-secondary">{o.rateAdvice}</p>
                <div className="mt-4"><Num label={o.targetWeight} value={d.target_weight_kg} onChange={(v) => set({ target_weight_kg: v })} placeholder="65" decimal /></div>
              </div>
            )}
          </>
        )}

        {step === "summary" && targets && (
          <>
            <h1 className="font-display text-[28px] font-bold leading-tight">{o.summaryTitle}</h1>
            <p className="mt-2 text-ink-muted">{o.summaryIntro}</p>
            <div className="card mt-6 p-6 text-center">
              <p className="font-display text-5xl font-extrabold tabular text-primary-strong">{num(targets.kcal)}</p>
              <p className="text-ink-muted">{o.kcalPerDay}</p>
              <p className="mt-1 text-sm text-ink-muted tabular">{fmt(o.kcalPerWeek, { kcal: num(targets.kcal * 7) })}</p>
              <div className="mt-6 grid grid-cols-3 gap-2">
                <Macro label={t.common.macros.protein} g={targets.protein_g} color="bg-protein" />
                <Macro label={o.carbsShort} g={targets.carbs_g} color="bg-carbs" />
                <Macro label={t.common.macros.fat} g={targets.fat_g} color="bg-fat" />
              </div>
            </div>
            {error && <p className="mt-4 text-sm text-danger">{error}</p>}
          </>
        )}
      </section>

      <button disabled={!canNext || pending} className="btn-primary w-full"
        onClick={() => (step === "summary" ? finish() : setI((x) => x + 1))}>
        {step === "summary" ? (pending ? t.common.saving : cancelHref ? o.saveChanges : o.start) : step === "consent" ? o.acceptContinue : t.common.continue}
      </button>
    </main>
  );
}

function Option({ selected, onClick, title, desc, icon }: { selected: boolean; onClick: () => void; title: string; desc?: string; icon?: React.ReactNode }) {
  return (
    <button onClick={onClick} className={`card flex min-h-16 items-center gap-4 p-4 text-left transition ${selected ? "border-2 border-primary bg-primary-soft" : ""}`}>
      {icon && <span className={`grid size-11 place-items-center rounded-full ${selected ? "bg-primary text-on-primary" : "bg-bg"}`}>{icon}</span>}
      <span className="flex-1"><span className="block font-semibold">{title}</span>{desc && <span className="text-sm text-ink-muted">{desc}</span>}</span>
      {selected && <Check className="text-primary-strong" />}
    </button>
  );
}

/**
 * Campo numérico: guarda el texto tal cual se escribe (para poder teclear "72," o "72.") y solo admite
 * dígitos y un separador decimal; así nunca muestra "NaN". El valor numérico se valida en `canNext`.
 */
function Num({ label, value, onChange, placeholder, decimal }: { label: string; value?: number; onChange: (v?: number) => void; placeholder: string; decimal?: boolean }) {
  const [text, setText] = useState(value === undefined ? "" : String(value));
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      <input className="input tabular" inputMode={decimal ? "decimal" : "numeric"} placeholder={placeholder}
        value={text} onChange={(e) => {
          const raw = e.target.value.replace(decimal ? /[^\d.,]/g : /\D/g, "");
          setText(raw);
          const v = raw.replace(",", ".");
          const n = Number(v);
          onChange(v === "" || !Number.isFinite(n) ? undefined : n);
        }} />
    </label>
  );
}

function Macro({ label, g, color }: { label: string; g: number; color: string }) {
  const { t, num } = useI18n();
  const grams = t.common.grams;
  return (
    <div className="rounded-2xl bg-bg p-3">
      <span className={`mx-auto mb-1 block h-1.5 w-8 rounded-full ${color}`} />
      <p className="font-display text-xl font-bold tabular">{num(g)} {grams}</p>
      <p className="text-xs text-ink-muted">{label}</p>
    </div>
  );
}
