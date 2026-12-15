"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";

import { setCoverMediaAction } from "../actions";
import type { MediaActionState } from "../actions";

export function SetCoverButton({
  propertyId,
  sectionId,
  mediaId,
}: {
  propertyId: string;
  sectionId: string;
  mediaId: string;
}) {
  const t = useTranslations("media");
  const hydrated = useHydrated();
  const [state, setState] = useState<MediaActionState | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <span className="flex flex-col items-end gap-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="min-h-11"
        disabled={pending || !hydrated}
        onClick={() => {
          if (pending) return;
          startTransition(async () => {
            setState(
              await setCoverMediaAction({ propertyId, sectionId, mediaId }),
            );
          });
        }}
      >
        {t("setCover")}
      </Button>
      {state?.formError && (
        <span role="alert" className="text-destructive text-xs">
          {state.formError === "errorNotFound"
            ? t("errorMediaNotFound")
            : t(state.formError)}
        </span>
      )}
    </span>
  );
}
