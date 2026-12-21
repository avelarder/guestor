import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireGuestSession } from "@/lib/auth";
import { getWizardState, loadWizardContext } from "@/modules/onboarding/repo";
import { firstPendingStep } from "@/modules/onboarding/service";

type Params = Promise<{ slug: string }>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("onboarding");
  return { title: t("title") };
}

async function WelcomeContent({ params }: { params: Params }) {
  const { slug } = await params;
  const session = await requireGuestSession(slug);
  const context = await loadWizardContext(session.propertyId);
  if (!context) notFound();

  const state = await getWizardState(session.sessionId);
  return redirect(`/${slug}/welcome/${firstPendingStep(context.steps, state)}`);
}

export default function WelcomePage({ params }: { params: Params }) {
  return (
    <Suspense fallback={null}>
      <WelcomeContent params={params} />
    </Suspense>
  );
}
