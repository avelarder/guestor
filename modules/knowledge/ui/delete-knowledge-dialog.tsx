"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";

import { deleteKnowledgeItem, type DeleteKnowledgeState } from "../actions";

const initialState: DeleteKnowledgeState = { status: "idle" };

export function DeleteKnowledgeDialog({
  propertyId,
  itemId,
  itemTitle,
}: {
  propertyId: string;
  itemId: string;
  itemTitle: string;
}) {
  const t = useTranslations("knowledge");
  const formRef = useRef<HTMLFormElement>(null);
  const [state, setState] = useState(initialState);
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const [confirming, setConfirming] = useState(false);

  const submit = () => {
    const form = formRef.current;
    if (!form || pending) return;
    const formData = new FormData(form);
    startTransition(async () => {
      const next = await deleteKnowledgeItem(state, formData);
      setState(next);
      if (next.redirectTo) {
        window.location.assign(next.redirectTo);
      }
    });
  };

  return (
    <form
      ref={formRef}
      className="border-destructive/40 mt-6 space-y-3 rounded-lg border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <input type="hidden" name="property_id" value={propertyId} />
      <input type="hidden" name="item_id" value={itemId} />
      <h2 className="text-destructive font-medium">{t("deleteTitle")}</h2>
      <p className="text-muted-foreground text-sm">
        {t("deleteDescription", { title: itemTitle })}
      </p>
      {state.formError && (
        <p role="alert" className="text-destructive text-sm">
          {t(state.formError)}
        </p>
      )}
      {confirming ? (
        <div className="grid grid-cols-2 gap-3">
          <Button
            type="submit"
            variant="destructive"
            className="min-h-11"
            disabled={pending || !hydrated}
            onClick={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            {t("deleteConfirmButton")}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={pending}
            onClick={() => setConfirming(false)}
          >
            {t("cancel")}
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="destructive"
          className="min-h-11 w-full"
          onClick={() => setConfirming(true)}
        >
          {t("deleteButton")}
        </Button>
      )}
    </form>
  );
}
