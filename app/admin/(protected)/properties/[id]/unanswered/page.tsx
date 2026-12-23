import { connection } from "next/server";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireAdmin } from "@/lib/auth";
import { getOwnProperty } from "@/modules/properties/repo";
import { UnansweredList } from "@/modules/unanswered/ui/unanswered-list";

async function UnansweredContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await connection();
  await requireAdmin();
  const property = await getOwnProperty(id);
  if (!property) notFound();
  const t = await getTranslations("unanswered");
  return (
    <div className="w-full max-w-sm">
      <Link
        href={`/admin/properties/${property.id}`}
        className="text-muted-foreground hover:text-foreground focus-visible:outline-ring mb-4 inline-flex min-h-11 items-center text-sm underline underline-offset-4 focus-visible:outline-2"
      >
        {t("backToProperty")}
      </Link>
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground mt-1 text-sm">{property.name}</p>
      <div className="mt-6">
        <UnansweredList propertyId={property.id} timeZone={property.timezone} />
      </div>
    </div>
  );
}

export default function UnansweredPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center p-6">
      <Suspense fallback={null}>
        <UnansweredContent params={params} />
      </Suspense>
    </main>
  );
}
