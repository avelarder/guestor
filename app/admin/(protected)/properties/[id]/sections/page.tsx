import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireAdmin } from "@/lib/auth";
import { getOwnProperty } from "@/modules/properties/repo";
import { listOwnSections } from "@/modules/sections/repo";
import { SectionList } from "@/modules/sections/ui/section-list";

async function SectionsContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await connection();
  await requireAdmin();
  const property = await getOwnProperty(id);
  if (!property) notFound();
  const sections = await listOwnSections(property.id);
  const t = await getTranslations("sections");
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground mt-1 text-sm">{property.name}</p>
      <SectionList propertyId={property.id} sections={sections} />
    </div>
  );
}

export default function SectionsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center p-6">
      <Suspense fallback={null}>
        <SectionsContent params={params} />
      </Suspense>
    </main>
  );
}
