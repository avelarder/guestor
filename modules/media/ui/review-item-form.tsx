"use client";

import { useTranslations } from "next-intl";
import { useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";

import { approveMediaAction, rejectMediaAction } from "../actions";
import type { MediaActionState } from "../actions";

export function ReviewItemForm({
  propertyId,
  mediaId,
  initialCaption,
  initialAlt,
}: {
  propertyId: string;
  mediaId: string;
  initialCaption: string;
  initialAlt: string;
}) {
  const t = useTranslations("media");
  const hydrated = useHydrated();
  const [state, setState] = useState<MediaActionState | null>(null);
  const [pending, startTransition] = useTransition();
  const [confirmingReject, setConfirmingReject] = useState(false);
  const [caption, setCaption] = useState(initialCaption);
  const [alt, setAlt] = useState(initialAlt);

  const approve = () => {
    if (pending) return;
    startTransition(async () => {
      setState(
        await approveMediaAction({
          propertyId,
          mediaId,
          caption,
          alt,
        }),
      );
    });
  };

  const reject = () => {
    if (pending) return;
    startTransition(async () => {
      setState(await rejectMediaAction({ propertyId, mediaId }));
    });
  };

  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <label htmlFor={`caption-${mediaId}`} className="text-sm font-medium">
          {t("captionLabel")}
        </label>
        <textarea
          id={`caption-${mediaId}`}
          name="caption"
          required
          minLength={1}
          maxLength={500}
          rows={3}
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
          className="border-input bg-background focus-visible:outline-ring w-full rounded-md border px-3 py-2 text-sm focus-visible:outline-2"
        />
      </div>
      <div className="space-y-1">
        <label htmlFor={`alt-${mediaId}`} className="text-sm font-medium">
          {t("altLabel")}
        </label>
        <input
          id={`alt-${mediaId}`}
          name="alt"
          type="text"
          required
          minLength={1}
          maxLength={250}
          value={alt}
          onChange={(event) => setAlt(event.target.value)}
          className="border-input bg-background focus-visible:outline-ring w-full rounded-md border px-3 py-2 text-sm focus-visible:outline-2"
        />
      </div>
      {state?.formError && (
        <p role="alert" className="text-destructive text-sm">
          {state.formError === "errorNotFound"
            ? t("errorMediaNotFound")
            : t(state.formError)}
        </p>
      )}
      <div className="flex gap-3">
        <Button
          type="button"
          className="min-h-11 flex-1"
          disabled={pending || !hydrated}
          onClick={approve}
        >
          {pending ? t("saving") : t("approve")}
        </Button>
        {confirmingReject ? (
          <>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              disabled={pending || !hydrated}
              onClick={reject}
            >
              {t("rejectConfirm")}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={pending}
              onClick={() => setConfirmingReject(false)}
            >
              {t("cancel")}
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={pending || !hydrated}
            onClick={() => setConfirmingReject(true)}
          >
            {t("reject")}
          </Button>
        )}
      </div>
    </div>
  );
}
