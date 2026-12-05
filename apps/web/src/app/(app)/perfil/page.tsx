import Link from "next/link";
import { ChevronRight, LogOut, Shield, SlidersHorizontal, Users, KeyRound } from "lucide-react";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import type { ProfileRes } from "@/lib/types";
import { logout } from "./actions";
import { NameField } from "./name-field";
import { DailyEmailToggle } from "./daily-email";
import { LanguagePicker } from "./language";
import { Avatar } from "./avatar";
import { getI18n } from "@/i18n/server";

export default async function Perfil() {
  const user = await requireUser();
  const { profile, target, weight } = await svc<ProfileRes>(user, "profile", "/v1/profile");
  const { t, num } = await getI18n();
  const p = t.profile;
  const goals: Record<string, string> = p.goals;
  const initial = (user.name || user.email)[0]!.toUpperCase();
  return (
    <main className="space-y-5 px-5 pb-6 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <h1 className="font-display text-2xl font-bold">{p.title}</h1>
      <section className="card flex items-center gap-4 p-5">
        <Avatar initial={initial} version={user.avatarUpdatedAt ? String(user.avatarUpdatedAt.getTime()) : null} />
        <div className="min-w-0 flex-1">
          <NameField name={user.name ?? ""} />
          <p className="truncate text-sm text-ink-muted">{user.email}</p>
          {user.role === "admin" && <span className="chip mt-1 bg-secondary-soft text-secondary">{p.adminBadge}</span>}
        </div>
      </section>

      {target && (
        <section className="card grid grid-cols-3 divide-x divide-border p-4 text-center">
          <div><p className="font-display text-xl font-bold tabular">{num(target.kcal)}</p><p className="text-xs text-ink-muted">{p.kcalPerDay}</p></div>
          <div><p className="font-display text-xl font-bold tabular">{weight ? num(weight.kg, 1) : "—"}</p><p className="text-xs text-ink-muted">{p.currentKg}</p></div>
          <div><p className="text-sm font-bold leading-6">{goals[profile?.goal ?? ""] ?? "—"}</p><p className="text-xs text-ink-muted">{p.goalLabel}</p></div>
        </section>
      )}

      <LanguagePicker />
      <DailyEmailToggle on={user.dailyEmail} admin={user.role === "admin"} />

      <nav className="card divide-y divide-border">
        <Row href="/bienvenida" icon={<SlidersHorizontal size={20} />} title={p.rows.goalTitle} desc={p.rows.goalDesc} />
        <Row href="/crear-clave" icon={<KeyRound size={20} />} title={p.rows.passwordTitle} desc={p.rows.passwordDesc} />
        <Row href="/perfil/privacidad" icon={<Shield size={20} />} title={p.rows.privacyTitle} desc={p.rows.privacyDesc} />
        {user.role === "admin" && <Row href="/admin" icon={<Users size={20} />} title={p.rows.adminTitle} desc={p.rows.adminDesc} />}
      </nav>

      <form action={logout}>
        <button className="flex w-full items-center justify-center gap-2 py-3 font-semibold text-ink-muted"><LogOut size={18} />{p.logout}</button>
      </form>
      <p className="text-center text-xs text-ink-muted">{t.common.medicalDisclaimer}</p>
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
