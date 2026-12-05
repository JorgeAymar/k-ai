import Link from "next/link";
import { desc } from "drizzle-orm";
import { ArrowLeft } from "lucide-react";
import { db, authSchema } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { InviteCreator, InviteRow, UserRow } from "./client";

export default async function Admin() {
  const admin = await requireAdmin();
  const [us, inv] = await Promise.all([
    db.select({ id: authSchema.users.id, email: authSchema.users.email, name: authSchema.users.name, role: authSchema.users.role,
      status: authSchema.users.status, lastLoginAt: authSchema.users.lastLoginAt, createdAt: authSchema.users.createdAt })
      .from(authSchema.users).orderBy(desc(authSchema.users.createdAt)),
    db.select().from(authSchema.invites).orderBy(desc(authSchema.invites.createdAt)).limit(50),
  ]);
  const now = Date.now();
  const state = (i: typeof inv[number]) => i.usedAt ? "used" : i.revokedAt ? "revoked" : i.expiresAt.getTime() < now ? "expired" : "pending";
  const emailOf = new Map(us.map((u) => [u.id, u.email]));
  return (
    <main className="space-y-6 px-5 pb-8 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <header className="flex items-center gap-2">
        <Link href="/perfil" aria-label="Atrás" className="-ml-2 grid size-10 place-items-center"><ArrowLeft /></Link>
        <h1 className="font-display text-xl font-bold">Administración</h1>
      </header>

      <InviteCreator />

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-ink-muted">Personas con acceso ({us.filter((u) => u.status === "active").length})</h2>
        <div className="card divide-y divide-border">
          {us.map((u) => <UserRow key={u.id} u={{ ...u, lastLoginAt: u.lastLoginAt?.toISOString() ?? null }} self={u.id === admin.id} />)}
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-ink-muted">Invitaciones</h2>
        {inv.length === 0 ? <p className="text-sm text-ink-muted">Aún no has creado invitaciones.</p> : (
          <div className="card divide-y divide-border">
            {inv.map((i) => <InviteRow key={i.id} i={{ id: i.id, note: i.note, email: i.email, state: state(i),
              expiresAt: i.expiresAt.toISOString(), usedBy: i.usedBy ? emailOf.get(i.usedBy) ?? null : null }} />)}
          </div>
        )}
      </section>
    </main>
  );
}
