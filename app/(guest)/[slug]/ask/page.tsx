import type { Metadata } from "next";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireGuestSession } from "@/lib/auth";
import { AskChat } from "@/modules/ai/ui/ask-chat";
import { GuestShell } from "@/modules/guest/ui/guest-shell";
import { getGuestProperty } from "@/modules/properties/repo";
import { getGuestSection } from "@/modules/sections/repo";

type Params = Promise<{ slug: string }>;
type SearchParams = Promise<{ section?: string }>;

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

async function AskContent({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const [{ slug }, { section: sectionId }] = await Promise.all([
    params,
    searchParams,
  ]);
  const session = await requireGuestSession(slug);
  const property = await getGuestProperty(session.propertyId);
  if (!property) notFound();

  // A foreign or malformed section id is ignored — the chat stays unscoped.
  const section = sectionId
    ? await getGuestSection(session.propertyId, sectionId)
    : null;

  const t = await getTranslations("guestLanding");
  const ta = await getTranslations("ask");

  return (
    <GuestShell>
      <Link
        href={`/${slug}`}
        className="text-muted-foreground hover:text-foreground focus-visible:outline-ring mb-4 inline-flex min-h-11 items-center gap-2 rounded-md text-sm focus-visible:outline-2"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {t("back")}
      </Link>
      <header className="mb-4 flex items-center gap-3">
        <h1 className="text-2xl font-semibold">{ta("title")}</h1>
      </header>
      {section ? (
        <p className="bg-card ring-border text-muted-foreground mb-4 inline-flex items-center gap-2 rounded-full px-3 py-1 text-sm ring-1">
          {ta("aboutSection", { section: section.name })}
        </p>
      ) : null}
      <AskChat
        slug={slug}
        sectionId={section?.id}
        labels={{
          placeholder: ta("placeholder"),
          send: ta("send"),
          thinking: ta("thinking"),
          error: ta("error"),
          citations: ta("citationsLabel"),
          media: ta("mediaLabel"),
          fromWeb: ta("fromWeb"),
          webDisclaimer: ta("webDisclaimer"),
          askHost: ta("askHost"),
          askHostHint: ta("askHostHint"),
          comingSoon: ta("comingSoon"),
        }}
      />
    </GuestShell>
  );
}

export default function AskPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={null}>
      <AskContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
