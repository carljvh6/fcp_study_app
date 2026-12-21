import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { Suspense } from "react";
import { AppearanceSync } from "@/components/appearance/AppearanceSync";
import { AuthGate } from "@/components/auth/AuthGate";
import { UserMenu, UserMenuFallback } from "@/components/auth/UserMenu";
import { AppTitle, AppTitleFallback } from "@/components/AppTitle";
import { StudyServices } from "@/components/StudyServices";
import { FreshVersion } from "@/components/FreshVersion";
import { ServiceWorker } from "@/components/ServiceWorker";
import { TabNav, TabNavFallback } from "@/components/TabNav";
import { APPEARANCE_SCRIPT } from "@/lib/appearance-script";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "FCP Study Buddy",
    template: "%s · FCP Study Buddy",
  },
  description: "Study and revision for the CMSA FCP(SA) examinations",
  applicationName: "FCP Study Buddy",
  appleWebApp: { capable: true, title: "FCP Study", statusBarStyle: "black-translucent" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#09090b" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en-ZA"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      // The appearance script below adds the dark class and text size before React hydrates.
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
        <ServiceWorker />
        <AppearanceSync />
        <AuthGate>
          <StudyServices>
            <Suspense>
              <FreshVersion />
            </Suspense>
            <header data-site-header className="sticky top-0 z-10 border-b border-zinc-200 bg-white/90 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/90">
              <div className="mx-auto max-w-6xl px-4 pt-3 sm:px-6">
                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <Suspense fallback={<AppTitleFallback />}>
                    <AppTitle />
                  </Suspense>
                  <Suspense fallback={<UserMenuFallback />}>
                    <UserMenu />
                  </Suspense>
                </div>
                <div className="mt-2">
                  <Suspense fallback={<TabNavFallback />}>
                    <TabNav />
                  </Suspense>
                </div>
              </div>
            </header>
            {/* Each section's layout adds the <main> (and, outside Part II topics, the topics bar). */}
            <div className="flex w-full flex-1">{children}</div>
          </StudyServices>
        </AuthGate>
      </body>
    </html>
  );
}
