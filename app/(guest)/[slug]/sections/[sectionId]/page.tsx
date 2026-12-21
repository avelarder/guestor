import type { Metadata } from "next";
import { ArrowLeft, MessageCircleQuestion } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { createElement, Suspense } from "react";

import { requireGuestSession } from "@/lib/auth";
import { GallerySlot } from "@/modules/guest/ui/gallery-slot";
import { GuestShell } from "@/modules/guest/ui/guest-shell";
import { KnowledgeCard } from "@/modules/guest/ui/knowledge-card";
import { listGuestKnowledgeItems } from "@/modules/knowledge/repo";
import { listGuestSectionMedia } from "@/modules/media/repo";
import { buildGalleryItems } from "@/modules/media/service";
import { getGuestProperty } from "@/modules/properties/repo";
import { getGuestSection } from "@/modules/sections/repo";
import { resolveSectionIcon } from "@/modules/sections/icons";

type Params = Promise<{ slug: string; sectionId: string }>;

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

async function SectionContent({ params }: { params: Params }) {
  const { slug, sectionId } = await params;
  const session = await requireGuestSession(slug);
  const [property, section, items, mediaRows] = await Promise.all([
    getGuestProperty(session.propertyId),
    getGuestSection(session.propertyId, sectionId),
    listGuestKnowledgeItems(session.propertyId, { stayVerified: true }),
    listGuestSectionMedia(session.propertyId, sectionId),
  ]);
  // A section from another property, a deleted section, or a malformed id
  // all surface as null here → 404.
  if (!property || !section) notFound();

  const t = await getTranslations("guestLanding");
  const icon = createElement(resolveSectionIcon(section.icon, section.kind), {
    className: "text-primary size-6",
    "aria-hidden": true,
  });
  const cards = items.filter((i) => i.sectionId === section.id);
  const galleryItems = await buildGalleryItems(mediaRows);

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
        {icon}
        <h1 className="text-2xl font-semibold">{section.name}</h1>
      </header>

      <Link
        href={`/${slug}/ask?section=${section.id}`}
        className="bg-card ring-border text-foreground hover:bg-accent focus-visible:outline-ring mb-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-full ring-1 transition-colors focus-visible:outline-2"
      >
        <MessageCircleQuestion className="text-primary size-4" aria-hidden />
        {t("askAboutRoom")}
      </Link>

      <GallerySlot items={galleryItems} />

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

export default function SectionPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={null}>
      <SectionContent params={params} />
    </Suspense>
  );
}
