"use client";
import { useMemo, useState, useTransition } from "react";
import { ArrowLeft, Check, Dumbbell, Heart, Scale, ShieldCheck } from "lucide-react";
import { computeTargets, type ProfileInput } from "@kai/contracts";
import { saveOnboarding } from "./actions";

type Draft = Partial<ProfileInput> & { target_weight_kg?: number; name?: string };
const ACT = [
  { v: "sedentary", t: "Sedentario", d: "Trabajo de escritorio, poco ejercicio" },
  { v: "light", t: "Ligero", d: "Ejercicio 1–3 días por semana" },
  { v: "moderate", t: "Moderado", d: "Ejercicio 3–5 días por semana" },
  { v: "active", t: "Activo", d: "Ejercicio 6–7 días por semana" },
  { v: "very_active", t: "Muy activo", d: "Trabajo físico o entreno doble" },
] as const;
const GOALS = [
  { v: "lose", t: "Bajar de peso", icon: Scale },
  { v: "maintain", t: "Mantenerme", icon: Heart },
  { v: "gain", t: "Ganar músculo", icon: Dumbbell },
] as const;

export function Onboarding({ needsConsent }: { needsConsent: boolean }) {
  const steps = [...(needsConsent ? ["consent"] : []), "sex", "body", "activity", "goal", "summary"] as const;
  const [i, setI] = useState(0);
  const [d, setD] = useState<Draft>({ weekly_rate_kg: 0.5 });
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
    catch (e) { if (!(e instanceof Error && e.message.includes("NEXT_REDIRECT"))) setError("No pudimos guardar. Revisa los datos."); }
  });

  return (
    <main className="flex min-h-dvh flex-col px-6 pb-6 pt-4">
      <header className="flex items-center gap-3">
        <button onClick={() => setI((x) => Math.max(0, x - 1))} aria-label="Atrás"
          className={`grid size-10 place-items-center rounded-full ${i === 0 ? "invisible" : ""}`}><ArrowLeft /></button>
        <div className="flex flex-1 gap-1.5">
          {steps.map((_, k) => <span key={k} className={`h-1.5 flex-1 rounded-full ${k <= i ? "bg-primary" : "bg-border"}`} />)}
        </div>
      </header>

      <section className="mt-8 flex-1">
        {step === "consent" && (
          <>
            <ShieldCheck className="text-secondary" size={36} />
            <h1 className="mt-3 font-display text-[28px] font-bold leading-tight">Tus datos son tuyos</h1>
            <p className="mt-2 text-ink-muted">Antes de empezar, necesitamos tu permiso para guardar datos de salud (peso, comidas y fotos).</p>
            <div className="mt-6 space-y-3">
              {([
                ["health", "Acepto que K-AI guarde mis datos de salud para calcular mis metas. Puedo exportarlos o borrarlos cuando quiera."],
                ["privacy", "Leí la Política de privacidad: mis fotos y descripciones se analizan con un modelo de IA en la nube (sin mi nombre ni correo) y no se usan para publicidad."],
                ["adult", "Tengo 18 años o más y entiendo que K-AI no es consejo médico."],
              ] as const).map(([k, t]) => (
                <label key={k} className={`card flex gap-3 p-4 ${consent[k] ? "border-primary bg-primary-soft" : ""}`}>
                  <input type="checkbox" className="mt-1 size-5 accent-[#FF6B3D]" checked={consent[k]}
                    onChange={(e) => setConsent((c) => ({ ...c, [k]: e.target.checked }))} />
                  <span className="text-sm">{t}</span>
                </label>
              ))}
            </div>
            <a href="/privacidad" target="_blank" className="mt-4 inline-block text-sm font-medium text-primary-strong underline">Leer la política de privacidad</a>
          </>
        )}

        {step === "sex" && (
          <>
            <h1 className="font-display text-[28px] font-bold leading-tight">¿Cuál es tu sexo biológico?</h1>
            <p className="mt-2 text-ink-muted">Lo usamos solo para calcular tu metabolismo basal.</p>
            <div className="mt-6 grid gap-3">
              {([["female", "Mujer"], ["male", "Hombre"]] as const).map(([v, t]) => (
                <Option key={v} selected={d.sex === v} onClick={() => set({ sex: v })} title={t} />
              ))}
            </div>
          </>
        )}

        {step === "body" && (
          <>
            <h1 className="font-display text-[28px] font-bold leading-tight">Cuéntanos de ti</h1>
            <p className="mt-2 text-ink-muted">Solo pedimos el año de nacimiento, no la fecha completa.</p>
            <div className="mt-6 space-y-4">
              <label className="block">
                <span className="mb-1 block text-sm font-medium">¿Cómo te llamamos?</span>
                <input className="input" placeholder="Tu nombre" maxLength={40} value={d.name ?? ""} onChange={(e) => set({ name: e.target.value })} />
              </label>
              <Num label="Año de nacimiento" value={d.birth_year} onChange={(v) => set({ birth_year: v })} placeholder="1990" />
              <Num label="Altura (cm)" value={d.height_cm} onChange={(v) => set({ height_cm: v })} placeholder="170" />
              <Num label="Peso actual (kg)" value={d.weight_kg} onChange={(v) => set({ weight_kg: v })} placeholder="70" decimal />
            </div>
          </>
        )}

        {step === "activity" && (
          <>
            <h1 className="font-display text-[28px] font-bold leading-tight">¿Qué tan activo eres?</h1>
            <div className="mt-6 grid gap-3">
              {ACT.map((a) => <Option key={a.v} selected={d.activity === a.v} onClick={() => set({ activity: a.v })} title={a.t} desc={a.d} />)}
            </div>
          </>
        )}

        {step === "goal" && (
          <>
            <h1 className="font-display text-[28px] font-bold leading-tight">¿Cuál es tu objetivo?</h1>
            <p className="mt-2 text-ink-muted">Lo usamos para calcular tu meta diaria. Puedes cambiarlo cuando quieras.</p>
            <div className="mt-6 grid gap-3">
              {GOALS.map((g) => <Option key={g.v} selected={d.goal === g.v} onClick={() => set({ goal: g.v })} title={g.t} icon={<g.icon size={22} />} />)}
            </div>
            {d.goal && d.goal !== "maintain" && (
              <div className="card mt-6 p-5">
                <p className="font-display text-xl font-bold tabular">{d.weekly_rate_kg?.toFixed(2).replace(".", ",")} kg por semana</p>
                <input type="range" min={0.25} max={1} step={0.25} value={d.weekly_rate_kg}
                  onChange={(e) => set({ weekly_rate_kg: Number(e.target.value) })} className="mt-4 w-full accent-[#FF6B3D]" />
                <div className="mt-1 flex justify-between text-xs text-ink-muted"><span>Suave</span><span>Recomendado</span><span>Rápido</span></div>
                <p className="mt-4 rounded-xl bg-secondary-soft p-3 text-sm text-secondary">Recomendamos máximo 1 kg por semana para cuidar tu salud.</p>
                <div className="mt-4"><Num label="Peso meta (kg, opcional)" value={d.target_weight_kg} onChange={(v) => set({ target_weight_kg: v })} placeholder="65" decimal /></div>
              </div>
            )}
          </>
        )}

        {step === "summary" && targets && (
          <>
            <h1 className="font-display text-[28px] font-bold leading-tight">Tu plan está listo</h1>
            <p className="mt-2 text-ink-muted">Meta diaria recomendada. Se ajusta si cambias tu peso u objetivo.</p>
            <div className="card mt-6 p-6 text-center">
              <p className="font-display text-5xl font-extrabold tabular text-primary">{targets.kcal.toLocaleString("es-MX")}</p>
              <p className="text-ink-muted">kcal máximo por día</p>
              <p className="mt-1 text-sm text-ink-muted tabular">{(targets.kcal * 7).toLocaleString("es-MX")} kcal máximo por semana</p>
              <div className="mt-6 grid grid-cols-3 gap-2">
                <Macro label="Proteína" g={targets.protein_g} color="bg-protein" />
                <Macro label="Carbos" g={targets.carbs_g} color="bg-carbs" />
                <Macro label="Grasas" g={targets.fat_g} color="bg-fat" />
              </div>
            </div>
            {error && <p className="mt-4 text-sm text-danger">{error}</p>}
          </>
        )}
      </section>

      <button disabled={!canNext || pending} className="btn-primary w-full"
        onClick={() => (step === "summary" ? finish() : setI((x) => x + 1))}>
        {step === "summary" ? (pending ? "Guardando…" : "Empezar") : step === "consent" ? "Acepto y continúo" : "Continuar"}
      </button>
    </main>
  );
}

function Option({ selected, onClick, title, desc, icon }: { selected: boolean; onClick: () => void; title: string; desc?: string; icon?: React.ReactNode }) {
  return (
    <button onClick={onClick} className={`card flex min-h-16 items-center gap-4 p-4 text-left transition ${selected ? "border-2 border-primary bg-primary-soft" : ""}`}>
      {icon && <span className={`grid size-11 place-items-center rounded-full ${selected ? "bg-primary text-white" : "bg-bg"}`}>{icon}</span>}
      <span className="flex-1"><span className="block font-semibold">{title}</span>{desc && <span className="text-sm text-ink-muted">{desc}</span>}</span>
      {selected && <Check className="text-primary" />}
    </button>
  );
}

function Num({ label, value, onChange, placeholder, decimal }: { label: string; value?: number; onChange: (v?: number) => void; placeholder: string; decimal?: boolean }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium">{label}</span>
      <input className="input tabular" inputMode={decimal ? "decimal" : "numeric"} placeholder={placeholder}
        value={value ?? ""} onChange={(e) => { const v = e.target.value.replace(",", "."); onChange(v === "" ? undefined : Number(v)); }} />
    </label>
  );
}

function Macro({ label, g, color }: { label: string; g: number; color: string }) {
  return (
    <div className="rounded-2xl bg-bg p-3">
      <span className={`mx-auto mb-1 block h-1.5 w-8 rounded-full ${color}`} />
      <p className="font-display text-xl font-bold tabular">{g} g</p>
      <p className="text-xs text-ink-muted">{label}</p>
    </div>
  );
}
