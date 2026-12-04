import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireAdmin } from "@/lib/auth";
import { getOwnProperty } from "@/modules/properties/repo";
import { listOwnStays } from "@/modules/stays/repo";
import { StayList } from "@/modules/stays/ui/stay-list";

async function StaysContent({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await connection();
  await requireAdmin();
  const property = await getOwnProperty(id);
  if (!property) notFound();
  const stays = await listOwnStays(property.id);
  const t = await getTranslations("stays");
  return (
    <div className="w-full max-w-sm">
      <h1 className="text-2xl font-semibold">{t("title")}</h1>
      <p className="text-muted-foreground mt-1 text-sm">{property.name}</p>
      <StayList property={property} stays={stays} />
    </div>
  );
}

export default function StaysPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <main className="flex min-h-screen flex-col items-center p-6">
      <Suspense fallback={null}>
        <StaysContent params={params} />
      </Suspense>
    </main>
  );
}
