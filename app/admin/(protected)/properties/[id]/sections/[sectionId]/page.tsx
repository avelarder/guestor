import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireAdmin } from "@/lib/auth";
import { isMuxConfigured } from "@/lib/mux";
import { MediaUploader } from "@/modules/media/ui/media-uploader";
import { SectionMediaList } from "@/modules/media/ui/section-media-list";
import { getOwnProperty } from "@/modules/properties/repo";
import { getOwnSection } from "@/modules/sections/repo";
import { DeleteSectionDialog } from "@/modules/sections/ui/delete-section-dialog";
import { SectionForm } from "@/modules/sections/ui/section-form";

async function EditSectionContent({
  params,
}: {
  params: Promise<{ id: string; sectionId: string }>;
}) {
  const { id, sectionId } = await params;
  await connection();
  await requireAdmin();
  const property = await getOwnProperty(id);
  if (!property) notFound();
  const section = await getOwnSection(property.id, sectionId);
  if (!section) notFound();
  const t = await getTranslations("sections");
  const tMedia = await getTranslations("media");
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold">{t("editTitle")}</h1>
      <p className="text-muted-foreground mt-1 text-sm">
        {property.name} · {section.name}
      </p>
      <SectionForm propertyId={property.id} section={section} />
      <div className="mt-8 space-y-3">
        <h2 className="text-lg font-semibold">{tMedia("title")}</h2>
        <MediaUploader
          propertyId={property.id}
          sectionId={section.id}
          videoEnabled={isMuxConfigured()}
        />
        <SectionMediaList propertyId={property.id} sectionId={section.id} />
      </div>
      <DeleteSectionDialog
        propertyId={property.id}
        sectionId={section.id}
        sectionName={section.name}
      />
    </div>
  );
}

export default function EditSectionPage({
  params,
}: {
  params: Promise<{ id: string; sectionId: string }>;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center p-6">
      <Suspense fallback={null}>
        <EditSectionContent params={params} />
      </Suspense>
    </main>
  );
}
