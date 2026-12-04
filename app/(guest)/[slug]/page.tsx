import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { getGuestSession } from "@/lib/auth";
import { getTeaserPropertyBySlug } from "@/modules/stays/repo";
import { Teaser } from "@/modules/stays/ui/teaser";
import { UnlockedPlaceholder } from "@/modules/stays/ui/unlocked-placeholder";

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
    return <UnlockedPlaceholder name={property.name} />;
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
