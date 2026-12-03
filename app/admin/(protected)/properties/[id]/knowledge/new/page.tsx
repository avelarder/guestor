import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireAdmin } from "@/lib/auth";
import { KnowledgeForm } from "@/modules/knowledge/ui/knowledge-form";
import { TypeChooser } from "@/modules/knowledge/ui/type-chooser";
import { KNOWLEDGE_TYPES, type KnowledgeType } from "@/modules/knowledge/types";
import { getOwnProperty } from "@/modules/properties/repo";
import { listOwnSections } from "@/modules/sections/repo";

function isKnowledgeType(value: string | undefined): value is KnowledgeType {
  return (
    value !== undefined &&
    (KNOWLEDGE_TYPES as readonly string[]).includes(value)
  );
}

async function NewKnowledgeContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ type?: string }>;
}) {
  const [{ id }, { type }] = await Promise.all([params, searchParams]);
  await connection();
  await requireAdmin();
  const property = await getOwnProperty(id);
  if (!property) notFound();
  const t = await getTranslations("knowledge");
  if (!isKnowledgeType(type)) {
    return (
      <div className="w-full max-w-sm">
        <h1 className="text-2xl font-semibold">{t("newTitle")}</h1>
        <p className="text-muted-foreground mt-1 text-sm">{property.name}</p>
        <TypeChooser propertyId={property.id} />
      </div>
    );
  }
  const sections = await listOwnSections(property.id);
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold">{t("newTitle")}</h1>
      <p className="text-muted-foreground mt-1 text-sm">
        {property.name} · {t(`types.${type}`)}
      </p>
      <KnowledgeForm propertyId={property.id} sections={sections} type={type} />
    </div>
  );
}

export default function NewKnowledgePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ type?: string }>;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center p-6">
      <Suspense fallback={null}>
        <NewKnowledgeContent params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
