import { Lock } from "lucide-react";
import { getI18n } from "@/i18n/server";
import { LOCALES } from "@/i18n";
import { lockedMsg } from "@/lib/login";
import { LoginForm } from "./login-form";
import { setLocale } from "./actions";
import { Logo } from "@/components/logo";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: `${t.auth.login.codeLoginTitle} · K-AI` };
}

export default async function Login({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const { locale, t } = await getI18n();
  const l = t.auth.login;
  const expired = sp.error === "expired";
  // Enlace canjeado con la cuenta bloqueada: minutos restantes (acotados: el parámetro viene de la URL).
  const lockedMin = sp.error === "locked" ? Math.min(24 * 60, Math.max(1, Math.trunc(Number(sp.m)) || 1)) : 0;
  const email = typeof sp.email === "string" ? sp.email.slice(0, 254) : "";
  return (
    <main className="flex min-h-dvh flex-col px-5 pb-8 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Logo size={36} />
        <form action={setLocale} aria-label={l.languageSwitch} className="ml-auto flex justify-end">
          <div role="group" aria-label={t.common.language} className="flex max-w-full flex-wrap justify-end rounded-3xl bg-surface p-0.5 text-xs font-semibold">
            {LOCALES.map((code) => (
              <button key={code} name="locale" value={code} aria-pressed={code === locale} lang={code}
                className={`min-h-11 min-w-11 rounded-full px-3 transition ${code === locale ? "bg-primary text-on-primary" : "text-ink-muted"}`}>
                {code.toUpperCase()}
              </button>
            ))}
          </div>
        </form>
      </div>
      <h1 className="headline mt-4">{l.headline1}<br />{l.headline2}</h1>
      <div className="relative mt-4" aria-hidden>
        {/* Foto: Pexels (licencia Pexels, uso libre). Ver docs/CREDITS.md */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/img/hero-vegetables.webp" alt="" className="h-36 w-full rounded-3xl object-cover" />
      </div>
      {expired && <p role="alert" className="mt-4 rounded-xl bg-danger-soft p-3 text-sm text-danger">{l.expired}</p>}
      {sp.error === "session" && <p role="status" className="mt-4 rounded-xl bg-danger-soft p-3 text-sm text-danger">{l.sessionExpired}</p>}
      {lockedMin > 0 && <p role="alert" className="mt-4 rounded-xl bg-danger-soft p-3 text-sm text-danger">{lockedMsg(t.auth.errors, lockedMin * 60_000)}</p>}
      <LoginForm initialEmail={email} />
      <p className="mt-3 flex items-center justify-center gap-2 text-sm text-ink-muted"><Lock size={16} className="shrink-0 text-secondary" />{l.bulletPrivate}</p>
      <p className="mt-auto pt-1 text-center text-xs text-ink-muted">{l.acceptPrefix}<a className="inline-flex min-h-11 items-center underline" href="/privacidad">{l.privacyPolicy}</a>{l.acceptSuffix}</p>
    </main>
  );
}
