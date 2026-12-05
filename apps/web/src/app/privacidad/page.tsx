import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getI18n } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.auth.privacy.metaTitle };
}

export default async function Politica() {
  const { t } = await getI18n();
  const p = t.auth.privacy;
  return (
    <main className="space-y-5 px-6 pb-10 pt-[max(env(safe-area-inset-top),1.25rem)] text-[15px] leading-relaxed">
      <header className="flex items-center gap-2">
        <Link href="/" aria-label={t.common.back} className="-ml-2 grid size-10 place-items-center"><ArrowLeft /></Link>
        <h1 className="font-display text-xl font-bold">{p.title}</h1>
      </header>
      <p className="text-sm text-ink-muted">{p.version}</p>
      {Object.entries(p.sections).map(([k, s]) => <Sec key={k} t={s.t}>{s.b}</Sec>)}
    </main>
  );
}

function Sec({ t, children }: { t: string; children: React.ReactNode }) {
  return <section><h2 className="mb-1 font-display text-base font-bold">{t}</h2><p className="text-ink-muted">{children}</p></section>;
}
