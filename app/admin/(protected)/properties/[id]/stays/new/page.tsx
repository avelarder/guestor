import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireAdmin } from "@/lib/auth";
import { getOwnProperty } from "@/modules/properties/repo";
import { StayForm } from "@/modules/stays/ui/stay-form";

async function NewStayContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection();
  await requireAdmin();
  const property = await getOwnProperty(id);
  if (!property) notFound();
  const t = await getTranslations("stays");
  const locale = await getLocale();
  const guestUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/${property.slug}`;

  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold">{t("newTitle")}</h1>
      <p className="text-muted-foreground mt-1 text-sm">{property.name}</p>
      <StayForm
        propertyId={property.id}
        propertyName={property.name}
        guestUrl={guestUrl}
        locale={locale}
      />
    </div>
  );
}

export default function NewStayPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center p-6">
      <Suspense fallback={null}>
        <NewStayContent params={params} />
      </Suspense>
    </main>
  );
}
