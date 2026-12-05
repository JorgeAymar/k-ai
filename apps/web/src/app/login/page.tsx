import { Apple, Download, Flame, Lock, Salad, ShieldCheck, Soup } from "lucide-react";
import { LoginForm } from "./login-form";

export default async function Login({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const invite = typeof sp.invite === "string" ? sp.invite : "";
  const expired = sp.error === "expired";
  return (
    <main className="flex min-h-dvh flex-col px-6 pb-8 pt-10">
      <div className="relative mx-auto mb-10 h-40 w-full max-w-[280px]" aria-hidden>
        <div className="absolute left-0 top-6 grid size-28 place-items-center rounded-full bg-primary-soft text-primary"><Salad size={52} strokeWidth={1.5} /></div>
        <div className="absolute right-2 top-0 grid size-20 place-items-center rounded-full bg-secondary-soft text-secondary"><Apple size={36} strokeWidth={1.5} /></div>
        <div className="absolute bottom-0 right-14 grid size-24 place-items-center rounded-full bg-[#FFF4D6] text-carbs"><Soup size={44} strokeWidth={1.5} /></div>
        <span className="absolute bottom-4 left-16 flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-sm font-semibold shadow-lg">
          <Flame size={14} className="text-primary" />520 kcal
        </span>
      </div>
      <p className="font-display text-3xl font-extrabold text-primary">K-AI</p>
      <h1 className="mt-1 font-display text-[28px] font-bold leading-tight">Saca una foto.<br />Conoce lo que comes.</h1>
      {expired && <p className="mt-4 rounded-xl bg-[#FDECEC] p-3 text-sm text-[#A83836]">El enlace venció o ya se usó. Pide uno nuevo.</p>}
      <LoginForm invite={invite} />
      <ul className="mt-8 space-y-3 text-sm text-ink-muted">
        <li className="flex items-center gap-3"><ShieldCheck size={18} className="text-secondary" />Tu IA corre en un servidor privado</li>
        <li className="flex items-center gap-3"><Lock size={18} className="text-secondary" />Tus fotos nunca se comparten</li>
        <li className="flex items-center gap-3"><Download size={18} className="text-secondary" />Exporta o borra tus datos cuando quieras</li>
      </ul>
      <p className="mt-auto pt-6 text-center text-xs text-ink-muted">Al continuar aceptas la <a className="underline" href="/privacidad">Política de privacidad</a>.</p>
    </main>
  );
}
