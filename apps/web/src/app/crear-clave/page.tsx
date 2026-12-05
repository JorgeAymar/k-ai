import type { Metadata } from "next";
import { KeyRound } from "lucide-react";
import { requireUser } from "@/lib/session";
import { getI18n } from "@/i18n/server";
import { logout } from "../(app)/perfil/actions";
import { PasswordForm } from "./password-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.auth.password.metaTitle };
}

/** Crear contraseña (activación, recuperación o contraseña inicial) o cambiarla desde Perfil. Requiere sesión. */
export default async function CrearClave() {
  const user = await requireUser();
  const { t } = await getI18n();
  const p = t.auth.password;
  const hasPassword = !!user.passwordHash && !user.mustChangePassword;
  return (
    <main className="flex min-h-dvh flex-col gap-5 px-6 pb-8 pt-[max(env(safe-area-inset-top),2.5rem)]">
      <p className="font-display text-3xl font-extrabold text-primary">K-AI</p>
      <KeyRound className="text-primary" size={32} />
      <div>
        <h1 className="font-display text-2xl font-bold">{hasPassword ? p.changeTitle : p.createTitle}</h1>
        <p className="mt-1 text-ink-muted">{hasPassword ? p.changeIntro : p.createIntro}</p>
      </div>
      {user.mustChangePassword && <p role="status" className="rounded-xl bg-warn-soft p-3 text-sm font-medium text-warn">{p.mustChange}</p>}
      <PasswordForm email={user.email} />
      <form action={logout}><button className="w-full py-2 text-sm font-semibold text-ink-muted">{p.signOut}</button></form>
    </main>
  );
}
