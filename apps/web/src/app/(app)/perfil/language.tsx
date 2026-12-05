"use client";
import { useTransition } from "react";
import { Languages } from "lucide-react";
import { LOCALES, LOCALE_LABEL } from "@/i18n/locales";
import { useI18n } from "@/i18n/client";
import { setLocale } from "./actions";

/** Selector de idioma (es / en / pt) del perfil. */
export function LanguagePicker() {
  const { locale, t } = useI18n();
  const [pending, start] = useTransition();
  return (
    <section className="card flex items-center gap-4 p-4">
      <span className="grid size-10 place-items-center rounded-xl bg-bg text-ink"><Languages size={20} /></span>
      <b className="flex-1" id="lang-label">{t.common.language}</b>
      <div role="radiogroup" aria-labelledby="lang-label" className="flex rounded-full bg-bg p-1">
        {LOCALES.map((l) => (
          <button key={l} type="button" role="radio" aria-checked={locale === l} disabled={pending} lang={l}
            title={LOCALE_LABEL[l]} onClick={() => start(() => setLocale(l))}
            className={`min-h-9 rounded-full px-3 text-sm font-semibold uppercase ${locale === l ? "bg-surface text-primary-strong shadow" : "text-ink-muted"}`}>
            {l}
          </button>
        ))}
      </div>
    </section>
  );
}
