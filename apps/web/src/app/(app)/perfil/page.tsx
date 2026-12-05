import Link from "next/link";
import { ChevronRight, LogOut, Shield, SlidersHorizontal, Users } from "lucide-react";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import type { ProfileRes } from "@/lib/types";
import { logout } from "./actions";
import { NameField } from "./name-field";

const GOAL = { lose: "Bajar de peso", maintain: "Mantenerme", gain: "Ganar músculo" } as Record<string, string>;

export default async function Perfil() {
  const user = await requireUser();
  const { profile, target, weight } = await svc<ProfileRes>(user, "profile", "/v1/profile");
  const initial = (user.name || user.email)[0]!.toUpperCase();
  return (
    <main className="space-y-5 px-5 pb-6 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <h1 className="font-display text-2xl font-bold">Perfil</h1>
      <section className="card flex items-center gap-4 p-5">
        <span className="grid size-14 place-items-center rounded-full bg-primary font-display text-2xl font-bold text-white">{initial}</span>
        <div className="min-w-0 flex-1">
          <NameField name={user.name ?? ""} />
          <p className="truncate text-sm text-ink-muted">{user.email}</p>
          {user.role === "admin" && <span className="chip mt-1 bg-secondary-soft text-secondary">Administrador</span>}
        </div>
      </section>

      {target && (
        <section className="card grid grid-cols-3 divide-x divide-border p-4 text-center">
          <div><p className="font-display text-xl font-bold tabular">{target.kcal.toLocaleString("es-MX")}</p><p className="text-xs text-ink-muted">kcal/día</p></div>
          <div><p className="font-display text-xl font-bold tabular">{weight ? weight.kg.toFixed(1).replace(".", ",") : "—"}</p><p className="text-xs text-ink-muted">kg actual</p></div>
          <div><p className="text-sm font-bold leading-6">{GOAL[profile?.goal ?? ""] ?? "—"}</p><p className="text-xs text-ink-muted">objetivo</p></div>
        </section>
      )}

      <nav className="card divide-y divide-border">
        <Row href="/bienvenida" icon={<SlidersHorizontal size={20} />} title="Objetivo y datos" desc="Recalcula tu meta diaria" />
        <Row href="/perfil/privacidad" icon={<Shield size={20} />} title="Privacidad y datos" desc="Fotos, sesiones, exportar o borrar" />
        {user.role === "admin" && <Row href="/admin" icon={<Users size={20} />} title="Administración" desc="Invitaciones y acceso" />}
      </nav>

      <form action={logout}>
        <button className="flex w-full items-center justify-center gap-2 py-3 font-semibold text-ink-muted"><LogOut size={18} />Cerrar sesión</button>
      </form>
      <p className="text-center text-xs text-ink-muted">K-AI no es consejo médico. Consulta a un profesional de la salud.</p>
    </main>
  );
}

function Row({ href, icon, title, desc }: { href: string; icon: React.ReactNode; title: string; desc: string }) {
  return (
    <Link href={href} className="flex items-center gap-4 p-4">
      <span className="grid size-10 place-items-center rounded-xl bg-bg text-ink">{icon}</span>
      <span className="flex-1"><b className="block">{title}</b><span className="text-sm text-ink-muted">{desc}</span></span>
      <ChevronRight className="text-ink-muted" size={20} />
    </Link>
  );
}
