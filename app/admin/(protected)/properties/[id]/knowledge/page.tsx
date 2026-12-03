import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireAdmin } from "@/lib/auth";
import { listOwnKnowledgeItems } from "@/modules/knowledge/repo";
import { KnowledgeList } from "@/modules/knowledge/ui/knowledge-list";
import { getOwnProperty } from "@/modules/properties/repo";
import { listOwnSections } from "@/modules/sections/repo";

async function KnowledgeContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await connection();
  await requireAdmin();
  const property = await getOwnProperty(id);
  if (!property) notFound();
  const [sections, items] = await Promise.all([
    listOwnSections(property.id),
    listOwnKnowledgeItems(property.id),
  ]);
  const t = await getTranslations("knowledge");
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground mt-1 text-sm">{property.name}</p>
      <KnowledgeList
        propertyId={property.id}
        sections={sections}
        items={items}
      />
    </div>
  );
}

export default function KnowledgePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center p-6">
      <Suspense fallback={null}>
        <KnowledgeContent params={params} />
      </Suspense>
    </main>
  );
}
