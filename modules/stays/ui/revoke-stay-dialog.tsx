"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { useHydrated } from "@/lib/use-hydrated";

import { revokeStay, type StayFormState } from "../actions";

const initialState: StayFormState = { status: "idle" };

export function RevokeStayDialog({
  propertyId,
  stayId,
}: {
  propertyId: string;
  stayId: string;
}) {
  const t = useTranslations("stays");
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, setState] = useState(initialState);
  const [pending, startTransition] = useTransition();
  const hydrated = useHydrated();
  const [open, setOpen] = useState(false);

  const submit = () => {
    const form = formRef.current;
    if (!form || pending) return;
    const formData = new FormData(form);
    startTransition(async () => {
      const next = await revokeStay(state, formData);
      setState(next);
      if (next.status === "success") {
        router.refresh();
      }
    });
  };

  if (!open) {
    return (
      <Button
        type="button"
        variant="outline"
        className="min-h-11"
        onClick={() => setOpen(true)}
      >
        {t("revokeButton")}
      </Button>
    );
  }

  return (
    <form
      ref={formRef}
      role="dialog"
      aria-label={t("revokeTitle")}
      className="border-destructive/40 mt-3 w-full space-y-3 rounded-lg border p-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <input type="hidden" name="property_id" value={propertyId} />
      <input type="hidden" name="stay_id" value={stayId} />
      <h3 className="text-destructive font-medium">{t("revokeTitle")}</h3>
      <p className="text-muted-foreground text-sm">{t("revokeDescription")}</p>
      {state.formError && (
        <p role="alert" className="text-destructive text-sm">
          {t(state.formError)}
        </p>
      )}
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
          {t("revokeConfirmButton")}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={pending}
          onClick={() => setOpen(false)}
        >
          {t("cancel")}
        </Button>
      </div>
    </form>
  );
}
