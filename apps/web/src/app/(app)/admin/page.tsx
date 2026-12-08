import Link from "next/link";
import { desc } from "drizzle-orm";
import { Activity, ChevronRight } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { db, authSchema } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/locales";
import { backupCodeEnabled } from "@/lib/login-code";
import { lockStates } from "@/lib/login-lock";
import { PersonAuthorizer, UserRow } from "./client";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: `${t.profile.admin.title} · K-AI` };
}

export default async function Admin() {
  const admin = await requireAdmin();
  const { t } = await getI18n();
  const a = t.profile.admin;
  const us = await (
    db.select({ id: authSchema.users.id, email: authSchema.users.email, name: authSchema.users.name, role: authSchema.users.role,
      status: authSchema.users.status, lastLoginAt: authSchema.users.lastLoginAt, createdAt: authSchema.users.createdAt, lockedUntil: authSchema.users.lockedUntil })
      .from(authSchema.users).orderBy(desc(authSchema.users.createdAt)));
  const lockOf = await lockStates();
  return (
    <main className="space-y-6 px-5 pb-8 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <PageHeader back="/perfil" backLabel={t.common.back} title={a.title} />

      <Link href="/admin/actividad" className="card flex min-h-16 items-center gap-4 p-4">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-bg text-ink"><Activity size={20} /></span>
        <span className="min-w-0 flex-1"><b className="block text-sm">{t.profile.activity.title}</b><span className="text-xs text-ink-muted">{t.profile.activity.desc}</span></span>
        <ChevronRight size={18} className="text-ink-muted" />
      </Link>

      <PersonAuthorizer />

      <section className="space-y-2">
        <h2 className="section-title">{fmt(a.people, { n: us.filter((u) => u.status === "active").length })}</h2>
        <div className="space-y-2">
          {us.map((u) => <UserRow key={u.id} u={{ id: u.id, email: u.email, name: u.name, role: u.role, status: u.status, lastLoginAt: u.lastLoginAt?.toISOString() ?? null, lock: lockOf(u) }} self={u.id === admin.id} backup={backupCodeEnabled()} />)}
        </div>
      </section>
    </main>
  );
}
