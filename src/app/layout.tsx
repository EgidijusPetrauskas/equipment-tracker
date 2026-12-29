import type { Metadata } from "next";
import { Suspense } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import { AppShell } from "@/components/app-shell";
import { TooltipProvider } from "@/components/ui/tooltip";
import { I18nProvider } from "@/i18n/client";
import { getI18n } from "@/i18n/server";
import { getCurrentUser } from "@/lib/session";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-sans",
  subsets: ["latin", "latin-ext"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin", "latin-ext"],
});

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return { title: t.app.name, description: t.app.description };
}

async function LocalizedDocument({ children }: { children: React.ReactNode }) {
  const [{ locale, timeZone }, user] = await Promise.all([getI18n(), getCurrentUser()]);
  return (
    <html
      lang={locale}
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <I18nProvider locale={locale} timeZone={timeZone}>
          <TooltipProvider>
            <AppShell user={user}>{children}</AppShell>
          </TooltipProvider>
        </I18nProvider>
      </body>
    </html>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  // The page language comes from the request, so the whole document waits for it.
  return (
    <Suspense fallback={null}>
      <LocalizedDocument>{children}</LocalizedDocument>
    </Suspense>
  );
}
