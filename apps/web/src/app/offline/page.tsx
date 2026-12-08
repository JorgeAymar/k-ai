import { WifiOff } from "lucide-react";
import { getI18n } from "@/i18n/server";

export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: `${t.auth.offline.title} · K-AI` };
}

export default async function Offline() {
  const { t } = await getI18n();
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-8 text-center">
      <WifiOff size={40} className="text-primary-strong" />
      <h1 className="title">{t.auth.offline.title}</h1>
      <p className="text-ink-muted">{t.auth.offline.body}</p>
      <a href="/" className="btn-primary mt-2">{t.common.retry}</a>
    </main>
  );
}
