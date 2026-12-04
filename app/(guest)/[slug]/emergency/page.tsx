import type { Metadata } from "next";
import { ArrowLeft, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireGuestSession } from "@/lib/auth";
import { GuestShell } from "@/modules/guest/ui/guest-shell";
import { KnowledgeCard } from "@/modules/guest/ui/knowledge-card";
import { listGuestKnowledgeItems } from "@/modules/knowledge/repo";
import { getGuestProperty } from "@/modules/properties/repo";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { slug } = await params;
  const session = await requireGuestSession(slug);
  const property = await getGuestProperty(session.propertyId);
  return { title: property?.name };
}

async function EmergencyContent({ params }: { params: Params }) {
  const { slug } = await params;
  const session = await requireGuestSession(slug);
  const [property, items] = await Promise.all([
    getGuestProperty(session.propertyId),
    listGuestKnowledgeItems(session.propertyId, { stayVerified: true }),
  ]);
  if (!property) notFound();

  const t = await getTranslations("guestLanding");
  const cards = items.filter((i) => i.type === "emergency");

  return (
    <GuestShell>
      <Link
        href={`/${slug}`}
        className="text-muted-foreground hover:text-foreground focus-visible:outline-ring mb-4 inline-flex min-h-11 items-center gap-2 rounded-md text-sm focus-visible:outline-2"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <header className="mb-6 flex items-center gap-3">
        <TriangleAlert className="text-primary size-6" aria-hidden />
        <h1 className="text-2xl font-semibold">{t("emergencyTitle")}</h1>
      </header>
      {cards.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t("sectionEmpty")}</p>
      ) : (
        <div className="flex flex-col gap-4">
          {cards.map((item) => (
            <KnowledgeCard
              key={item.id}
              item={item}
              timeZone={property.timezone}
            />
          ))}
        </div>
      )}
    </GuestShell>
  );
}

export default function EmergencyPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={null}>
      <EmergencyContent params={params} />
    </Suspense>
  );
}
