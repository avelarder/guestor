import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { skipWizard } from "../actions";

// Frame for one wizard step (issue #17): "Step X of N" progress, a Back
// link except on the first step and a Skip form that posts to a server
// action, so it works before hydration.
export async function WizardShell({
  slug,
  stepIndex,
  stepCount,
  previousHref,
  children,
}: {
  slug: string;
  stepIndex: number;
  stepCount: number;
  previousHref: string | null;
  children: ReactNode;
}) {
  const t = await getTranslations("onboarding");
  const skip = skipWizard.bind(null, slug);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex items-center justify-between gap-3">
        {previousHref ? (
          <Link
            href={previousHref}
            className="text-muted-foreground hover:text-foreground focus-visible:outline-ring inline-flex min-h-11 items-center gap-2 rounded-md text-sm focus-visible:outline-2"
          >
            <ArrowLeft className="size-4" aria-hidden />
            {t("back")}
          </Link>
        ) : (
          <span aria-hidden className="min-h-11" />
        )}
        <form action={skip}>
          <button
            type="submit"
            className="text-muted-foreground hover:text-foreground focus-visible:outline-ring inline-flex min-h-11 items-center rounded-md px-2 text-sm font-medium focus-visible:outline-2"
          >
            {t("skip")}
          </button>
        </form>
      </header>

      <p
        role="status"
        className="text-muted-foreground text-xs font-semibold tracking-wide uppercase"
      >
        {t("stepProgress", { current: stepIndex + 1, total: stepCount })}
      </p>

      {children}
    </div>
  );
}
