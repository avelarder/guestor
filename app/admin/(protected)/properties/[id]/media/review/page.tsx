import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireAdmin } from "@/lib/auth";
import { ReviewQueue } from "@/modules/media/ui/review-queue";
import { getOwnProperty } from "@/modules/properties/repo";

async function ReviewContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection();
  await requireAdmin();
  const property = await getOwnProperty(id);
  if (!property) notFound();
  const t = await getTranslations("media");
  return (
    <div className="w-full max-w-sm">
      <Link
        href={`/admin/properties/${property.id}`}
        className="text-muted-foreground hover:text-foreground focus-visible:outline-ring mb-4 inline-flex min-h-11 items-center text-sm underline underline-offset-4 focus-visible:outline-2"
      >
        {t("backToProperty")}
      </Link>
      <h1 className="text-2xl font-semibold">{t("reviewTitle")}</h1>
      <p className="text-muted-foreground mt-1 text-sm">{property.name}</p>
      <div className="mt-6">
        <ReviewQueue propertyId={property.id} />
      </div>
    </div>
  );
}

export default function MediaReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center p-6">
      <Suspense fallback={null}>
        <ReviewContent params={params} />
      </Suspense>
    </main>
  );
}
