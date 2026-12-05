import { Apple, Download, Flame, Lock, Salad, ShieldCheck, Soup } from "lucide-react";
import { getI18n } from "@/i18n/server";
import { LOCALES } from "@/i18n";
import { LoginForm } from "./login-form";
import { setLocale } from "./actions";

export default async function Login({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const { locale, t, num } = await getI18n();
  const l = t.auth.login;
  const invite = typeof sp.invite === "string" ? sp.invite : "";
  const expired = sp.error === "expired";
  const mode = sp.modo === "activar" ? "activate" : sp.modo === "recuperar" ? "reset" : "password";
  const email = typeof sp.email === "string" ? sp.email.slice(0, 254) : "";
  return (
    <main className="flex min-h-dvh flex-col px-6 pb-8 pt-4">
      <form action={setLocale} aria-label={l.languageSwitch} className="flex justify-end">
        <div role="group" aria-label={t.common.language} className="flex rounded-full border border-border bg-surface p-0.5 text-xs font-semibold">
          {LOCALES.map((code) => (
            <button key={code} name="locale" value={code} aria-pressed={code === locale} lang={code}
              className={`min-h-9 min-w-11 rounded-full px-3 transition ${code === locale ? "bg-primary text-white" : "text-ink-muted"}`}>
              {code.toUpperCase()}
            </button>
          ))}
        </div>
      </form>
      <div className="relative mx-auto mb-10 mt-4 h-40 w-full max-w-[280px]" aria-hidden>
        <div className="absolute left-0 top-6 grid size-28 place-items-center rounded-full bg-primary-soft text-primary"><Salad size={52} strokeWidth={1.5} /></div>
        <div className="absolute right-2 top-0 grid size-20 place-items-center rounded-full bg-secondary-soft text-secondary"><Apple size={36} strokeWidth={1.5} /></div>
        <div className="absolute bottom-0 right-14 grid size-24 place-items-center rounded-full bg-grain-soft text-carbs"><Soup size={44} strokeWidth={1.5} /></div>
        <span className="absolute bottom-4 left-16 flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-sm font-semibold shadow-lg">
          <Flame size={14} className="text-primary" />{num(520)} {t.common.kcal}
        </span>
      </div>
      <p className="font-display text-3xl font-extrabold text-primary">K-AI</p>
      <h1 className="mt-1 font-display text-[28px] font-bold leading-tight">{l.headline1}<br />{l.headline2}</h1>
      {expired && <p className="mt-4 rounded-xl bg-danger-soft p-3 text-sm text-danger">{l.expired}</p>}
      <LoginForm invite={invite} initialMode={mode} initialEmail={email} />
      <ul className="mt-8 space-y-3 text-sm text-ink-muted">
        <li className="flex items-center gap-3"><ShieldCheck size={18} className="text-secondary" />{l.bulletInvite}</li>
        <li className="flex items-center gap-3"><Lock size={18} className="text-secondary" />{l.bulletPrivate}</li>
        <li className="flex items-center gap-3"><Download size={18} className="text-secondary" />{l.bulletExport}</li>
      </ul>
      <p className="mt-auto pt-6 text-center text-xs text-ink-muted">{l.acceptPrefix}<a className="underline" href="/privacidad">{l.privacyPolicy}</a>{l.acceptSuffix}</p>
    </main>
  );
}
