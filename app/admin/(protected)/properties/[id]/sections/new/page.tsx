import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireAdmin } from "@/lib/auth";
import { getOwnProperty } from "@/modules/properties/repo";
import type { SectionKind } from "@/modules/sections/schema";
import { SectionForm } from "@/modules/sections/ui/section-form";

async function NewSectionContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ kind?: string }>;
}) {
  const [{ id }, { kind }] = await Promise.all([params, searchParams]);
  await connection();
  await requireAdmin();
  const property = await getOwnProperty(id);
  if (!property) notFound();
  const initialKind: SectionKind | undefined =
    kind === "inside" || kind === "outside" ? kind : undefined;
  const t = await getTranslations("sections");
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold">{t("newTitle")}</h1>
      <p className="text-muted-foreground mt-1 text-sm">{property.name}</p>
      <SectionForm propertyId={property.id} initialKind={initialKind} />
    </div>
  );
}

export default function NewSectionPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ kind?: string }>;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center p-6">
      <Suspense fallback={null}>
        <NewSectionContent params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
