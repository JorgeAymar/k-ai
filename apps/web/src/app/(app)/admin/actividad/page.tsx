import Link from "next/link";
import { asc } from "drizzle-orm";
import { Download, ScrollText } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";
import { db, authSchema } from "@/lib/db";
import { requireAdmin } from "@/lib/session";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/locales";
import { activityRows, filterQuery, PAGE_SIZE, parseFilters } from "@/lib/activity";
import { AUDIT_GROUPS, OUTCOMES } from "@/lib/audit-actions";

const OUTCOME_CLS: Record<string, string> = {
  ok: "bg-success-soft text-success", error: "bg-danger-soft text-danger", denied: "bg-warn-soft text-warn",
};

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: `${t.profile.activity.title} · K-AI` };
}

export default async function Activity({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const admin = await requireAdmin();
  const f = parseFilters(await searchParams);
  const { t, date } = await getI18n();
  const a = t.profile.activity;
  const [found, people] = await Promise.all([
    activityRows(f, PAGE_SIZE + 1, (f.page - 1) * PAGE_SIZE),
    db.select({ id: authSchema.users.id, email: authSchema.users.email }).from(authSchema.users).orderBy(asc(authSchema.users.email)),
  ]);
  const rows = found.slice(0, PAGE_SIZE);
  const emailOf = new Map(people.map((p) => [p.id, p.email]));
  const name = (action: string) => (a.actions as Record<string, string>)[action] ?? action;
  return (
    <main className="space-y-4 px-5 pb-8 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <PageHeader back="/admin" backLabel={t.common.back} title={a.title}>
        <a href={`/api/admin/activity${filterQuery(f)}`} download className="icon-btn" aria-label={a.csv}><Download size={20} /></a>
      </PageHeader>

      {/* Formulario GET: los filtros quedan en la URL y funciona sin JavaScript. */}
      <details className="card p-4" open={!!(f.group || f.outcome || f.user || f.q)}>
      <summary className="flex min-h-11 cursor-pointer items-center font-semibold">{a.filter}</summary>
      <form key={filterQuery(f)} className="mt-2 space-y-2" action="/admin/actividad">
        <div className="space-y-2">
          <select name="group" defaultValue={f.group ?? ""} aria-label={a.group} className="input">
            <option value="">{a.allGroups}</option>
            {Object.keys(AUDIT_GROUPS).map((g) => <option key={g} value={g}>{a.groups[g as keyof typeof AUDIT_GROUPS]}</option>)}
          </select>
          <select name="outcome" defaultValue={f.outcome ?? ""} aria-label={a.outcome} className="input">
            <option value="">{a.allOutcomes}</option>
            {OUTCOMES.map((o) => <option key={o} value={o}>{a.outcomes[o]}</option>)}
          </select>
        </div>
        <select name="user" defaultValue={f.user ?? ""} aria-label={a.user} className="input">
          <option value="">{a.allUsers}</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.email}</option>)}
        </select>
        <input name="q" defaultValue={f.q ?? ""} aria-label={a.requestId} placeholder={a.searchPlaceholder} maxLength={64} className="input font-mono" />
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,7rem),1fr))] gap-2">
          <Link href="/admin/actividad" className="btn-secondary text-sm">{a.clear}</Link>
          <button className="btn-primary min-h-12 text-sm">{a.filter}</button>
        </div>
      </form>
      </details>

      <p className="text-xs text-ink-muted">{fmt(a.timezone, { tz: admin.timezone })}</p>
      {rows.length === 0 ? (
        <EmptyState icon={<ScrollText size={28} />} title={a.empty}>
          <Link href="/admin/actividad" className="btn-secondary mt-2 text-sm">{a.clear}</Link>
        </EmptyState>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id} className="card space-y-1 p-4">
              <div className="flex flex-wrap items-start gap-2">
                <b className="min-w-0 flex-1 text-sm">{name(r.action)}</b>
                <span className={`chip ${OUTCOME_CLS[r.outcome] ?? "bg-bg text-ink-muted"}`}>{a.outcomes[r.outcome as "ok"] ?? r.outcome}</span>
              </div>
              <p className="tabular break-words text-xs text-ink-muted">
                {date(r.at, { dateStyle: "short", timeStyle: "medium", timeZone: admin.timezone })}
                {" · "}{r.email ?? (r.actorId ? a.deletedUser : r.source === "web" ? a.anonymous : a.sources[r.source as "cron"])}
              </p>
              {(r.target || r.meta) && (
                <p className="break-all text-xs text-ink-muted">
                  {[r.target && (emailOf.get(r.target) ?? r.target), ...Object.entries(r.meta ?? {}).map(([k, v]) => `${(a.metaKeys as Record<string, string>)[k] ?? k}: ${v}`)].filter(Boolean).join(" · ")}
                </p>
              )}
              {r.requestId && (
                <Link href={`/admin/actividad?q=${encodeURIComponent(r.requestId)}`} className="flex min-h-11 items-center break-all font-mono text-xs text-primary-strong">{r.requestId}</Link>
              )}
            </li>
          ))}
        </ul>
      )}

      <nav aria-label={a.pagination} className="flex flex-wrap items-center justify-between gap-2">
        {f.page > 1 ? <Link href={`/admin/actividad${filterQuery(f, f.page - 1)}`} className="btn-secondary text-sm">{a.newer}</Link> : <span />}
        <span className="text-xs text-ink-muted">{fmt(a.page, { n: f.page })}</span>
        {found.length > PAGE_SIZE ? <Link href={`/admin/actividad${filterQuery(f, f.page + 1)}`} className="btn-secondary text-sm">{a.older}</Link> : <span />}
      </nav>
    </main>
  );
}
