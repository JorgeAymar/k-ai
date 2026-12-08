import Link from "next/link";
import { redirect } from "next/navigation";
import { FileText } from "lucide-react";
import { requireUser } from "@/lib/session";
import { CONSENT_VERSION } from "@/lib/consent";
import { acceptPolicy } from "./actions";
import { logout } from "../(app)/perfil/actions";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n";
import { Logo } from "@/components/logo";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: t.auth.consent.metaTitle };
}

/** Se muestra cuando la política de privacidad cambió desde que la persona la aceptó. */
export default async function Consentimiento() {
  const user = await requireUser();
  if (!user.consentAt) redirect("/bienvenida");
  if (user.consentVersion === CONSENT_VERSION) redirect("/");
  const { t } = await getI18n();
  const c = t.auth.consent;
  return (
    <main className="flex min-h-dvh flex-col gap-5 px-6 pb-8 pt-[max(env(safe-area-inset-top),2.5rem)]">
      <Logo size={44} />
      <FileText className="text-primary-strong" size={32} />
      <h1 className="title">{c.title}</h1>
      <p className="text-ink-muted">{fmt(c.version, { v: CONSENT_VERSION })}</p>
      <ul className="card space-y-3 p-5 text-[15px]">
        <li><b>{c.activityTitle}</b> {c.activityBody}</li>
        <li><b>{c.aiTitle}</b> {c.aiBody}</li>
        <li><b>{c.dailyTitle}</b> {c.dailyBody}</li>
        <li><b>{c.codeTitle}</b> {c.codeBody}</li>
      </ul>
      <Link href="/privacidad" className="text-sm font-semibold text-primary-strong underline">{c.readFull}</Link>
      <form action={acceptPolicy} className="mt-auto">
        <button className="btn-primary w-full">{t.auth.onboarding.acceptContinue}</button>
      </form>
      <form action={async () => { "use server"; await logout(); }}><button className="w-full py-2 text-sm font-semibold text-ink-muted">{c.decline}</button></form>
    </main>
  );
}
