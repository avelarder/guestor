import { getTranslations } from "next-intl/server";

import { getGuestCoverMedia } from "@/modules/media/repo";
import { getTeaserCoverImage } from "@/modules/media/service";

import type { TeaserProperty } from "../repo";

import { LazyStayCodeForm } from "./lazy-stay-code-form";

export async function Teaser({ property }: { property: TeaserProperty }) {
  const t = await getTranslations("guestTeaser");
  const initial = property.name.trim().charAt(0).toUpperCase() || "?";
  const cover = property.coverMediaId
    ? await getTeaserCoverImage(await getGuestCoverMedia(property.id))
    : null;

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 p-6">
      {cover ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={cover.src}
          alt={cover.alt}
          className="h-40 w-full max-w-sm rounded-2xl object-cover shadow-lg"
        />
      ) : (
        <div
          role="img"
          aria-label={t("coverAlt", { name: property.name })}
          className="flex h-40 w-full max-w-sm items-center justify-center rounded-2xl bg-gradient-to-br from-sky-500 via-indigo-500 to-violet-600 text-6xl font-bold text-white shadow-lg dark:from-sky-700 dark:via-indigo-700 dark:to-violet-800"
        >
          {initial}
        </div>
      )}
      <h1 className="text-center text-2xl font-semibold">{property.name}</h1>
      <LazyStayCodeForm
        slug={property.slug}
        labels={{
          codeLabel: t("codeLabel"),
          submit: t("submit"),
          submitting: t("submitting"),
          errorInvalidFormat: t("errorInvalidFormat"),
          errorInvalidCode: t("errorInvalidCode"),
          errorLocked: t("errorLocked", { minutes: "{minutes}" }),
          errorGeneric: t("errorGeneric"),
        }}
      />
      <p className="text-muted-foreground max-w-sm text-center text-xs">
        {t("privacyNotice")}
      </p>
    </main>
  );
}
