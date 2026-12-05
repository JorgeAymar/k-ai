import type { Metadata } from "next";
import Link from "next/link";
import { MailX } from "lucide-react";
import { getI18n } from "@/i18n/server";
import { unsubscribe } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.auth.unsubscribe.metaTitle };
}

export default async function Baja({ searchParams }: PageProps<"/baja">) {
  const sp = await searchParams;
  const { t: dict } = await getI18n();
  const u = dict.auth.unsubscribe;
  const t = typeof sp.t === "string" ? sp.t : "";
  const estado = sp.estado;
  const [title, body] = estado === "ok" ? [u.doneTitle, u.doneBody]
    : estado === "invalido" || !t ? [u.invalidTitle, u.invalidBody]
    : [u.confirmTitle, u.confirmBody];
  return (
    <main className="flex min-h-dvh flex-col justify-center gap-6 px-6">
      <div>
        <p className="font-display text-3xl font-extrabold text-primary">K-AI</p>
        <MailX className="mt-6 text-primary" size={32} />
        <h1 className="mt-2 font-display text-2xl font-bold">{title}</h1>
        <p className="mt-1 text-ink-muted">{body}</p>
      </div>
      {estado !== "ok" && estado !== "invalido" && t && (
        <form action={unsubscribe}>
          <input type="hidden" name="t" value={t} />
          <button className="btn-primary w-full">{u.button}</button>
        </form>
      )}
      <Link href="/" className="btn-secondary text-center">{u.goToApp}</Link>
    </main>
  );
}
