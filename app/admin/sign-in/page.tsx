import { NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { SignInForm } from "@/modules/admins/ui/sign-in-form";

type Props = {
  searchParams: Promise<{ error?: string; next?: string }>;
};

async function SignInContent({ searchParams }: Props) {
  const t = await getTranslations("auth");
  const { error, next } = await searchParams;
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground mt-1 text-sm">{t("subtitle")}</p>
      <NextIntlClientProvider>
        <SignInForm error={error} next={next} />
      </NextIntlClientProvider>
    </div>
  );
}

export default function SignInPage({ searchParams }: Props) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center p-6">
      <Suspense fallback={null}>
        <SignInContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
