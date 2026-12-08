import type { Metadata, Viewport } from "next";
import { Inter, Inter_Tight } from "next/font/google";
import "./globals.css";
import { I18nProvider } from "@/i18n/client";
import { getI18n } from "@/i18n/server";
import { EnvBadge } from "@/components/env-badge";
import { Toaster } from "@/components/toast";
import { THEME_BG } from "@/lib/theme";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const interTight = Inter_Tight({ variable: "--font-inter-tight", subsets: ["latin"] });

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return {
    title: "K-AI",
    description: t.auth.meta.description,
    applicationName: "K-AI",
    appleWebApp: { capable: true, title: "K-AI", statusBarStyle: "default" },
    icons: { apple: "/icons/apple-touch-icon.png" }, // iOS no usa el manifiesto para el ícono de la pantalla de inicio
    formatDetection: { telephone: false },
    robots: { index: false, follow: false }, // app privada, solo personas autorizadas
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1, // sin maximumScale: se permite el zoom con los dedos (accesibilidad); los campos usan 16px y iOS no hace zoom al enfocarlos
  viewportFit: "cover", // respeta el notch con env(safe-area-inset-*)
  themeColor: THEME_BG,
  interactiveWidget: "resizes-content",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const { locale, t } = await getI18n();
  return (
    <html lang={locale} className={`${inter.variable} ${interTight.variable} h-full antialiased`}>
      <body className="min-h-full" suppressHydrationWarning>
        <div className="app-shell mx-auto min-h-dvh max-w-[480px]">
          <I18nProvider locale={locale} t={t}>
          <EnvBadge /><Toaster />{children}</I18nProvider>
        </div>
      </body>
    </html>
  );
}
