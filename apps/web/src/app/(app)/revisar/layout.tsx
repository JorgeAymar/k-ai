import { getI18n } from "@/i18n/server";

/** Título de la pestaña (la página es de cliente y no puede declararlo). */
export async function generateMetadata() {
  const { t } = await getI18n();
  return { title: `${t.common.pages.review} · K-AI` };
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
