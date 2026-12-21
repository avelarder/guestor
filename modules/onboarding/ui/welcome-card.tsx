import { Sparkles } from "lucide-react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

// Landing-page resume card (issue #17): shown while the wizard has no
// completedAt so the guest can pick up at the first pending step.
export async function WelcomeCard({ slug }: { slug: string }) {
  const t = await getTranslations("onboarding");
  return (
    <Link
      href={`/${slug}/welcome`}
      className="bg-card ring-border hover:bg-accent focus-visible:outline-ring mb-6 flex min-h-14 items-center gap-3 rounded-2xl p-4 ring-1 transition-colors focus-visible:outline-2"
    >
      <Sparkles className="text-primary size-5 shrink-0" aria-hidden />
      <span>
        <span className="block text-sm font-semibold">
          {t("continueTitle")}
        </span>
        <span className="text-muted-foreground block text-xs">
          {t("continueBody")}
        </span>
      </span>
    </Link>
  );
}
