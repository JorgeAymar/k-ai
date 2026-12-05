import type { Metadata, Viewport } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { I18nProvider } from "@/i18n/client";
import { getI18n } from "@/i18n/server";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"], weight: ["600", "700", "800"] });

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return {
    title: "K-AI",
    description: t.auth.meta.description,
    applicationName: "K-AI",
    appleWebApp: { capable: true, title: "K-AI", statusBarStyle: "default" },
    formatDetection: { telephone: false },
    robots: { index: false, follow: false }, // app privada por invitación
  };
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover", // respeta el notch con env(safe-area-inset-*)
  themeColor: "#F6F8F2",
  interactiveWidget: "resizes-content",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const { locale, t } = await getI18n();
  return (
    <html lang={locale} className={`${inter.variable} ${jakarta.variable} h-full antialiased`}>
      <body className="min-h-full" suppressHydrationWarning>
        <div className="app-shell mx-auto min-h-dvh max-w-[480px]">
          <I18nProvider locale={locale} t={t}>{children}</I18nProvider>
        </div>
      </body>
    </html>
  );
}
