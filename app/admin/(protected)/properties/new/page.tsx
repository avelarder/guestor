import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireAdmin } from "@/lib/auth";
import { PropertyForm } from "@/modules/properties/ui/property-form";

async function NewPropertyContent() {
  await connection();
  await requireAdmin();
  const t = await getTranslations("properties");
  const timeZones = Intl.supportedValuesOf("timeZone");
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold">{t("createTitle")}</h1>
      <p className="text-muted-foreground mt-1 text-sm">
        {t("createDescription")}
      </p>
      <PropertyForm timeZones={timeZones} />
    </div>
  );
}

export default function NewPropertyPage() {
  return (
    <main className="flex min-h-screen flex-col items-center p-6">
      <Suspense fallback={null}>
        <NewPropertyContent />
      </Suspense>
    </main>
  );
}
