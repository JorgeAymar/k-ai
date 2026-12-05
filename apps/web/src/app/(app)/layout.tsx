import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import { BottomNav } from "@/components/bottom-nav";
import { Pwa } from "@/components/pwa";
import { CONSENT_VERSION } from "@/lib/consent";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  // Crear contraseña es opcional (se puede entrar con un código por correo): aquí no se fuerza.
  // Sin consentimiento o sin perfil → onboarding.
  if (!user.consentAt) redirect("/bienvenida");
  // La política cambió desde que la aceptó → pedir aceptación de la versión nueva.
  if (user.consentVersion !== CONSENT_VERSION) redirect("/consentimiento");
  const { profile } = await svc<{ profile: unknown }>(user, "profile", "/v1/profile");
  if (!profile) redirect("/bienvenida");
  return (
    <div className="flex min-h-dvh flex-col md:min-h-full">
      <div className="flex-1">{children}</div>
      <BottomNav />
      <Pwa />
    </div>
  );
}
