import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { Button } from "@/components/ui/button";

async function HomeContent() {
  const t = await getTranslations("home");
  return (
    <>
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <Button>{t("getStarted")}</Button>
    </>
  );
}

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-8">
      <Suspense fallback={null}>
        <HomeContent />
      </Suspense>
    </main>
  );
}
