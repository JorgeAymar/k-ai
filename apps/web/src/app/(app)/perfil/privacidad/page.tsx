import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { ArrowLeft, Download, FileText, ShieldCheck, Smartphone } from "lucide-react";
import { db, authSchema } from "@/lib/db";
import { currentSessionHash, requireUser } from "@/lib/session";
import { Retention, SessionButtons, DeleteAccount } from "./client";

function device(ua: string | null) {
  if (!ua) return "Dispositivo";
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "Dispositivo";
  const br = /CriOS|Chrome/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : /Firefox/.test(ua) ? "Firefox" : "Navegador";
  return `${os} · ${br}`;
}
function ago(d: Date) {
  const m = Math.round((Date.now() - d.getTime()) / 60000);
  return m < 15 ? "activa ahora" : m < 60 * 24 ? `hace ${Math.round(m / 60) || 1} h` : `hace ${Math.round(m / 1440)} días`;
}

export default async function Privacidad() {
  const user = await requireUser();
  const current = await currentSessionHash();
  const list = await db.select().from(authSchema.sessions).where(eq(authSchema.sessions.userId, user.id)).orderBy(desc(authSchema.sessions.lastSeenAt));
  return (
    <main className="space-y-6 px-5 pb-8 pt-[max(env(safe-area-inset-top),1.25rem)]">
      <header className="flex items-center gap-2">
        <Link href="/perfil" aria-label="Atrás" className="-ml-2 grid size-10 place-items-center"><ArrowLeft /></Link>
        <h1 className="font-display text-xl font-bold">Privacidad y datos</h1>
      </header>

      <div className="flex gap-3 rounded-2xl bg-secondary-soft p-4 text-secondary">
        <ShieldCheck className="shrink-0" />
        <p className="text-sm"><b>Tu IA es privada.</b> Las fotos se analizan en nuestro servidor, sin enviarlas a terceros. Solo tú puedes verlas.</p>
      </div>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-ink-muted">Fotos</h2>
        <Retention value={user.photoRetention} />
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-ink-muted">Sesiones activas</h2>
        <div className="card divide-y divide-border">
          {list.map((s) => (
            <div key={s.id} className="flex items-center gap-3 p-4">
              <Smartphone size={20} className="text-ink-muted" />
              <span className="flex-1"><b className="block text-sm">{device(s.userAgent)}</b><span className="text-xs text-ink-muted">{ago(s.lastSeenAt)}</span></span>
              {s.tokenHash === current && <span className="chip bg-primary-soft text-primary-strong">Este dispositivo</span>}
            </div>
          ))}
        </div>
        <SessionButtons hasOthers={list.length > 1} />
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-ink-muted">Tus datos</h2>
        <div className="card divide-y divide-border">
          <a href="/api/export" className="flex items-center gap-3 p-4">
            <Download size={20} className="text-ink-muted" />
            <span className="flex-1"><b className="block text-sm">Exportar mis datos</b><span className="text-xs text-ink-muted">Perfil, pesos, comidas y metas en JSON</span></span>
          </a>
          <Link href="/privacidad" className="flex items-center gap-3 p-4">
            <FileText size={20} className="text-ink-muted" />
            <span className="flex-1"><b className="block text-sm">Consentimiento</b><span className="text-xs text-ink-muted">
              Versión {user.consentVersion ?? "—"} · aceptado el {user.consentAt?.toLocaleDateString("es-MX") ?? "—"}</span></span>
          </Link>
        </div>
      </section>

      <DeleteAccount />
    </main>
  );
}
