import { Download, Flame, Lock, ShieldCheck } from "lucide-react";
import { getI18n } from "@/i18n/server";
import { LOCALES } from "@/i18n";
import { lockedMsg } from "@/lib/login";
import { LoginForm } from "./login-form";
import { setLocale } from "./actions";
import { Logo } from "@/components/logo";

export default async function Login({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const { locale, t, num } = await getI18n();
  const l = t.auth.login;
  const invite = typeof sp.invite === "string" ? sp.invite : "";
  const expired = sp.error === "expired";
  // Enlace canjeado con la cuenta bloqueada: minutos restantes (acotados: el parámetro viene de la URL).
  const lockedMin = sp.error === "locked" ? Math.min(24 * 60, Math.max(1, Math.trunc(Number(sp.m)) || 1)) : 0;
  const mode = sp.modo === "activar" ? "activate" : sp.modo === "recuperar" ? "reset" : "password";
  const email = typeof sp.email === "string" ? sp.email.slice(0, 254) : "";
  return (
    <main className="flex min-h-dvh flex-col px-6 pb-8 pt-4">
      <form action={setLocale} aria-label={l.languageSwitch} className="flex justify-end">
        <div role="group" aria-label={t.common.language} className="flex rounded-full border border-border bg-surface p-0.5 text-xs font-semibold">
          {LOCALES.map((code) => (
            <button key={code} name="locale" value={code} aria-pressed={code === locale} lang={code}
              className={`min-h-11 min-w-11 rounded-full px-3 transition ${code === locale ? "bg-primary text-on-primary" : "text-ink-muted"}`}>
              {code.toUpperCase()}
            </button>
          ))}
        </div>
      </form>
      <div className="relative mb-8 mt-4" aria-hidden>
        {/* Foto: Pexels (licencia Pexels, uso libre). Ver docs/CREDITS.md */}
        <img src="/img/hero-vegetables.webp" alt="" width={900} height={640} className="h-48 w-full rounded-[1.75rem] object-cover" />
        <span className="absolute -bottom-4 left-4 flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-sm font-semibold shadow-lg">
          <Flame size={14} className="text-primary-strong" />{num(520)} {t.common.kcal}
        </span>
        <span className="absolute right-4 top-4 rounded-full bg-surface/90 px-3 py-1.5 text-xs font-semibold shadow backdrop-blur">{num(132)} {t.common.kcal}</span>
      </div>
      <Logo size={44} />
      <h1 className="mt-1 font-display text-[28px] font-bold leading-tight">{l.headline1}<br />{l.headline2}</h1>
      {expired && <p className="mt-4 rounded-xl bg-danger-soft p-3 text-sm text-danger">{l.expired}</p>}
      {lockedMin > 0 && <p className="mt-4 rounded-xl bg-danger-soft p-3 text-sm text-danger">{lockedMsg(t.auth.errors, lockedMin * 60_000)}</p>}
      <LoginForm invite={invite} initialMode={mode} initialEmail={email} />
      <ul className="mt-8 space-y-3 text-sm text-ink-muted">
        <li className="flex items-center gap-3"><ShieldCheck size={18} className="text-secondary" />{l.bulletInvite}</li>
        <li className="flex items-center gap-3"><Lock size={18} className="text-secondary" />{l.bulletPrivate}</li>
        <li className="flex items-center gap-3"><Download size={18} className="text-secondary" />{l.bulletExport}</li>
      </ul>
      <p className="mt-auto pt-6 text-center text-xs text-ink-muted">{l.acceptPrefix}<a className="inline-block py-3 underline" href="/privacidad">{l.privacyPolicy}</a>{l.acceptSuffix}</p>
    </main>
  );
}
