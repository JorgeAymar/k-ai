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
    <section className="card flex flex-wrap items-center gap-4 p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-bg text-ink"><Languages size={20} /></span>
      <b className="min-w-0 flex-1" id="lang-label">{t.common.language}</b>
      <div role="radiogroup" aria-labelledby="lang-label" className="flex max-w-full flex-wrap rounded-3xl bg-bg p-1"
        onKeyDown={(e) => {
          const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
          if (!step || pending) return;
          e.preventDefault();
          const radios = [...e.currentTarget.querySelectorAll<HTMLButtonElement>("[role=radio]")];
          const next = radios[(radios.indexOf(document.activeElement as HTMLButtonElement) + step + radios.length) % radios.length]!;
          next.focus(); next.click();
        }}>
        {LOCALES.map((l) => (
          <button key={l} type="button" role="radio" aria-checked={locale === l} tabIndex={locale === l ? 0 : -1} aria-disabled={pending} lang={l}
            title={LOCALE_LABEL[l]} onClick={() => { if (!pending) start(() => setLocale(l)); }}
            className={`min-h-11 min-w-11 rounded-full px-3 text-sm font-semibold uppercase ${locale === l ? "bg-surface text-primary-strong shadow" : "text-ink-muted"}`}>
            {l}
          </button>
        ))}
      </div>
    </section>
  );
}
