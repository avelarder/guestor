import type { Metadata } from "next";
import { ArrowLeft, Wifi } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireGuestSession } from "@/lib/auth";
import { GuestShell } from "@/modules/guest/ui/guest-shell";
import { WifiDetails } from "@/modules/onboarding/ui/wifi-details";
import {
  getGuestProperty,
  getGuestWifiPassword,
} from "@/modules/properties/repo";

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

async function WifiContent({ params }: { params: Params }) {
  const { slug } = await params;
  const session = await requireGuestSession(slug);
  const property = await getGuestProperty(session.propertyId);
  if (!property || !property.wifiSsid) notFound();

  const password = property.hasWifiPassword
    ? await getGuestWifiPassword(session.propertyId)
    : null;

  const t = await getTranslations("guestLanding");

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
        <Wifi className="text-primary size-6" aria-hidden />
        <h1 className="text-2xl font-semibold">{t("wifiTitle")}</h1>
      </header>
      <WifiDetails ssid={property.wifiSsid} password={password} />
    </GuestShell>
  );
}

export default function WifiPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={null}>
      <WifiContent params={params} />
    </Suspense>
  );
}
