import { Info, MessageCircleQuestion, Sparkles } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";

import type { GuestSession } from "@/lib/auth";
import { nextOccurrence } from "@/modules/knowledge/service";
import { getWizardState } from "@/modules/onboarding/repo";
import { WelcomeCard } from "@/modules/onboarding/ui/welcome-card";
import type { KnowledgeItem } from "@/modules/knowledge/types";
import type { GuestProperty } from "@/modules/properties/repo";
import type { Section } from "@/modules/sections/schema";

import { GallerySlot } from "./gallery-slot";
import { GuestShell } from "./guest-shell";
import { QuickTiles } from "./quick-tiles";
import { SectionGrid } from "./section-grid";

const placeholderClass =
  "bg-card ring-border text-muted-foreground flex min-h-12 w-full items-center justify-center gap-2 rounded-full ring-1 opacity-80";

// The unlocked home of the guide (#13): quick tiles, the section grid, a
// General info card for unsectioned items, and disabled placeholders for
// the ask bar (#20), host chat (#25) and — via GuestShell — feedback (#27).
export async function GuestLanding({
  slug,
  session,
  property,
  sections,
  items,
}: {
  slug: string;
  session: GuestSession;
  property: GuestProperty;
  sections: Section[];
  items: KnowledgeItem[];
}) {
  const t = await getTranslations("guestLanding");
  const locale = await getLocale();
  const timeZone = property.timezone;
  const wizardState = await getWizardState(session.sessionId);

  const dateFmt = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeZone,
  });
  const timeFmt = new Intl.DateTimeFormat(locale, {
    timeStyle: "short",
    timeZone,
  });

  const now = new Date();
  const scheduleNext = items
    .filter((i) => i.type === "schedule" && i.schedule)
    .map((i) => ({ item: i, next: nextOccurrence(i.schedule!, now, timeZone) }))
    .filter((x): x is { item: KnowledgeItem; next: Date } => x.next !== null)
    .sort((a, b) => a.next.getTime() - b.next.getTime())[0];

  const checkout = new Date(session.checkOut);
  const checkoutLabel = `${dateFmt.format(checkout)} · ${
    property.checkoutTime ?? timeFmt.format(checkout)
  }`;

  const hasUnsectioned = items.some((i) => i.sectionId === null);
  const isEmpty = sections.length === 0 && items.length === 0;

  return (
    <GuestShell>
      <header className="mb-6">
        <h1 className="text-2xl font-semibold">{property.name}</h1>
      </header>

      {wizardState.completedAt ? null : <WelcomeCard slug={slug} />}

      <QuickTiles
        slug={slug}
        wifiSsid={property.wifiSsid}
        scheduleNext={
          scheduleNext
            ? `${scheduleNext.item.title} · ${dateFmt.format(
                scheduleNext.next,
              )} ${timeFmt.format(scheduleNext.next)}`
            : null
        }
        hasEmergency={items.some((i) => i.type === "emergency")}
        checkoutLabel={checkoutLabel}
      />

      <div className="mt-8">
        {isEmpty ? (
          <div className="bg-card ring-border rounded-2xl p-6 text-center ring-1">
            <p className="font-semibold">{t("emptyTitle")}</p>
            <p className="text-muted-foreground mt-1 text-sm">
              {t("emptyBody")}
            </p>
          </div>
        ) : (
          <>
            <SectionGrid slug={slug} sections={sections} />
            {hasUnsectioned ? (
              <Link
                href={`/${slug}/general`}
                className="bg-card ring-border hover:bg-accent focus-visible:outline-ring mt-4 flex min-h-14 items-center gap-3 rounded-2xl p-4 ring-1 transition-colors focus-visible:outline-2"
              >
                <Info className="text-primary size-5 shrink-0" aria-hidden />
                <span className="text-sm font-semibold">
                  {t("generalInfo")}
                </span>
              </Link>
            ) : null}
          </>
        )}
      </div>

      <GallerySlot items={[]} />

      <div className="mt-8 flex flex-col gap-3">
        <button
          type="button"
          disabled
          title={t("comingSoon")}
          className={placeholderClass}
        >
          <MessageCircleQuestion className="size-4" aria-hidden />
          {t("contactHost")} · {t("comingSoon")}
        </button>
      </div>

      <div className="bg-background/95 border-border fixed inset-x-0 bottom-0 border-t px-4 py-3 backdrop-blur">
        <div className="mx-auto max-w-lg">
          <Link
            href={`/${slug}/ask`}
            className="bg-card ring-border hover:bg-accent focus-visible:outline-ring flex min-h-12 w-full items-center justify-start gap-2 rounded-full px-4 ring-1 transition-colors focus-visible:outline-2"
          >
            <Sparkles className="text-primary size-4" aria-hidden />
            <span className="text-sm font-medium">{t("askBar")}</span>
          </Link>
        </div>
      </div>
    </GuestShell>
  );
}
