import Link from "next/link";
import { ChevronRight, Shield, Sparkles, SlidersHorizontal, Users } from "lucide-react";
import { requireUser } from "@/lib/session";
import { svc } from "@/lib/svc";
import type { ProfileRes } from "@/lib/types";
import { LogoutButton } from "./logout-button";
import { vapidPublicKey } from "@/lib/push";
import { NameField } from "./name-field";
import { DailyEmailToggle } from "./daily-email";
import { PushToggle } from "./push-toggle";
import { LanguagePicker } from "./language";
import { Avatar } from "./avatar";
import { getI18n } from "@/i18n/server";
import { chatEnabled } from "@/lib/chat";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: `${t.profile.title} · K-AI` };
}

export default async function Perfil() {
  const user = await requireUser();
  const { profile, target, weight } = await svc<ProfileRes>(user, "profile", "/v1/profile");
  const { t, num } = await getI18n();
  const p = t.profile;
  const goals: Record<string, string> = p.goals;
  const initial = (user.name || user.email)[0]!.toUpperCase();
  return (
    <main className="space-y-6 px-5 pb-8 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <h1 className="title">{p.title}</h1>

      <div className="space-y-3">
        <section className="card flex flex-wrap items-center gap-4 p-5">
          <Avatar initial={initial} version={user.avatarUpdatedAt ? String(user.avatarUpdatedAt.getTime()) : null} />
          <div className="min-w-0 flex-[1_1_9rem]">
            <NameField name={user.name ?? ""} />
            <p className="break-words text-sm text-ink-muted">{user.email}</p>
            {user.role === "admin" && <span className="chip mt-1 bg-secondary-soft text-secondary">{p.adminBadge}</span>}
          </div>
        </section>

        {target && (
          <section className="card grid grid-cols-[repeat(auto-fit,minmax(min(100%,5rem),1fr))] gap-2 p-3 text-center">
            <div className="min-w-0 rounded-3xl bg-primary-soft p-3"><p className="font-display text-2xl font-semibold tabular">{num(target.kcal)}</p><p className="text-xs">{p.kcalPerDay}</p></div>
            <div className="min-w-0 rounded-3xl bg-bg p-3"><p className="font-display text-2xl font-semibold tabular">{weight ? num(weight.kg, 1) : "—"}</p><p className="text-xs text-ink-muted">{p.currentKg}</p></div>
            <div className="min-w-0 rounded-3xl bg-bg p-3"><p className="flex min-h-8 items-center justify-center font-display text-sm font-semibold leading-tight">{goals[profile?.goal ?? ""] ?? "—"}</p><p className="text-xs text-ink-muted">{p.goalLabel}</p></div>
          </section>
        )}
      </div>

      {chatEnabled() && (
        <nav aria-label={t.chat.menuTitle} className="card overflow-hidden">
          <Row href="/chat" icon={<Sparkles size={20} />} title={t.chat.menuTitle} desc={t.chat.menuDesc} />
        </nav>
      )}

      <section aria-labelledby="prefs-title" className="space-y-2">
        <h2 id="prefs-title" className="eyebrow px-2">{p.sections.preferences}</h2>
        <LanguagePicker />
        <DailyEmailToggle on={user.dailyEmail} admin={user.role === "admin"} />
        <PushToggle vapidKey={vapidPublicKey()} />
      </section>

      <section aria-labelledby="account-title" className="space-y-2">
        <h2 id="account-title" className="eyebrow px-2">{p.sections.account}</h2>
        <nav aria-label={p.sectionsNav} className="card divide-y divide-border overflow-hidden">
          <Row href="/bienvenida" icon={<SlidersHorizontal size={20} />} title={p.rows.goalTitle} desc={p.rows.goalDesc} />
          <Row href="/perfil/privacidad" icon={<Shield size={20} />} title={p.rows.privacyTitle} desc={p.rows.privacyDesc} />
          {user.role === "admin" && <Row href="/admin" icon={<Users size={20} />} title={p.rows.adminTitle} desc={p.rows.adminDesc} />}
        </nav>
        <LogoutButton label={p.logout} />
      </section>

      <p className="text-center text-xs text-ink-muted">{t.common.medicalDisclaimer}</p>
    </main>
  );
}

function Row({ href, icon, title, desc }: { href: string; icon: React.ReactNode; title: string; desc: string }) {
  return (
    <Link href={href} className="flex min-h-16 items-center gap-4 p-4">
      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-bg text-ink">{icon}</span>
      <span className="min-w-0 flex-1"><b className="block">{title}</b><span className="text-sm text-ink-muted">{desc}</span></span>
      <ChevronRight className="shrink-0 text-ink-muted" size={20} />
    </Link>
  );
}
