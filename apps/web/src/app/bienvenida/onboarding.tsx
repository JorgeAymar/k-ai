"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { Check, ChevronLeft, Dumbbell, Heart, Scale, ShieldCheck, X } from "lucide-react";
import { computeTargets, type ProfileInput } from "@kai/contracts";
import { saveOnboarding } from "./actions";
import { useI18n } from "@/i18n/client";
import { fmt } from "@/i18n/locales";
import { flashNext } from "@/components/toast";
import { bodyError, type BodyField } from "@/lib/forms";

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
  // Al cambiar de paso, el foco va al título nuevo para que se anuncie.
  const body = useRef<HTMLElement>(null);
  const shownStep = useRef(0);
  useEffect(() => {
    if (shownStep.current === i) return;
    shownStep.current = i;
    const h = body.current?.querySelector("h1");
    h?.setAttribute("aria-describedby", "step-count");
    h?.setAttribute("tabindex", "-1");
    h?.focus();
  }, [i]);
  const set = (p: Draft) => setD((x) => ({ ...x, ...p }));
  const year = new Date().getFullYear();
  // El error de cada campo se muestra al salir de él.
  const [touched, setTouched] = useState<Partial<Record<BodyField, boolean>>>({});
  const touch = (k: BodyField) => setTouched((x) => ({ ...x, [k]: true }));
  const msg = { name: o.errName, age: o.errAge, year: o.errYear, height: o.errHeight, weight: o.errWeight };
  const errorOf = (k: BodyField) => { const e = touched[k] ? bodyError(k, d[k], year) : undefined; return e && msg[e]; };

  const canNext =
    step === "consent" ? consent.privacy && consent.health && consent.adult :
    step === "sex" ? !!d.sex :
    step === "body" ? (["name", "birth_year", "height_cm", "weight_kg"] as const).every((k) => !bodyError(k, d[k], year)) :
    step === "activity" ? !!d.activity : step === "goal" ? !!d.goal && (d.goal === "maintain" || !bodyError("target_weight_kg", d.target_weight_kg, year)) : true;

  const targets = useMemo(() => {
    try { return d.sex && d.birth_year && d.height_cm && d.weight_kg && d.activity && d.goal ? computeTargets(d as ProfileInput) : null; }
    catch { return null; }
  }, [d]);

  const finish = () => start(async () => {
    if (cancelHref) flashNext(t.common.saved);
    try { await saveOnboarding({ ...d, weekly_rate_kg: d.goal === "maintain" ? 0 : d.weekly_rate_kg }); }
    catch (e) { if (!(e instanceof Error && e.message.includes("NEXT_REDIRECT"))) { flashNext(null); setError(t.auth.errors.onboardingSave); } }
  });

  return (
    <main className="mx-auto flex min-h-dvh w-full min-w-0 max-w-md flex-col overflow-x-clip px-5 pt-4">
      <header className="flex min-h-11 items-center justify-between gap-3">
        {i === 0 && cancelHref ? (
          <Link href={cancelHref} aria-label={t.common.cancel} className="icon-btn"><X /></Link>
        ) : i > 0 ? (
          <button onClick={() => setI((x) => Math.max(0, x - 1))} aria-label={t.common.back} className="icon-btn"><ChevronLeft /></button>
        ) : <span aria-hidden className="size-11" />}
        {cancelHref && i > 0 ? <Link href={cancelHref} className="inline-flex min-h-11 items-center text-sm font-semibold text-ink-muted">{t.common.cancel}</Link> : <span aria-hidden className="size-11" />}
      </header>
      <div className="mx-auto mt-1 w-full max-w-xs text-center">
        <p id="step-count" className="text-sm font-semibold text-ink-muted tabular">{fmt(o.stepOf, { n: i + 1, total: steps.length })}</p>
        <div aria-hidden className="mt-2 h-2 w-full overflow-hidden rounded-full bg-border">
          <span className="block h-full rounded-full bg-primary-line transition-all" style={{ width: `${((i + 1) / steps.length) * 100}%` }} />
        </div>
      </div>

      <section ref={body} className="mt-8 min-w-0 flex-1 break-words pb-8">
        {step === "consent" && (
          <>
            <div className="relative" aria-hidden>
              <img src="/img/hero-vegetables.webp" alt="" className="h-44 w-full rounded-3xl object-cover" />
              <span className="absolute -bottom-5 left-4 grid size-12 place-items-center rounded-full bg-primary text-on-primary shadow-lg"><ShieldCheck size={24} /></span>
            </div>
            <h1 className="headline mt-8">{o.consentTitle}</h1>
            <p className="mt-2 text-ink-muted">{o.consentIntro}</p>
            <div className="mt-6 space-y-3">
              {([
                ["health", o.consentHealth],
                ["privacy", o.consentPrivacy],
                ["adult", o.consentAdult],
              ] as const).map(([k, label]) => (
                <label key={k} className={`card flex min-h-16 items-center gap-3 p-4 transition ${consent[k] ? "bg-surface ring-2 ring-primary-line" : ""}`}>
                  <input type="checkbox" className="size-6 shrink-0 accent-primary-line" checked={consent[k]}
                    onChange={(e) => setConsent((c) => ({ ...c, [k]: e.target.checked }))} />
                  <span className="min-w-0 text-sm">{label}</span>
                </label>
              ))}
            </div>
            <a href="/privacidad" target="_blank" className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-primary-strong underline">{o.readPolicy}</a>
          </>
        )}

        {step === "sex" && (
          <>
            <h1 className="headline text-balance">{o.sexTitle}</h1>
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
            <h1 className="headline text-balance">{o.bodyTitle}</h1>
            <p className="mt-2 text-ink-muted">{o.bodyIntro}</p>
            <div className="mt-6 space-y-4">
              <div>
              <label className="block">
                <span className="mb-1 block text-sm font-medium">{o.nameLabel}</span>
                <input className="input" placeholder={o.namePlaceholder} maxLength={40} value={d.name ?? ""} onChange={(e) => set({ name: e.target.value })} onBlur={() => touch("name")} />
              </label>
              <FieldError text={errorOf("name")} />
              </div>
              <Num label={o.birthYear} value={d.birth_year} onChange={(v) => set({ birth_year: v })} placeholder="1990" onBlur={() => touch("birth_year")} error={errorOf("birth_year")} />
              <Num label={o.height} value={d.height_cm} onChange={(v) => set({ height_cm: v })} placeholder="170" onBlur={() => touch("height_cm")} error={errorOf("height_cm")} />
              <Num label={o.weight} value={d.weight_kg} onChange={(v) => set({ weight_kg: v })} placeholder="70" decimal onBlur={() => touch("weight_kg")} error={errorOf("weight_kg")} />
            </div>
          </>
        )}

        {step === "activity" && (
          <>
            <h1 className="headline text-balance">{o.activityTitle}</h1>
            <div className="mt-6 grid gap-3">
              {ACT.map((a) => <Option key={a} selected={d.activity === a} onClick={() => set({ activity: a })} title={o.activity[a].t} desc={o.activity[a].d} />)}
            </div>
          </>
        )}

        {step === "goal" && (
          <>
            <h1 className="headline text-balance">{o.goalTitle}</h1>
            <p className="mt-2 text-ink-muted">{o.goalIntro}</p>
            <div className="mt-6 grid gap-3">
              {GOALS.map((g) => <Option key={g.v} selected={d.goal === g.v} onClick={() => set({ goal: g.v })} title={o.goal[g.v]} icon={<g.icon size={22} />} />)}
            </div>
            {d.goal && d.goal !== "maintain" && (
              <div className="card mt-6 p-5">
                <p className="font-display text-xl font-bold tabular">{fmt(o.perWeek, { kg: num(d.weekly_rate_kg ?? 0.5, 2) })}</p>
                <input type="range" min={0.25} max={1} step={0.25} value={d.weekly_rate_kg}
                  onChange={(e) => set({ weekly_rate_kg: Number(e.target.value) })} aria-label={fmt(o.perWeek, { kg: num(d.weekly_rate_kg ?? 0.5, 2) })} className="mt-4 min-h-11 w-full accent-primary-line" />
                <p className="mt-1 text-center text-xs text-ink-muted">{[o.rateSlow, o.rateRecommended, o.rateModerate, o.rateFast][Math.round((d.weekly_rate_kg ?? 0.5) / 0.25) - 1]}</p>
                <p className="mt-4 rounded-xl bg-secondary-soft p-3 text-sm text-secondary">{o.rateAdvice}</p>
                <div className="mt-4"><Num label={o.targetWeight} value={d.target_weight_kg} onChange={(v) => set({ target_weight_kg: v })} placeholder="65" decimal onBlur={() => touch("target_weight_kg")} error={errorOf("target_weight_kg")} /></div>
              </div>
            )}
          </>
        )}

        {step === "summary" && targets && (
          <>
            <h1 className="headline text-balance">{o.summaryTitle}</h1>
            <p className="mt-2 text-ink-muted">{o.summaryIntro}</p>
            <div className="mt-6 rounded-3xl bg-primary-soft p-4 text-center min-[360px]:p-6">
              <p className="font-display text-5xl font-semibold tracking-tighter tabular">{num(targets.kcal)}</p>
              <p className="font-medium">{o.kcalPerDay}</p>
              <p className="mt-1 text-sm text-ink-muted tabular">{fmt(o.kcalPerWeek, { kcal: num(targets.kcal * 7) })}</p>
              <div className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(min(100%,5rem),1fr))] gap-2">
                <Macro label={t.common.macros.protein} g={targets.protein_g} color="bg-protein" />
                <Macro label={o.carbsShort} g={targets.carbs_g} color="bg-carbs" />
                <Macro label={t.common.macros.fat} g={targets.fat_g} color="bg-fat" />
              </div>
            </div>
            {error && <p role="alert" className="mt-4 text-sm text-danger">{error}</p>}
          </>
        )}
      </section>

      <div className="-mx-5 [@media(min-height:640px)]:sticky [@media(min-height:640px)]:bottom-0 bg-gradient-to-t from-bg from-70% to-transparent px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
      <button disabled={!canNext || pending} className="btn-primary min-h-14 w-full text-base"
        onClick={() => (step === "summary" ? finish() : setI((x) => x + 1))}>
        {step === "summary" ? (pending ? t.common.saving : cancelHref ? o.saveChanges : o.start) : step === "consent" ? o.acceptContinue : t.common.continue}
      </button>
      </div>
    </main>
  );
}

function Option({ selected, onClick, title, desc, icon }: { selected: boolean; onClick: () => void; title: string; desc?: string; icon?: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={selected} className={`card flex min-h-16 w-full min-w-0 items-center gap-4 break-words rounded-3xl p-4 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 ${selected ? "bg-surface ring-2 ring-primary-line" : ""}`}>
      {icon && <span className={`grid size-11 place-items-center rounded-full ${selected ? "bg-primary text-on-primary" : "bg-bg"}`}>{icon}</span>}
      <span className="min-w-0 flex-1"><span className="block font-semibold">{title}</span>{desc && <span className="text-sm text-ink-muted">{desc}</span>}</span>
      <span aria-hidden className={`grid size-6 shrink-0 place-items-center rounded-full ${selected ? "bg-primary text-on-primary ring-2 ring-primary-line" : "border-2 border-field"}`}>{selected && <Check size={16} strokeWidth={3} />}</span>
    </button>
  );
}

/**
 * Campo numérico: guarda el texto tal cual se escribe (para poder teclear "72," o "72.") y solo admite
 * dígitos y un separador decimal; así nunca muestra "NaN". El valor numérico se valida en `canNext`.
 */
function FieldError({ text }: { text?: string }) {
  return text ? <span role="alert" className="mt-1 block text-sm text-danger">{text}</span> : null;
}

function Num({ label, value, onChange, placeholder, decimal, onBlur, error }: { label: string; value?: number; onChange: (v?: number) => void; placeholder: string; decimal?: boolean; onBlur?: () => void; error?: string }) {
  const [text, setText] = useState(value === undefined ? "" : String(value));
  return (
    <div>
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      <input className="input tabular" onBlur={onBlur} aria-invalid={!!error} inputMode={decimal ? "decimal" : "numeric"} placeholder={placeholder}
        value={text} onChange={(e) => {
          const raw = e.target.value.replace(decimal ? /[^\d.,]/g : /\D/g, "");
          setText(raw);
          const v = raw.replace(",", ".");
          const n = Number(v);
          onChange(v === "" || !Number.isFinite(n) ? undefined : n);
        }} />
    </label>
    <FieldError text={error} />
    </div>
  );
}

function Macro({ label, g, color }: { label: string; g: number; color: string }) {
  const { t, num } = useI18n();
  const grams = t.common.grams;
  return (
    <div className="rounded-3xl bg-surface p-3">
      <span className={`mx-auto mb-1 block h-1.5 w-8 rounded-full ${color}`} />
      <p className="font-display text-xl font-bold tabular">{num(g)} {grams}</p>
      <p className="text-xs text-ink-muted">{label}</p>
    </div>
  );
}
