import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireAdmin } from "@/lib/auth";
import { getOwnKnowledgeItem } from "@/modules/knowledge/repo";
import { DeleteKnowledgeDialog } from "@/modules/knowledge/ui/delete-knowledge-dialog";
import { KnowledgeForm } from "@/modules/knowledge/ui/knowledge-form";
import { getOwnProperty } from "@/modules/properties/repo";
import { listOwnSections } from "@/modules/sections/repo";

async function EditKnowledgeContent({
  params,
}: {
  params: Promise<{ id: string; itemId: string }>;
}) {
  const { id, itemId } = await params;
  await connection();
  await requireAdmin();
  const property = await getOwnProperty(id);
  if (!property) notFound();
  const item = await getOwnKnowledgeItem(property.id, itemId);
  if (!item) notFound();
  const sections = await listOwnSections(property.id);
  const t = await getTranslations("knowledge");
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold">{t("editTitle")}</h1>
      <p className="text-muted-foreground mt-1 text-sm">
        {property.name} · {item.title}
      </p>
      <KnowledgeForm
        propertyId={property.id}
        sections={sections}
        type={item.type}
        item={item}
      />
      <DeleteKnowledgeDialog
        propertyId={property.id}
        itemId={item.id}
        itemTitle={item.title}
      />
    </div>
  );
}

export default function EditKnowledgePage({
  params,
}: {
  params: Promise<{ id: string; itemId: string }>;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center p-6">
      <Suspense fallback={null}>
        <EditKnowledgeContent params={params} />
      </Suspense>
    </main>
  );
}
