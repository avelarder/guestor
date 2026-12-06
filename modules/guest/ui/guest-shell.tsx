import { MessageSquareText } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

// Shared frame for every unlocked guest page: top padding leaves room for
// the LanguageSwitcher in the root layout, bottom padding clears the sticky
// ask bar, and the floating feedback button is a disabled placeholder
// until #27 wires it up.
export async function GuestShell({ children }: { children: ReactNode }) {
  const t = await getTranslations("guestLanding");
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-lg flex-col px-4 pt-16 pb-32">
      {children}
      <button
        type="button"
        disabled
        aria-label={`${t("feedback")} (${t("comingSoon")})`}
        title={t("comingSoon")}
        className="bg-card text-muted-foreground ring-border fixed right-4 bottom-24 z-10 flex min-h-11 min-w-11 items-center gap-2 rounded-full px-4 py-3 text-sm font-medium opacity-80 shadow-lg ring-1"
      >
        <MessageSquareText className="size-4" aria-hidden />
        {t("feedback")} · {t("comingSoon")}
      </button>
    </main>
  );
}
