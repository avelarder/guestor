import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense } from "react";

import { requireGuestSession } from "@/lib/auth";
import { KnowledgeCard } from "@/modules/guest/ui/knowledge-card";
import { GuestShell } from "@/modules/guest/ui/guest-shell";
import { completeWizardStep } from "@/modules/onboarding/actions";
import { loadWizardContext } from "@/modules/onboarding/repo";
import { isWizardStep } from "@/modules/onboarding/schema";
import { WifiDetails } from "@/modules/onboarding/ui/wifi-details";
import { WizardShell } from "@/modules/onboarding/ui/wizard-shell";
import { getGuestWifiPassword } from "@/modules/properties/repo";

type Params = Promise<{ slug: string; step: string }>;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("onboarding");
  return { title: t("title") };
}

const primaryButtonClass =
  "bg-primary text-primary-foreground hover:bg-primary/80 focus-visible:ring-ring/50 flex min-h-11 w-full items-center justify-center rounded-lg text-base font-medium transition-colors focus-visible:ring-3 focus-visible:outline-none";

async function StepContent({ params }: { params: Params }) {
  const { slug, step } = await params;
  const session = await requireGuestSession(slug);
  if (!isWizardStep(step)) notFound();

  const context = await loadWizardContext(session.propertyId);
  if (!context || !context.steps.includes(step)) notFound();

  const t = await getTranslations("onboarding");
  const locale = await getLocale();
  const { property, items, steps } = context;
  const stepIndex = steps.indexOf(step);
  const previousHref =
    stepIndex > 0 ? `/${slug}/welcome/${steps[stepIndex - 1]}` : null;
  const complete = completeWizardStep.bind(null, slug, step);

  let body: React.ReactNode;
  let primaryLabel = t("next");
  if (step === "wifi") {
    const password = property.hasWifiPassword
      ? await getGuestWifiPassword(session.propertyId)
      : null;
    body = (
      <>
        <h1 className="text-2xl font-semibold">{t("wifiTitle")}</h1>
        <WifiDetails ssid={property.wifiSsid!} password={password} />
      </>
    );
  } else if (step === "rules") {
    primaryLabel = t("rulesAcknowledge");
    const rules = items.filter((item) => item.type === "rule");
    body = (
      <>
        <h1 className="text-2xl font-semibold">{t("rulesTitle")}</h1>
        <div className="flex flex-col gap-3">
          {rules.map((item) => (
            <KnowledgeCard
              key={item.id}
              item={item}
              timeZone={property.timezone}
            />
          ))}
        </div>
      </>
    );
  } else {
    primaryLabel = t("finish");
    const dateFmt = new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeZone: property.timezone,
    });
    const timeFmt = new Intl.DateTimeFormat(locale, {
      timeStyle: "short",
      timeZone: property.timezone,
    });
    const checkout = new Date(session.checkOut);
    const checkoutLabel = `${dateFmt.format(checkout)} · ${
      property.checkoutTime ?? timeFmt.format(checkout)
    }`;
    const essentials = items.filter((item) => item.checkinEssential);
    body = (
      <>
        <h1 className="text-2xl font-semibold">{t("essentialsTitle")}</h1>
        <div className="bg-card ring-border rounded-2xl p-4 ring-1">
          <p className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
            {t("checkoutLabel")}
          </p>
          <p className="text-base font-medium">{checkoutLabel}</p>
        </div>
        {essentials.length > 0 ? (
          <div className="flex flex-col gap-3">
            {essentials.map((item) => (
              <KnowledgeCard
                key={item.id}
                item={item}
                timeZone={property.timezone}
              />
            ))}
          </div>
        ) : null}
      </>
    );
  }

  return (
    <GuestShell>
      <WizardShell
        slug={slug}
        stepIndex={stepIndex}
        stepCount={steps.length}
        previousHref={previousHref}
      >
        {body}
        <form action={complete}>
          <button type="submit" className={primaryButtonClass}>
            {primaryLabel}
          </button>
        </form>
      </WizardShell>
    </GuestShell>
  );
}

export default function WizardStepPage({ params }: { params: Params }) {
  return (
    <Suspense fallback={null}>
      <StepContent params={params} />
    </Suspense>
  );
}
