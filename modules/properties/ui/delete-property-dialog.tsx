"use client";

import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";

import { deleteProperty, type DeleteFormState } from "../actions";

const initialState: DeleteFormState = { status: "idle" };

export function DeletePropertyDialog({
  propertyId,
  propertyName,
}: {
  propertyId: string;
  propertyName: string;
}) {
  const t = useTranslations("properties");
  const formRef = useRef<HTMLFormElement>(null);
  const [state, setState] = useState(initialState);
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const [confirm, setConfirm] = useState("");

  const confirmError = state.fieldErrors?.confirmName?.[0];
  const enabled = confirm === propertyName;

  const submit = () => {
    const form = formRef.current;
    if (!form || pending || !enabled) return;
    const formData = new FormData(form);
    startTransition(async () => {
      setState(await deleteProperty(state, formData));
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
      <h2 className="text-destructive font-medium">{t("dangerZone")}</h2>
      <p className="text-muted-foreground text-sm">{t("deleteDescription")}</p>
      {state.formError && (
        <p role="alert" className="text-destructive text-sm">
          {t(state.formError)}
        </p>
      )}
      <div className="space-y-2">
        <label htmlFor="confirm_name" className="block text-sm font-medium">
          {t("confirmLabel", { name: propertyName })}
        </label>
        <input
          id="confirm_name"
          name="confirm_name"
          type="text"
          autoComplete="off"
          value={confirm}
          onChange={(event) => setConfirm(event.target.value)}
          aria-invalid={confirmError ? true : undefined}
          aria-describedby={confirmError ? "confirm_name-error" : undefined}
          className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 min-h-11 w-full rounded-lg border px-3 text-base outline-none focus-visible:ring-3"
        />
        {confirmError && (
          <p id="confirm_name-error" className="text-destructive text-sm">
            {t(confirmError)}
          </p>
        )}
      </div>
      <Button
        type="submit"
        variant="destructive"
        className="min-h-11 w-full"
        disabled={pending || !enabled || !hydrated}
        onClick={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        {t("deleteButton")}
      </Button>
    </form>
  );
}
