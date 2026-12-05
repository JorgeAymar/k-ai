import type { Metadata } from "next";
import Link from "next/link";
import { SearchX } from "lucide-react";
import { getI18n } from "@/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.auth.notFound.metaTitle };
}

/** 404 de toda la app (rutas inexistentes y `notFound()`), en el idioma del usuario y con el estilo de K-AI. */
export default async function NotFound() {
  const { t } = await getI18n();
  const n = t.auth.notFound;
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-8 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-primary-soft text-primary-strong"><SearchX size={32} /></span>
      <p className="text-sm font-semibold tracking-wide text-ink-muted tabular">{n.code}</p>
      <h1 className="font-display text-2xl font-bold">{n.title}</h1>
      <p className="text-ink-muted">{n.body}</p>
      <Link href="/" className="btn-primary mt-2 w-full max-w-xs">{n.back}</Link>
    </main>
  );
}
