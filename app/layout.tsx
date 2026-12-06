import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";

import type { Locale } from "@/modules/i18n/locales";
import { DocumentLang } from "@/modules/i18n/ui/document-lang";
import { LanguageSwitcher } from "@/modules/i18n/ui/language-switcher";

import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("common");
  return {
    title: t("appName"),
    description: t("description"),
  };
}

async function HtmlLang() {
  const locale = await getLocale();
  return (
    <script
      dangerouslySetInnerHTML={{
        __html: `document.documentElement.lang=${JSON.stringify(locale)}`,
      }}
    />
  );
}

async function Header() {
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("languageSwitcher");
  return (
    <header className="absolute inset-x-0 top-0 z-10 flex justify-end p-4">
      <LanguageSwitcher locale={locale} label={t("label")} />
    </header>
  );
}

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col">
        <Suspense fallback={null}>
          <Header />
          {children}
          <Suspense fallback={null}>
            <LangSync />
          </Suspense>
          <HtmlLang />
        </Suspense>
      </body>
    </html>
  );
}

async function LangSync() {
  return <DocumentLang locale={await getLocale()} />;
}
