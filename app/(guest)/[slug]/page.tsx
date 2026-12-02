import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

async function Slug({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const t = await getTranslations("guest");
  return (
    <div className="flex flex-col items-center gap-2">
      <h1 className="text-2xl font-semibold">{slug}</h1>
      <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
    </div>
  );
}

export default function GuestPropertyPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return (
    <main className="flex min-h-screen items-center justify-center p-8">
      <Suspense fallback={null}>
        <Slug params={params} />
      </Suspense>
    </main>
  );
}
