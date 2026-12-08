import { redirect } from "next/navigation";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import { BottomNav } from "@/components/bottom-nav";
import { Pwa } from "@/components/pwa";
import { TzSync } from "./tz-sync";
import { CONSENT_VERSION } from "@/lib/consent";
import { chatEnabled } from "@/lib/chat";

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  // Sin consentimiento o sin perfil → onboarding.
  if (!user.consentAt) redirect("/bienvenida");
  // La política cambió desde que la aceptó → pedir aceptación de la versión nueva.
  if (user.consentVersion !== CONSENT_VERSION) redirect("/consentimiento");
  const { profile } = await svc<{ profile: unknown }>(user, "profile", "/v1/profile");
  if (!profile) redirect("/bienvenida");
  return (
    <div className="flex min-h-dvh flex-col md:min-h-full">
      {/* El aviso de instalación va dentro de la página (no flota sobre el contenido). */}
      <div className="flex-1"><Pwa />{children}</div>
      <BottomNav chat={chatEnabled()} />
      <TzSync current={user.timezone} />
    </div>
  );
}
