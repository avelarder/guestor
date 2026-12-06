import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getGuestSession } from "@/lib/auth";
import { GuestLanding } from "@/modules/guest/ui/guest-landing";
import { listGuestKnowledgeItems } from "@/modules/knowledge/repo";
import { getGuestProperty } from "@/modules/properties/repo";
import { listGuestSections } from "@/modules/sections/repo";
import { getTeaserPropertyBySlug } from "@/modules/stays/repo";
import { Teaser } from "@/modules/stays/ui/teaser";

type Params = Promise<{ slug: string }>;

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { slug } = await params;
  const property = await getTeaserPropertyBySlug(slug);
  return { title: property?.name };
}

async function GuestContent({ params }: { params: Params }) {
  const { slug } = await params;
  const property = await getTeaserPropertyBySlug(slug);
  if (!property) notFound();

  const session = await getGuestSession(slug);
  if (session) {
    const [guestProperty, sections, items] = await Promise.all([
      getGuestProperty(session.propertyId),
      listGuestSections(session.propertyId),
      listGuestKnowledgeItems(session.propertyId, { stayVerified: true }),
    ]);
    if (!guestProperty) notFound();
    return (
      <GuestLanding
        slug={slug}
        session={session}
        property={guestProperty}
        sections={sections}
        items={items}
      />
    );
  }
  return <Teaser property={property} />;
}

export default function GuestPropertyPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={null}>
      <GuestContent params={params} />
    </Suspense>
  );
}
