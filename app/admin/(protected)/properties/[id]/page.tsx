import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireAdmin } from "@/lib/auth";
import { countPendingReview } from "@/modules/media/repo";
import { countOpenUnanswered } from "@/modules/unanswered/repo";
import { getOwnProperty } from "@/modules/properties/repo";
import { DeletePropertyDialog } from "@/modules/properties/ui/delete-property-dialog";
import { PropertyForm } from "@/modules/properties/ui/property-form";
import { WifiPasswordField } from "@/modules/properties/ui/wifi-password-field";
import { QrKitLinks } from "@/modules/qr-kit/ui/qr-kit-links";

async function EditPropertyContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await connection();
  await requireAdmin();
  const property = await getOwnProperty(id);
  if (!property) notFound();
  const t = await getTranslations("properties");
  const tSections = await getTranslations("sections");
  const tKnowledge = await getTranslations("knowledge");
  const tStays = await getTranslations("stays");
  const tMedia = await getTranslations("media");
  const tUnanswered = await getTranslations("unanswered");
  const pendingReview = await countPendingReview(property.id);
  const openUnanswered = await countOpenUnanswered(property.id);
  const timeZones = Intl.supportedValuesOf("timeZone");
  if (!timeZones.includes(property.timezone)) {
    timeZones.push(property.timezone);
  }
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold">{t("editTitle")}</h1>
      <p className="text-muted-foreground mt-1 text-sm">{property.name}</p>
      <div className="mt-4 flex items-center gap-4">
        <Link
          href={`/admin/properties/${property.id}/sections`}
          className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
        >
          {tSections("title")}
        </Link>
        <Link
          href={`/admin/properties/${property.id}/knowledge`}
          className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
        >
          {tKnowledge("title")}
        </Link>
        <Link
          href={`/admin/properties/${property.id}/stays`}
          className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
        >
          {tStays("title")}
        </Link>
        <Link
          href={`/admin/properties/${property.id}/media/review`}
          className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
        >
          {tMedia("reviewLink", { count: pendingReview })}
        </Link>
        <Link
          href={`/admin/properties/${property.id}/unanswered`}
          className="inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
        >
          {tUnanswered("linkWithCount", { count: openUnanswered })}
        </Link>
      </div>
      <PropertyForm property={property} timeZones={timeZones} />
      <WifiPasswordField
        propertyId={property.id}
        hasPassword={property.hasWifiPassword}
      />
      <QrKitLinks propertyId={property.id} />
      <DeletePropertyDialog
        propertyId={property.id}
        propertyName={property.name}
      />
    </div>
  );
}

export default function EditPropertyPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center p-6">
      <Suspense fallback={null}>
        <EditPropertyContent params={params} />
      </Suspense>
    </main>
  );
}
