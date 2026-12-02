import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

async function AdminContent() {
  const t = await getTranslations("admin");
  return <h1 className="text-2xl font-semibold">{t("title")}</h1>;
}

export default function AdminPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-8">
      <Suspense fallback={null}>
        <AdminContent />
      </Suspense>
    </main>
  );
}
