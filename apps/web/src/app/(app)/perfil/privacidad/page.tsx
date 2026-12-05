import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { ArrowLeft, Download, FileText, ShieldCheck, Smartphone } from "lucide-react";
import { db, authSchema } from "@/lib/db";
import { currentSessionHash, requireUser } from "@/lib/session";
import { getI18n } from "@/i18n/server";
import { fmt } from "@/i18n/locales";
import { Retention, SessionButtons, DeleteAccount } from "./client";

type PrivacyT = Awaited<ReturnType<typeof getI18n>>["t"]["profile"]["privacy"];

function device(ua: string | null, t: PrivacyT) {
  if (!ua) return t.device;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : t.device;
  const br = /CriOS|Chrome/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : /Firefox/.test(ua) ? "Firefox" : t.browser;
  return `${os} · ${br}`;
}
function ago(d: Date, t: PrivacyT) {
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  return m < 15 ? t.activeNow : m < 60 * 24 ? fmt(t.hoursAgo, { n: Math.round(m / 60) || 1 }) : fmt(t.daysAgo, { n: Math.round(m / 1440) });
}

export default async function Privacidad() {
  const user = await requireUser();
  const current = await currentSessionHash();
  const { t: all, date } = await getI18n();
  const t = all.profile.privacy;
  const list = await db.select().from(authSchema.sessions).where(eq(authSchema.sessions.userId, user.id)).orderBy(desc(authSchema.sessions.lastSeenAt));
  return (
    <main className="space-y-6 px-5 pb-8 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <header className="flex items-center gap-2">
        <Link href="/perfil" aria-label={all.common.back} className="-ml-2 grid size-11 place-items-center"><ArrowLeft /></Link>
        <h1 className="font-display text-xl font-bold">{t.title}</h1>
      </header>

      <div className="flex gap-3 rounded-2xl bg-secondary-soft p-4 text-secondary">
        <ShieldCheck className="shrink-0" />
        <p className="text-sm"><b>{t.bannerStrong}</b> {t.bannerText}</p>
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-ink-muted">{t.photos}</h2>
        <Retention value={user.photoRetention} />
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-ink-muted">{t.sessions}</h2>
        <div className="card divide-y divide-border">
          {list.map((s) => (
            <div key={s.id} className="flex items-center gap-3 p-4">
              <Smartphone size={20} className="text-ink-muted" />
              <span className="flex-1"><b className="block text-sm">{device(s.userAgent, t)}</b><span className="text-xs text-ink-muted">{ago(s.lastSeenAt, t)}</span></span>
              {s.tokenHash === current && <span className="chip bg-primary-soft text-primary-strong">{t.thisDevice}</span>}
            </div>
          ))}
        </div>
        <SessionButtons hasOthers={list.length > 1} />
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-ink-muted">{t.yourData}</h2>
        <div className="card divide-y divide-border">
          <a href="/api/export" className="flex items-center gap-3 p-4">
            <Download size={20} className="text-ink-muted" />
            <span className="flex-1"><b className="block text-sm">{t.exportTitle}</b><span className="text-xs text-ink-muted">{t.exportDesc}</span></span>
          </a>
          <Link href="/privacidad" className="flex items-center gap-3 p-4">
            <FileText size={20} className="text-ink-muted" />
            <span className="flex-1"><b className="block text-sm">{t.consentTitle}</b><span className="text-xs text-ink-muted">
              {fmt(t.consentInfo, { version: user.consentVersion ?? "—", date: user.consentAt ? date(user.consentAt, { dateStyle: "short" }) : "—" })}</span></span>
          </Link>
        </div>
      </section>

      <DeleteAccount />
    </main>
  );
}
